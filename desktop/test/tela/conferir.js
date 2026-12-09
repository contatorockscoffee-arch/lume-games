// Passa por todas as telas e janelas, nos tamanhos e temas do contrato, e procura coisa por cima de coisa, texto cortado, foco
// cortado, pouco contraste e conteúdo fora do centro dos botões (olhos.js). Guarda uma foto de cada.
// Uso: node test/tela/conferir.js [pasta das fotos]   TELA=loja,ftp  TAM=1440x900,bp  TEMA=claro  CENARIO=dono,comum
const fs=require('fs'),path=require('path');
const {cria}=require('./servidor'),{abre,dorme}=require('./navegador'),{TELAS,FECHA}=require('./telas');
const lista=(v,padrao)=>process.env[v]?process.env[v].split(','):padrao;
const pasta=path.resolve(process.argv[2]||path.join(require('os').tmpdir(),'lume-telas'));
const TAMANHOS=lista('TAM',['960x640','1366x768','1440x900','1920x1080','bp']),TEMAS=lista('TEMA',['escuro','claro']),CENARIOS=lista('CENARIO',['dono','saiu','vazio','erros']),quais=lista('TELA',null);
const OLHOS=fs.readFileSync(path.join(__dirname,'..','..','..','docs','visual','conferir-centro.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'olhos.js'),'utf8');
// telas que mudam com os dados: nos outros cenários, só elas
const CURTO=/^(estante|todos|favoritos|loja|downloads|downloads-.*|comunidade|comunidade-regras|aparelhos|ftp-conectado|conectar-.*|emuladores|emuladores-console|emuladores-vazio|loja-filtros)$/;
(async()=>{
  const s=await cria(),n=await abre(),juntos=new Map();let vistas=0,centros=0,pecas=0;const erros=[];
  try{
    for(const cenario of CENARIOS)for(const tema of TEMAS){
      const p=await n.pagina();
      for(const tam of TAMANHOS){
        // Big Picture em 1920x1080: o Electron aumenta a página 1,116 vez, então ela enxerga 1720x968
        const bp=tam==='bp',[w,h]=bp?[1720,968]:tam.split('x').map(Number);await p.tamanho(w,h);
        await p.chama('Page.navigate',{url:s.url+'/index.html?cenario='+cenario});
        await p.ate("document.readyState==='complete'&&window.lumeNav&&!document.querySelector('#gateLoading:not([hidden])')",15000);
        await p.js(`lumeAbertura.pular();lumeTema.muda('${tema}');lumeFundo.liga(false);document.fonts.ready.then(()=>true)`);await dorme(500);
        await p.js(OLHOS+';window.olhar=olhar;0');
        if(bp){if(!await p.js("lumeShell.setBigPicture(true)"))throw new Error('O Big Picture não ligou.');await dorme(400)}
        const telas=cenario==='saiu'?[['entrar',"document.querySelector('[data-gate-tab=login]').click()"],['criar-conta',"document.querySelector('[data-gate-tab=register]').click()"]]:TELAS.filter(t=>(!t[2]?.so||t[2].so.includes(cenario))&&(cenario==='dono'||CURTO.test(t[0])));
        for(const [nome,abrir] of telas){
          if(quais&&!quais.includes(nome))continue;
          const onde=[cenario,tema,tam,nome].join(' ');
          try{
            if(cenario!=='saiu')await p.js(FECHA);
            if(!nome.startsWith('aviso'))await p.js("document.querySelector('#toast').classList.remove('show')");
            await p.js(abrir);await dorme(420);
            const r=await p.js('olhar()');vistas++;centros+=r.centro;pecas+=r.pecas;
            for(const x of r.ruins){const k=x.tipo+' | '+x.onde;if(!juntos.has(k))juntos.set(k,{...x,em:[]});juntos.get(k).em.push(onde)}
            await p.foto(path.join(pasta,[cenario,tema,tam].join('-'),nome+'.png'));
          }catch(e){erros.push(onde+': '+e.message.split('\n').slice(0,2).join(' '))}
        }
      }
      erros.push(...new Set(p.erros.map(e=>cenario+' '+tema+' erro na página: '+String(e).slice(0,300))));await p.fecha();
    }
  }finally{await n.fecha();await s.fecha()}
  const achados=[...juntos.values()].sort((a,b)=>a.tipo.localeCompare(b.tipo)||b.em.length-a.em.length);
  fs.mkdirSync(pasta,{recursive:true});fs.writeFileSync(path.join(pasta,'achados.json'),JSON.stringify({vistas,pecas,centros,erros,achados},null,1));
  for(const a of achados)console.log('RUIM  '+a.tipo+' | '+a.onde+' | '+a.extra+' | '+a.em.length+'x, ex.: '+a.em[0]);
  for(const e of erros)console.log('ERRO  '+e);
  console.log(vistas+' telas vistas, '+pecas+' peças, '+centros+' botões medidos, '+achados.length+' achados, '+erros.length+' erros');
  process.exit(achados.length||erros.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
