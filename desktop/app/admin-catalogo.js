// 2.9.6 (modo dono): regras do catálogo oficial, sem DOM.
// Planilha ⇄ itens do catálogo, classificação (loja, console, jogo/DLC/atualização) e conversão para os cards da Loja.
// Usado pela janela de Administração (admin-ui.js) e pela Loja (catalog-sources.js). Teste: test/test-admin-catalogo.js.
(function(){
  const COLUNAS=['Status','Fonte','Console','Loja','Tipo','Nome','Arquivo','Link','Tamanho','Formato','Código','Versão','Capa','ID','Card','Grupo'];
  const sem=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  // Nome da coluna na planilha → campo. A ordem das colunas não importa e acento/maiúscula também não.
  const SINONIMOS={
    grupoNome:['card','nome do card','titulo do card'],
    grupo:['grupo','group','id do card','id do grupo'],
    status:['status','situacao','disponivel','disponibilidade'],
    fonte:['fonte','tipo de link','origem do link','source'],
    console:['console','plataforma','platform','sistema'],
    loja:['loja','secao','store'],
    tipo:['tipo','categoria','conteudo','type','kind'],
    nome:['nome','titulo','jogo','title','name','game'],
    arquivo:['arquivo','nome do arquivo','file','filename','file name'],
    link:['link','url','magnet','endereco','download'],
    tamanho:['tamanho','size','tam'],
    formato:['formato','extensao','format','ext'],
    codigo:['codigo','title id','titleid','serial','cusa','id do jogo','game id'],
    versao:['versao','version','ver'],
    capa:['capa','cover','imagem','image','thumbnail'],
    id:['id','id lume'],
  };
  function mapaColunas(colunas){
    const mapa={};
    for(const col of colunas||[]){
      const s=sem(col);
      for(const [campo,nomes] of Object.entries(SINONIMOS))if(!(campo in mapa)&&nomes.includes(s)){mapa[campo]=col;break}
    }
    return mapa;
  }

  // ---------------------------------------------------------------- tamanhos
  const UNIDADES={b:1,byte:1,bytes:1,k:1024,kb:1024,kib:1024,m:1024**2,mb:1024**2,mib:1024**2,g:1024**3,gb:1024**3,gib:1024**3,t:1024**4,tb:1024**4,tib:1024**4};
  function lerTamanho(valor){
    if(typeof valor==='number')return Math.max(0,Math.round(valor));
    const s=String(valor??'').trim().toLowerCase().replace(/\s+/g,'');
    const m=s.match(/^([\d.,]+)([a-z]*)$/);
    if(!m)return 0;
    let num=m[1];
    const ultPonto=num.lastIndexOf('.'),ultVirg=num.lastIndexOf(',');
    if(ultPonto>=0&&ultVirg>=0)num=ultVirg>ultPonto?num.replace(/\./g,'').replace(',','.'):num.replace(/,/g,'');
    else if(ultVirg>=0)num=/,\d{3}$/.test(num)&&!m[2]?num.replace(/,/g,''):num.replace(',','.');
    else if((num.match(/\./g)||[]).length>1)num=num.replace(/\./g,'');
    const n=Number(num),u=UNIDADES[m[2]||'b'];
    return Number.isFinite(n)&&u?Math.round(n*u):0;
  }
  function mostrarTamanho(bytes){
    bytes=Number(bytes)||0;
    if(!bytes)return '';
    const u=['B','KB','MB','GB','TB'];let i=0,v=bytes;
    while(v>=1024&&i<u.length-1){v/=1024;i++}
    return (i?v.toFixed(v<10?2:1):String(v)).replace('.',',')+' '+u[i];
  }

  // ---------------------------------------------------------------- nomes e links
  function nomeDoLink(link){
    const s=String(link||'');
    const dn=s.match(/[?&]dn=([^&]+)/i);
    if(dn){try{return decodeURIComponent(dn[1].replace(/\+/g,' '))}catch{return dn[1]}}
    if(/^https?:\/\//i.test(s)){try{return decodeURIComponent(new URL(s).pathname.split('/').filter(Boolean).pop()||'')}catch{return ''}}
    return '';
  }
  const extensao=nome=>{const m=String(nome||'').toLowerCase().match(/\.(?:(7z|zip|rar)\.\d{3}|part\d+\.(rar)|([a-z0-9]{1,5}))$/);return m?(m[1]||m[2]||m[3]):''};
  function fonteDo(link,dita){
    const d=sem(dita);
    if(/torrent|magnet/.test(d))return 'torrent';
    if(/archive/.test(d))return 'archive';
    if(/^magnet:\?/i.test(link))return 'torrent';
    if(/^https?:\/\/(?:[a-z0-9-]+\.)*archive\.org\//i.test(link))return 'archive';
    return 'link';
  }
  // Id estável pelo link: reimportar a mesma linha não duplica o item.
  function idDoLink(link){
    let a=0x811c9dc5,b=0x01000193;
    for(const ch of String(link)){const c=ch.codePointAt(0);a=Math.imul(a^c,0x01000193)>>>0;b=Math.imul(b^(c*31),0x85ebca6b)>>>0}
    return 'l'+a.toString(16).padStart(8,'0')+b.toString(16).padStart(8,'0');
  }

  // ---------------------------------------------------------------- console e loja
  const CONSOLES=[
    ['ps4',/^(?:ps ?4|playstation ?4|orbis)$/],['ps5',/^(?:ps ?5|playstation ?5)$/],['ps3',/^(?:ps ?3|playstation ?3)$/],
    ['ps2',/^(?:ps ?2|playstation ?2)$/],['ps1',/^(?:ps ?1|psx|psone|ps one|playstation ?1?)$/],['psp',/^(?:psp|playstation portable)$/],
    ['snes',/^(?:snes|super nintendo|super nes|super famicom)$/],['nes',/^(?:nes|nintendo|famicom)$/],['n64',/^(?:n64|nintendo 64)$/],
    ['gba',/^(?:gba|game boy advance)$/],['gbc',/^(?:gbc|game boy color)$/],['gb',/^(?:gb|game boy)$/],['nds',/^(?:nds|ds|nintendo ds)$/],
    ['megadrive',/^(?:md|mega drive|megadrive|genesis|sega genesis)$/],['mastersystem',/^(?:sms|master system)$/],['gamegear',/^(?:gg|game gear)$/],
    ['dreamcast',/^(?:dc|dreamcast)$/],['saturn',/^(?:saturn|sega saturn)$/],['segacd',/^(?:sega ?cd|mega ?cd)$/],['sega32x',/^(?:32x|sega ?32x)$/],
    ['gamecube',/^(?:gc|ngc|gamecube|game cube)$/],['wii',/^wii$/],['3ds',/^(?:n?3ds|nintendo 3ds)$/],['pcengine',/^(?:pce|pc engine|turbografx(?: 16)?|tg16)$/],
    ['atari2600',/^(?:atari ?2600|a?2600)$/],['atari5200',/^(?:atari ?5200|a?5200)$/],['atari7800',/^(?:atari ?7800|a?7800)$/],['ngpc',/^(?:ngpc|neo ?geo pocket(?: color)?)$/],['wonderswan',/^(?:ws|wonderswan)$/],
    ['arcade',/^(?:arcade|mame|fbneo|neo ?geo)$/],['dos',/^(?:dos|ms ?dos)$/],
  ];
  function consoleDe(texto){
    const s=sem(texto);
    if(!s)return '';
    for(const [id,re] of CONSOLES)if(re.test(s))return id;
    return consolePs4({console:s})||s.replace(/\s+/g,'').slice(0,20);
  }
  // 2.9.10: jogo de PS4/PS5 nunca é ROM: vai para Compactados (ou Loja PKG, se for .pkg), mesmo que a planilha tenha dito ROMs.
  // Mesma regra de cloud/catalogo.js (test-ps4-compactado-2910.js compara as duas).
  const SEM_CONSOLE = /^(?:unknown|naoidentificado|multi|variossistemas)?$/;
  const OUTRO_USO = /ps ?[123x](?![a-z0-9])|psp|playstation ?[123](?!\d)|roms?(?![a-z])|emula|retro|classic/i;
  // 'ps4', 'ps5' ou ''. Vale o console escrito (PS4, Sony PlayStation 4, PS4 (FPKG)…); sem console, o código do jogo ou "PS4" no nome.
  function consolePs4({ console: cons, codigo, nome, arquivo, link }) {
    const c = String(cons || '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (!SEM_CONSOLE.test(c)) {
      const m = c.match(/^(?:sony)?(?:(?:ps|playstation)([45])|orbis)(.*)$/);
      return m && !/ps[123xp]|playstation[123]|rom|emul|retro|classic/.test(m[2]) ? 'ps' + (m[1] || 4) : '';
    }
    const texto = [nome, arquivo, nomeDoLink(link)].join(' ').replace(/[_.+-]+/g, ' ');
    const cod = (String(codigo || '') + ' ' + texto).match(/(?:^|[^a-z0-9])(?:(CUSA|PCAS|PLAS|PCJS|PLJS|PLJM)|PPSA) ?\d{5}(?!\d)/i);
    if (cod) return cod[1] ? 'ps4' : 'ps5';
    const m = texto.match(/(?:^|[^a-z0-9])(?:ps|playstation) ?([45])(?![a-z0-9])/i);
    return m && !OUTRO_USO.test(texto) ? 'ps' + m[1] : '';
  }
  function corrigirPs4(it) {
    if (!it || it.loja !== 'roms') return it;
    const cons = consolePs4(it);
    if (!cons) return it;
    const nomes = ['x.' + String(it.formato || ''), String(it.arquivo || ''), nomeDoLink(it.link)], tem = re => nomes.some(n => re.test(n));
    if (tem(/\.pkg$/i)) return { ...it, loja: 'pkg', console: cons };
    // torrent costuma vir sem extensão no nome: só fica em ROMs quem não tem PS4 no console e é imagem de disco ou cartucho
    if (SEM_CONSOLE.test(String(it.console || '')) && tem(/\.(?:iso|bin|cue|chd|img|cso|pbp|nes|sfc|smc|gba?|gbc|n64|z64|nds|md|gen|sms)$/i)) return it;
    return { ...it, loja: 'compactados', console: cons };
  }
  const COMPACTADO=/^(?:zip|7z|rar|tar|r\d{2,3}|z\d{2})$/;
  // pkg: PKG de PS4/PS2 (instala no PS4) · compactados: PS4 que vem compactado · roms: o resto (emulador).
  function lojaDe({loja,console:cons,formato,arquivo}){
    const dita=sem(loja);
    if(/^(?:pkg|loja pkg)$/.test(dita))return 'pkg';
    if(/compactad/.test(dita))return 'compactados';
    if(/^roms?$/.test(dita))return 'roms';
    const ext=formato||extensao(arquivo);
    if(ext==='pkg')return 'pkg';
    if((cons==='ps4'||cons==='ps5')&&COMPACTADO.test(ext))return 'compactados';
    if(cons==='ps4'||cons==='ps5')return 'pkg';
    return 'roms';
  }

  // ---------------------------------------------------------------- jogo base, DLC ou atualização
  const TIPOS={jogo:['jogo','jogo base','base','game','full game','completo'],dlc:['dlc','add on','addon','expansao','expansion','conteudo adicional'],
    atualizacao:['atualizacao','update','patch','atualizacoes','updates'],demo:['demo'],homebrew:['homebrew'],emulador:['emulador','emulator'],app:['app','aplicativo'],tema:['tema','theme']};
  function tipoDito(valor){const s=sem(valor);for(const [t,nomes] of Object.entries(TIPOS))if(nomes.includes(s))return t;return ''}
  // Código do conteúdo PS4 no nome do arquivo: EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100
  const CONTENT_ID=/\b([A-Z]{2}\d{4})-([A-Z]{4}\d{5})_\d{2}-([A-Z0-9]{16})\b/i;
  function codigoDe(texto){
    const s=String(texto||'');
    const cid=s.match(CONTENT_ID);if(cid)return cid[2].toUpperCase();
    const m=s.match(/\b(CUSA|PCAS|PLAS|PCJS|PLJS|PLJM|PPSA|SLUS|SLES|SCUS|SCES|SLPS|SLPM|SCPS|SLKA|SCKA|ULUS|ULES|UCUS|UCES|NPUG|NPEG|BLUS|BLES|BCUS|BCES)[-_ ]?(\d{3})\.?(\d{2})\b/i);
    return m?(m[1]+m[2]+m[3]).toUpperCase():'';
  }
  function versaoPkg(texto){
    const m=String(texto||'').match(/-A(\d{2})(\d{2})-V(\d{2})(\d{2})\b/i);
    return m?{app:Number(m[1])+'.'+m[2],base:m[1]+m[2]==='0100'}:null;
  }
  // Uma linha sozinha. certeza: alta (dito pela planilha, cabeçalho do PKG ou código do conteúdo) · media (palavra no nome) · baixa (palpite).
  function tipoDaLinha({tipo,arquivo,nome,categoria}){
    const dito=tipoDito(tipo);
    if(dito)return {tipo:dito,certeza:'alta',motivo:'planilha'};
    const cat=String(categoria||'').toLowerCase();
    if(cat==='gd')return {tipo:'jogo',certeza:'alta',motivo:'cabeçalho do PKG'};
    if(cat==='gp')return {tipo:'atualizacao',certeza:'alta',motivo:'cabeçalho do PKG'};
    if(cat==='ac')return {tipo:'dlc',certeza:'alta',motivo:'cabeçalho do PKG'};
    const texto=String(arquivo||'')+' '+String(nome||'');
    const v=versaoPkg(texto);
    const s=sem(texto);
    if(/\b(?:dlc|add ?on|season pass|expansion pack|expansao|unlock(?:er)?|bonus content|costume|soundtrack)\b/.test(s))return {tipo:'dlc',certeza:'media',motivo:'nome'};
    if(/\b(?:update|patch|atualizacao|hotfix|title update)\b/.test(s))return {tipo:'atualizacao',certeza:'media',motivo:'nome'};
    if(v)return v.base?{tipo:'jogo',certeza:'alta',motivo:'versão A0100 no nome'}:{tipo:'atualizacao',certeza:'alta',motivo:'versão '+v.app+' no nome'};
    if(/\b(?:homebrew)\b/.test(s))return {tipo:'homebrew',certeza:'media',motivo:'nome'};
    if(/\b(?:emulator|emulador|retroarch)\b/.test(s))return {tipo:'emulador',certeza:'media',motivo:'nome'};
    if(/\bdemo\b/.test(s))return {tipo:'demo',certeza:'media',motivo:'nome'};
    return {tipo:'jogo',certeza:'baixa',motivo:''};
  }
  // Linhas com o mesmo código: o maior arquivo sem tipo certo é o jogo base; os bem menores ficam como DLC para conferir.
  function ajustarPorCodigo(itens){
    const grupos=new Map();
    for(const it of itens)if(it.codigo&&it.loja!=='roms'){if(!grupos.has(it.codigo))grupos.set(it.codigo,[]);grupos.get(it.codigo).push(it)}
    for(const grupo of grupos.values()){
      if(grupo.length<2)continue;
      const temBase=grupo.some(i=>i.tipo==='jogo'&&i.certeza!=='baixa');
      const incertos=grupo.filter(i=>i.certeza==='baixa').sort((a,b)=>b.tamanho-a.tamanho);
      if(!incertos.length)continue;
      const maior=Math.max(...grupo.map(i=>i.tamanho||0));
      incertos.forEach((it,n)=>{
        if(!temBase&&n===0&&it.tamanho===maior){it.tipo='jogo';it.certeza='media';it.motivo='maior arquivo do código';return}
        if(maior&&it.tamanho&&it.tamanho<maior*0.25){it.tipo='dlc';it.certeza='baixa';it.motivo='bem menor que o jogo do mesmo código';}
      });
    }
    return itens;
  }

  // ---------------------------------------------------------------- planilha → itens
  const DISPONIVEL=['disponivel','ok','sim','ativo','online','yes','available','on','verificado','funcionando'];
  // destino: '' (tudo) · 'loja' (só Loja PKG e Compactados) · 'roms'.
  function importar({colunas,linhas},{destino='',varredura={}}={}){
    const mapa=mapaColunas(colunas);
    const resumo={lidas:(linhas||[]).length,itens:0,semLink:0,indisponivel:0,foraDoDestino:0,repetidos:0,invalidos:0,conferir:0,porLoja:{pkg:0,compactados:0,roms:0}};
    if(!mapa.link)return {itens:[],resumo,erro:'A planilha precisa de uma coluna Link (ou URL / Magnet).'};
    const val=(linha,campo)=>mapa[campo]?String(linha[mapa[campo]]??'').trim():'';
    const itens=[],vistos=new Set();
    for(const linha of linhas||[]){
      const link=val(linha,'link');
      if(!link){resumo.semLink++;continue}
      if(mapa.status&&!DISPONIVEL.includes(sem(val(linha,'status')))){resumo.indisponivel++;continue}
      const magnet=/^magnet:\?/i.test(link);
      if(magnet?!/[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(link):!/^https:\/\/\S+$/i.test(link)){resumo.invalidos++;continue}
      const id=val(linha,'id')||idDoLink(link);
      if(vistos.has(id)){resumo.repetidos++;continue}
      vistos.add(id);
      const vv=varredura[id]||{};
      const arquivo=val(linha,'arquivo')||vv.arquivo||nomeDoLink(link);
      const nome=val(linha,'nome')||vv.titulo||arquivo.replace(/\.[a-z0-9]{1,5}$/i,'')||'Sem nome';
      const formato=(val(linha,'formato')||vv.formato||extensao(arquivo)).toLowerCase().replace(/^\./,'');
      const cons=consoleDe(val(linha,'console'))||consolePs4({codigo:val(linha,'codigo')||vv.codigo,nome,arquivo,link})||(vv.codigo||codigoDe(arquivo+' '+nome)?(/^(?:CUSA|PCAS|PLAS|PCJS|PLJS|PLJM)/.test(vv.codigo||codigoDe(arquivo+' '+nome))?'ps4':''):'')||(formato==='pkg'?'ps4':'');
      const loja=corrigirPs4({loja:lojaDe({loja:val(linha,'loja'),console:cons,formato,arquivo}),console:cons,formato,arquivo,link}).loja;
      if(destino==='loja'&&loja==='roms'||destino==='roms'&&loja!=='roms'){resumo.foraDoDestino++;continue}
      const t=tipoDaLinha({tipo:val(linha,'tipo'),arquivo,nome,categoria:vv.categoria});
      const item={id,lojaDita:Boolean(val(linha,'loja')),nome:nome.slice(0,200),arquivo,link,fonte:fonteDo(link,val(linha,'fonte')),console:cons,loja,
        tipo:loja==='roms'&&!tipoDito(val(linha,'tipo'))?'jogo':t.tipo,certeza:loja==='roms'?'alta':t.certeza,motivo:t.motivo,
        codigo:(val(linha,'codigo')||vv.codigo||codigoDe(arquivo+' '+nome)).toUpperCase().replace(/[^A-Z0-9_-]/g,''),
        versao:val(linha,'versao')||vv.versao||(versaoPkg(arquivo)?.app||''),
        formato,tamanho:lerTamanho(val(linha,'tamanho'))||Number(vv.tamanho)||0,capa:/^https:\/\//i.test(val(linha,'capa'))?val(linha,'capa'):''};
      // 2.9.7: card juntado (colunas Grupo e Card da planilha exportada).
      const grupo=val(linha,'grupo').toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,80);
      if(grupo&&/^[a-z0-9]/.test(grupo)){item.grupo=grupo;item.grupoNome=(val(linha,'grupoNome')||item.nome).slice(0,200)}
      itens.push(item);
    }
    ajustarPorCodigo(itens);
    for(const it of itens){resumo.porLoja[it.loja]++;if(it.certeza==='baixa'&&it.loja!=='roms')resumo.conferir++}
    resumo.itens=itens.length;
    return {itens,resumo};
  }

  // ---------------------------------------------------------------- itens → planilha
  const TIPO_TEXTO={jogo:'Jogo',dlc:'DLC',atualizacao:'Atualização',demo:'Demo',homebrew:'Homebrew',emulador:'Emulador',app:'App',tema:'Tema'};
  const LOJA_TEXTO={pkg:'Loja PKG',compactados:'Compactados',roms:'ROMs'};
  const FONTE_TEXTO={torrent:'Torrent',archive:'Archive',link:'Link'};
  function linhaDoItem(it,status='Disponível'){
    return {Status:status,Fonte:FONTE_TEXTO[it.fonte]||'',Console:String(it.console||'').toUpperCase(),Loja:LOJA_TEXTO[it.loja]||'',Tipo:TIPO_TEXTO[it.tipo]||'',
      Nome:it.nome||'',Arquivo:it.arquivo||'',Link:it.link||'',Tamanho:mostrarTamanho(it.tamanho),Formato:String(it.formato||'').toUpperCase(),
      'Código':it.codigo||'','Versão':it.versao||'',Capa:/^https:\/\//i.test(it.capa||'')?it.capa:'',ID:it.id||'',Card:it.grupo?it.grupoNome||'':'',Grupo:it.grupo||''};
  }
  // Cards que a Loja mostra hoje (state.items) → linhas: uma por link. kindOf/consoleOf/urlDe vêm do app.
  const KIND_TIPO={game:'jogo',dlc:'dlc',update:'atualizacao',demo:'demo',homebrew:'homebrew',emulator:'emulador',app:'app',theme:'tema',rom:'jogo'};
  function exportarCards(cards,{kindOf=()=>'game',consoleOf=()=>'',urlDe=(c,f)=>f.url,ehCompactado=()=>false,origemDe=()=>''}={}){
    const linhas=[];
    for(const card of cards||[]){
      if(!card||card.type==='filmes')continue;
      const kind=kindOf(card);
      for(const file of card.files||[]){
        let link='';try{link=urlDe(card,file)||''}catch{}
        if(!/^(?:magnet:\?|https?:\/\/)/i.test(link))continue;
        const loja=kind==='rom'?'roms':ehCompactado(card)?'compactados':'pkg';
        const it={id:'',nome:card.title||'',arquivo:file.name||nomeDoLink(link),link,fonte:fonteDo(link,card.archiveId?'archive':''),console:consoleOf(card),loja,
          tipo:KIND_TIPO[kind]||'jogo',codigo:String(card.serial||codigoDe(file.name)||'').toUpperCase(),versao:card.version||'',
          formato:extensao(file.name||nomeDoLink(link)),tamanho:Number(file.size)||0,capa:card.cover||''};
        linhas.push({...linhaDoItem(corrigirPs4(it)),Origem:origemDe(card)});
      }
    }
    return linhas;
  }

  // ---------------------------------------------------------------- catálogo oficial → cards da Loja
  const KIND_DO_TIPO={jogo:'game',dlc:'dlc',atualizacao:'update',demo:'demo',homebrew:'homebrew',emulador:'emulator',app:'app',tema:'theme'};
  const HINT={ps4:'PS4',ps5:'PS5',ps3:'PS3',ps2:'PS2',ps1:'PS1',psp:'PSP',snes:'SNES',nes:'NES',n64:'N64',gba:'GBA',gbc:'GBC',gb:'GB',nds:'NDS',megadrive:'Mega Drive',mastersystem:'Master System',gamegear:'Game Gear',dreamcast:'Dreamcast',saturn:'Saturn',segacd:'Sega CD',sega32x:'32X',gamecube:'GameCube',wii:'Wii','3ds':'3DS',pcengine:'PC Engine',atari2600:'Atari 2600',ngpc:'Neo Geo Pocket',wonderswan:'WonderSwan',arcade:'Arcade',dos:'DOS'};
  const ORIGEM='lume-oficial';
  // Um card por link; os links juntados pelo dono (mesmo "grupo") viram um card só, com o nome e a capa do grupo.
  function paraCards(catalogo){
    const cards=[],porGrupo=new Map();
    const arquivoDe=it=>it.arquivo||nomeDoLink(it.link)||(it.nome+(it.formato?'.'+it.formato:''));
    const arquivoCard=it=>({name:arquivoDe(it),url:it.link,size:Number(it.tamanho)||0,format:String(it.formato||'').toUpperCase()});
    for(const it of ((catalogo&&catalogo.itens)||[]).map(corrigirPs4)){
      const g=it.grupo&&porGrupo.get(it.grupo);
      if(g){
        g.card.files.push(arquivoCard(it));g.card.totalSize+=Number(it.tamanho)||0;
        const f=String(it.formato||'').toUpperCase();if(f&&!g.card.formats.includes(f))g.card.formats.push(f);
        if(!g.card.cover&&it.capa){g.card.cover=it.capa;g.card.catalogCover=true}
        if(!g.card.serial&&it.codigo){g.card.serial=it.codigo;g.card.creator=it.codigo}
        // o card mostra o tipo do jogo principal quando o grupo tem um
        if(it.tipo==='jogo'&&g.tipo!=='jogo'){g.card.contentKind=it.loja==='roms'?'rom':'game';g.tipo='jogo'}
        continue;
      }
      const card={id:ORIGEM+'::'+(it.grupo?'g-'+it.grupo:it.id),sourceId:ORIGEM,title:(it.grupo&&it.grupoNome)||it.nome,type:'jogos',serial:it.codigo||'',version:it.versao||'',
        creator:[it.codigo,it.versao?'v'+it.versao:''].filter(Boolean).join(' · '),
        contentKind:it.loja==='roms'?'rom':KIND_DO_TIPO[it.tipo]||'game',platformHints:HINT[it.console]?[HINT[it.console]]:[],
        lojaConsole:it.console||'',   // 2.9.8: console marcado na Administração (filtro Console da Loja; ex.: 'cps1')
        lojaOficial:it.loja,cover:it.capa||'',catalogCover:Boolean(it.capa),
        files:[arquivoCard(it)],
        totalSize:Number(it.tamanho)||0,formats:[String(it.formato||'').toUpperCase()].filter(Boolean),addedAt:0,detailsUrl:''};
      if(it.grupo){card.grupo=it.grupo;porGrupo.set(it.grupo,{card,tipo:it.tipo})}
      cards.push(card);
    }
    return cards;
  }

  // Diferença entre o publicado e o que vai ser publicado (para o resumo antes de confirmar).
  function diferenca(antes,depois){
    const a=new Map((antes||[]).map(i=>[i.id,i])),d=new Map((depois||[]).map(i=>[i.id,i]));
    const campos=['nome','link','loja','tipo','console','codigo','versao','formato','tamanho','capa','fonte','grupo','grupoNome'];
    let entram=0,saem=0,mudam=0;
    for(const [id,it] of d){const x=a.get(id);if(!x)entram++;else if(campos.some(c=>String(x[c]??'')!==String(it[c]??'')))mudam++}
    for(const id of a.keys())if(!d.has(id))saem++;
    return {entram,saem,mudam,total:d.size};
  }
  // Só os campos que o servidor guarda.
  const paraServidor=it=>({id:it.id,nome:it.nome,arquivo:it.arquivo||'',loja:it.loja,tipo:it.tipo,fonte:it.fonte,link:it.link,console:it.console,
    codigo:it.codigo,versao:it.versao,formato:it.formato,tamanho:it.tamanho,capa:it.capa||'',...(it.grupo?{grupo:it.grupo,grupoNome:it.grupoNome||it.nome}:{})});

  const api={COLUNAS,HINT,mapaColunas,lerTamanho,mostrarTamanho,nomeDoLink,extensao,fonteDo,idDoLink,consoleDe,consolePs4,corrigirPs4,lojaDe,tipoDito,codigoDe,versaoPkg,
    tipoDaLinha,ajustarPorCodigo,importar,linhaDoItem,exportarCards,paraCards,diferenca,paraServidor,ORIGEM,TIPO_TEXTO,LOJA_TEXTO};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.lumeAdminCatalogo=api;
})();
