// Todo arquivo que o servidor importa (import ... from './x.js') precisa estar no COPY do Dockerfile.
// Em 2026-12-10 o tv-listas.js ficou de fora: o Railway não subiu a versão nova (ERR_MODULE_NOT_FOUND).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const copiados=new Set(fs.readFileSync(path.join(here,'Dockerfile'),'utf8').split('\n').filter(l=>/^COPY\s/.test(l)).flatMap(l=>l.trim().split(/\s+/).slice(1,-1)));
const faltam=[],vistos=new Set();
function segue(arq){
  if(vistos.has(arq))return;vistos.add(arq);
  if(!copiados.has(arq))faltam.push(arq);
  const src=fs.readFileSync(path.join(here,arq),'utf8');
  for(const m of src.matchAll(/(?:import|export)[^'"]*?from\s*['"]\.\/([^'"]+)['"]/g))segue(m[1]);
}
segue('server.js');
if(faltam.length){console.error('fora do Dockerfile: '+faltam.join(', '));process.exit(1)}
console.log('test-dockerfile: ok ('+vistos.size+' arquivos)');
