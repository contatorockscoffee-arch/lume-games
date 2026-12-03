// Seleção em massa dos cards visíveis da Loja. A página atual pode ter até 150 itens.
(function(){
  const selected=new Set();
  const q=(s,r=document)=>r.querySelector(s);
  const cards=()=>[...document.querySelectorAll('#grid .media-card')];
  function update(){
    for(const card of cards()){
      const on=selected.has(card.dataset.id),mark=card.querySelector('.queue-select');
      if(mark){mark.classList.toggle('active',on);mark.textContent=on?'✓':'';mark.setAttribute('aria-checked',String(on))}
      card.classList.toggle('queue-selected',on);
    }
    const count=q('#selectionCount');if(count)count.textContent=selected.size+(selected.size===1?' selecionado':' selecionados');
  }
  function addMark(card){
    if(card.querySelector('.queue-select'))return;
    const mark=document.createElement('span');mark.className='queue-select';mark.dataset.queueSelect=card.dataset.id;
    mark.setAttribute('role','checkbox');mark.setAttribute('tabindex','0');mark.setAttribute('aria-label','Selecionar para a fila');
    const toggle=event=>{event.preventDefault();event.stopPropagation();const id=card.dataset.id;if(selected.has(id))selected.delete(id);else selected.add(id);update()};
    mark.addEventListener('click',toggle);mark.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){toggle(event)}});
    card.append(mark);
  }
  function decorate(){
    const visible=new Set(cards().map(card=>card.dataset.id));
    for(const id of selected)if(!visible.has(id))selected.delete(id);
    cards().forEach(addMark);update()
  }
  function primaryFile(item){return (item.files||[]).find(file=>file.source==='original'&&file.size)||item.files?.[0]}
  q('#selectVisible')?.addEventListener('click',()=>{cards().forEach(card=>selected.add(card.dataset.id));update();showToast(selected.size+' itens selecionados nesta página.')});
  q('#clearSelection')?.addEventListener('click',()=>{selected.clear();update()});
  q('#queueSelected')?.addEventListener('click',()=>{
    let added=0,missing=0;
    for(const id of selected){const item=state.items.find(candidate=>candidate.id===id),file=item&&primaryFile(item);if(!item||!file){missing++;continue}if(enqueueDesktopDownload(item,file,{quiet:true}))added++}
    selected.clear();update();
    if(added)showToast(added+' item(ns) adicionados à fila'+(missing?' · '+missing+' sem arquivo':'')+'.');
    else showToast(missing?'Os selecionados não têm arquivo direto para baixar.':'Nenhum item novo foi adicionado.');
  });
  const grid=q('#grid');if(grid)new MutationObserver(()=>queueMicrotask(decorate)).observe(grid,{childList:true});
  window.lumeQueueSelection={selected,decorate,clear:()=>{selected.clear();update()}};
  queueMicrotask(decorate);
})();
