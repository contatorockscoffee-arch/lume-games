// 2.9.6 (modo dono): "Varredura" — lê as informações de um link sem baixar o jogo.
// - Link https para .pkg (inclusive do Archive): baixa só o cabeçalho e o param.sfo (alguns KB) e pega
//   o código do conteúdo, a categoria oficial (gd = jogo, gp = atualização, ac = DLC), título e versão.
// - Item do Archive (archive.org/details/… ou /download/…): pede a lista de arquivos ao próprio Archive.
// - Magnet: pega com os peers só a lista de arquivos (nomes e tamanhos) e para; nada do jogo é baixado.
// Teste: desktop/test/test-admin-catalogo.js (servidor local e cliente de torrent simulado).
const os = require('os');
const path = require('path');

const UA = 'Lume-Homebrew-Desktop (varredura do catálogo do dono)';
const PKG_MAGIC = 0x7f434e54;          // "\x7FCNT"
const SFO_ID = 0x1000;

async function intervalo(url, ini, fim, fetchImpl, sinal) {
  const r = await fetchImpl(url, { headers: { range: `bytes=${ini}-${fim}`, 'user-agent': UA }, redirect: 'follow', signal: sinal });
  if (r.status !== 206 && r.status !== 200) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  const total = Number((r.headers.get('content-range') || '').split('/')[1]) || (r.status === 200 ? Number(r.headers.get('content-length')) || 0 : 0);
  // Servidor que ignora o Range (200) mandaria o arquivo inteiro: lê só o começo e corta.
  const leitor = r.body && r.body.getReader ? r.body.getReader() : null;
  const precisa = fim - ini + 1, partes = [];
  let lidos = 0;
  if (leitor) {
    while (lidos < precisa) { const { done, value } = await leitor.read(); if (done) break; partes.push(Buffer.from(value)); lidos += value.length; }
    try { await leitor.cancel(); } catch {}
  } else partes.push(Buffer.from(await r.arrayBuffer()));
  let dados = Buffer.concat(partes);
  if (r.status === 200 && ini > 0) dados = dados.subarray(ini);
  return { dados: dados.subarray(0, precisa), total };
}

function lerSfo(buf) {
  if (buf.length < 20 || buf.readUInt32BE(0) !== 0x00505346) return {};
  const chaves = buf.readUInt32LE(8), valores = buf.readUInt32LE(12), n = buf.readUInt32LE(16);
  const out = {};
  for (let i = 0; i < n && 20 + i * 16 + 16 <= buf.length; i++) {
    const e = 20 + i * 16;
    const kOff = buf.readUInt16LE(e), fmt = buf.readUInt16LE(e + 2), len = buf.readUInt32LE(e + 4), dOff = buf.readUInt32LE(e + 12);
    const kIni = chaves + kOff, kFim = buf.indexOf(0, kIni);
    if (kIni >= buf.length || kFim < 0) continue;
    const chave = buf.toString('utf8', kIni, kFim);
    const d = valores + dOff;
    if (d + len > buf.length) continue;
    out[chave] = fmt === 0x0404 ? buf.readUInt32LE(d) : buf.toString('utf8', d, d + len).replace(/\0+$/, '');
  }
  return out;
}

