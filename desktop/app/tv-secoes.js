// 3.3.0 — TV: separa a lista em TV ao vivo, Filmes e Séries. Roda no processo principal (tv.js) e nos testes.
// A regra é a MESMA do Bartop (não mude uma sem mudar a outra):
//   tipo(endereço, nome): olha só o caminho do endereço, em minúsculas, sem ?busca
//     1. tem "/series/"                       -> série (episódio)
//     2. tem "/movie/", "/movies/" ou "/vod/" -> filme
//     3. tem "/live/"                         -> ao vivo
//     4. termina em .mp4 .mkv .avi .m4v .mov .webm .wmv -> episódio se o nome tem S<n> E<n>, senão filme
//     5. o resto                              -> ao vivo
(function(raiz){
  const EXT_VIDEO=/\.(mp4|mkv|avi|m4v|mov|webm|wmv)$/;
  const EPISODIO=/^(.*?)[\s._-]*S(\d{1,3})\s*[._-]?\s*E(\d{1,4})(?!\d)/i;

  function caminhoDe(url){
    let c=String(url||'').split(/[?#]/)[0];
    c=c.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i,'');          // tira http://servidor:porta
    return c.toLowerCase();
  }
  const leEpisodio=nome=>{
    const m=EPISODIO.exec(String(nome||''));
    if(!m)return null;
    const serie=m[1].replace(/[\s|:-]+$/,'').trim();
    return {serie:serie||String(nome).trim(),temporada:Number(m[2]),episodio:Number(m[3])};
  };
  // 'ao-vivo' | 'filme' | 'serie'
  function tipo(url,nome){
    const c=caminhoDe(url);
    if(c.includes('/series/'))return 'serie';
    if(c.includes('/movie/')||c.includes('/movies/')||c.includes('/vod/'))return 'filme';
    if(c.includes('/live/'))return 'ao-vivo';
    if(EXT_VIDEO.test(c))return leEpisodio(nome)?'serie':'filme';
    return 'ao-vivo';
  }

  // Uma série é pasta + nome (sem diferenciar maiúsculas). Capa = primeira capa que aparecer.
  const chaveDaSerie=(pasta,nome)=>pasta+'\u0001'+String(nome).toLowerCase();

  // dados: o resultado de lerM3u ({canais:[{nome,logo,grupo,url}],...}).
  // Devolve índices (posição em dados.canais) em vez de cópias, para não pesar:
  //   aoVivo[], filmes[]          -> posições
  //   series[]                    -> {chave,nome,pasta,logo,eps:[{i,t,e}]}  (eps já em ordem de temporada e episódio)
  //   pastas.{aoVivo,filmes,series} -> [{nome,total}] na ordem em que aparecem (série conta 1 por série)
  function classifica(dados){
    const canais=dados?.canais||[];
    const aoVivo=[],filmes=[],mapa=new Map(),series=[];
    for(let i=0;i<canais.length;i++){
      const c=canais[i],t=tipo(c.url,c.nome);
      if(t==='ao-vivo'){aoVivo.push(i);continue}
      if(t==='filme'){filmes.push(i);continue}
      const ep=leEpisodio(c.nome);
      const nome=ep?ep.serie:String(c.nome||'').trim()||'Sem nome';
      const chave=chaveDaSerie(c.grupo,nome);
      let s=mapa.get(chave);
      if(!s){s={chave,nome,pasta:c.grupo,logo:'',eps:[]};mapa.set(chave,s);series.push(s)}
      if(!s.logo&&c.logo)s.logo=c.logo;
      s.eps.push(ep?{i,t:ep.temporada,e:ep.episodio,o:s.eps.length}:{i,t:1,e:s.eps.length+1,o:s.eps.length});
    }
    for(const s of series)s.eps.sort((a,b)=>(a.t-b.t)||(a.e-b.e)||(a.o-b.o));
    const conta=(lista,pasta)=>{
      const ordem=[],n=new Map();
      for(const x of lista){const p=pasta(x);if(!n.has(p)){n.set(p,0);ordem.push(p)}n.set(p,n.get(p)+1)}
      return ordem.map(nome=>({nome,total:n.get(nome)}));
    };
    const pastas={
      aoVivo:conta(aoVivo,i=>canais[i].grupo),
      filmes:conta(filmes,i=>canais[i].grupo),
      series:conta(series,s=>s.pasta)
    };
    return {aoVivo,filmes,series,pastas,episodios:series.reduce((n,s)=>n+s.eps.length,0)};
  }

  // Temporadas de uma série: [{n, eps:[{i,e}]}] em ordem.
  function temporadas(serie){
    const out=[];let atual=null;
    for(const ep of serie.eps){
      if(!atual||atual.n!==ep.t){atual={n:ep.t,eps:[]};out.push(atual)}
      atual.eps.push({i:ep.i,e:ep.e});
    }
    return out;
  }

  const api={tipo,leEpisodio,classifica,temporadas,chaveDaSerie,caminhoDe};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.lumeTvSecoes=api;
})(typeof window!=='undefined'?window:globalThis);
