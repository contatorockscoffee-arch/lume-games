// Teste local da página de vincular aparelho (/vincular e /link) do lume-api: servidor em porta aleatória, dados em pasta temporária.
// Confere o que não pode quebrar no visual novo: rotas, campos, pedidos, escape do código na URL e cada estado da tela
// (código preenchido, entrar, criar conta, sucesso, erro, muitas tentativas, Archive). O script da página roda de verdade
// num DOM de mentira, falando com o servidor local. A conferência no navegador (tamanhos, temas, centro, foco, contraste) é manual.
// Uso: node cloud/test-vincular.mjs
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-vincular-'));
const PORT=await portaLivre();
const base='http://127.0.0.1:'+PORT;
let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,[path.join(here,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste-'+Date.now()},stdio:'ignore'});
async function call(method,route,{token,body}={}){
  const r=await fetch(base+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:await r.json().catch(()=>({}))};
}
const pagina=async(route)=>{const r=await fetch(base+route);return {status:r.status,type:r.headers.get('content-type')||'',html:await r.text()}};
const novoCodigo=async()=>(await call('POST','/device/start',{body:{name:'PS4 de Teste'}})).data;

// DOM de mentira: só o que o script da página usa. Roda o <script> da página como ela vem do servidor.
function abrirPagina(html){
  const els=new Map();
  const get=id=>{
    if(!els.has(id)){
      const tag=html.match(new RegExp('<(\\w+)[^>]*\\bid="'+id+'"[^>]*>'));
      const attrs=tag?tag[0]:'';
      els.set(id,{id,value:(attrs.match(/\bvalue="([^"]*)"/)||[])[1]||'',textContent:'',className:(attrs.match(/\bclass="([^"]*)"/)||[])[1]||'',style:{},hidden:/\shidden[\s>]/.test(attrs),disabled:false,autocomplete:(attrs.match(/\bautocomplete="([^"]*)"/)||[])[1]||'',onclick:null,onsubmit:null});
    }
    return els.get(id);
  };
  const botoes={go:'Entrar',toggle:'Criar conta agora',tl:'Ainda não tem conta?',ago:'Salvar sessão do Archive',skip:'Concluir sem configurar agora',titulo:'Conectar aparelho'};
  for(const [id,t] of Object.entries(botoes))get(id).textContent=t;
  const pedidos=[];
  const ctx={document:{getElementById:get},fetch:(u,o)=>{pedidos.push({u,m:o&&o.method,h:o&&o.headers,b:o&&o.body});return fetch(base+u,o)},console};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
  const e={preventDefault(){}};
  return {get,pedidos,submit:id=>get(id).onsubmit(e),click:id=>get(id).onclick(e)};
}
const escreve=(p,campos)=>{for(const [k,v] of Object.entries(campos))p.get(k).value=v};

try{
  for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await sleep(100)}
  const reg=async email=>(await call('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;
  await reg('ana@teste.invalid');

  // ---------- rotas e página
  let r=await pagina('/vincular?c=abc-234');
  step('GET /vincular responde 200 em HTML',r.status===200&&/^text\/html; charset=utf-8/i.test(r.type),[r.status,r.type]);
  const link=await pagina('/link?c=abc-234');
  step('GET /link devolve a mesma página',link.status===200&&link.html===r.html);
  step('Código da URL vem preenchido, limpo e em maiúsculas',/<input id="code"[^>]*value="ABC234"/.test(r.html));
  step('Sem código a caixa vem vazia',/<input id="code"[^>]*value=""/.test((await pagina('/vincular')).html));
  const comprido=(await pagina('/vincular?c=ABCDEFGHJKLMN')).html;
  step('Código comprido é cortado em 6',/<input id="code"[^>]*value="ABCDEF"/.test(comprido));

  // ---------- código hostil na URL: nunca vira marcação
  const hostis=['"><script>window.XSS=1</script>','" onfocus="alert(1)" x="','</script><img src=x onerror=alert(1)>',"'><svg/onload=alert(1)>",'%00%0d%0a<b>','\u202e<script>'];
  for(const h of hostis){
    const html=(await pagina('/vincular?c='+encodeURIComponent(h))).html;
    const valor=(html.match(/<input id="code"[^>]*value="([^"]*)"/)||[])[1];
    const limpo=/^[A-Z0-9]{0,6}$/.test(valor||'x');
    const scripts=(html.match(/<script/g)||[]).length;
    step('Código hostil não escapa do atributo: '+JSON.stringify(h).slice(0,34),limpo&&scripts===1&&!/onerror=|onload=|onfocus=|<img|<svg\/|<b>/.test(html),{valor,scripts});
  }
  step('Parâmetro repetido não quebra a página',(await pagina('/vincular?c=ABC234&c="><script>')).status===200);

  // ---------- visual novo, sem recursos de fora
  const h=r.html;
  step('Escuro e claro seguem o sistema, com carvão e brasa',/color-scheme/.test(h)&&/prefers-color-scheme:light/.test(h)&&/#0f0d0b/i.test(h)&&/#f3f1ee/i.test(h)&&/#ff7a1f/i.test(h));
  step('Cores do visual antigo sumiram',!/#0d0b24|#26e4f5|#1a1740|#3b3480/i.test(h));
  step('Logo nova em SVG dentro da página',/<svg[^>]*viewBox="16 6 75 83"[\s\S]*?<circle/.test(h)&&/M49 78H48A21 21 0 0 1 27 57V17/.test(h));
  step('Letra: Hind primeiro, só fontes do sistema, nada embutido',/--fonte:Hind,/.test(h)&&!/@font-face|url\(['"]?(?!data:image\/svg)/.test(h)&&!/\.(ttf|woff2?|otf)/i.test(h));
  const externos=[...h.matchAll(/(?:src|href|action)="(https?:)?\/\/[^"]*"|url\(\s*['"]?https?:|@import|<link[^>]*rel="stylesheet"|<script[^>]*\ssrc=|<iframe/gi)].map(x=>x[0]);
  step('Nenhum recurso externo (script, estilo, fonte, imagem)',externos.length===0,externos);
  step('Página pequena (cabe sem arquivos extras)',Buffer.byteLength(h)<20000,Buffer.byteLength(h));
  step('Aceita celular: viewport e campos de tamanho para o dedo',/name="viewport" content="width=device-width,initial-scale=1"/.test(h)&&/input\{width:100%;height:5\dpx/.test(h)&&/font:400 16px/.test(h));
  step('Foco visível por teclado em campos, botões e links',/input:focus-visible,\.botao:focus-visible,a:focus-visible\{outline:3px solid/.test(h));

  // ---------- campos e rótulos
  const campos=[['code','text'],['email','email'],['pass','password'],['aemail','email'],['apass','password']];
  for(const [id] of campos)step('Campo #'+id+' tem rótulo ligado e é obrigatório',new RegExp('<label for="'+id+'">[^<]+</label>').test(h)&&new RegExp('<input id="'+id+'"[^>]*\\brequired').test(h));
  step('Tipos e preenchimento automático dos campos iguais aos de antes',/id="email" type="email" autocomplete="username"/.test(h)&&/id="pass" type="password" autocomplete="current-password" minlength="8"/.test(h)&&/id="code" maxlength="7" autocomplete="off"/.test(h));
  step('Mensagens avisam leitor de tela',/id="msg" class="msg" role="status" aria-live="polite"/.test(h)&&/id="amsg" class="msg" role="status" aria-live="polite"/.test(h));
  step('Painel do Archive começa escondido',/<section id="archive"[^>]*\shidden>/.test(h));
  step('Pedidos e rotas que o script usa continuam os mesmos',["'/auth/register'","'/auth/login'","'/device/info'","'/device/approve'","'/archive/login'"].every(x=>h.includes(x)));

  // ---------- estados, com o script da página de verdade
  let c=await novoCodigo();
  let p=abrirPagina((await pagina('/vincular?c='+c.code)).html);
  step('Começa com o código do aparelho no campo e o Archive escondido',p.get('code').value===c.code&&p.get('archive').hidden===true);
  escreve(p,{email:'ana@teste.invalid',pass:'senha-errada-123'});await p.submit('f');
  step('Senha errada: erro na tela, formulário continua, botão volta',p.get('msg').className==='msg err'&&p.get('msg').textContent==='Credenciais inválidas.'&&p.get('f').style.display===undefined&&p.get('go').disabled===false&&p.get('archive').hidden===true,[p.get('msg').className,p.get('msg').textContent]);
  step('Só uma tentativa de entrar foi feita, com e-mail e senha em JSON',p.pedidos.length===1&&p.pedidos[0].u==='/auth/login'&&p.pedidos[0].m==='POST'&&JSON.parse(p.pedidos[0].b).email==='ana@teste.invalid');
  p.get('code').value='ZZZZZZ';escreve(p,{pass:'senha-de-teste-123'});await p.submit('f');
  step('Código que não existe: erro claro e o Archive não aparece',p.get('msg').className==='msg err'&&/Código não encontrado ou expirado/.test(p.get('msg').textContent)&&p.get('archive').hidden===true,p.get('msg').textContent);
  p.get('code').value=c.code;await p.submit('f');
  step('Antes de conectar: mostra o aparelho e a conta e espera a confirmação',p.get('confirma').hidden===false&&p.get('qual').textContent==='Conectar "PS4 de Teste" à conta ana@teste.invalid?'&&p.get('f').style.display==='none'&&!p.pedidos.some(x=>x.u==='/device/approve')&&(await call('GET','/device/poll?id='+c.pollId)).status===202,p.get('qual').textContent);
  p.click('nao');
  step('Cancelar: nada é conectado e o formulário volta',p.get('confirma').hidden===true&&p.get('f').style.display===''&&/nada foi conectado/.test(p.get('msg').textContent)&&(await call('GET','/device/poll?id='+c.pollId)).status===202,p.get('msg').textContent);
  p.get('code').value=c.code;escreve(p,{pass:'senha-de-teste-123'});await p.submit('f');await p.click('sim');
  step('Entrou e conectou: mensagem de sucesso com nome do aparelho e e-mail',p.get('msg').className==='msg ok'&&p.get('msg').textContent==='Aparelho "PS4 de Teste" conectado à conta ana@teste.invalid.',p.get('msg').textContent);
  step('Depois do sucesso: formulário e "criar conta" somem, Archive aparece',p.get('f').style.display==='none'&&p.get('toggle').style.display==='none'&&p.get('troca').hidden===true&&p.get('archive').hidden===false&&p.get('intro').hidden===true&&p.get('titulo').textContent==='Aparelho conectado');
  step('A aprovação enviou o código e o token da conta',p.pedidos.at(-1).u==='/device/approve'&&/^Bearer .+/.test(p.pedidos.at(-1).h.authorization)&&JSON.parse(p.pedidos.at(-1).b).code===c.code);
  r=await call('GET','/device/poll?id='+c.pollId);
  step('O aparelho recebe a conta (poll devolve ok)',r.status===200&&r.data.status==='ok'&&r.data.email==='ana@teste.invalid',r.data.status);
  escreve(p,{aemail:'isso-nao-e-email',apass:'qualquer'});await p.submit('af');
  step('Archive com e-mail inválido: erro na tela, sem sair do Lume',p.get('amsg').className==='msg err'&&/Informe o e-mail e a senha/.test(p.get('amsg').textContent)&&p.get('ago').disabled===false,p.get('amsg').textContent);
  p.click('skip');
  step('"Concluir sem configurar" esconde o Archive e deixa o aviso para voltar ao aparelho',p.get('archive').hidden===true&&/conectado à conta ana@teste.invalid\. Pode voltar ao aparelho\.$/.test(p.get('msg').textContent),p.get('msg').textContent);

  // criar conta
  c=await novoCodigo();
  p=abrirPagina((await pagina('/vincular?c='+c.code)).html);
  p.click('toggle');
  step('Criar conta troca botão, link, texto e preenchimento da senha',p.get('go').textContent==='Criar conta'&&p.get('toggle').textContent==='Entrar'&&p.get('tl').textContent==='Já tem conta?'&&p.get('pass').autocomplete==='new-password');
  escreve(p,{email:'bia@teste.invalid',pass:'senha-de-teste-456'});await p.submit('f');await p.click('sim');
  step('Criar conta e conectar: usa /auth/register e conecta',p.pedidos[0].u==='/auth/register'&&p.get('msg').className==='msg ok'&&/conectado à conta bia@teste.invalid/.test(p.get('msg').textContent),[p.pedidos[0].u,p.get('msg').textContent]);
  c=await novoCodigo();
  p=abrirPagina((await pagina('/vincular?c='+c.code)).html);
  p.click('toggle');escreve(p,{email:'bia@teste.invalid',pass:'senha-de-teste-456'});await p.submit('f');
  step('Conta já existe: mensagem de erro do servidor',p.get('msg').className==='msg err'&&p.get('msg').textContent==='Conta já cadastrada.',p.get('msg').textContent);
  p.click('toggle');
  step('Voltar para entrar restaura os textos',p.get('go').textContent==='Entrar'&&p.get('toggle').textContent==='Criar conta agora'&&p.get('tl').textContent==='Ainda não tem conta?'&&p.get('pass').autocomplete==='current-password');

  // muitas tentativas (limite de 30 por 10 minutos, por IP)
  for(let i=0;i<32;i++)await call('POST','/auth/login',{body:{email:'x@teste.invalid',password:'senha-errada-123'}});
  c=await novoCodigo();
  p=abrirPagina((await pagina('/vincular?c='+c.code)).html);
  escreve(p,{email:'ana@teste.invalid',pass:'senha-de-teste-123'});await p.submit('f');
  step('Muitas tentativas: aviso na tela e nada é conectado',p.get('msg').className==='msg err'&&p.get('msg').textContent==='Muitas tentativas. Espere alguns minutos.'&&p.get('archive').hidden===true&&p.get('go').disabled===false,p.get('msg').textContent);
}catch(e){failures++;console.log('FALHA erro inesperado',e&&e.stack||e)}
finally{server.kill();fs.rmSync(dir,{recursive:true,force:true})}
console.log(failures?`\n${failures} falha(s)`:'\nTudo certo');
process.exit(failures?1:0);
