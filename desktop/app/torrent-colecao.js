// 3.5.0: "Torrent de coleção" (modo dono). Um torrent com muitos jogos (ex.: um conjunto de ROMs de arcade)
// vira um card por arquivo na Loja, e cada card baixa SÓ o seu arquivo de dentro do torrent.
// O arquivo escolhido vai no próprio magnet com o parâmetro so= (BEP 53, "select only"): magnet:?xt=…&so=12.
// Os torrents comuns (sem so=) continuam baixando inteiros, como antes.
// Regras puras (sem Electron), usadas pela Administração (admin-ui.js) e pelo motor de torrent (torrent-engine.js).
// Teste: desktop/test/test-torrent-colecao-350.js.
(function(raiz,fab){const m=fab();if(typeof module==='object'&&module.exports)module.exports=m;else raiz.lumeColecao=m})(typeof self!=='undefined'?self:this,function(){
  // so=0,2,4-6 → [0,2,4,5,6]. Sem so= → [] (baixa o torrent inteiro).
  function escolhidos(magnet){
    const m=String(magnet||'').match(/[?&]so=([^&]*)/i);
    if(!m)return [];
    let v=m[1];try{v=decodeURIComponent(v)}catch{}
    const out=new Set();
    for(const parte of v.split(',')){
      const r=parte.trim().match(/^(\d{1,7})(?:-(\d{1,7}))?$/);if(!r)continue;
      const a=Number(r[1]),b=r[2]!=null?Number(r[2]):a;
      for(let i=Math.min(a,b);i<=Math.max(a,b)&&i-Math.min(a,b)<100000;i++)out.add(i);
    }
    return [...out].sort((x,y)=>x-y);
  }
  // Magnet de um arquivo só: o btih do torrent, até 3 trackers do original, dn = nome do arquivo e so = índice.
  function magnetDoArquivo(magnet,indice,nome){
    const s=String(magnet||'');
    const xt=(s.match(/[?&](xt=urn:btih:[a-z0-9]{32,40})/i)||[])[1];
    if(!xt||!Number.isInteger(indice)||indice<0)return '';
    const tr=(s.match(/[?&]tr=[^&]+/gi)||[]).slice(0,3).map(t=>t.slice(1));
    const dn=String(nome||'').split('/').pop();
    return 'magnet:?'+[xt,...(dn?['dn='+encodeURIComponent(dn)]:[]),...tr,'so='+indice].join('&');
  }
  // Arquivos que não são jogo (texto, imagem, lista de conferência…) não viram card.
  const NAO_JOGO=/\.(?:nfo|txt|md|pdf|jpe?g|png|gif|bmp|webp|ico|xml|dat|json|ini|cfg|sfv|md5|sha1|crc|url|lnk|torrent|htm|html|db)$/i;
  // Lista do torrent ({nome, tamanho, indice}) → linhas de planilha no formato da Administração (admin-catalogo.js importar).
  // consoleDaPasta(caminho) → id do console pela pasta do arquivo (ex.: 'Nintendo - SNES/Jogo.zip' → 'snes') ou ''.
  // Vale para qualquer sistema; sem pasta reconhecida, fica o console informado.
  function linhasDaColecao(magnet,arquivos,{console:cons='',consoleDaPasta=()=>''}={}){
    const linhas=[];
    (arquivos||[]).forEach((f,i)=>{
      const caminho=String(f&&f.nome||'');const nome=caminho.split('/').pop();
      if(!nome||NAO_JOGO.test(nome)||/(^|\/)\.[^/]*$/.test(caminho))return;
      const indice=Number.isInteger(f.indice)?f.indice:i;
      const link=magnetDoArquivo(magnet,indice,nome);if(!link)return;
      const pasta=caminho.split('/').slice(0,-1).join('/');
      linhas.push({Link:link,Nome:nome.replace(/\.[a-z0-9]{1,5}$/i,''),Arquivo:nome,Console:(pasta&&consoleDaPasta(pasta))||cons,Loja:'ROMs',Tipo:'Jogo',Fonte:'Torrent',Tamanho:String(Number(f.tamanho)||0),Status:'Disponível'});
    });
    return linhas;
  }
  return {escolhidos,magnetDoArquivo,linhasDaColecao,NAO_JOGO};
});
