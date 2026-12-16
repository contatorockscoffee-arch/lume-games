// Modo TV: cada bloco abre o programa certo, com o perfil que guarda o login.
const assert=require('assert'),path=require('path');
const {destino,STREAMINGS}=require('../sala-destinos');
const env={'ProgramFiles(x86)':'C:\\Program Files (x86)',ProgramFiles:'C:\\Program Files',LOCALAPPDATA:'C:\\Users\\teste\\AppData\\Local'};
const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',KODI='C:\\Program Files\\Kodi\\kodi.exe';
const tem=(...lista)=>f=>lista.includes(f);

for(const id of ['netflix','prime','disney','max']){
  const d=destino(id,{env,existe:tem(EDGE),perfil:'P'});
  assert.strictEqual(d.exe,EDGE);assert.strictEqual(d.mouse,true);
  assert.ok(d.args.includes('--app='+STREAMINGS[id].url));
  assert.ok(d.args.includes('--start-fullscreen')&&d.args.includes('--user-data-dir=P'));
  assert.ok(!d.args.some(a=>/kiosk|inprivate/i.test(a)),'kiosk do Edge esquece o login');
  assert.ok(STREAMINGS[id].url.startsWith('https://'));
}
assert.deepStrictEqual(destino('filmes',{env,existe:tem(EDGE,KODI),perfil:'P'}),{exe:KODI,args:['-fs'],mouse:false});
assert.deepStrictEqual(destino('filmes',{env,existe:tem(EDGE),perfil:'P'}),{falta:'kodi'});
assert.strictEqual(destino('netflix',{env,existe:()=>false,perfil:'P'}).falta,'edge');
// a tela não escolhe o que roda: só os blocos conhecidos
for(const ruim of ['','calc','__proto__','constructor','https://example.com'])assert.strictEqual(destino(ruim,{env,existe:()=>true,perfil:'P'}),null,ruim);
console.log('test-sala-destinos: ok');
