// Listas da TV na conta Lume (Desktop 3.2.1 / Bartop): cadastrada no PC ou na página /tv, aparece em todo aparelho da conta.
// Guarda só o nome e o endereço que a pessoa colocou, dentro do registro dela (db.users[].tvListas). O servidor nunca baixa
// a lista nem os canais (cada aparelho baixa direto), e o endereço não entra em registro do servidor nem em mensagem de erro.
//   GET  /tv                    página para entrar na conta e cuidar das listas pelo navegador
//   GET  /tv/listas             {listas:[{id,nome,url,criada}]}         (Bearer da conta ou do aparelho)
//   POST /tv/listas             {nome,url} -> {lista}                    (mesmo endereço não duplica)
//   POST /tv/listas/remover     {id} -> {ok}
// Teste: cloud/test-tv-listas.mjs (dados inventados).
import crypto from 'node:crypto';

export const LIMITES_TV = { listas: 20, url: 4096, nome: 60 };
const ehHttp = u => /^https?:\/\/[^\s]+$/i.test(u);
const publica = l => ({ id: l.id, nome: l.nome, url: l.url, criada: l.criada });

export async function rotasTv({ req, res, url, auth, atual, writeDb, json, text, body, limite }) {
  if (req.method === 'GET' && (url.pathname === '/tv' || url.pathname === '/tv/')) { text(res, 200, paginaTv(), 'text/html; charset=utf-8'); return true; }
  if (url.pathname !== '/tv/listas' && url.pathname !== '/tv/listas/remover') return false;
  const sessao = auth(req);
  if (!sessao) { json(res, 401, { error: 'Sessão inválida.' }); return true; }
  if (req.method === 'GET' && url.pathname === '/tv/listas') { json(res, 200, { listas: (Array.isArray(sessao.user.tvListas) ? sessao.user.tvListas : []).map(publica) }); return true; }
  if (req.method !== 'POST') { json(res, 405, { error: 'Use POST.' }); return true; }
  if (limite('tv')) { json(res, 429, { error: 'Muitas tentativas. Espere alguns minutos.' }); return true; }
  let input;
  try { input = await body(req); } catch (e) { json(res, e.status || 400, { error: 'Pedido inválido.' }); return true; }
  const { db, user } = atual();                              // o banco de agora: pode ter mudado enquanto o corpo chegava
  const listas = Array.isArray(user.tvListas) ? user.tvListas : (user.tvListas = []);
  if (url.pathname === '/tv/listas/remover') {
    const antes = listas.length;
    user.tvListas = listas.filter(l => l.id !== String(input.id || ''));
    if (user.tvListas.length !== antes) writeDb(db);
    json(res, 200, { ok: true }); return true;
  }
  const endereco = String(input.url || '').trim();
  if (!ehHttp(endereco)) { json(res, 400, { error: 'O endereço da lista precisa começar com http:// ou https://' }); return true; }
  if (endereco.length > LIMITES_TV.url) { json(res, 400, { error: 'O endereço da lista é grande demais.' }); return true; }
  const igual = listas.find(l => l.url === endereco);
  if (igual) { json(res, 200, { lista: publica(igual), jaExistia: true }); return true; }
  if (listas.length >= LIMITES_TV.listas) { json(res, 400, { error: 'Sua conta já tem ' + LIMITES_TV.listas + ' listas. Remova uma antes de colocar outra.' }); return true; }
  const nome = String(input.nome || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, LIMITES_TV.nome) || 'Minha lista ' + (listas.length + 1);
  const lista = { id: crypto.randomBytes(6).toString('hex'), nome, url: endereco, criada: new Date().toISOString() };
  listas.push(lista); writeDb(db);
  json(res, 200, { lista: publica(lista) }); return true;
}

