/* Tema do site: escuro (começa assim, como nos apps) ou claro. Carrega no <head>, para a página já abrir na cor certa. */
(function () {
  'use strict';
  const CHAVE = 'lume-site-tema';
  let claro = false;
  try { claro = localStorage.getItem(CHAVE) === 'claro'; } catch (e) { /* sem armazenamento: fica no escuro */ }

  function aplicar() {
    document.documentElement.classList.toggle('claro', claro);
    document.querySelector('meta[name="theme-color"]').content = claro ? '#f3f1ee' : '#0f0d0b';
    const b = document.getElementById('trocaTema');
    if (!b) return;
    b.title = claro ? 'Usar o tema escuro' : 'Usar o tema claro';
    b.setAttribute('aria-label', b.title);
  }

  aplicar();
  document.addEventListener('DOMContentLoaded', () => {
    aplicar();
    document.getElementById('trocaTema').addEventListener('click', () => {
      claro = !claro;
      try { localStorage.setItem(CHAVE, claro ? 'claro' : 'escuro'); } catch (e) { /* vale só nesta visita */ }
      aplicar();
    });
  });
})();
