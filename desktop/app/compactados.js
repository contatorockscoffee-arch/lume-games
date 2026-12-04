// 2.9.7: Loja dividida em "Loja PKG" e "Compactados" (ROMs continuam à parte, como antes).
// Regras puras, sem DOM: o shell.js usa para as seções e o torrent-engine.js para achar o volume a extrair.
// Teste: desktop/test/test-compactados-297.js (dados inventados).
(function(){
  // Arquivo compactado (o 7-Zip do app abre todos): zip, 7z, rar, tar e os volumes divididos
  // (.part1.rar, .r00, .7z.001, .zip.001, .z01).
  const COMPACTADO=/\.(?:zip|7z|rar|tar)$|\.(?:7z|zip|rar)\.\d{3}$|\.r\d{2,3}$|\.z\d{2}$/i;
  const PKG=/\.pkg$/i;

  function nomeDoMagnet(url){
    const m=String(url||'').match(/[&?]dn=([^&]+)/i);
    if(!m)return '';
    try{return decodeURIComponent(m[1].replace(/\+/g,' '))}catch{return m[1]}
  }
  function nomeDaUrl(url){
    const s=String(url||'');
    if(!/^https?:\/\//i.test(s))return '';
    try{return decodeURIComponent(new URL(s).pathname.split('/').pop()||'')}catch{return ''}
  }
  // Nomes que dizem o formato do item: nome do arquivo, dn do magnet e o fim da URL.
  function nomesDoItem(item){
    const nomes=[];
    for(const file of (item&&item.files)||[]){
      for(const nome of [file&&file.name,nomeDoMagnet(file&&file.url),nomeDaUrl(file&&file.url)]){
        const limpo=String(nome||'').trim();
        if(limpo&&!/\.torrent$/i.test(limpo))nomes.push(limpo);
      }
    }
    return nomes;
  }
  const ehNomeCompactado=nome=>COMPACTADO.test(String(nome||''));
  // Item da Loja que se baixa compactado: tem arquivo compactado e nenhum .pkg.
  // Sem nome reconhecível (ex.: magnet sem dn) fica na Loja PKG, como sempre foi.
  // A Loja pergunta isso várias vezes por item a cada render: guarda a resposta enquanto a lista de arquivos for a mesma.
  const cache=typeof WeakMap!=='undefined'?new WeakMap():null;
  function ehCompactado(item){
    if(!item||typeof item!=='object')return false;
    // 2.9.6: card do catálogo oficial já diz a loja (o dono decidiu na Administração).
    if(item.lojaOficial)return item.lojaOficial==='compactados';
    const hit=cache&&cache.get(item);
    if(hit&&hit.files===item.files)return hit.valor;
    const nomes=nomesDoItem(item);
    const valor=nomes.length>0&&!nomes.some(n=>PKG.test(n))&&nomes.some(ehNomeCompactado);
    if(cache)cache.set(item,{files:item.files,valor});
    return valor;
  }

  // Seções da Loja. ROMs não se divide: fica igual em uma seção só.
  const LOJAS=[['pkg','Loja PKG'],['compactados','Compactados'],['roms','ROMs']];
  const CATEGORIAS=[['jogos','Jogos'],['hbemu','Homebrew e emuladores']];
  const SECOES=[...['pkg','compactados'].flatMap(loja=>CATEGORIAS.map(([cat])=>loja+':'+cat)),'roms'];
  const JOGOS=['game','dlc','update','demo'],HBEMU=['homebrew','emulator','app','theme'];
  // Seção gravada pelas versões anteriores (jogos, hbemu, roms) → seção nova.
  function secaoValida(salva){
    if(SECOES.includes(salva))return salva;
    if(salva==='hbemu')return 'pkg:hbemu';
    if(salva==='roms')return 'roms';
    return 'pkg:jogos';
  }
  const lojaDe=secao=>secao==='roms'?'roms':String(secao).split(':')[0];
  const categoriaDe=secao=>secao==='roms'?'':String(secao).split(':')[1]||'';
  // kind = o que catalogPlatforms.classify devolve ('game', 'rom', 'homebrew'…) ou 'filme'.
  function naSecao(item,kind,secao){
    if(kind==='filme')return false;
    if(secao==='roms')return kind==='rom';
    if(kind==='rom')return false;
    const cat=categoriaDe(secao);
    if(cat==='jogos'&&!JOGOS.includes(kind))return false;
    if(cat==='hbemu'&&!HBEMU.includes(kind))return false;
    if(cat!=='jogos'&&cat!=='hbemu')return false;
    return ehCompactado(item)===(lojaDe(secao)==='compactados');
  }

  // Volumes de um conjunto: a chave junta as partes, o número diz a ordem; o menor é o que o 7-Zip abre.
  function volume(nome){
    const base=String(nome||'').split(/[\\/]/).pop();
    let m=base.match(/^(.*)\.part(\d+)\.rar$/i);
    if(m)return {chave:m[1].toLowerCase()+'.part.rar',ordem:Number(m[2])};
    m=base.match(/^(.*\.(?:7z|zip|rar))\.(\d{3})$/i);
    if(m)return {chave:m[1].toLowerCase()+'.split',ordem:Number(m[2])};
    m=base.match(/^(.*)\.r(\d{2,3})$/i);
    if(m)return {chave:m[1].toLowerCase()+'.rar',ordem:Number(m[2])+2};
    m=base.match(/^(.*)\.z(\d{2})$/i);
    if(m)return {chave:m[1].toLowerCase()+'.zip',ordem:Number(m[2])+1};
    m=base.match(/^(.*)\.(rar|zip)$/i);
    if(m)return {chave:m[1].toLowerCase()+'.'+m[2].toLowerCase(),ordem:m[2].toLowerCase()==='zip'?0:1};
    if(/\.(?:7z|tar)$/i.test(base))return {chave:base.toLowerCase(),ordem:1};
    return null;
  }
  // Um arquivo por conjunto: o volume que abre o conjunto inteiro (em ordem de nome).
  function volumesParaExtrair(nomes){
    const melhor=new Map();
    for(const nome of nomes||[]){
      const v=volume(nome);if(!v)continue;
      const pasta=String(nome).split(/[\\/]/).slice(0,-1).join('/').toLowerCase();
      const chave=pasta+'|'+v.chave;
      const atual=melhor.get(chave);
      if(!atual||v.ordem<atual.ordem)melhor.set(chave,{nome,ordem:v.ordem});
    }
    return [...melhor.values()].map(v=>v.nome).sort((a,b)=>a.localeCompare(b));
  }

  const api={ehCompactado,ehNomeCompactado,nomesDoItem,LOJAS,CATEGORIAS,SECOES,secaoValida,lojaDe,categoriaDe,naSecao,volumesParaExtrair};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.lumeCompactados=api;
})();
