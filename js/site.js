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
      `<rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#07101f"/></svg>`;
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
  if (trilha) Array.from(trilha.children).forEach((img) => trilha.appendChild(img.cloneNode(true)));

  // ---------- rolagem: realce da seção atual no menu
  const links = $$('.nav a');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((l) => { const s = document.querySelector(l.getAttribute('href')); if (s) io.observe(s); });
  }
})();
