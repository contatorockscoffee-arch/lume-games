// Catálogo da conta: a lista particular de cada pessoa. Só a própria conta altera; leem ela e as contas que ela ligou (ligacoes.js).
// Nada daqui entra nas rotas públicas, nos registros do servidor nem nas mensagens de erro. Protocolo: docs/catalogo.md.
// Volume: <pasta>/contas/<resumo do id>/{atual.json.gz, anteriores/<versão>.json.gz, substituidas.json, aparelhos.json, capas/}
// Teste: cloud/test-conta-catalogo.mjs (dados inventados).
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { FEEDS_PS4, corrigirPs4, montarListas, tipoImagem } from './catalogo.js';

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const MB = 1024 * 1024;
export const LIMITES = { envioGzip: 64 * MB, documento: 160 * MB, registros: 400000, registro: 512 * 1024, capa: 3 * MB, capas: 5000, capasTotal: 400 * MB, substituidas: 500 };
const RECENTES = 5, DIAS = 7;             // cópias anteriores: as 5 últimas e a última de cada um dos 7 dias mais recentes
const FORMATO = 1;                        // sobe quando a conversão para PS4/Bartop muda: os aparelhos baixam de novo
const CHAVE = /^[cxsfkl]:[^\u0000-\u001f]{1,900}$/;
const CAPA = /^\/conta\/capa\/([0-9a-f]{64}\.(?:jpg|png))$/, CAPA_GERAL = /^\/catalog\/capa\/[0-9a-f]{64}\.(?:jpg|png|webp)$/;
const ORIGEM = 'lume-oficial::';
const erro = (status, message, extra) => Object.assign(new Error(message), { status }, extra);

export const MOTIVOS = {
  compactado: 'O PS4 só abre compactado .zip ou .7z',
  link: 'O endereço do arquivo não é magnet nem http',
  formato: 'O arquivo não é jogo (imagem, texto, vídeo…)',
  repetido: 'O mesmo arquivo já vai em outro item',
  filme: 'Filme só abre no computador',
  bartop: 'O Bartop recebe só as ROMs dos emuladores',
};

// ---------------------------------------------------------------- card do Desktop -> itens
const NAO_E_JOGO = /\.(?:jpe?g|png|gif|webp|bmp|txt|nfo|xml|html?|pdf|sqlite|torrent|mp[34]|mkv|avi|srt|ogg|flac|md5|sha1|sfv|json|csv|url|docx?)$/i;
const ext = nome => (/\.(?:(7z|zip|rar)\.\d{3}|part\d+\.(rar)|([a-z0-9]{1,5}))$/i.exec(String(nome || '')) || []).slice(1).find(Boolean)?.toLowerCase() || '';
const linkDoArquivo = (card, f) => f.url || (card.archiveId || /^[\w.-]+$/.test(card.id || '')
  ? 'https://archive.org/download/' + encodeURIComponent(card.archiveId || card.id) + '/' + String(f.name || '').split('/').map(encodeURIComponent).join('/') : '');