// Cabeçalho de um PKG de PS4 por HTTP (Range). Devolve null se não for PKG.
async function lerPkgHttp(url, { fetchImpl = fetch, sinal } = {}) {
  const { dados: cab, total } = await intervalo(url, 0, 0xfff, fetchImpl, sinal);
  if (cab.length < 0x80 || cab.readUInt32BE(0) !== PKG_MAGIC) return null;
  const qtd = cab.readUInt32BE(0x10), tabela = cab.readUInt32BE(0x18);
  const contentId = cab.toString('ascii', 0x40, 0x40 + 36).replace(/\0.*$/, '');
  const info = { contentId, codigo: (contentId.match(/-([A-Z]{4}\d{5})_/) || [])[1] || '', tamanho: total || 0 };
  if (qtd > 0 && qtd < 10000 && tabela > 0) {
    const { dados: ent } = await intervalo(url, tabela, tabela + qtd * 32 - 1, fetchImpl, sinal);
    for (let i = 0; i + 32 <= ent.length; i += 32) {
      if (ent.readUInt32BE(i) !== SFO_ID) continue;
      const off = ent.readUInt32BE(i + 16), tam = ent.readUInt32BE(i + 20);
      if (tam > 0 && tam < 1024 * 1024) {
        const sfo = lerSfo((await intervalo(url, off, off + tam - 1, fetchImpl, sinal)).dados);
        if (sfo.CATEGORY) info.categoria = String(sfo.CATEGORY).toLowerCase();
        if (sfo.TITLE) info.titulo = sfo.TITLE;
        if (sfo.APP_VER) info.versao = String(sfo.APP_VER).replace(/^0(?=\d)/, '');
        if (sfo.TITLE_ID && !info.codigo) info.codigo = sfo.TITLE_ID;
      }
      break;
    }
  }
  return info;
}

