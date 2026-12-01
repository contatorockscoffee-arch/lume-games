/*
 * Acha o download mais recente de cada app nas releases do GitHub.
 *
 * 1) API do GitHub (uma chamada para os dois apps; aceita chamadas do navegador).
 *    Desktop: tag desktop-v<versão>, arquivo Lume-Homebrew-<versão>-Instalador-x64.exe (nunca o Portable).
 *    PS4:     tag ps4-v<versão>,     arquivo Lume-Games-PS4-<versão>.pkg (o completo, nunca o -atualizacao).
 *    As versões são comparadas como números (2.3.29 > 2.3.9), não pela ordem da API.
 * 2) PS4 de reserva: o servidor do Lume (/release/latest), o mesmo que o app do PS4 consulta.
 * 3) Se nada responder, o botão leva para a página de releases do GitHub.
 * O resultado fica guardado no navegador por 15 minutos (a API do GitHub limita 60 consultas/hora por IP).
 */
(function () {
  'use strict';
  const CFG = window.LUME_CONFIG || {};
  const REPO = CFG.repositorio || 'contatorockscoffee-arch/lume-games';
  const CACHE_KEY = 'lume-site-releases-v1';
  const CACHE_MS = 15 * 60 * 1000;

  const APPS = {
    desktop: {
      tag: /^desktop-v(\d+)\.(\d+)\.(\d+)$/,
      arquivo: (v) => `Lume-Homebrew-${v}-Instalador-x64.exe`,
      pagina: `https://github.com/${REPO}/releases?q=desktop-v&expanded=true`
    },
    ps4: {
      tag: /^ps4-v(\d+)\.(\d+)\.(\d+)$/,
      arquivo: (v) => `Lume-Games-PS4-${v}.pkg`,
      pagina: `https://github.com/${REPO}/releases?q=ps4-v&expanded=true`
    }
  };

  const cmp = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
  const verNums = (v) => String(v).split('.').map(Number);

  function escolher(releases, app) {
    const cand = [];
    for (const r of releases) {
      if (r.draft || r.prerelease) continue;
      const m = APPS[app].tag.exec(r.tag_name || '');
      if (!m) continue;
      const nums = [+m[1], +m[2], +m[3]];
      const versao = nums.join('.');
      const asset = (r.assets || []).find((a) => a.name === APPS[app].arquivo(versao));
      if (asset) cand.push({ nums, versao, url: asset.browser_download_url, tamanho: asset.size, data: r.published_at, nome: asset.name, fonte: 'github' });
    }
    cand.sort((a, b) => cmp(a.nums, b.nums));
    if (!cand.length) return null;
    delete cand[0].nums;
    return cand[0];
  }

  async function doGitHub() {
    const todas = [];
    for (let page = 1; page <= 3; page++) {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const lista = await r.json();
      todas.push(...lista);
      if (lista.length < 100) break;
    }
    return { desktop: escolher(todas, 'desktop'), ps4: escolher(todas, 'ps4') };
  }

  async function ps4DoServidor() {
    if (!CFG.servidorPs4) return null;
    const r = await fetch(CFG.servidorPs4 + (CFG.servidorPs4.includes('?') ? '&' : '?') + 't=' + Date.now());
    if (!r.ok) throw new Error('Servidor ' + r.status);
    const j = await r.json();
    if (!j || !/^\d+\.\d+\.\d+$/.test(j.version || '')) return null;
    const nome = APPS.ps4.arquivo(j.version);
    // O site oferece sempre o PKG completo: se o servidor anunciar um patch, troca pelo completo da mesma release.
    const completo = !/-atualizacao\.pkg$/i.test(j.url || '');
    return {
      versao: j.version,
      url: `https://github.com/${REPO}/releases/download/ps4-v${j.version}/${nome}`,
      tamanho: completo ? j.size : null,
      data: null, nome, fonte: 'servidor'
    };
  }

  function lerCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && c.desktop && c.ps4) return c;
    } catch (e) { /* sem armazenamento: segue sem cache */ }
    return null;
  }
  function gravarCache(d) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(Object.assign({ em: Date.now() }, d))); } catch (e) { /* ignora */ }
  }

  async function resolver() {
    const cache = lerCache();
    if (cache && Date.now() - cache.em < CACHE_MS) return cache;
    let res = { desktop: null, ps4: null };
    try { res = await doGitHub(); } catch (e) { console.warn('[Lume] API do GitHub indisponível:', e.message); }
    if (!res.ps4) {
      try { res.ps4 = await ps4DoServidor(); } catch (e) { console.warn('[Lume] servidor do PS4 indisponível:', e.message); }
    }
    // Se a consulta falhou mas há um resultado antigo guardado, ele ainda é melhor que nada.
    if (cache) { res.desktop = res.desktop || cache.desktop; res.ps4 = res.ps4 || cache.ps4; }
    if (res.desktop && res.ps4) gravarCache(res);
    return res;
  }

  window.LumeReleases = { resolver, APPS, REPO, verNums };
})();
