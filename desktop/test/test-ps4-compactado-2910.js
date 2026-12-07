// 2.9.10 — compactado de PS4 aparecia em ROMs. Agora fica em Compactados na planilha, na Loja e no servidor,
// inclusive o que já foi publicado como ROM. Dados inventados.
const assert=require('assert');const path=require('path');const {pathToFileURL}=require('url');
const A=require('../app/admin-catalogo.js'),C=require('../app/compactados.js'),P=require('../app/catalog-platforms.js');
let n=0;const mag=dn=>'magnet:?xt=urn:btih:'+String(++n).padStart(40,'0')+(dn?'&dn='+encodeURIComponent(dn):'');
const COLUNAS=['Console','Loja','Nome','Arquivo','Código','Link'];
const L=(Console,Arquivo,extra={})=>({Console,Loja:'',Nome:'Jogo Teste',Arquivo,'Código':'',Link:mag(Arquivo),...extra});
const secao=card=>{const k=P.classify(card).kind;return C.SECOES.filter(s=>C.naSecao(card,k,s)).join()};

const SIM=[L('PS4','Jogo Teste.7z'),L('Sony PlayStation 4','Jogo Teste.zip'),L('PS4 (FPKG)','Jogo Teste.rar'),L('','Jogo Teste [PS4].7z'),
  L('','Jogo_Teste_PS4.part1.rar'),L('','Jogo Teste.zip',{'Código':'CUSA99991'}),L('','Jogo Teste CUSA99991.7z.001'),
  L('PS4','Jogo Teste.7z',{Loja:'ROMs'}),L('','',{Link:mag('Jogo Teste PS4.zip')}),L('PS4','Jogo Teste v1.gb pack.rar'),L('PS5','Jogo Teste.rar',{Loja:'ROMs'}),
  L('PS4','Jogo Teste v1.05 [torrent]',{Loja:'ROMs'}),L('','Jogo Teste CUSA99991',{Loja:'ROMs'}),L('PS4','Jogo Teste.iso',{Loja:'ROMs'})];
const NAO=[L('SNES','Rom Teste.zip'),L('PS2','Rom Teste.7z'),L('PS2','Rom Teste (PS4).7z'),L('','Rom Teste.zip'),L('','Roms para PS4.zip'),
  L('','Emulador PS2 no PS4.7z'),L('CPS1','Rom Teste.zip'),L('PS2','Rom Teste.iso'),L('GBA','Rom Teste.gba'),L('','Rom Teste PS4.iso',{Loja:'ROMs'})];

(async()=>{
  const S=await import(pathToFileURL(path.join(__dirname,'..','..','cloud','catalogo.js')));
  for(const [linhas,loja,tela] of [[SIM,'compactados','compactados:jogos'],[NAO,'roms','roms']])for(const l of linhas){
    const nome=[l.Console,l.Arquivo||'(só o magnet)',l.Loja].join(' | ');
    const it=A.importar({colunas:COLUNAS,linhas:[l]}).itens[0];
    assert.strictEqual(it.loja,loja,'planilha: '+nome);
    assert.strictEqual(secao(A.paraCards({itens:[it]})[0]),tela,'Loja: '+nome);
    // publicado antes da regra, como ROM e com o console do jeito antigo
    const velho={...A.paraServidor(it),loja:'roms',console:l.Console.toLowerCase().replace(/[^a-z0-9]/g,''),codigo:l['Código']};
    assert.strictEqual(secao(A.paraCards({itens:[velho]})[0]),tela,'já publicado: '+nome);
    assert.deepStrictEqual(S.corrigirPs4(velho),A.corrigirPs4(velho),'servidor e desktop iguais: '+nome);
    assert.strictEqual(S.normalizarItem(velho).loja,loja,'servidor: '+nome);
  }
  // .pkg publicado como ROM vai para a Loja PKG; na tela vale a loja publicada, não o nome do torrent
  const pkg=A.corrigirPs4({loja:'roms',console:'ps4',arquivo:'Jogo Teste.pkg',formato:'pkg',link:''});
  assert.strictEqual(pkg.loja,'pkg');
  assert.strictEqual(secao(A.paraCards({itens:[{id:'x',nome:'Jogo Teste',loja:'pkg',tipo:'jogo',console:'ps4',link:mag('Jogo Teste rom dump.iso')}]})[0]),'pkg:jogos');
  // catálogo que a própria pessoa adicionou
  const card=(extra,arq='Jogo Teste.zip')=>({type:'jogos',sourceId:'x/archive-roms.json',title:'Jogo Teste',files:[{name:arq,url:mag(arq)}],...extra});
  assert.strictEqual(secao(card({contentKind:'rom',platformHints:['PS4']})),'compactados:jogos');
  assert.strictEqual(secao(card({serial:'CUSA99991'})),'compactados:jogos');
  assert.strictEqual(secao(card({platformHints:['SNES']})),'roms');
  assert.strictEqual(secao(card({platformHints:['PS4','PS2']})),'roms');
  // exportar a Loja atual não devolve "ROMs" para eles
  const linha=A.exportarCards([card({})],{kindOf:()=>'rom',consoleOf:()=>'PS4'})[0];
  assert.strictEqual(linha.Loja,'Compactados');
  console.log('ok: compactado de PS4 fora de ROMs (2.9.10)');
})().catch(e=>{console.error(e);process.exit(1)});
