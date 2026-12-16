// Ajustes: uma lista de linhas (nome à esquerda, valor de agora à direita). A linha muda o valor na hora ou abre o seu quadro
// (section[data-ajuste] do index.html). Bola, Esc ou "‹ Ajustes" voltam para a lista.
(function(){
  const q=(s,r=document)=>r.querySelector(s),pagina=q('#settingsPage'),lista=q('#settingsLinhas'),colunas=q('#settingsColumns'),voltarBtn=q('#settingsVoltar'),titulo=q('#settingsHeading');
  const prefs=()=>typeof preferences==='undefined'?{}:preferences,som=()=>window.lumeSom.ajuste,tema=()=>window.lumeTema;
  let aberto='',veioDe='';
  const textoSom=()=>som().mudo||!som().volume?'Mudo':'Volume '+som().volume;
  function mudaSom(novo){window.lumeSom.muda(novo,true);pintaSom();pinta();window.lumeSom.toca('mover')}
  function mudaTema(d){const o=tema().OPCOES.map(x=>Array.isArray(x)?x[0]:x.id||x),i=o.indexOf(tema().escolha);tema().muda(o[(i+d+o.length)%o.length]);pinta()}
  // [id, nome, valor(), o que faz ao abrir, o que faz com esquerda/direita]
  const LINHAS=[
    ['tema','Tema',()=>tema().nome,()=>mudaTema(1),d=>mudaTema(d)],
    ['bigpicture','Big Picture',()=>window.lumeShell.bigPicture?'Ligado':'Tela cheia para usar com controle'],
    ['modotv','Modo TV',()=>window.lumeSala?.ativo?'Ligado':'Streamings, filmes e jogos numa tela só',()=>window.lumeSala.ativo?window.lumeSala.inicio():window.lumeSala.liga()],
    ['som','Som do menu',textoSom,null,d=>{const v=Math.max(0,Math.min(10,som().volume+d));mudaSom({volume:v,mudo:false})}],
    ['fundo','Fundo animado',()=>window.lumeFundo.ligado?'Ligado':'Desligado',()=>{window.lumeFundo.liga(!window.lumeFundo.ligado);pinta()},()=>{window.lumeFundo.liga(!window.lumeFundo.ligado);pinta()}],
    ['conta','Conta Lume',()=>window.lumeCloudUi?.status.email||'Perfil, saves e aparelhos conectados'],
    ['aparelhos','Aparelhos',()=>'FTP do PS4, Conectar PS4 e Conectar Bartop',()=>window.lumeNav.show('aparelhos')],
    ['downloads','Downloads',()=>prefs().downloadDirectory||'Pasta padrão'],
    ['capas','Catálogo e capas',()=>'Capas prontas, atualizadas com o Lume'],
    ['emuladores','Emuladores',()=>'Controle, botões, imagem e pasta das ROMs'],
    ['controles','Controle e teclado',()=>'O que cada botão faz'],
    ['archive','Internet Archive',()=>'Login para arquivos que pedem conta'],
    ['atualizacoes','Atualizações',()=>'Versão '+(q('#updateCurrent').textContent||'')+(q('#updateInstallNow').hidden?'':', tem uma nova pronta')],
    ['admin','Administração',()=>'Catálogo, capas e publicação',()=>window.lumeNav.show('admin')]
  ];
  for(const [id,nome,,,passo] of LINHAS){
    const b=document.createElement('button');b.type='button';b.className='linha focusable'+(id==='admin'?' owner-only':'');b.dataset.linha=id;
    const forte=document.createElement('strong'),valor=document.createElement('span');forte.textContent=nome;b.append(forte,valor);
    if(passo){b.dataset.passo='';b.addEventListener('lume-passo',e=>passo(e.detail))}
    lista.append(b);
  }
  function pinta(){
    if(pagina.hidden)return;
    for(const [id,,valor] of LINHAS){const no=q('[data-linha="'+id+'"] span',lista),v=String(valor()||'');if(no.textContent!==v){no.textContent=v;no.title=v}}
  }
  lista.addEventListener('click',e=>{
    const b=e.target.closest('[data-linha]');if(!b)return;
    const l=LINHAS.find(x=>x[0]===b.dataset.linha);
    if(l[3])l[3]();else abrir(l[0]);
  });
  function mostra(id){
    aberto=id;lista.hidden=Boolean(id);voltarBtn.hidden=!id;
    for(const s of colunas.querySelectorAll('[data-ajuste]'))s.classList.toggle('aberto',s.dataset.ajuste===id);
    titulo.textContent=id?LINHAS.find(x=>x[0]===id)[1]:'Ajustes';
    window.scrollTo({top:0});
  }
  // Abre um quadro de qualquer lugar do app; foco = o campo que interessa.
  async function abrir(id,foco){
    const outra=window.lumeNav.current!=='configuracoes',origem=outra?window.lumeNav.current:'',doEmu=window.lumeEmulacao.ativo;
    if(outra){if(doEmu){if(!await window.lumeNav.show('configuracoes'))return}else window.lumeNav.show('configuracoes')}   // saindo do modo emulação, pergunta antes
    veioDe=doEmu?'':origem;
    mostra(id);pintaSom();
    const quadro=q('[data-ajuste="'+id+'"]',colunas),alvo=foco&&q(foco,quadro);
    if(alvo?.checkVisibility())alvo.focus();else (window.lumePad.firstIn(quadro)||voltarBtn).focus({preventScroll:true});
  }
  function voltar(){
    if(!aberto)return false;
    const id=aberto,origem=veioDe;veioDe='';mostra('');pinta();
    if(origem)window.lumeNav.show(origem);else q('[data-linha="'+id+'"]',lista)?.focus({preventScroll:true});
    return true;
  }
  voltarBtn.addEventListener('click',voltar);
  // ---------- som do menu
  const volume=q('#somVolume'),mudo=q('#somMudo');
  function pintaSom(){volume.value=som().volume;mudo.checked=Boolean(som().mudo);q('#somVolumeValor').textContent=som().volume}
  volume.addEventListener('input',()=>mudaSom({volume:Number(volume.value),mudo:false}));
  mudo.addEventListener('change',()=>mudaSom({mudo:mudo.checked}));
  q('#accountProfile').addEventListener('click',()=>window.lumeProfile.open());
  // Trocar de aba volta para a lista; entrar de novo começa por ela.
  window.lumeNav.onChange((view,antes)=>{if(view==='configuracoes'){if(aberto&&!veioDe)mostra('');pinta()}else if(antes==='configuracoes'&&aberto&&!veioDe)mostra('')});
  window.lumeAjustes={abrir,voltar,pinta,get aberto(){return aberto}};
})();