function archiveId(url) {
  const m = String(url || '').match(/^https?:\/\/(?:www\.)?archive\.org\/(?:details|download|metadata)\/([^/?#]+)(?:\/([^?#]+))?/i);
  return m ? { id: decodeURIComponent(m[1]), arquivo: m[2] ? decodeURIComponent(m[2]) : '' } : null;
}

async function lerArchive(url, { fetchImpl = fetch, sinal, base = 'https://archive.org' } = {}) {
  const a = archiveId(url);
  if (!a) return null;
  const r = await fetchImpl(`${base}/metadata/${encodeURIComponent(a.id)}`, { headers: { 'user-agent': UA }, signal: sinal });
  if (!r.ok) throw Object.assign(new Error('Archive respondeu HTTP ' + r.status), { status: r.status });
  const meta = await r.json();
  if (!meta || !Array.isArray(meta.files) || !meta.files.length) return { arquivos: [], semResposta: true };
  const arquivos = meta.files.filter(f => f.source !== 'metadata' && !/_(?:meta\.xml|files\.xml|meta\.sqlite|archive\.torrent)$|\.torrent$/i.test(f.name))
    .map(f => ({ nome: f.name, tamanho: Number(f.size) || 0 }));
  const escolhido = a.arquivo ? arquivos.find(f => f.nome === a.arquivo) : null;
  return { arquivos: escolhido ? [escolhido] : arquivos, titulo: meta.metadata && meta.metadata.title ? String(meta.metadata.title) : '' };
}

// Só os metadados do torrent: nomes e tamanhos. createClient é injetável (teste); o padrão é um WebTorrent próprio da varredura.
function criarLeitorMagnet({ createClient } = {}) {
  let cliente = null;
  async function obter() {
    if (cliente) return cliente;
    if (createClient) cliente = await createClient();
    else { const m = await import('webtorrent'); const WebTorrent = m.default || m.WebTorrent || m; cliente = new WebTorrent({ ...require('./torrent-engine').OPCOES_WEBTORRENT }); }
    return cliente;
  }
  async function ler(magnet, { tempo = 60000 } = {}) {
    const c = await obter();
    return new Promise((resolve) => {
      let torrent = null, fim = false;
      const acabar = (valor) => {
        if (fim) return; fim = true; clearTimeout(timer);
        try { if (torrent) torrent.destroy({ destroyStore: true }); } catch {}
        resolve(valor);
      };
      const timer = setTimeout(() => acabar({ semResposta: true, arquivos: [] }), tempo);
      try {
        torrent = c.add(magnet, { path: path.join(os.tmpdir(), 'lume-varredura'), deselect: true, destroyStoreOnDestroy: true });
        torrent.on('metadata', () => {
          try { torrent.files.forEach(f => f.deselect && f.deselect()); } catch {}
          acabar({ arquivos: torrent.files.map((f, indice) => ({ nome: f.path || f.name, tamanho: Number(f.length) || 0, indice })), titulo: torrent.name || '' });
        });
        torrent.on('error', e => acabar({ erro: String(e && e.message || e), arquivos: [] }));
      } catch (e) { acabar({ erro: String(e && e.message || e), arquivos: [] }); }
    });
  }
  function fechar() { try { cliente && cliente.destroy && cliente.destroy(); } catch {} cliente = null; }
  return { ler, fechar };
}

// O arquivo "principal" de uma lista: o .pkg maior; senão o maior arquivo.
function principal(arquivos) {
  const lista = (arquivos || []).filter(f => !/\.(?:nfo|txt|jpg|jpeg|png|sfv|md5|url|torrent)$/i.test(f.nome));
  const pkgs = lista.filter(f => /\.pkg$/i.test(f.nome));
  return (pkgs.length ? pkgs : lista).sort((a, b) => b.tamanho - a.tamanho)[0] || null;
}

// Uma linha: {link} → {situacao: encontrado|sem resposta|erro, arquivo, tamanho, formato, codigo, categoria, titulo, versao, arquivos}
async function varrer(link, { fetchImpl = fetch, magnet, tempo = 60000, archiveBase } = {}) {
  const sinal = AbortSignal.timeout(Math.min(tempo, 30000));
  const fim = (situacao, extra = {}) => ({ situacao, ...extra });
  try {
    let arquivos = [], titulo = '', pkg = null;
    if (/^magnet:\?/i.test(link)) {
      if (!magnet) return fim('erro', { erro: 'Leitor de magnet indisponível.' });
      const r = await magnet.ler(link, { tempo });
      if (r.erro) return fim('erro', { erro: r.erro });
      if (r.semResposta) return fim('sem resposta');
      arquivos = r.arquivos; titulo = r.titulo;
    } else if (archiveId(link)) {
      const r = await lerArchive(link, { fetchImpl, sinal, base: archiveBase });
      if (!r || r.semResposta) return fim('sem resposta');
      arquivos = r.arquivos; titulo = r.titulo;
      const p = principal(arquivos), a = archiveId(link);
      if (p && /\.pkg$/i.test(p.nome)) {
        const url = `${archiveBase || 'https://archive.org'}/download/${encodeURIComponent(a.id)}/${p.nome.split('/').map(encodeURIComponent).join('/')}`;
        try { pkg = await lerPkgHttp(url, { fetchImpl, sinal }); } catch {}
      }
    } else if (/^https?:\/\//i.test(link)) {
      try { pkg = await lerPkgHttp(link, { fetchImpl, sinal }); }
      catch (e) { if (e.status === 404 || e.status === 410) return fim('sem resposta', { erro: 'HTTP ' + e.status }); throw e; }
      const nome = decodeURIComponent(new URL(link).pathname.split('/').pop() || '');
      arquivos = [{ nome, tamanho: pkg ? pkg.tamanho : 0 }];
    } else return fim('erro', { erro: 'Link não reconhecido.' });
    const p = principal(arquivos);
    const nome = p ? p.nome.split('/').pop() : '';
    const tamanho = arquivos.length > 1 && !/\.pkg$/i.test(nome) ? arquivos.reduce((s, f) => s + f.tamanho, 0) : (pkg && pkg.tamanho) || (p && p.tamanho) || 0;
    return fim('encontrado', {
      arquivo: nome, tamanho, formato: (nome.match(/\.([a-z0-9]{1,5})$/i) || [])[1]?.toLowerCase() || '',
      codigo: pkg && pkg.codigo || '', categoria: pkg && pkg.categoria || '', titulo: pkg && pkg.titulo || titulo || '',
      versao: pkg && pkg.versao || '', contentId: pkg && pkg.contentId || '', arquivos: arquivos.slice(0, 200),
    });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return fim('sem resposta', { erro: 'tempo esgotado' });
    return fim('erro', { erro: String(e && e.message || e).slice(0, 200) });
  }
}

module.exports = { varrer, lerPkgHttp, lerSfo, lerArchive, archiveId, criarLeitorMagnet, principal };
