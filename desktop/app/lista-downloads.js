// Downloads: lista vertical de linhas (Em andamento, Baixados, Histórico). Cada linha tem capa pequena, nome, tipo, destino,
// o que está acontecendo, barra com números e os próprios botões. Uma novidade só mexe na linha dela: a lista não é refeita,
// então o foco e a rolagem ficam onde estavam.
//   linha = {chave, nome, tipo, destino, fase, estado:'ativo|espera|erro|pronto', dica, pct, bytes, velocidade, falta, capa, acoes:[[lugar,rotulo,fazer,opções]]}
(function(){
  const poe=(no,texto)=>{texto=texto||'';if(no.textContent!==texto)no.textContent=texto;const some=!texto;if(no.hidden!==some)no.hidden=some};
  function nova(chave){
    const li=document.createElement('li');li.className='dl';li.dataset.chave=chave;
    li.innerHTML='<img class="dl-capa" alt="" decoding="async"><div class="dl-corpo"><strong class="dl-nome"></strong><span class="dl-texto"></span>'+
      '<div class="dl-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div></div><b class="dl-pct"></b><div class="dl-acoes"></div>';
    const q=s=>li.querySelector(s);
    li.partes={capa:q('.dl-capa'),nome:q('.dl-nome'),texto:q('.dl-texto'),barra:q('.dl-barra'),cheio:q('.dl-barra i'),pct:q('.dl-pct'),acoes:q('.dl-acoes')};
    li.partes.capa.addEventListener('error',()=>{li.partes.capa.src=window.lumeTema.capa(li.partes.nome.textContent,'')});
    return li;
  }
  function pinta(li,d){
    const p=li.partes;
    if(li.dataset.estado!==d.estado)li.dataset.estado=d.estado;
    poe(p.nome,d.nome);if(p.nome.title!==d.nome)p.nome.title=d.nome;
    const ponto=v=>v&&!/[.!?…]$/.test(v)?v+'.':v||'',onde=[d.tipo,d.destino].filter(Boolean).join(', ');
    poe(p.texto,d.estado==='erro'?[ponto(d.fase),d.dica].filter(Boolean).join(' '):[ponto(onde),[d.fase,d.bytes,d.velocidade,d.falta].filter(Boolean).join(', ').replace(/([.!…]), /g,'$1 ')].filter(Boolean).join(' '));
    const mais=[onde,d.pasta,d.dica].filter(Boolean).join('\n');if(p.texto.title!==mais)p.texto.title=mais;
    if(li.capa!==d.capa){li.capa=d.capa;p.capa.src=d.capa||window.lumeTema.capa(d.nome,'')}
    const tem=Number.isFinite(d.pct);
    if(p.barra.hidden===tem)p.barra.hidden=!tem;
    if(tem){const v=Math.max(0,Math.min(100,d.pct));p.cheio.style.transform='scaleX('+(v/100).toFixed(4)+')';p.barra.setAttribute('aria-valuenow',Math.floor(v));p.barra.setAttribute('aria-label','Andamento de '+d.nome)}
    poe(p.pct,tem?progressLabel(d.pct):'');
    // Cada botão tem um lugar fixo ("alterna", "cancela"…): mudar de Pausar para Continuar não tira o foco dele.
    const antigos=new Map([...p.acoes.children].map(b=>[b.dataset.lugar,b]));let anterior=null;
    for(const [lugar,rotulo,fazer,o={}] of d.acoes||[]){
      let b=antigos.get(lugar);antigos.delete(lugar);
      if(!b){b=document.createElement('button');b.type='button';b.dataset.lugar=lugar;const este=b;b.addEventListener('click',()=>este.fazer())}
      const classe=(o.classe||'ghost-button')+' focusable';if(b.className!==classe)b.className=classe;
      if(b.textContent!==rotulo)b.textContent=rotulo;
      const nome=rotulo+': '+d.nome;if(b.getAttribute('aria-label')!==nome)b.setAttribute('aria-label',nome);
      // "ocupado" continua com o foco (um botão desligado de verdade perderia); o clique não faz nada
      if(o.ocupado)b.setAttribute('aria-disabled','true');else b.removeAttribute('aria-disabled');
      b.fazer=o.ocupado?()=>{}:fazer;
      const lugarCerto=anterior?anterior.nextSibling:p.acoes.firstChild;if(b!==lugarCerto)p.acoes.insertBefore(b,lugarCerto);
      anterior=b;
    }
    const focoSumiu=[...antigos.values()].some(b=>b===document.activeElement);
    for(const b of antigos.values())b.remove();
    if(focoSumiu)p.acoes.querySelector('button')?.focus({preventScroll:true});
  }
  function criar(ul){
    const linhas=new Map();
    return {
      ul,linhas,
      mostra(lista){
        const foco=ul.contains(document.activeElement)?document.activeElement:null,linhaFoco=foco?.closest('.dl'),posFoco=linhaFoco?[...ul.children].indexOf(linhaFoco):-1;
        const ficam=new Set(lista.map(d=>d.chave));
        for(const [k,li] of linhas)if(!ficam.has(k)){linhas.delete(k);li.remove()}
        let no=ul.firstElementChild;
        for(const d of lista){
          let li=linhas.get(d.chave);
          if(!li){li=nova(d.chave);linhas.set(d.chave,li)}
          pinta(li,d);
          if(li===no)no=no.nextElementSibling;else ul.insertBefore(li,no);
        }
        if(foco&&document.activeElement!==foco){
          if(foco.isConnected)foco.focus({preventScroll:true});
          else{const li=ul.children[Math.min(posFoco,ul.children.length-1)];(li?.querySelector('button')||document.querySelector('.downloads-tabs [aria-pressed="true"]'))?.focus({preventScroll:true})}
        }
      },
      // atalho para o andamento de uma linha que já existe
      uma(d){const li=linhas.get(d.chave);if(li)pinta(li,d);return Boolean(li)}
    };
  }
  // O que fazer quando falha, em palavras simples.
  function conselho(erro){
    const e=String(erro||'');
    if(/pede login/i.test(e))return 'Entre no Archive e o download continua sozinho.';
    if(/HTTP (?:401|403|404|410)\b|não existe mais|fora do ar/i.test(e))return 'O arquivo não está mais nesse link. Veja outra opção de download na Loja.';
    if(/ENOSPC|espaço/i.test(e))return 'Libere espaço no disco ou escolha outra pasta em Ajustes, Downloads.';
    if(/EACCES|EPERM|EBUSY/i.test(e))return 'O Windows não deixou gravar. Feche o programa que usa o arquivo ou escolha outra pasta em Ajustes, Downloads.';
    if(/FTP|PS4/i.test(e))return 'Ligue o FTP no PS4 e confira o IP em Aparelhos, FTP do PS4.';
    if(/peer|metadados/i.test(e))return 'Ninguém está enviando este arquivo agora. Tente mais tarde ou veja outra opção na Loja.';
    if(/fetch|network|rede|ENOTFOUND|ECONN|ETIMEDOUT|timeout|internet|EAI_AGAIN/i.test(e))return 'Confira a internet e tente de novo. O que já baixou fica guardado.';
    return 'Tente de novo. Se repetir, veja outra opção de download na Loja.';
  }
  window.lumeListaDownloads={criar,conselho};
})();
