(function () {
  'use strict';
  const CFG = window.LUME_CONFIG || {};
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  // ---------- aviso rápido
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  // ---------- Pix
  const pix = CFG.pix || {};
  let valorAtual = 0;

  function desenharQr(texto) {
    const box = $('#pixQr');
    const qr = window.qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    const n = qr.getModuleCount(), m = 3, total = n + m * 2;
    let path = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + m} ${r + m}h1v1h-1z`;
    box.innerHTML = `<svg viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#0f0d0b"/></svg>`;
  }

  function atualizarPix() {
    const ok = window.LumePix.chaveConfigurada(pix.chave);
    const box = $('#pixQr');
    $('#copiarCodigo').disabled = !ok;
    $('#copiarChave').disabled = !ok;
    if (!ok) {
      box.classList.add('empty');
      box.innerHTML = '<span>Chave Pix ainda não configurada.<br><small>Edite <code>js/config.js</code>.</small></span>';
      $('#pixChave').textContent = 'em breve';
      $('#pixLegenda').textContent = 'O QR code aparece aqui quando a chave for configurada';
      return null;
    }
    box.classList.remove('empty');
    const codigo = window.LumePix.brCode({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, descricao: pix.descricao, valor: valorAtual });
    desenharQr(codigo);
    $('#pixChave').textContent = window.LumePix.normalizarChave(pix.chave);
    $('#pixLegenda').textContent = valorAtual
      ? `Aponte a câmera do app do seu banco · ${valorAtual.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
      : 'Aponte a câmera do app do seu banco · você escolhe o valor';
    box.dataset.codigo = codigo;
    return codigo;
  }

  function montarValores() {
    const wrap = $('#pixValores');
    const valores = [0].concat((pix.valores || []).filter((v) => v > 0));
    wrap.innerHTML = '';
    for (const v of valores) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (v === valorAtual ? ' on' : '');
      b.setAttribute('aria-pressed', String(v === valorAtual));
      b.textContent = v ? `R$ ${v}` : 'Você escolhe';
      b.addEventListener('click', () => {
        valorAtual = v;
        $$('.chip', wrap).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        atualizarPix();
      });
      wrap.appendChild(b);
    }
  }

  $('#copiarCodigo').addEventListener('click', async () => {
    const codigo = atualizarPix();
    if (!codigo) return;
    toast((await copiar(codigo)) ? 'Pix copia e cola copiado. Cole no app do seu banco.' : 'Não deu para copiar. Use o QR code.');
  });
  $('#copiarChave').addEventListener('click', async () => {
    if (!window.LumePix.chaveConfigurada(pix.chave)) return;
    toast((await copiar(window.LumePix.normalizarChave(pix.chave))) ? 'Chave Pix copiada. Obrigado!' : 'Não deu para copiar a chave.');
  });

  montarValores();
  atualizarPix();
  // Para testar outra chave pelo console do navegador: LumeSite.testarPix('chave@teste.com')
  window.LumeSite = { testarPix(chave) { pix.chave = chave; return atualizarPix(); } };

  // ---------- telas (abas)
  const tabs = $$('.tabs [role="tab"]');
  function abrirAba(tab, focar) {
    tabs.forEach((t) => {
      const sel = t === tab;
      t.setAttribute('aria-selected', String(sel));
      t.tabIndex = sel ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !sel;
    });
    const alvo = tab.getAttribute('aria-controls');
    $$('.s-nav [data-for]').forEach((s) => s.classList.toggle('on', s.dataset.for === alvo));
    if (focar) tab.focus();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => abrirAba(t));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      abrirAba(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length], true);
    });
  });

  // ---------- estante de capas: a escolhida vai para o centro
  const capas = $$('.capa'), ficha = $('.ficha');
  let escolhida = capas.findIndex((c) => c.getAttribute('aria-pressed') === 'true');
  function escolher(i) {
    if (i === escolhida) return;
    ficha.style.setProperty('--lado', i > escolhida ? '24px' : '-24px');
    escolhida = i;
    capas.forEach((c, k) => {
      c.style.setProperty('--d', k - i);
      c.style.setProperty('--l', Math.abs(k - i));
      c.setAttribute('aria-pressed', String(k === i));
    });
    $('#fichaNome').textContent = capas[i].dataset.nome;
    $('#fichaConsole').textContent = capas[i].dataset.console;
    ficha.classList.remove('troca'); void ficha.offsetWidth; ficha.classList.add('troca');
  }
  capas.forEach((c, i) => {
    c.addEventListener('click', () => escolher(i));
    c.addEventListener('focus', () => { if (c.matches(':focus-visible')) escolher(i); });
    c.addEventListener('keydown', (e) => {
      const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!passo) return;
      e.preventDefault();
      if (capas[i + passo]) capas[i + passo].focus({ preventScroll: true });
    });
  });

  // ---------- downloads
  const fmtTamanho = (b) => {
    if (!b) return '—';
    const mb = b / 1048576;
    return mb >= 1024 ? (mb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' GB' : Math.round(mb).toLocaleString('pt-BR') + ' MB';
  };
  const fmtData = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR') : '—';

  function aplicar(app, info) {
    const rotulo = app === 'ps4' ? 'PKG completo' : 'Instalador .exe';
    if (!info) {
      $$(`[data-info="${app}"]`).forEach((el) => { el.textContent = `${rotulo} · ver página de versões`; });
      $(`[data-field="${app}-versao"]`).textContent = 'ver no GitHub';
      $(`[data-badge="${app}"]`).textContent = 'GitHub';
      return false;
    }
    $$(`[data-dl="${app}"]`).forEach((a) => { a.href = info.url; a.setAttribute('download', info.nome); });
    $$(`[data-info="${app}"]`).forEach((el) => { el.textContent = `${rotulo} · v${info.versao}${info.tamanho ? ' · ' + fmtTamanho(info.tamanho) : ''}`; });
    $$(`[data-file="${app}"]`).forEach((el) => { el.textContent = info.nome; });
    $(`[data-field="${app}-versao"]`).textContent = info.versao;
    $(`[data-field="${app}-tamanho"]`).textContent = fmtTamanho(info.tamanho);
    $(`[data-field="${app}-data"]`).textContent = fmtData(info.data);
    $(`[data-badge="${app}"]`).textContent = 'v' + info.versao;
    return true;
  }

  window.LumeReleases.resolver().then((r) => {
    const a = aplicar('ps4', r.ps4), b = aplicar('desktop', r.desktop);
    if (!a || !b) $('#dlStatus').innerHTML = 'Não deu para consultar a versão agora. Os botões abrem a <a href="https://github.com/' +
      window.LumeReleases.REPO + '/releases" rel="noopener">página de versões no GitHub</a>.';
  }).catch(() => { aplicar('ps4', null); aplicar('desktop', null); });

  // ---------- faixa de consoles: duplica as fotos para o loop contínuo
  const trilha = $('.marquee-track');
  if (trilha) Array.from(trilha.children).forEach((img) => { const c = img.cloneNode(true); c.className = 'copia'; trilha.appendChild(c); });

  // ---------- símbolos do controle no fundo: forma, posição em % da tela, tamanho e camada (0 longe, 1 perto)
  const FORMAS = { x: ['M5 5 19 19M19 5 5 19', 'bx'], t: ['M12 4 21 19H3Z', 'bt'], q: ['M5 5H19V19H5Z', 'bq'], o: ['M12 4a8 8 0 1 0 .01 0Z', 'bo'] };
  [['t', 41, 25, 70, 1], ['x', 49, 86, 80, 1], ['o', 24, 10, 44, 0], ['q', 80, 92, 44, 0], ['x', 55, 12, 40, 0], ['t', 63, 90, 56, 0],
    ['q', 70, 11, 74, 1], ['o', 88, 84, 100, 1], ['x', 94, 14, 60, 0], ['t', 96, 55, 44, 0], ['q', 0, 58, 38, 0], ['o', 0, 24, 34, 0]]
    .forEach(([f, x, y, t, perto], i) => {
      const e = document.createElement('span'), impar = i % 2;
      e.style.cssText = `left:${x}%;top:${y}%;width:${t}px;height:${t}px;color:var(--${FORMAS[f][1]});--o:${perto ? 0.2 : 0.12};--g:${perto ? 1.5 : 2};` +
        `--t:${11 + i % 5 * 2.3}s;--i:-${i * 3.7}s;--x:${impar ? 20 : -20}px;--r1:${impar ? -14 : 10}deg;--r2:${impar ? 16 : -18}deg`;
      e.innerHTML = `<svg viewBox="0 0 24 24"><path d="${FORMAS[f][0]}"/></svg>`;
      $('#simbolos').appendChild(e);
    });
  // Força total só no começo da página; perto de texto e listas ficam bem mais fracos.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => document.body.classList.toggle('calmo', !e.isIntersecting), { rootMargin: '-45% 0px 0px 0px' }).observe($('#topo'));
  }

  // ---------- rolagem: realce da seção atual no menu
  const links = $$('.nav a');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((l) => { const s = document.querySelector(l.getAttribute('href')); if (s) io.observe(s); });
    // no começo e no Pix nenhum item do menu fica aceso
    $$('#topo, #apoiar').forEach((s) => io.observe(s));
  }
})();
