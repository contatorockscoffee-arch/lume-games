// Porta livre para os testes: quem escolhe é o sistema. Porta sorteada podia já estar em uso, e o teste falhava sem o servidor ter defeito.
import net from 'node:net';
export const portaLivre=()=>new Promise((ok,nao)=>{const s=net.createServer().once('error',nao).listen(0,()=>{const {port}=s.address();s.close(()=>ok(port))})});
