// 3.1.8: com muita coisa na fila de torrents, o uTP abria um socket UDP por conexão e o Windows dava
// "no buffer space available" dentro de um timer: o processo principal caía com a caixa de erro.
// Confere que o motor cria o WebTorrent sem uTP e com no máximo 30 conexões por torrent, e que esse
// erro de rede é reconhecido como passageiro (main.js não deixa ele derrubar o app). Sem Electron.
// Uso: node test/test-torrent-buffer-318.js [caminho-do-torrent-engine.js]  (o caminho serve para testar o código antigo)
const path=require('path'),assert=require('assert'),EventEmitter=require('events');
const arquivo=path.resolve(process.argv[2]||path.join(__dirname,'..','torrent-engine.js'));
const motor=require(arquivo);
(async()=>{
  try{
    const handlers={};let opcoes=null;
    class WebTorrentFalso{constructor(o){opcoes=o}add(){return Object.assign(new EventEmitter(),{name:'Jogo Teste',files:[],done:false})}}
    motor.registerTorrentEngine({
      ipcMain:{handle:(nome,fn)=>{handlers[nome]=fn}},
      app:{getPath:()=>require('os').tmpdir()},getWindow:()=>null,
      loadWebTorrent:async()=>({default:WebTorrentFalso})
    });
    await handlers['torrent-add']({},{magnet:'magnet:?xt=urn:btih:'+'0'.repeat(40)+'&dn=Jogo+Teste',directory:require('os').tmpdir()});
    assert.ok(opcoes,'o motor devia criar o cliente WebTorrent pelo carregador do teste');
    assert.strictEqual(opcoes.utp,false,'uTP devia estar desligado (abre um socket UDP por conexão)');
    assert.ok(opcoes.maxConns>0&&opcoes.maxConns<=30,'conexões por torrent deviam ser no máximo 30 (veio '+opcoes.maxConns+')');
    assert.ok(opcoes.dht&&opcoes.tracker,'DHT e trackers continuam ligados');
    assert.strictEqual(typeof motor.erroDeRedePassageiro,'function','falta erroDeRedePassageiro');
    assert.ok(motor.erroDeRedePassageiro(new Error('no buffer space available')),'"no buffer space available" é passageiro');
    assert.ok(motor.erroDeRedePassageiro(Object.assign(new Error('x'),{code:'ENOBUFS'})),'ENOBUFS é passageiro');
    assert.ok(!motor.erroDeRedePassageiro(new TypeError('Cannot read properties of undefined')),'erro de programa não pode ser escondido');
    console.log('ok: torrent sem uTP, até 30 conexões, e falta de buffer de rede não derruba o app');
  }catch(e){console.error('FALHOU:',e.message);process.exitCode=1}
})();