const linkServe = l => /^magnet:\?/i.test(l) ? /[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(l) : /^https?:\/\/[^\s]+$/i.test(l);

// _p = "loja|tipo|console": a classificação que o Desktop já fez (as regras moram lá).
function itensDoCard(card, capa) {
  const [loja = 'pkg', tipo = 'jogo', cons = ''] = String(card._p || '').split('|');
  const arquivos = Array.isArray(card.files) ? card.files : [];
  return arquivos.map(f => {
    const link = String(linkDoArquivo(card, f) || ''), nomeArq = String(f.name || ''), magnet = /^magnet:/i.test(link);
    const formato = magnet ? ext(nomeArq.replace(/\.torrent$/i, '')) : ext(nomeArq) || ext(link.split(/[?#]/)[0]);
    const it = { nome: String(card.title || ''), link, arquivo: magnet && /\.torrent$/i.test(nomeArq) ? '' : nomeArq, loja, tipo, console: cons, formato, codigo: String(card.serial || ''), versao: String(card.version || ''),
      tamanho: Number(f.size) || 0, capa: String(card.cover || ''), ...(capa ? { capa, escolhida: true } : {}) };
    if (loja === 'pkg' && /^(?:zip|7z|rar)$/.test(formato)) it.loja = 'compactados';
    if (arquivos.length > 1) { it.grupo = 'c' + crypto.createHash('sha1').update(String(card.id)).digest('hex').slice(0, 16); it.grupoNome = it.nome; }
    if (card.type === 'filmes') it.motivo = 'filme';
    else if (!linkServe(link)) it.motivo = 'link';
    else if (!magnet && NAO_E_JOGO.test(nomeArq)) it.motivo = 'formato';
    return corrigirPs4(it);
  });
}
// O que a conta mostra: catálogo geral + mudanças ainda não publicadas (l:) + cards próprios (c:) − removidos (x:), com as capas escolhidas (k:).
export function itensDaConta(doc, geral) {
  const v = k => doc.registros[k]?.v, oculto = id => Boolean(v('x:' + id)), capaDe = id => String(v('k:' + id)?.capa || '');
  const linhas = new Map((geral.itens || []).map(it => [it.id, it]));
  for (const [k, r] of Object.entries(doc.registros)) {
    if (k[0] !== 'l' || !r.v) continue;
    const id = k.slice(2);
    if (r.v.fora) linhas.delete(id); else linhas.set(id, corrigirPs4({ ...r.v, id }));
  }
  const saida = [];
  for (const it of linhas.values()) {
    const card = ORIGEM + (it.grupo ? 'g-' + it.grupo : it.id);
    if (oculto(card)) continue;
    const capa = capaDe(card);
    saida.push({ ...it, ...(capa ? { capa, escolhida: true } : {}), ...(linkServe(String(it.link || '')) ? {} : { motivo: 'link' }) });
  }
  for (const [k, r] of Object.entries(doc.registros)) if (k[0] === 'c' && r.v && !oculto(k.slice(2))) saida.push(...itensDoCard({ ...r.v, id: k.slice(2) }, capaDe(k.slice(2))));
  return saida;
}

// Nome público de uma lista: dois números iguais de listas diferentes nunca se confundem, e o id da conta não aparece.
const idLista = uid => crypto.createHash('sha256').update('lista:' + uid).digest('hex').slice(0, 16);
// O que a conta ligada recebe: cards, removidos, capas escolhidas e rascunho. Fontes e favoritos são só da principal.
const RECEBE = /^[cxkl]:/;

export function criarContaCatalogo({ pasta, catalogo }) {
  const raiz = path.join(pasta, 'contas');
  const dirDe = uid => path.join(raiz, crypto.createHash('sha256').update('conta:' + uid).digest('hex').slice(0, 40));
  const filas = new Map(), memoria = new Map();          // memoria: as últimas contas usadas
  const emFila = (uid, fn) => {
    const p = (filas.get(uid) || Promise.resolve()).then(fn, fn), limpo = p.catch(() => {});
    filas.set(uid, limpo); limpo.then(() => { if (filas.get(uid) === limpo) filas.delete(uid); });
    return p;
  };
  // Tudo ou nada: grava ao lado, relê, confere e só então troca.
  async function gravar(arquivo, dados) {
    await fsp.mkdir(path.dirname(arquivo), { recursive: true });
    const tmp = arquivo + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    try {
      const h = await fsp.open(tmp, 'w');
      try { await h.writeFile(dados); await h.sync(); } finally { await h.close(); }
      if (!(await fsp.readFile(tmp)).equals(Buffer.from(dados))) throw erro(500, 'O servidor não conseguiu guardar a lista.');
      await fsp.rename(tmp, arquivo);
    } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
  }
  const lerJson = async (arquivo, vazio) => { try { return JSON.parse(await fsp.readFile(arquivo, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return vazio; throw erro(500, 'Dado guardado ilegível.'); } };
  const lerGz = async arquivo => JSON.parse((await gunzip(await fsp.readFile(arquivo), { maxOutputLength: 2 * LIMITES.documento })).toString('utf8'));
  async function ler(uid) {
    const ja = memoria.get(uid);
    if (ja) { memoria.delete(uid); memoria.set(uid, ja); return ja; }
    let doc;
    try { doc = await lerGz(path.join(dirDe(uid), 'atual.json.gz')); }
    catch (e) { if (e.code !== 'ENOENT') throw erro(503, 'A lista da conta não pôde ser lida agora. Nada foi apagado.'); doc = { versao: 0, atualizado: null, registros: {} }; }
    if (memoria.has(uid)) return memoria.get(uid);            // gravaram enquanto o arquivo era lido: vale o novo
    const c = { doc, gz: null, listas: null };
    memoria.set(uid, c); while (memoria.size > 6) memoria.delete(memoria.keys().next().value);
    return c;
  }
  async function copias(uid) {
    const dir = path.join(dirDe(uid), 'anteriores');
    let nomes = []; try { nomes = await fsp.readdir(dir); } catch {}
    return nomes.map(n => /^(\d+)-(\d+)-(\d+)\.json\.gz$/.exec(n)).filter(Boolean)
      .map(m => ({ versao: Number(m[1]), em: Number(m[2]), total: Number(m[3]), arquivo: path.join(dir, m[0]) })).sort((a, b) => b.versao - a.versao);
  }
  const totalCards = doc => Object.entries(doc.registros).reduce((n, [k, r]) => n + (k[0] === 'c' && r.v ? 1 : 0), 0);
  async function trocar(uid, atual, novo) {
    const corpo = Buffer.from(JSON.stringify(novo));
    if (corpo.length > LIMITES.documento) throw erro(413, 'A lista da conta passou do tamanho máximo.');
    const dir = dirDe(uid), arq = path.join(dir, 'atual.json.gz');
    if (atual.versao > 0) {
      const velha = path.join(dir, 'anteriores', `${atual.versao}-${Date.parse(atual.atualizado) || 0}-${totalCards(atual)}.json.gz`);
      await fsp.mkdir(path.dirname(velha), { recursive: true });
      await fsp.copyFile(arq, velha);
    }
    await gravar(arq, await gzip(corpo, { level: 6 }));
    memoria.set(uid, { doc: novo, gz: null, listas: null });
    const vistas = await copias(uid), dias = new Map();
    for (const c of vistas) { const d = new Date(c.em).toISOString().slice(0, 10); if (!dias.has(d)) dias.set(d, c.versao); }
    const ficam = new Set([...vistas.slice(0, RECENTES).map(c => c.versao), ...[...dias.values()].slice(0, DIAS)]);
    for (const c of vistas) if (!ficam.has(c.versao)) await fsp.rm(c.arquivo, { force: true });
  }
  function conferir(mudancas, agora) {
    if (!mudancas || typeof mudancas !== 'object' || Array.isArray(mudancas)) throw erro(400, 'Mande as mudanças da lista.');
    const limpas = [];
    for (const [k, r] of Object.entries(mudancas)) {
      if (!CHAVE.test(k) || !r || typeof r !== 'object' || (r.v !== null && (typeof r.v !== 'object' || Array.isArray(r.v)))) throw erro(400, 'Uma das mudanças está em formato inválido.');
      if (r.v && JSON.stringify(r.v).length > LIMITES.registro) throw erro(413, 'Um dos itens é grande demais.');
      if (k[0] === 'k' && r.v && !CAPA.test(r.v.capa || '') && !CAPA_GERAL.test(r.v.capa || '') && !/^https:\/\/[^\s]{1,2000}$/i.test(r.v.capa || '')) throw erro(400, 'Uma das capas está em formato inválido.');
      const t = Math.min(Math.max(0, Math.floor(Number(r.t) || 0)), agora);       // relógio adiantado não vence para sempre
      limpas.push([k, { t, v: r.v, ...(r.m ? { m: String(r.m).slice(0, 12) } : {}) }]);
    }
    return limpas;
  }
  // base = versão que o aparelho tinha ao juntar. Diferente da atual: 409, ele busca o que mudou, junta e manda de novo.
  const alterar = (uid, { base, mudancas, substituidas }, quem) => emFila(uid, async () => {
    const atual = (await ler(uid)).doc, agora = Date.now();
    if (Number(base) !== atual.versao) throw erro(409, 'A lista mudou em outro aparelho.', { versao: atual.versao });
    const limpas = conferir(mudancas, agora);
    if (Array.isArray(substituidas) && substituidas.length) await guardarSubstituidas(uid, substituidas, quem, agora);
    if (!limpas.length) return { versao: atual.versao, agora };
    const registros = { ...atual.registros }, n = atual.versao + 1;
    for (const [k, r] of limpas) registros[k] = { n, ...r };
    if (Object.keys(registros).length > LIMITES.registros) throw erro(413, 'A lista da conta passou do número máximo de itens.');
    await trocar(uid, atual, { versao: n, atualizado: new Date(agora).toISOString(), registros });
    return { versao: n, agora };
  });
  async function guardarSubstituidas(uid, lista, quem, agora) {
    const arq = path.join(dirDe(uid), 'substituidas.json'), antes = await lerJson(arq, []);
    const novas = lista.slice(0, LIMITES.substituidas).filter(s => s && CHAVE.test(s.k || '') && JSON.stringify(s.v ?? null).length <= LIMITES.registro)
      .map(s => ({ id: crypto.randomUUID(), k: s.k, v: s.v ?? null, t: Number(s.t) || 0, em: agora, de: quem }));
    let todas = [...novas, ...antes].slice(0, LIMITES.substituidas);
    while (todas.length > 1 && JSON.stringify(todas).length > 16 * MB) todas = todas.slice(0, Math.ceil(todas.length / 2));
    await gravar(arq, JSON.stringify(todas));
  }
  // Volta a uma cópia: vira versão nova (a atual também fica guardada).
  const voltar = (uid, versao) => emFila(uid, async () => {
    const c = (await copias(uid)).find(x => x.versao === Number(versao));
    if (!c) throw erro(404, 'Essa cópia não está mais guardada.');
    const atual = (await ler(uid)).doc, antiga = await lerGz(c.arquivo), n = atual.versao + 1, agora = Date.now(), registros = {};
    for (const k of new Set([...Object.keys(atual.registros), ...Object.keys(antiga.registros)])) {
      const a = atual.registros[k], b = antiga.registros[k];
      registros[k] = a && JSON.stringify(a.v) === JSON.stringify(b?.v ?? null) ? a : { n, t: agora, v: b?.v ?? null, ...(b?.v ? {} : { m: 'copia' }) };
    }
    await trocar(uid, atual, { versao: n, atualizado: new Date(agora).toISOString(), registros });
    return { versao: n };
  });

  // ---------------------------------------------------------------- PS4 e Bartop
  // marca: muda quando muda a conta, o catálogo geral ou a conversão. O aparelho guarda a marca e só baixa quando ela é outra.
  async function listas(uid, base) {
    const c = await ler(uid), geral = (await catalogo.ler()).dados, marca = `${c.doc.versao}-${geral.versao}-${FORMATO}-${idLista(uid)}`;
    if (c.listas?.marca === marca && c.listas.base === base) return c.listas;
    const propria = Object.entries(c.doc.registros).some(([, r]) => r.v);
    const m = montarListas(itensDaConta(c.doc, geral), base);
    const total = Object.values(m.listas).reduce((n, l) => n + Object.keys(l).length, 0);
    // conta vazia e nada publicado: versão 0, e o aparelho continua com as listas de antes
    const versao = geral.versao > 0 || total > 0 ? Math.max(1, c.doc.versao + geral.versao) : 0;
    c.listas = { marca, base, versao, propria, total, porLista: Object.fromEntries(Object.entries(m.listas).map(([k, l]) => [k, Object.keys(l).length])), motivos: m.motivos, motivosRoms: m.motivosRoms, semCapa: m.semCapa, foraRoms: m.foraRoms, dados: m.listas, gz: {} };
    return c.listas;
  }
  const resumir = motivos => Object.entries(motivos).filter(([, nomes]) => nomes.length).map(([codigo, nomes]) => ({ codigo, texto: MOTIVOS[codigo] || codigo, total: nomes.length, exemplos: nomes.slice(0, 200) }));

  // ---------------------------------------------------------------- aparelhos
  const arqAparelhos = uid => path.join(dirDe(uid), 'aparelhos.json');
  const recebido = (uid, id, r) => emFila(uid, async () => {
    const todos = await lerJson(arqAparelhos(uid), {});
    const num = v => Math.max(0, Math.min(1e9, Math.floor(Number(v) || 0)));
    todos[id] = { tipo: ['pc', 'ps4', 'bartop'].includes(r.tipo) ? r.tipo : 'pc', nome: String(r.nome || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 40), marca: String(r.marca || '').slice(0, 60), versao: num(r.versao), lista: String(r.lista || '').slice(0, 16), itens: num(r.itens), em: new Date().toISOString(),
      pulados: (Array.isArray(r.pulados) ? r.pulados : []).slice(0, 30).map(p => ({ motivo: String(p?.motivo || '').slice(0, 60), total: num(p?.total) })).filter(p => p.motivo && p.total) };
    const ordem = Object.entries(todos).sort((a, b) => String(b[1].em).localeCompare(String(a[1].em))).slice(0, 40);
    await gravar(arqAparelhos(uid), JSON.stringify(Object.fromEntries(ordem)));
    return { ok: true };
  });
  // dono: a conta da lista que estes aparelhos recebem (a própria, ou a principal)
  async function aparelhos(user, dono, base) {
    const todos = await lerJson(arqAparelhos(user.id), {}), atual = await listas(dono, base), doc = (await ler(dono)).doc, saida = [];
    const ligados = new Map((user.devices || []).map(d => [d.id, d]));
    for (const [id, d] of ligados) {
      const r = todos[id];
      saida.push({ id, nome: d.name, tipo: r?.tipo || 'ps4', visto: d.lastSeen || d.createdAt, recebeu: r ? { versao: r.versao, em: r.em, itens: r.itens, pulados: r.pulados } : null, emDia: r?.marca === atual.marca });
    }
    for (const [id, r] of Object.entries(todos)) if (id.startsWith('pc:')) saida.push({ id, nome: r.nome || 'Computador', tipo: 'pc', visto: r.em, recebeu: { versao: r.versao, em: r.em, itens: r.itens, pulados: [] }, emDia: r.versao === doc.versao && r.lista === idLista(dono) });
    return { versao: doc.versao, aparelhos: saida };
  }

  // ---------------------------------------------------------------- capas escolhidas
  const salvarCapa = (uid, dados) => emFila(uid, async () => {
    const tipo = tipoImagem(dados);
    if (tipo !== 'jpg' && tipo !== 'png') throw erro(400, 'A capa precisa ser JPG ou PNG.');
    const dir = path.join(dirDe(uid), 'capas'), nome = crypto.createHash('sha256').update(dados).digest('hex') + '.' + tipo;
    await fsp.mkdir(dir, { recursive: true });
    const ja = (await fsp.readdir(dir)).filter(n => /^[0-9a-f]{64}\./.test(n));
    if (!ja.includes(nome)) {
      let soma = dados.length; for (const n of ja) soma += (await fsp.stat(path.join(dir, n))).size;
      if (ja.length >= LIMITES.capas || soma > LIMITES.capasTotal) throw erro(413, 'A conta já tem capas demais guardadas.');
      await gravar(path.join(dir, nome), dados);
    }
    return { capa: '/conta/capa/' + nome };
  });
  async function lerCapa(uid, nome) { try { return await fsp.readFile(path.join(dirDe(uid), 'capas', nome)); } catch { return null; } }

  return { ler, alterar, voltar, copias, listas, resumir, recebido, aparelhos, salvarCapa, lerCapa, substituidas: uid => lerJson(path.join(dirDe(uid), 'substituidas.json'), []) };
}

// Envio da lista: cada conta manda até 8 ao mesmo tempo e 120 em 10 minutos (o Desktop manda 1 por vez e, no 429, tenta de novo sozinho).
// Abrir um envio grande ocupa muita memória: um de cada vez no servidor inteiro; os outros esperam.
const ENVIOS = { juntos: 8, em10min: 120 }, enviando = new Map();
let vez = Promise.resolve();
const umPorVez = fn => { const p = vez.then(fn, fn); vez = p.catch(() => {}); return p; };

// Rotas /conta/…: devolve true se tratou o pedido. Sempre exige a sessão da própria conta.
export async function rotasConta({ req, res, url, conta, ligacoes, usuario, limite, porConta, auth, json, rawBody, cors, base }) {
  if (!/^\/conta(?:\/|$)/.test(url.pathname)) return false;
  const quem = auth(req);
  if (!quem) { json(res, 401, { error: 'Sessão inválida.' }); return true; }
  const uid = quem.user.id, rota = req.method + ' ' + url.pathname;
  const privado = { ...cors, 'cache-control': 'private, no-cache', vary: 'authorization, accept-encoding' };
  const enviar = async (etag, fazer, guardado) => {
    const head = { 'content-type': 'application/json; charset=utf-8', etag, ...privado };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return true; }
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      const gz = guardado?.ler() || await gzip(Buffer.from(JSON.stringify(fazer()))); guardado?.por(gz);
      res.writeHead(200, { ...head, 'content-encoding': 'gzip', 'content-length': gz.length }); res.end(gz); return true;
    }
    const corpo = Buffer.from(JSON.stringify(fazer())); res.writeHead(200, { ...head, 'content-length': corpo.length }); res.end(corpo); return true;
  };
  const entrada = async max => {
    const recebido = await rawBody(req, max);
    return max > MB ? umPorVez(() => abrir(recebido)) : abrir(recebido);
  };
  const abrir = async corpo => {
    if (/\bgzip\b/i.test(String(req.headers['content-encoding'] || ''))) {
      try { corpo = await gunzip(corpo, { maxOutputLength: LIMITES.documento }); }
      catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? erro(413, 'A lista é grande demais.') : erro(400, 'Envio comprimido inválido.'); }
    }
    let d; try { d = JSON.parse(corpo.toString('utf8') || '{}'); } catch { throw erro(400, 'Envio em formato inválido.'); }   // sem repetir o conteúdo no erro
    if (!d || typeof d !== 'object') throw erro(400, 'Envio em formato inválido.');
    return d;
  };
  try {
    // dono = de quem é a lista que esta conta recebe. Só leitura: quem muda a lista é sempre a sessão da própria principal.
    const principal = usuario(await ligacoes.principalDe(uid)), dono = principal?.id || uid;
    if (principal && (rota === 'POST /conta/catalogo' || rota === 'PUT /conta/capa' || /^\/conta\/catalogo\/(?:copias|voltar|substituidas)$/.test(url.pathname)))
      throw erro(403, 'Esta conta só recebe a lista. Quem muda é a conta ' + principal.email + '.');
    if (url.pathname.startsWith('/conta/contas')) {
      if (quem.dev) throw erro(403, 'Ligue as contas pelo Lume do computador.');
      if (rota === 'GET /conta/contas') {
        const recebem = principal ? [] : await ligacoes.seguidores(uid);
        json(res, 200, { lista: idLista(dono), principal: principal ? { conta: principal.email } : null, recebem: recebem.map(s => ({ id: s.id, conta: usuario(s.conta)?.email || '', em: s.em })).filter(s => s.conta) }); return true;
      }
      if (req.method === 'POST' && limite('ligar-contas')) throw erro(429, 'Muitas tentativas. Espere alguns minutos.');
      if (rota === 'POST /conta/contas/codigo') { json(res, 200, await ligacoes.criarCodigo(uid)); return true; }
      if (rota === 'POST /conta/contas/ligar') { json(res, 200, await ligacoes.usarCodigo(uid, (await entrada(4096)).codigo)); return true; }
      if (rota === 'POST /conta/contas/desligar') { json(res, 200, await ligacoes.desligar(uid, String((await entrada(4096)).id || ''))); return true; }
    }
    if (rota === 'GET /conta/catalogo') {
      const c = await conta.ler(dono), passa = principal ? ([k]) => RECEBE.test(k) : () => true, desde = Math.floor(Number(url.searchParams.get('desde')) || 0);
      // "desde" maior que a versão atual = o servidor voltou a uma cópia do disco: manda tudo
      const tudo = desde <= 0 || desde > c.doc.versao;
      return await enviar(`"cc-${idLista(dono)}-${c.doc.versao}-${tudo ? 0 : desde}"`, () => ({ versao: c.doc.versao, lista: idLista(dono), atualizado: c.doc.atualizado, agora: Date.now(), completo: tudo,
        registros: Object.fromEntries(Object.entries(c.doc.registros).filter(x => passa(x) && (tudo || x[1].n > desde))) }));
    }
    if (rota === 'POST /conta/catalogo') {
      const n = enviando.get(uid) || 0;
      if (n >= ENVIOS.juntos || porConta('conta-catalogo', uid, ENVIOS.em10min)) throw erro(429, 'Muitos envios seguidos. Espere um pouco.');
      enviando.set(uid, n + 1);
      try {
        const envio = await entrada(LIMITES.envioGzip);
        if (!auth(req)) throw erro(401, 'Sessão inválida.');  // saiu da conta enquanto o envio chegava
        json(res, 200, await conta.alterar(uid, envio, quem.dev || String(req.headers['x-lume-aparelho'] || '').slice(0, 80)));
      } finally { const m = enviando.get(uid) - 1; if (m > 0) enviando.set(uid, m); else enviando.delete(uid); }
      return true;
    }
    if (rota === 'GET /conta/catalogo/copias') { json(res, 200, { copias: (await conta.copias(uid)).map(({ versao, em, total }) => ({ versao, em: new Date(em).toISOString(), total })) }); return true; }
    if (rota === 'POST /conta/catalogo/voltar') { json(res, 200, await conta.voltar(uid, (await entrada(4096)).versao)); return true; }
    if (rota === 'GET /conta/catalogo/substituidas') { json(res, 200, { substituidas: await conta.substituidas(uid) }); return true; }
    if (rota === 'GET /conta/catalogo/aparelhos') { 
      const r = await conta.aparelhos(quem.user, dono, base()), contas = [];
      // da conta ligada a principal vê só isto: nome, tipo, quando foi visto e se recebeu
      if (!principal) for (const s of await ligacoes.seguidores(uid)) {
        const u = usuario(s.conta); if (!u) continue;
        contas.push({ conta: u.email, aparelhos: (await conta.aparelhos(u, uid, base())).aparelhos.map(({ id: _, ...a }) => a) });
      }
      json(res, 200, { ...r, contas }); return true;
    }
    if (rota === 'POST /conta/catalogo/recebido') {
      const d = await entrada(32768), pc = String(d.aparelho || '');
      if (!quem.dev && !/^[a-z0-9-]{8,60}$/i.test(pc)) throw erro(400, 'Aparelho não identificado.');
      json(res, 200, await conta.recebido(uid, quem.dev || 'pc:' + pc, { ...d, tipo: quem.dev ? (d.tipo === 'bartop' ? 'bartop' : 'ps4') : 'pc' })); return true;
    }
    if (rota === 'GET /conta/catalogo/resumo') {
      const l = await conta.listas(dono, base()), roms = l.porLista.roms || 0;
      json(res, 200, { marca: l.marca, versao: l.versao, semCapa: l.semCapa, ps4: { enviados: l.total, motivos: conta.resumir(l.motivos) },
        bartop: { enviados: roms, motivos: conta.resumir({ ...l.motivosRoms, bartop: l.foraRoms }) } }); return true;
    }
    const lista = req.method === 'GET' && url.pathname.match(/^\/conta\/ps4\/([a-z0-9]+)\.json$/);
    if (lista) {
      const l = await conta.listas(dono, base());
      // "conta" é sempre a do aparelho; "de" é a principal, quando a lista vem de uma conta ligada
      const cab = { versao: l.versao, marca: l.marca, conta: uid, ...(principal ? { de: principal.email } : {}) };
      if (lista[1] === 'estado') return await enviar(`"ce-${l.marca}"`, () => ({ ...cab, propria: l.propria, listas: Object.keys(FEEDS_PS4), itens: l.porLista }));
      if (!FEEDS_PS4[lista[1]]) { json(res, 404, { error: 'Lista não encontrada.' }); return true; }
      return await enviar(`"cl-${lista[1]}-${l.marca}"`, () => ({ ...cab, itens: l.porLista[lista[1]], DATA: l.dados[lista[1]], fim: l.marca }), { ler: () => l.gz[lista[1]], por: gz => { l.gz[lista[1]] = gz; } });
    }
    if (rota === 'PUT /conta/capa') { json(res, 200, await conta.salvarCapa(uid, await rawBody(req, LIMITES.capa))); return true; }
    const capa = req.method === 'GET' && url.pathname.match(CAPA);
    if (capa) {
      const dados = await conta.lerCapa(dono, capa[1]);
      if (!dados) { json(res, 404, { error: 'Capa não encontrada.' }); return true; }
      res.writeHead(200, { ...cors, 'content-type': capa[1].endsWith('png') ? 'image/png' : 'image/jpeg', 'content-length': dados.length, 'cache-control': 'private, max-age=31536000, immutable', vary: 'authorization' }); res.end(dados); return true;
    }
    json(res, 404, { error: 'Rota não encontrada.' }); return true;
  } catch (e) {
    if (!e.status) console.error('[conta-catalogo]', e.code || e.name || 'erro');      // nunca o conteúdo
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'O servidor não conseguiu responder agora.', ...(e.versao !== undefined ? { versao: e.versao } : {}) });
    else res.destroy();
    return true;
  }
}
