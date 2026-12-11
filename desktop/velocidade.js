// 2.9.6: reconexão quando a velocidade despenca (ex.: Archive baixando a 10-20 MB/s e caindo
// para menos de 1 MB/s depois de um tempo). A mesma regra existe no PS4 em
// ps4/SDL2/lume_velocidade.h; mudou aqui, mude lá.
//
// Por que não é o vigia antigo (que fazia reconectar sem parar):
//  - a velocidade é a média dos últimos 10 s, não um pico instantâneo;
//  - "boa velocidade" = a melhor média do download inteiro (todas as conexões);
//  - só reconecta depois de 30 s seguidos abaixo de 30% dessa marca, com a conexão
//    já aquecida (20 s) e a marca de pelo menos 1 MB/s;
//  - se reconectar não ajudou (a conexão nova não passou da metade da marca em 60 s),
//    a espera até a próxima reconexão dobra (1 → 2 → 4 … até 15 min); ajudou, volta a 1 min;
//  - conexão em que o servidor ignorou o Range (200) não reconecta por lentidão:
//    cada reconexão baixaria de novo o trecho já salvo.
// 3.4.2: o Archive começa num pico (ex.: 120 MB/s) e cada conexão nova volta bem abaixo dele (ex.: 20 MB/s)
// e vai caindo. Antes isso contava como "não ajudou" (abaixo da metade do pico) e a espera subia até 15 min,
// com o download parado a 300 KB/s. Agora a conexão nova que ficou 4x mais rápida que a lenta AJUDOU: a espera
// volta a 1 min e a marca passa a ser a velocidade dessa conexão (o pico antigo não volta).
const JANELA_MS=10000,MIN_JANELA_MS=5000;
function createSlowWatch({ratio=0.30,lowForMs=30000,warmupMs=20000,minBest=1024*1024,
  cooldownMs=60000,maxCooldownMs=15*60000,evalMs=60000}={}){
  let best=0,cooldown=cooldownMs,lastReconnect=-Infinity,pendingEval=false,lowSpeed=0;
  let connStart=0,connBest=0,lowSince=0,samples=[],enabled=true,evaluated=true;
  function evaluate(){
    if(evaluated)return;evaluated=true;
    if(!pendingEval)return;pendingEval=false;
    if(connBest>=best*0.5)cooldown=cooldownMs;
    else if(lowSpeed>0&&connBest>=lowSpeed*4){cooldown=cooldownMs;best=connBest}   // ajudou, mas o pico antigo não volta: nova marca
    else cooldown=Math.min(maxCooldownMs,cooldown*2);
  }
  return {
    // Início de cada conexão. canReconnect=false quando o servidor ignorou o Range.
    start(now,{canReconnect=true}={}){
      connStart=now;connBest=0;lowSince=0;samples=[{t:now,b:0}];enabled=canReconnect;evaluated=false;
    },
    // bytes = total recebido nesta conexão. Devolve true quando é hora de reconectar.
    sample(now,bytes){
      samples.push({t:now,b:bytes});
      while(samples.length>2&&now-samples[1].t>=JANELA_MS)samples.shift();
      const first=samples[0],dt=now-first.t;
      if(dt<MIN_JANELA_MS)return false;
      const speed=(bytes-first.b)/(dt/1000);
      const age=now-connStart;
      if(age>=warmupMs){
        if(speed>connBest)connBest=speed;
        if(speed>best)best=speed;
      }
      if(age>=evalMs)evaluate();
      if(!enabled||age<warmupMs||best<minBest||speed>=best*ratio){lowSince=0;return false}
      if(!lowSince)lowSince=now;
      if(now-lowSince<lowForMs||now-lastReconnect<cooldown)return false;
      evaluate();
      lastReconnect=now;pendingEval=true;lowSince=0;lowSpeed=speed;
      return true;
    },
    get best(){return best},
    get cooldown(){return cooldown}
  };
}
module.exports={createSlowWatch};
