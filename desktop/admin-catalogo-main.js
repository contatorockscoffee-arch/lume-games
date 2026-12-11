// 2.9.6 (modo dono): ponte entre a janela de Administração do catálogo e o PC.
// Planilha (abrir/salvar .xlsx/.csv), varredura de links e escolha de imagem de capa. Tudo só com o modo dono ligado.
const fsp = require('fs/promises');
const path = require('path');
const { escreverXlsx, lerPlanilha } = require('./planilha');
const { varrer, criarLeitorMagnet } = require('./varredura');

function registerAdminCatalogo({ ipcMain, dialog, getWindow, allowed, fetchImpl = fetch, createTorrentClient }) {
  const exigir = () => { if (!allowed()) throw new Error('Só o modo dono usa a Administração do catálogo.'); };
  let magnet = null;
  const leitor = () => magnet || (magnet = criarLeitorMagnet({ createClient: createTorrentClient }));

  ipcMain.handle('admin-planilha-salvar', async (_e, { colunas, linhas, nome } = {}) => {
    exigir();
    if (!Array.isArray(colunas) || !Array.isArray(linhas)) throw new Error('Planilha vazia.');
    const escolha = await dialog.showSaveDialog(getWindow(), {
      title: 'Salvar planilha do catálogo', defaultPath: String(nome || 'catalogo-lume.xlsx').replace(/[<>:"/\\|?*]/g, '_'),
      filters: [{ name: 'Planilha do Excel', extensions: ['xlsx'] }],
    });
    if (escolha.canceled || !escolha.filePath) return { canceled: true };
    const destino = /\.xlsx$/i.test(escolha.filePath) ? escolha.filePath : escolha.filePath + '.xlsx';
    await fsp.writeFile(destino, escreverXlsx(colunas.map(String), linhas));
    return { path: destino, linhas: linhas.length };
  });

  ipcMain.handle('admin-planilha-abrir', async () => {
    exigir();
    const escolha = await dialog.showOpenDialog(getWindow(), {
      title: 'Importar planilha para o catálogo', properties: ['openFile'],
      filters: [{ name: 'Planilha (Excel ou CSV)', extensions: ['xlsx', 'csv', 'txt'] }],
    });
    if (escolha.canceled || !escolha.filePaths[0]) return { canceled: true };
    const arquivo = escolha.filePaths[0];
    const stat = await fsp.stat(arquivo);
    // Sem limite de linhas; só o teto de arquivo que o Node consegue ler de uma vez.
    if (stat.size > 1900 * 1024 * 1024) throw new Error('Planilha maior que 1,9 GB: divida em duas e importe uma de cada vez (modo "Juntar ao rascunho").');
    return { nome: path.basename(arquivo), ...lerPlanilha(await fsp.readFile(arquivo), arquivo) };
  });

  ipcMain.handle('admin-varrer', async (_e, link, opcoes = {}) => {
    exigir();
    return varrer(String(link || ''), { fetchImpl, magnet: leitor(), tempo: Math.min(120000, Math.max(10000, Number(opcoes.tempo) || 60000)) });
  });
  // 3.5.0: torrent de coleção: a lista inteira de arquivos (com o índice de cada um), sem baixar nenhum jogo.
  ipcMain.handle('admin-colecao-ler', async (_e, link) => {
    exigir();
    const m = String(link || '');
    if (!/^magnet:\?/i.test(m)) throw new Error('Isso não é um magnet.');
    return leitor().ler(m, { tempo: 120000 });
  });
  ipcMain.handle('admin-varrer-parar', () => { if (magnet) { magnet.fechar(); magnet = null; } return true; });

  ipcMain.handle('admin-capa-arquivo', async () => {
    exigir();
    const escolha = await dialog.showOpenDialog(getWindow(), {
      title: 'Escolher imagem de capa', properties: ['openFile'],
      filters: [{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    });
    if (escolha.canceled || !escolha.filePaths[0]) return { canceled: true };
    const arquivo = escolha.filePaths[0];
    const dados = await fsp.readFile(arquivo);
    if (dados.length > 3 * 1024 * 1024) throw new Error('A imagem passa de 3 MB.');
    return { nome: path.basename(arquivo), tipo: path.extname(arquivo).slice(1).toLowerCase().replace('jpeg', 'jpg'), dados };
  });

  // Fonte de capa do dono: endereço com {codigo} ou {nome}. Confere se a imagem existe antes de usar.
  ipcMain.handle('admin-capa-testar', async (_e, url) => {
    exigir();
    if (!/^https:\/\/\S+$/i.test(String(url || ''))) return { ok: false };
    try {
      const r = await fetchImpl(url, { method: 'GET', headers: { 'user-agent': 'Lume-Homebrew-Desktop (capas do dono)', range: 'bytes=0-15' }, signal: AbortSignal.timeout(15000) });
      const tipo = r.headers.get('content-type') || '';
      try { await r.body?.cancel(); } catch {}
      return { ok: (r.status === 200 || r.status === 206) && /^image\//i.test(tipo) };
    } catch { return { ok: false }; }
  });

  return { fechar: () => { if (magnet) magnet.fechar(); } };
}

module.exports = { registerAdminCatalogo };
