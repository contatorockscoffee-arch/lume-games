// 2.5.0: galeria de avatares do Lume (desenhos próprios, sem personagens de terceiros).
// Cada avatar é um SVG 64×64: fundo redondo em degradê nas cores do Lume + um desenho simples.
// O id (ex.: "lume-controle") é o que vai para o perfil na conta Lume.
(function(){
  const G={ // degradês de fundo
    ciano:['#63e6ff','#1676ff'],roxo:['#a35cff','#5b2bd6'],rosa:['#ff6fd0','#c2186b'],verde:['#6dfba0','#139c5c'],
    laranja:['#ffc46b','#ff6b3d'],noite:['#2d3f7a','#0b1430'],aqua:['#5cf2d6','#0f8aa8'],vinho:['#ff7b8f','#7a1a52']
  };
  const W='#ffffff',D='#0b1430';
  // Cada desenho recebe a cor clara (W) e a escura (D).
  const ART={
    controle:`<rect x="12" y="24" width="40" height="20" rx="10" fill="${W}"/><rect x="19" y="31" width="9" height="3" rx="1.5" fill="${D}"/><rect x="22" y="28" width="3" height="9" rx="1.5" fill="${D}"/><circle cx="40" cy="31" r="2.4" fill="${D}"/><circle cx="45" cy="35" r="2.4" fill="${D}"/>`,
    arcade:`<rect x="20" y="16" width="24" height="34" rx="4" fill="${W}"/><rect x="24" y="20" width="16" height="11" rx="2" fill="${D}"/><circle cx="28" cy="39" r="3" fill="${D}"/><circle cx="36" cy="38" r="2" fill="${D}"/><circle cx="40" cy="41" r="2" fill="${D}"/>`,
    estrela:`<path d="M32 13l5.4 11.6 12.6 1.5-9.3 8.7 2.5 12.5L32 41.1 20.8 47.3l2.5-12.5-9.3-8.7 12.6-1.5z" fill="${W}"/><circle cx="28" cy="31" r="1.8" fill="${D}"/><circle cx="36" cy="31" r="1.8" fill="${D}"/><path d="M28.5 36q3.5 2.6 7 0" stroke="${D}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
    robo:`<rect x="31" y="11" width="2" height="7" fill="${W}"/><circle cx="32" cy="11" r="2.6" fill="${W}"/><rect x="17" y="18" width="30" height="26" rx="7" fill="${W}"/><circle cx="25.5" cy="30" r="4" fill="${D}"/><circle cx="38.5" cy="30" r="4" fill="${D}"/><rect x="25" y="38" width="14" height="2.5" rx="1.2" fill="${D}"/><rect x="13" y="26" width="4" height="9" rx="2" fill="${W}"/><rect x="47" y="26" width="4" height="9" rx="2" fill="${W}"/>`,
    gato:`<path d="M18 22l4-9 7 6h6l7-6 4 9v13c0 8-7 13-14 13s-14-5-14-13z" fill="${W}"/><circle cx="26" cy="31" r="2.3" fill="${D}"/><circle cx="38" cy="31" r="2.3" fill="${D}"/><path d="M30 36h4l-2 2.3z" fill="${D}"/><path d="M16 36h8M16 39h8M40 36h8M40 39h8" stroke="${D}" stroke-width="1.2" opacity=".5"/>`,
    raposa:`<path d="M14 18l10 6h16l10-6-4 16c-2 8-8 13-14 13s-12-5-14-13z" fill="${W}"/><path d="M24 38q8 8 16 0l-8 9z" fill="${D}" opacity=".18"/><circle cx="26" cy="31" r="2.3" fill="${D}"/><circle cx="38" cy="31" r="2.3" fill="${D}"/><circle cx="32" cy="40" r="2.2" fill="${D}"/>`,
    fantasma:`<path d="M18 46V30a14 14 0 0 1 28 0v16l-4.7-4-4.6 4-4.7-4-4.7 4-4.6-4z" fill="${W}"/><rect x="24" y="27" width="5" height="7" rx="2.5" fill="${D}"/><rect x="35" y="27" width="5" height="7" rx="2.5" fill="${D}"/>`,
    alien:`<path d="M32 14c10 0 17 7 17 15 0 10-9 20-17 20s-17-10-17-20c0-8 7-15 17-15z" fill="${W}"/><path d="M20 29c3-1 7 1 8 5-3 1-7-1-8-5zM44 29c-3-1-7 1-8 5 3 1 7-1 8-5z" fill="${D}"/><path d="M29 42h6" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/>`,
    foguete:`<path d="M32 10c7 6 9 15 8 26H24c-1-11 1-20 8-26z" fill="${W}"/><circle cx="32" cy="24" r="4" fill="${D}"/><path d="M24 30l-6 10h7zM40 30l6 10h-7z" fill="${W}"/><path d="M27 38h10l-2 8c-1 3-5 3-6 0z" fill="#ffbe44"/>`,
    planeta:`<circle cx="32" cy="32" r="13" fill="${W}"/><ellipse cx="32" cy="33" rx="23" ry="6.5" fill="none" stroke="${W}" stroke-width="3" transform="rotate(-18 32 33)"/><circle cx="27" cy="28" r="3" fill="${D}" opacity=".25"/><circle cx="36" cy="36" r="2" fill="${D}" opacity=".25"/>`,
    lua:`<path d="M38 12a20 20 0 1 0 14 30A17 17 0 0 1 38 12z" fill="${W}"/><circle cx="30" cy="35" r="2" fill="${D}"/><path d="M33 41q4 2 7-1" stroke="${D}" stroke-width="1.8" fill="none" stroke-linecap="round"/><circle cx="48" cy="18" r="1.5" fill="${W}"/><circle cx="52" cy="26" r="1" fill="${W}"/>`,
    raio:`<path d="M36 10L19 36h11l-4 18 19-28H34z" fill="${W}"/>`,
    coroa:`<path d="M15 42l-2-20 10 8 9-14 9 14 10-8-2 20z" fill="${W}"/><rect x="15" y="43" width="34" height="5" rx="2" fill="${W}"/><circle cx="32" cy="35" r="2.5" fill="${D}"/><circle cx="23" cy="37" r="1.8" fill="${D}"/><circle cx="41" cy="37" r="1.8" fill="${D}"/>`,
    polvo:`<path d="M18 32a14 14 0 0 1 28 0v4c0 3-2 5-5 5H23c-3 0-5-2-5-5z" fill="${W}"/><path d="M21 40q-3 7 1 10M27 41q-1 7 2 9M37 41q1 7-2 9M43 40q3 7-1 10" stroke="${W}" stroke-width="3.4" fill="none" stroke-linecap="round"/><circle cx="27" cy="31" r="2.3" fill="${D}"/><circle cx="37" cy="31" r="2.3" fill="${D}"/>`,
    panda:`<circle cx="20" cy="20" r="6" fill="${D}"/><circle cx="44" cy="20" r="6" fill="${D}"/><circle cx="32" cy="34" r="16" fill="${W}"/><ellipse cx="25.5" cy="32" rx="4.5" ry="5.5" fill="${D}" transform="rotate(-20 25.5 32)"/><ellipse cx="38.5" cy="32" rx="4.5" ry="5.5" fill="${D}" transform="rotate(20 38.5 32)"/><circle cx="26" cy="32" r="1.4" fill="${W}"/><circle cx="38" cy="32" r="1.4" fill="${W}"/><ellipse cx="32" cy="40" rx="2.8" ry="2" fill="${D}"/>`,
    cacto:`<rect x="27" y="14" width="10" height="34" rx="5" fill="${W}"/><path d="M27 34h-6a4 4 0 0 1-4-4v-6" stroke="${W}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M37 30h6a4 4 0 0 0 4-4v-5" stroke="${W}" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="21" y="46" width="22" height="6" rx="2" fill="${D}" opacity=".35"/><circle cx="30" cy="24" r="1.4" fill="${D}"/><circle cx="34" cy="24" r="1.4" fill="${D}"/>`
  };
  const LIST=[
    ['controle','Controle','ciano'],['arcade','Fliperama','roxo'],['estrela','Estrela','laranja'],['robo','Robô','aqua'],
    ['gato','Gato','rosa'],['raposa','Raposa','laranja'],['fantasma','Fantasminha','noite'],['alien','Alienígena','verde'],
    ['foguete','Foguete','noite'],['planeta','Planeta','roxo'],['lua','Lua','noite'],['raio','Raio','ciano'],
    ['coroa','Coroa','vinho'],['polvo','Polvo','rosa'],['panda','Panda','verde'],['cacto','Cacto','aqua']
  ];
  function svg(id,size){
    const item=LIST.find(([k])=>'lume-'+k===id)||LIST[0];
    const [k,,g]=item,[a,b]=G[g];
    const gid='g'+k+Math.random().toString(36).slice(2,7);
    return '<svg viewBox="0 0 64 64" width="'+(size||64)+'" height="'+(size||64)+'" aria-hidden="true"><defs><linearGradient id="'+gid+'" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient></defs>'+
      '<circle cx="32" cy="32" r="32" fill="url(#'+gid+')"/>'+ART[k]+'</svg>';
  }
  window.lumeAvatars={list:LIST.map(([k,name])=>({id:'lume-'+k,name})),svg,has:id=>LIST.some(([k])=>'lume-'+k===id)};
})();
