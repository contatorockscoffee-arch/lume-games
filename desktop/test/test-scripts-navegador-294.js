// 2.9.4 — todo arquivo de app/*.js precisa abrir como <script> comum do navegador.
// `node --check` não basta: um `await` solto no topo do arquivo passa no Node (que trata como módulo), mas o
// navegador recusa o arquivo inteiro. Foi o que quebrou a tela Capas (owner-capas.js) antes desta versão.
const fs=require('fs');const path=require('path');const vm=require('vm');const assert=require('assert');
const dir=path.join(__dirname,'..','app');
const falhas=[];
for(const nome of fs.readdirSync(dir).filter(n=>n.endsWith('.js'))){
  try{new vm.Script(fs.readFileSync(path.join(dir,nome),'utf8'),{filename:nome})}
  catch(e){falhas.push(nome+': '+e.message)}
}
assert.deepStrictEqual(falhas,[],'arquivos que o navegador não abre:\n'+falhas.join('\n'));
console.log('test-scripts-navegador-294: ok');
