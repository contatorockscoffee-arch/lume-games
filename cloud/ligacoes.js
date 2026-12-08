// "Minhas contas": uma pessoa com várias contas Lume recebe em todas elas a lista da conta principal.
// A ligação é da conta, não do aparelho, e precisa dos dois lados: a principal cria um código (10 minutos, um uso) e a outra, com a
// própria sessão, digita. Nunca por e-mail, nome ou id. Quem recebe só lê; sem corrente: principal não segue ninguém e quem segue não
// é principal. Aqui só fica quem segue quem, e do código só o resumo. Protocolo: docs/catalogo.md. Teste: cloud/test-ligacoes.mjs.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MINUTO = 60e3;
const erro = (status, message) => Object.assign(new Error(message), { status });
export const limparCodigo = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function criarLigacoes({ pasta, segredo, validade = 10 * MINUTO, maximo = 20 }) {
  const arquivo = path.join(pasta, 'ligacoes.json'), usos = new Map();
  let dados = null, fila = Promise.resolve();
  const resumo = c => crypto.createHmac('sha256', segredo).update('ligacao:' + c).digest('hex');
  async function ler() {
    if (dados) return dados;
    let d; try { d = JSON.parse(await fsp.readFile(arquivo, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw erro(503, 'As contas ligadas não puderam ser lidas agora. Nada foi apagado.'); d = {}; }
    return dados ||= { ligacoes: d.ligacoes || {}, codigos: d.codigos || {} };       // ligacoes: conta que recebe -> {id, principal, em}
  }
  // uma mudança por vez; a memória só muda depois de o arquivo novo estar no lugar
  const mudar = fn => {
    const p = fila.then(async () => {
      const novo = structuredClone(await ler()), r = fn(novo), tmp = arquivo + '.tmp';
      await fsp.mkdir(pasta, { recursive: true });
      const h = await fsp.open(tmp, 'w'); try { await h.writeFile(JSON.stringify(novo)); await h.sync(); } finally { await h.close(); }
      await fsp.rename(tmp, arquivo); dados = novo;
      return r;
    });
    fila = p.catch(() => {}); return p;
  };
  function gastar(chave, max, ms) {
    const agora = Date.now(); let u = usos.get(chave);
    if (!u || u.fim < agora) usos.set(chave, u = { n: 0, fim: agora + ms });
    if (usos.size > 20000) for (const [k, v] of usos) if (v.fim < agora) usos.delete(k);
    if (++u.n > max) throw erro(429, 'Muitas tentativas. Espere alguns minutos.');
  }
  const recebem = (d, uid) => Object.entries(d.ligacoes).filter(([, l]) => l.principal === uid);

  const principalDe = async uid => (await ler()).ligacoes[uid]?.principal || '';
  const seguidores = async uid => recebem(await ler(), uid).map(([conta, l]) => ({ conta, id: l.id, em: l.em }));
  async function criarCodigo(uid) {
    gastar('criar:' + uid, 10, 60 * MINUTO);
    const codigo = Array.from({ length: 8 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join(''), vence = Date.now() + validade;
    await mudar(d => {
      if (d.ligacoes[uid]) throw erro(409, 'Esta conta recebe a lista de outra. Crie o código na conta principal.');
      if (recebem(d, uid).length >= maximo) throw erro(409, 'Já há contas demais ligadas a esta.');
      for (const [k, c] of Object.entries(d.codigos)) if (c.principal === uid || c.vence < Date.now()) delete d.codigos[k];       // vale só o último
      d.codigos[resumo(codigo)] = { principal: uid, vence };
    });
    return { codigo: codigo.slice(0, 4) + '-' + codigo.slice(4), vence: new Date(vence).toISOString() };
  }
  async function usarCodigo(uid, codigo) {
    gastar('usar:' + uid, 6, 15 * MINUTO);
    const k = resumo(limparCodigo(codigo));
    return mudar(d => {
      const c = d.codigos[k];
      if (!c || c.vence < Date.now()) throw erro(404, 'Código errado, vencido ou já usado. Crie outro na conta principal.');
      if (c.principal === uid) throw erro(409, 'Este código é desta mesma conta. Digite-o na outra conta.');
      if (d.ligacoes[uid]) throw erro(409, 'Esta conta já recebe a lista de outra. Desligue antes de ligar de novo.');
      if (recebem(d, uid).length) throw erro(409, 'Outras contas recebem a lista desta. Desligue-as antes.');
      if (d.ligacoes[c.principal]) throw erro(409, 'A conta do código recebe a lista de outra. Crie o código na conta principal.');
      if (recebem(d, c.principal).length >= maximo) throw erro(409, 'Já há contas demais ligadas a essa conta.');
      delete d.codigos[k];
      for (const [x, y] of Object.entries(d.codigos)) if (y.principal === uid) delete d.codigos[x];
      d.ligacoes[uid] = { id: crypto.randomUUID(), principal: c.principal, em: new Date().toISOString() };
      return { ok: true };
    });
  }
  // sem id: a conta que recebe se desliga; com id: a principal desliga uma das dela
  const desligar = (uid, id) => mudar(d => {
    const conta = id ? recebem(d, uid).find(([, l]) => l.id === id)?.[0] : d.ligacoes[uid] && uid;
    if (!conta) throw erro(404, 'Essa conta não está ligada.');
    delete d.ligacoes[conta]; return { ok: true };
  });
  return { principalDe, seguidores, criarCodigo, usarCodigo, desligar };
}