// Página /tv: mesmo visual da página de vincular (docs/visual/README.md). O token fica só nesta aba (sessionStorage).
export function paginaTv() {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>Listas da TV — Lume</title>
<meta name="robots" content="noindex">
<style>
:root{color-scheme:dark light;--carvao:#0f0d0b;--chapa:#1b1815;--chapa2:#2a2520;--linha:#3a332c;--texto:#f6f0e8;--apoio:#b5aa9d;--brasa:#ff7a1f;--luz:#ffc48a;--sobre-brasa:#1c0d02;--ok:#86cf93;--erro:#ff7466;--brilho:rgba(255,122,31,.14);--fonte:Hind,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif}
@media(prefers-color-scheme:light){:root{--carvao:#f3f1ee;--chapa:#ffffff;--chapa2:#e6e1da;--linha:#d8d2ca;--texto:#1b1714;--apoio:#655b51;--luz:#d95300;--ok:#207a37;--erro:#c22d20;--brilho:rgba(255,122,31,.16)}}
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{min-height:100vh;display:grid;place-items:center;padding:20px 16px;background:var(--carvao) radial-gradient(70% 50% at 50% 0,var(--brilho),transparent) no-repeat;color:var(--texto);font:400 16px/1.5 var(--fonte)}
main{width:100%;max-width:560px;background:var(--chapa);border:1px solid var(--linha);border-radius:24px;padding:28px 24px 24px}
.marca{display:flex;align-items:center;gap:12px;font-weight:500;font-size:28px;line-height:1;margin-bottom:24px}
.marca svg{width:34px;height:38px}.mL{fill:none;stroke:var(--brasa);stroke-width:22;stroke-linecap:round}.mP{fill:var(--luz)}
h1{font-weight:300;font-size:32px;line-height:1.15;margin-bottom:10px}h2{font-weight:500;font-size:20px;margin:26px 0 4px}
p{color:var(--apoio)}form{display:grid;gap:6px;margin-top:18px}label{font-weight:500;margin-top:10px}
input{width:100%;height:52px;padding:0 16px;border-radius:16px;border:1.5px solid var(--apoio);background:var(--carvao);color:var(--texto);font:400 16px/1.2 var(--fonte)}
input:focus-visible,.botao:focus-visible{outline:3px solid var(--luz);outline-offset:3px}
.botao{display:flex;align-items:center;justify-content:center;width:100%;height:54px;margin-top:16px;border:0;border-radius:28px;background:var(--brasa);color:var(--sobre-brasa);font:500 17px/1 var(--fonte);cursor:pointer}
.botao:disabled{opacity:.6;cursor:progress}.botao.sec{background:var(--chapa2);color:var(--texto);width:auto;height:44px;margin:0;padding:0 18px;font-size:15px}
.msg{margin-top:14px;padding:12px 16px;border-radius:16px;border:1px solid var(--linha);overflow-wrap:anywhere}.msg:empty{display:none}
.msg.ok{color:var(--ok);border-color:var(--ok)}.msg.err{color:var(--erro);border-color:var(--erro)}
ul{list-style:none;padding:0;margin-top:12px;display:grid;gap:8px}
li{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--chapa2)}
li div{flex:1;min-width:0}li b{display:block;font-weight:500}li small{display:block;color:var(--apoio);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vazio{margin-top:12px}.topo{display:flex;justify-content:space-between;align-items:center;gap:12px}
</style></head><body><main>
<div class="marca"><svg viewBox="16 6 75 83" aria-hidden="true"><path class="mL" d="M49 78H48A21 21 0 0 1 27 57V17"/><circle class="mP" cx="80" cy="78" r="11"/></svg>Lume</div>
<h1>Listas da TV</h1>
<p>Coloque o endereço da sua lista de canais (M3U). Ela fica na sua conta Lume e aparece na aba TV do Lume do PC e do Bartop conectados a esta conta. O Lume não abre nem guarda os canais: cada aparelho baixa direto da sua lista.</p>
<form id="entrar"><label for="email">E-mail da conta Lume</label><input id="email" type="email" autocomplete="username" required>
<label for="pass">Senha da conta Lume</label><input id="pass" type="password" autocomplete="current-password" minlength="8" required>
<button class="botao" id="go">Entrar</button></form>
<section id="painel" hidden>
<div class="topo"><h2 id="conta"></h2><button type="button" class="botao sec" id="sair">Sair</button></div>
<ul id="listas"></ul><p id="vazio" class="vazio" hidden>Nenhuma lista na conta ainda.</p>
<h2>Adicionar lista</h2>
<form id="nova"><label for="nome">Nome (opcional)</label><input id="nome" maxlength="60" placeholder="Ex.: TV de casa" autocomplete="off">
<label for="url">Endereço da lista (M3U)</label><input id="url" type="url" placeholder="http://… ou https://…" required autocomplete="off" spellcheck="false">
<button class="botao" id="add">Adicionar à conta</button></form>
</section>
<div id="msg" class="msg" role="status" aria-live="polite"></div>
<script>
const $=id=>document.getElementById(id);let token=sessionStorage.getItem('lume-tv')||'';
const aviso=(t,tipo)=>{$('msg').className='msg'+(tipo?' '+tipo:'');$('msg').textContent=t};
const chama=async(metodo,rota,corpo)=>{const r=await fetch(rota,{method:metodo,headers:{...(corpo?{'content-type':'application/json'}:{}),authorization:'Bearer '+token},body:corpo?JSON.stringify(corpo):undefined});const d=await r.json().catch(()=>({}));if(r.status===401){sair();throw new Error('Entre de novo na sua conta.')}if(!r.ok)throw new Error(d.error||'Não deu certo agora.');return d};
const host=u=>{try{return new URL(u).host}catch{return ''}};
function mostra(listas){$('listas').innerHTML='';$('vazio').hidden=listas.length>0;
  for(const l of listas){const li=document.createElement('li');li.innerHTML='<div><b></b><small></small></div><button type="button" class="botao sec">Remover</button>';
    li.querySelector('b').textContent=l.nome;li.querySelector('small').textContent=host(l.url);
    li.querySelector('button').onclick=async()=>{if(!confirm('Remover a lista '+l.nome+' da conta?'))return;try{await chama('POST','/tv/listas/remover',{id:l.id});carrega();aviso('Lista removida.','ok')}catch(e){aviso(e.message,'err')}};
    $('listas').append(li)}}
async function carrega(){const d=await chama('GET','/tv/listas');mostra(d.listas||[])}
function sair(){token='';sessionStorage.removeItem('lume-tv');$('painel').hidden=true;$('entrar').hidden=false}
$('sair').onclick=()=>{sair();aviso('')};
$('entrar').onsubmit=async e=>{e.preventDefault();$('go').disabled=true;aviso('Entrando…');
  try{const r=await fetch('/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value,password:$('pass').value})});const a=await r.json();if(!r.ok)throw new Error(a.error||'Não deu para entrar.');
    token=a.token;sessionStorage.setItem('lume-tv',token);$('conta').textContent=a.user.email;$('entrar').hidden=true;$('painel').hidden=false;$('pass').value='';await carrega();aviso('')}
  catch(err){aviso(err.message,'err')}finally{$('go').disabled=false}};
$('nova').onsubmit=async e=>{e.preventDefault();$('add').disabled=true;
  try{const d=await chama('POST','/tv/listas',{nome:$('nome').value,url:$('url').value});$('nova').reset();await carrega();aviso(d.jaExistia?'Essa lista já estava na conta.':'Lista adicionada. Abra a aba TV no aparelho para ver os canais.','ok')}
  catch(err){aviso(err.message,'err')}finally{$('add').disabled=false}};
if(token){fetch('/me',{headers:{authorization:'Bearer '+token}}).then(r=>r.ok?r.json():Promise.reject()).then(d=>{$('conta').textContent=d.user.email;$('entrar').hidden=true;$('painel').hidden=false;return carrega()}).catch(sair)}
</script></main></body></html>`;
}
