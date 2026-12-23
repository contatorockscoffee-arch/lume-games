// Catálogo oficial do Lume: todo mundo lê (GET /catalog), só a conta dona (LUME_ADMIN_IDS) altera.
// Fica no volume (Railway: /data/catalogo): atual.json + as últimas versões em anteriores/ (para desfazer)
// e as capas enviadas pelo dono em capas/<sha256>.<ext>.
// Teste: cloud/test-catalogo.mjs (dados inventados).
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

export const LOJAS = ['pkg', 'compactados', 'roms'];
export const TIPOS = ['jogo', 'dlc', 'atualizacao', 'demo', 'homebrew', 'emulador', 'app', 'tema'];
export const FONTES = ['torrent', 'archive', 'link'];
const MANTER = 10;                       // versões anteriores guardadas
const CAPA_MAX = 3 * 1024 * 1024;
const CAPA_TIPOS = { jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export const tipoImagem = d => Object.keys(CAPA_TIPOS).find(t => CAPA_TIPOS[t].every((b, i) => d[i] === b)) || '';
const erro = (status, message) => Object.assign(new Error(message), { status });
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

// Jogo de PS4/PS5 nunca é ROM: vai para Compactados (ou Loja PKG, se for .pkg), mesmo que a planilha tenha dito ROMs.
// Mesma regra de desktop/app/admin-catalogo.js (test-ps4-compactado-2910.js compara as duas).
function nomeDoLink(link) {
  const s = String(link || ''), dn = s.match(/[?&]dn=([^&]+)/i);
  try { return dn ? decodeURIComponent(dn[1].replace(/\+/g, ' ')) : /^https?:/i.test(s) ? decodeURIComponent(new URL(s).pathname.split('/').filter(Boolean).pop() || '') : ''; } catch { return ''; }
}

const SEM_CONSOLE = /^(?:unknown|naoidentificado|multi|variossistemas)?$/;
const OUTRO_USO = /ps ?[123x](?![a-z0-9])|psp|playstation ?[123](?!\d)|roms?(?![a-z])|emula|retro|classic/i;
// 'ps4', 'ps5' ou ''. Vale o console escrito (PS4, Sony PlayStation 4, PS4 (FPKG)…); sem console, o código do jogo ou "PS4" no nome.
export function consolePs4({ console: cons, codigo, nome, arquivo, link }) {
  const c = String(cons || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!SEM_CONSOLE.test(c)) {
    const m = c.match(/^(?:sony)?(?:(?:ps|playstation)([45])|orbis)(.*)$/);
    return m && !/ps[123xp]|playstation[123]|rom|emul|retro|classic/.test(m[2]) ? 'ps' + (m[1] || 4) : '';
  }
  const texto = [nome, arquivo, nomeDoLink(link)].join(' ').replace(/[_.+-]+/g, ' ');
  const cod = (String(codigo || '') + ' ' + texto).match(/(?:^|[^a-z0-9])(?:(CUSA|PCAS|PLAS|PCJS|PLJS|PLJM)|PPSA) ?\d{5}(?!\d)/i);
  if (cod) return cod[1] ? 'ps4' : 'ps5';
  const m = texto.match(/(?:^|[^a-z0-9])(?:ps|playstation) ?([45])(?![a-z0-9])/i);
  return m && !OUTRO_USO.test(texto) ? 'ps' + m[1] : '';
}
export function corrigirPs4(it) {
  if (!it || it.loja !== 'roms') return it;
  const cons = consolePs4(it);
  if (!cons) return it;
  const nomes = ['x.' + String(it.formato || ''), String(it.arquivo || ''), nomeDoLink(it.link)], tem = re => nomes.some(n => re.test(n));
  if (tem(/\.pkg$/i)) return { ...it, loja: 'pkg', console: cons };
  // torrent costuma vir sem extensão no nome: só fica em ROMs quem não tem PS4 no console e é imagem de disco ou cartucho
  if (SEM_CONSOLE.test(String(it.console || '')) && tem(/\.(?:iso|bin|cue|chd|img|cso|pbp|nes|sfc|smc|gba?|gbc|n64|z64|nds|md|gen|sms)$/i)) return it;
  return { ...it, loja: 'compactados', console: cons };
}

// Um item do catálogo. Recusa (com o número da linha) o que não dá para mostrar ou baixar.
export function normalizarItem(bruto, i = 0) {
  const n = `item ${i + 1}`;
  if (!bruto || typeof bruto !== 'object') throw erro(400, `${n}: formato inválido.`);
  const id = texto(bruto.id, 80);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) throw erro(400, `${n}: id inválido.`);
  const nome = texto(bruto.nome, 200);
  if (!nome) throw erro(400, `${n}: sem nome.`);
  const link = texto(bruto.link, 4000);
  const magnet = /^magnet:\?/i.test(link);
  if (magnet ? !/[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(link) : !/^https:\/\/[^\s]+$/i.test(link)) throw erro(400, `${n}: link precisa ser magnet com btih ou https.`);
  const loja = texto(bruto.loja, 20).toLowerCase();
  if (!LOJAS.includes(loja)) throw erro(400, `${n}: loja deve ser ${LOJAS.join(', ')}.`);
  const tipo = texto(bruto.tipo || 'jogo', 20).toLowerCase();
  if (!TIPOS.includes(tipo)) throw erro(400, `${n}: tipo deve ser ${TIPOS.join(', ')}.`);
  const fonte = texto(bruto.fonte || (magnet ? 'torrent' : 'link'), 20).toLowerCase();
  if (!FONTES.includes(fonte)) throw erro(400, `${n}: fonte deve ser ${FONTES.join(', ')}.`);
  const capa = texto(bruto.capa, 1000);
  if (capa && !/^https:\/\/[^\s]+$/i.test(capa) && !/^\/catalog\/capa\/[0-9a-f]{64}\.(?:jpg|png|webp)$/.test(capa)) throw erro(400, `${n}: capa precisa ser https ou uma capa enviada.`);
  const grupo = texto(bruto.grupo, 80);
  if (grupo && !/^[a-z0-9][a-z0-9._-]*$/i.test(grupo)) throw erro(400, `${n}: grupo inválido.`);
  const tamanho = Number(bruto.tamanho) || 0;
  if (tamanho < 0 || !Number.isFinite(tamanho)) throw erro(400, `${n}: tamanho inválido.`);
  return corrigirPs4({
    id, nome, loja, tipo, fonte, link,
    arquivo: texto(bruto.arquivo, 300),
    console: texto(bruto.console, 60).toLowerCase(),
    codigo: texto(bruto.codigo, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
    versao: texto(bruto.versao, 16),
    formato: texto(bruto.formato, 12).toLowerCase().replace(/^\./, ''),
    tamanho: Math.round(tamanho),
    capa,
    // 2.9.7: cards juntados pelo dono. Itens com o mesmo grupo viram um card só, com o nome e a capa escolhidos.
    ...(grupo ? { grupo, grupoNome: texto(bruto.grupoNome, 200) || nome } : {}),
  });
}

export function normalizarCatalogo(itens) {
  if (!Array.isArray(itens)) throw erro(400, 'Mande a lista de itens.');
  const vistos = new Set();
  return itens.map((bruto, i) => {
    const item = normalizarItem(bruto, i);
    if (vistos.has(item.id)) throw erro(400, `item ${i + 1}: id repetido (${item.id}).`);
    vistos.add(item.id);
    return item;
  });
}

export function criarCatalogo({ pasta }) {
  const atualArq = path.join(pasta, 'atual.json');
  const antDir = path.join(pasta, 'anteriores');
  const capasDir = path.join(pasta, 'capas');
  let cache = null;            // {dados, corpo, gzip, etag}
  let fila = Promise.resolve();
  const emFila = fn => { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; };

  async function gravar(arquivo, dados) {
    await fsp.mkdir(path.dirname(arquivo), { recursive: true });
    const tmp = arquivo + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(dados));
    await fsp.rename(tmp, arquivo);
  }
  async function ler() {
    if (cache) return cache;
    let dados;
    try { dados = JSON.parse(await fsp.readFile(atualArq, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw erro(503, 'O catálogo não pôde ser lido agora. Nada foi apagado.'); dados = { versao: 0, atualizado: null, itens: [] }; }
    return cache || montar(dados);                            // publicaram enquanto o arquivo era lido: vale o novo
  }
  function montar(dados) {
    dados.itens = dados.itens.map(corrigirPs4);   // o que foi publicado antes desta regra
    // Público: sem o id da conta que publicou.
    const corpo = Buffer.from(JSON.stringify({ versao: dados.versao, atualizado: dados.atualizado, itens: dados.itens }));
    cache = { dados, corpo, gzip: zlib.gzipSync(corpo), etag: `"cat-${dados.versao}-3"` };
    return cache;
  }
  async function historico() {
    let nomes = [];
    try { nomes = await fsp.readdir(antDir); } catch {}
    const lista = [];
    for (const nome of nomes.filter(n => /^\d+\.json$/.test(n))) {
      try { const d = JSON.parse(await fsp.readFile(path.join(antDir, nome), 'utf8')); lista.push({ versao: d.versao, atualizado: d.atualizado, total: d.itens.length }); } catch {}
    }
    return lista.sort((a, b) => b.versao - a.versao);
  }
  // Troca o catálogo inteiro. base = versão que o painel do dono carregou (evita apagar o que outra janela publicou).
  function publicar({ base, itens, por }) {
    return emFila(async () => {
      const atual = (await ler()).dados;
      if (Number(base) !== atual.versao) throw Object.assign(erro(409, 'O catálogo mudou desde que você abriu o painel. Recarregue antes de publicar.'), { versao: atual.versao });
      const limpos = normalizarCatalogo(itens);
      if (atual.versao > 0) await gravar(path.join(antDir, atual.versao + '.json'), atual);
      const novo = { versao: atual.versao + 1, atualizado: new Date().toISOString(), por: String(por || ''), itens: limpos };
      await gravar(atualArq, novo);
      montar(novo);
      const velhas = (await historico()).slice(MANTER);
      for (const v of velhas) await fsp.rm(path.join(antDir, v.versao + '.json'), { force: true });
      return { versao: novo.versao, total: limpos.length };
    });
  }
  // Volta a uma versão anterior: ela vira a versão nova (a atual também fica no histórico).
  async function desfazer({ versao, por }) {
    let antiga;
    try { antiga = JSON.parse(await fsp.readFile(path.join(antDir, Math.floor(Number(versao)) + '.json'), 'utf8')); } catch { throw erro(404, 'Essa versão não está mais guardada.'); }
    const base = (await ler()).dados.versao;
    return publicar({ base, itens: antiga.itens, por });
  }
  async function salvarCapa(dados, ext) {
    ext = String(ext || '').toLowerCase().replace('jpeg', 'jpg');
    if (!CAPA_TIPOS[ext]) throw erro(400, 'Capa precisa ser jpg, png ou webp.');
    if (!dados.length || dados.length > CAPA_MAX) throw erro(413, 'Capa vazia ou maior que 3 MB.');
    if (!CAPA_TIPOS[ext].every((b, i) => dados[i] === b)) throw erro(400, 'O arquivo não é uma imagem ' + ext + '.');
    const sha = crypto.createHash('sha256').update(dados).digest('hex');
    const arquivo = path.join(capasDir, sha + '.' + ext);
    await fsp.mkdir(capasDir, { recursive: true });
    await fsp.writeFile(arquivo, dados);
    return { url: `/catalog/capa/${sha}.${ext}` };
  }
  async function lerCapa(nome) {
    const m = /^([0-9a-f]{64})\.(jpg|png|webp)$/.exec(String(nome || ''));
    if (!m) return null;
    try { return { dados: await fsp.readFile(path.join(capasDir, nome)), mime: MIME[m[2]] }; } catch { return null; }
  }
  return { ler, publicar, desfazer, historico, salvarCapa, lerCapa };
}

// PS4: o mesmo catálogo no formato que o app do PS4 já lê ({"DATA":{"<link>":{name,size,title_id,…}}}),
// uma lista por tipo (o PS4 decide a aba pela lista). PS4 2.5.0: Loja de compactados (.zip/.7z; o PS4 extrai e instala o PKG de dentro).
export const FEEDS_PS4 = {
  jogos: it => it.loja === 'pkg' && it.console !== 'ps2' && it.console !== 'ps1' && it.console !== 'psp' && (it.tipo === 'jogo' || it.tipo === 'demo'),
  dlc: it => it.loja === 'pkg' && it.tipo === 'dlc',
  atualizacoes: it => it.loja === 'pkg' && it.tipo === 'atualizacao',
  ps2: it => it.loja === 'pkg' && it.console === 'ps2' && (it.tipo === 'jogo' || it.tipo === 'demo'),
  ps1: it => it.loja === 'pkg' && it.console === 'ps1' && (it.tipo === 'jogo' || it.tipo === 'demo'),
  psp: it => it.loja === 'pkg' && it.console === 'psp' && (it.tipo === 'jogo' || it.tipo === 'demo'),
  homebrew: it => it.loja === 'pkg' && (it.tipo === 'homebrew' || it.tipo === 'app'),
  emuladores: it => it.loja === 'pkg' && it.tipo === 'emulador',
  temas: it => it.loja === 'pkg' && it.tipo === 'tema',
  roms: it => it.loja === 'roms',
  compactados: it => it.loja === 'compactados' && (/^(zip|7z)$/.test(it.formato) || /\.(zip|7z)$/i.test(it.arquivo || '')),   // .rar o PS4 não abre
};
// Todas as listas de uma vez + o que ficou de fora e por quê. Usado pelo catálogo geral e pelo da conta (conta-catalogo.js).
// Card juntado: "group" vai em todos os itens do grupo (PS4/Bartop novos juntam por ele); title_id continua sendo o de cada arquivo,
// e quem não tem código usa o do grupo (é como os aplicativos antigos juntam).
export function montarListas(itens, base = '') {
  const listas = Object.fromEntries(Object.keys(FEEDS_PS4).map(n => [n, {}])), motivos = {}, foraRoms = [], motivosRoms = {};
  const grupos = new Map();
  let semCapa = 0;
  for (const it of itens || []) if (it.grupo && it.codigo && !grupos.has(it.grupo)) grupos.set(it.grupo, it.codigo);
  for (const it of itens || []) {
    const nomeItem = (it.grupo && it.grupoNome) || it.nome;
    const fora = m => { (motivos[m] ||= []).push(nomeItem); if (it.loja === 'roms') (motivosRoms[m] ||= []).push(nomeItem); else foraRoms.push(nomeItem); };
    if (it.motivo) { fora(it.motivo); continue; }
    const nome = Object.keys(FEEDS_PS4).find(n => FEEDS_PS4[n](it));
    if (!nome) { fora('compactado'); continue; }
    if (Object.hasOwn(listas[nome], it.link)) { fora('repetido'); continue; }       // fica o primeiro da lista, sempre o mesmo
    if (nome !== 'roms') foraRoms.push(nomeItem);
    const capa = /^\/(?:catalog|conta)\/capa\//.test(it.capa || '') ? base + it.capa : (it.capa || '');
    const e = { name: nomeItem, size: it.tamanho || 0 };
    const codigo = it.codigo || (it.grupo && grupos.get(it.grupo)) || '';
    if (codigo) e.title_id = codigo;
    if (it.grupo) e.group = it.grupo;
    if (it.versao) e.version = it.versao;
    if (capa && !/\.webp(?:$|[?#])/i.test(capa)) { e.cover_url = capa; if (it.escolhida) e.cover_own = '1'; } else if (capa) semCapa++;   // o PS4 só abre PNG e JPEG
    if (nome === 'roms') { e.console = it.console || ''; if (it.arquivo) e.file = it.arquivo; }
    if (nome === 'compactados' && it.arquivo) e.file = it.arquivo;   // nome do .zip/.7z a gravar no PS4
    listas[nome][it.link] = e;
  }
  return { listas, motivos, motivosRoms, foraRoms, semCapa };
}
export function feedPs4(dados, nome, base = '') {
  return { versao: (dados && dados.versao) || 0, DATA: montarListas((dados && dados.itens) || [], base).listas[nome] || {} };
}

const lerEntrada = corpo => { let d; try { d = JSON.parse(corpo.toString('utf8') || '{}'); } catch {} if (!d || typeof d !== 'object') throw erro(400, 'Envio em formato inválido.'); return d; };
// Rotas: devolve true se tratou o pedido. auth/isAdmin/json/rawBody vêm do server.js.
export async function rotasCatalogo({ req, res, url, catalogo, auth, isAdmin, json, rawBody, cors, base = '' }) {
  // PS4: /catalog/ps4/estado.json ({"versao":N}) e /catalog/ps4/<lista>.json
  const ps4 = url.pathname.match(/^\/catalog\/ps4\/([a-z0-9]+)\.json$/);
  if (req.method === 'GET' && ps4) {
    const dados = (await catalogo.ler()).dados;
    if (ps4[1] === 'estado') { json(res, 200, { versao: dados.versao, listas: Object.keys(FEEDS_PS4) }); return true; }
    if (!FEEDS_PS4[ps4[1]]) { json(res, 404, { error: 'Lista não encontrada.' }); return true; }
    json(res, 200, feedPs4(dados, ps4[1], typeof base === 'function' ? base() : base)); return true;
  }
  if (req.method === 'GET' && url.pathname === '/catalog') {
    const c = await catalogo.ler();
    const head = { 'content-type': 'application/json; charset=utf-8', etag: c.etag, 'cache-control': 'no-cache', ...cors };
    if (req.headers['if-none-match'] === c.etag) { res.writeHead(304, head); res.end(); return true; }
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) { res.writeHead(200, { ...head, 'content-encoding': 'gzip' }); res.end(c.gzip); return true; }
    res.writeHead(200, head); res.end(c.corpo); return true;
  }
  const capa = url.pathname.match(/^\/catalog\/capa\/([^/]+)$/);
  if (req.method === 'GET' && capa) {
    const c = await catalogo.lerCapa(capa[1]);
    if (!c) { json(res, 404, { error: 'Capa não encontrada.' }); return true; }
    res.writeHead(200, { 'content-type': c.mime, 'cache-control': 'public, max-age=31536000, immutable', ...cors }); res.end(c.dados); return true;
  }
  if (!url.pathname.startsWith('/admin/catalog')) return false;
  const quem = auth(req);
  if (!quem) { json(res, 401, { error: 'Sessão inválida.' }); return true; }
  if (!isAdmin(quem.user)) { json(res, 403, { error: 'Só a conta dona do Lume altera o catálogo.' }); return true; }
  const por = quem.user.id;
  if (req.method === 'GET' && url.pathname === '/admin/catalog/historico') { json(res, 200, { versoes: await catalogo.historico() }); return true; }
  if (req.method === 'PUT' && url.pathname === '/admin/catalog') {
    // Sem limite prático de links: o desktop manda o catálogo em gzip (links comprimem muito).
    let corpo = await rawBody(req, 512 * 1024 * 1024);
    if (/\bgzip\b/i.test(String(req.headers['content-encoding'] || ''))) {
      try { corpo = zlib.gunzipSync(corpo, { maxOutputLength: 1024 * 1024 * 1024 }); }
      catch { json(res, 400, { error: 'Catálogo comprimido inválido.' }); return true; }
    }
    const entrada = lerEntrada(corpo);
    try { json(res, 200, await catalogo.publicar({ base: entrada.base, itens: entrada.itens, por })); }
    catch (e) { if (!e.status) throw e; json(res, e.status, { error: e.message, versao: e.versao }); }
    return true;
  }
  if (req.method === 'POST' && url.pathname === '/admin/catalog/desfazer') {
    const entrada = lerEntrada(await rawBody(req, 4096));
    json(res, 200, await catalogo.desfazer({ versao: entrada.versao, por })); return true;
  }
  if (req.method === 'PUT' && url.pathname === '/admin/catalog/capa') {
    json(res, 200, await catalogo.salvarCapa(await rawBody(req, 3 * 1024 * 1024 + 1), url.searchParams.get('tipo'))); return true;
  }
  json(res, 404, { error: 'Rota não encontrada.' }); return true;
}
