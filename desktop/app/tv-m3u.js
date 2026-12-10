// 3.2.0 — TV: leitura de listas M3U/M3U8 (IPTV). Roda no app (tv.js, processo principal) e nos testes.
// Aceita: BOM, CRLF, #EXTM3U com url-tvg/x-tvg-url, #EXTINF com atributos entre aspas duplas, simples ou sem aspas
// (vírgula dentro de aspas não corta o nome), #EXTGRP, #EXTVLCOPT http-user-agent/http-referrer e endereço sem #EXTINF.
// O Lume não guarda nem mostra a lista para ninguém: ela fica só no PC de quem cadastrou.
(function(raiz){
  const SEM_GRUPO='Sem grupo';

  // Atributos do #EXTINF até a vírgula que separa o nome (vírgula dentro de aspas não conta).
  function leExtinf(resto){
    const attrs={};let i=0;const n=resto.length;
    while(i<n&&resto[i]!==','&&resto[i]!==' '&&resto[i]!=='\t')i++;   // duração (-1, 0, 120…)
    while(i<n){
      while(i<n&&(resto[i]===' '||resto[i]==='\t'))i++;
      if(i>=n)break;
      if(resto[i]===','){i++;break}
      let k=i;while(k<n&&resto[k]!=='='&&resto[k]!==','&&resto[k]!==' ')k++;
      const chave=resto.slice(i,k).toLowerCase();
      if(resto[k]!=='='){i=k;continue}                                 // palavra solta: ignora
      k++;let valor='';
      if(resto[k]==='"'||resto[k]==="'"){const q=resto[k];const fim=resto.indexOf(q,k+1);valor=resto.slice(k+1,fim<0?n:fim);k=fim<0?n:fim+1}
      else{let f=k;while(f<n&&resto[f]!==' '&&resto[f]!==',')f++;valor=resto.slice(k,f);k=f}
      if(chave)attrs[chave]=valor.trim();
      i=k;
    }
    return {attrs,nome:resto.slice(i).trim()};
  }

  const nomeDoEndereco=url=>{try{const p=new URL(url).pathname.split('/').filter(Boolean);return decodeURIComponent(p[p.length-1]||url)}catch{return url}};

  function lerM3u(texto){
    const linhas=String(texto||'').replace(/^﻿/,'').split(/\r\n|\r|\n/);
    const canais=[],ordem=[],contagem=new Map();
    let epg='',info=null,grupoExt='',ua='',referer='';
    for(const bruta of linhas){
      const linha=bruta.trim();
      if(!linha)continue;
      if(linha.startsWith('#')){
        const maiuscula=linha.slice(0,12).toUpperCase();
        if(maiuscula.startsWith('#EXTM3U')){const {attrs}=leExtinf(' '+linha.slice(7));epg=attrs['url-tvg']||attrs['x-tvg-url']||epg}
        else if(maiuscula.startsWith('#EXTINF:'))info=leExtinf(linha.slice(8));
        else if(maiuscula.startsWith('#EXTGRP:'))grupoExt=linha.slice(8).trim();
        else if(maiuscula.startsWith('#EXTVLCOPT:')){
          const op=linha.slice(11),eq=op.indexOf('=');const chave=op.slice(0,eq).trim().toLowerCase(),valor=op.slice(eq+1).trim();
          if(chave==='http-user-agent')ua=valor;else if(chave==='http-referrer'||chave==='http-referer')referer=valor;
        }
        continue;
      }
      const url=linha;
      const a=info?.attrs||{};
      const grupo=(a['group-title']||grupoExt||SEM_GRUPO).trim()||SEM_GRUPO;
      const canal={nome:info?.nome||a['tvg-name']||nomeDoEndereco(url),logo:a['tvg-logo']||'',grupo,url,id:a['tvg-id']||''};
      if(ua||a['user-agent'])canal.ua=ua||a['user-agent'];
      if(referer||a.referrer||a.referer)canal.referer=referer||a.referrer||a.referer;
      canais.push(canal);
      if(!contagem.has(grupo)){contagem.set(grupo,0);ordem.push(grupo)}
      contagem.set(grupo,contagem.get(grupo)+1);
      info=null;grupoExt='';ua='';referer='';
    }
    return {epg,canais,grupos:ordem.map(nome=>({nome,total:contagem.get(nome)}))};
  }

  // Como tocar: hls (.m3u8), mpegts (.ts, endereço sem extensão do tipo /usuario/senha/123), flv, ou o próprio <video>.
  function tipoDoCanal(url){
    let caminho='';try{caminho=new URL(url).pathname.toLowerCase()}catch{caminho=String(url||'').toLowerCase()}
    if(/\.m3u8?$/.test(caminho)||/[?&](type|output)=(m3u8|hls)\b/i.test(url))return 'hls';
    if(/\.flv$/.test(caminho))return 'flv';
    if(/\.(mp4|m4v|mkv|webm|mov|mp3|aac|ogg|opus)$/.test(caminho))return 'arquivo';
    return 'ts';
  }

  // Playlist HLS com endereços relativos vira playlist com endereços completos, a partir do endereço final (depois de
  // redirecionar). Assim o tocador pode pedir cada pedaço pelo app sem se perder no caminho.
  function absolutizarPlaylist(texto,base){
    const resolve=u=>{try{return new URL(u,base).href}catch{return u}};
    return String(texto).split(/\r\n|\r|\n/).map(linha=>{
      const t=linha.trim();
      if(!t)return linha;
      if(t.startsWith('#'))return linha.replace(/URI="([^"]*)"/g,(_m,u)=>'URI="'+resolve(u)+'"');
      return resolve(t);
    }).join('\n');
  }

  const api={lerM3u,tipoDoCanal,absolutizarPlaylist,SEM_GRUPO};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.lumeTvM3u=api;
})(typeof window!=='undefined'?window:globalThis);
