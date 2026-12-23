const path = require('node:path');
const fs = require('node:fs').promises;
const { volumesParaExtrair } = require('./app/compactados.js');

// 3.1.8: com muitos torrents na fila, o uTP (utp-native) abria um socket UDP por conexão e o Windows
// esgotava os buffers: "no buffer space available" estourava dentro de um timer e derrubava o processo
// principal. Sem uTP o WebTorrent usa TCP (mesmos peers, sem um socket novo por tentativa), e cada
// torrent abre no máximo 30 conexões (padrão 55). Vale para todo cliente WebTorrent do app.
const OPCOES_WEBTORRENT = Object.freeze({ dht: true, tracker: true, utp: false, maxConns: 30 });
// Rede sem recurso (buffer, sockets) é passageira: não pode derrubar o app inteiro.
function erroDeRedePassageiro(error) {
  const texto = String(error?.code || '') + ' ' + String(error?.message || error || '');
  return /ENOBUFS|no buffer space|EMFILE|too many open files|EADDRINUSE|EADDRNOTAVAIL/i.test(texto);
}

// 2.9.7: extract = extrair ao terminar (7-Zip). Compactados: zip, 7z, rar, tar e volumes divididos.
// A extração vai para "<nome> - Extraído" ao lado do download; os arquivos baixados ficam como estão.
// createClient/extractArchive/openPath podem ser trocados no teste (test/test-compactados-297.js).
function registerTorrentEngine({ ipcMain, app, getWindow, extractTool, extractArchive, openPath, createClient, loadWebTorrent, confereDestino = () => {} }) {
  let client;
  const jobs = new Map();
  const defaultTrackers = [
    'udp://tracker.opentrackr.org:1337/announce',
    'udp://open.stealth.si:80/announce',
    'udp://tracker.torrent.eu.org:451/announce',
    'udp://exodus.desync.com:6969/announce',
    'wss://tracker.openwebtorrent.com'
  ];
  function enrichMagnet(value) {
    const magnet = String(value);
    // Os magnets do catálogo normalmente têm apenas btih + nome; sem tr não há
    // descoberta rápida de peers em redes onde o bootstrap DHT é bloqueado.
    if (/[&?]tr=/i.test(magnet)) return magnet;
    return magnet + defaultTrackers.map(tracker => `&tr=${encodeURIComponent(tracker)}`).join('');
  }
  const send = payload => { const window = getWindow(); if (window && !window.isDestroyed()) window.webContents.send('torrent-progress', payload); };
  async function getClient() {
    if (!client && createClient) client = await createClient();
    if (!client) {
      const module = loadWebTorrent ? await loadWebTorrent() : await import('webtorrent');
      const WebTorrent = module.default || module.WebTorrent || module;
      client = new WebTorrent({ ...OPCOES_WEBTORRENT });
    }
    return client;
  }
  const snapshot = job => ({ id: job.id, name: job.name, progress: job.torrent.progress || 0, downloaded: job.torrent.downloaded || 0, total: job.torrent.length || 0, speed: job.torrent.downloadSpeed || 0, peers: job.torrent.numPeers || 0, paused: job.paused, done: job.torrent.done, error: job.error || '', extract: Boolean(job.extract), extractState: job.extractState || '', extractPath: job.extractPath || '', extractError: job.extractError || '' });
  const safeName = name => String(name || 'Torrent').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'Torrent';
  async function freePath(base) {
    for (let i = 0; i < 1000; i++) {
      const candidate = base + (i ? ' (' + i + ')' : '');
      try { await fs.stat(candidate); } catch (error) { if (error.code === 'ENOENT') return candidate; throw error; }
    }
    throw new Error('Não foi possível escolher a pasta da extração.');
  }
  // Roda uma vez por torrent, quando ele termina. Erro na extração não apaga o que foi baixado.
  async function extractJob(job, publish) {
    if (!job.extract || job.extractState) return;
    const names = (job.torrent.files || []).map(file => file.path || file.name).filter(Boolean);
    const volumes = volumesParaExtrair(names);
    if (!volumes.length) { job.extractState = 'nada'; publish(); return; }
    job.extractState = 'extraindo'; publish();
    try {
      const destination = await freePath(path.join(job.target, safeName(String(job.torrent.name || '').replace(/[.](?:zip|7z|rar|tar)$/i, '')) + ' - Extraído'));
      const staging = destination + ' (extraindo)';
      await fs.rm(staging, { recursive: true, force: true });
      await fs.mkdir(staging, { recursive: true });
      for (const volume of volumes) await extractArchive(extractTool(), path.join(job.target, volume), staging);
      await fs.rename(staging, destination);
      job.extractState = 'extraido'; job.extractPath = destination;
    } catch (error) {
      job.extractState = 'erro'; job.extractError = error.message || String(error);
    }
    publish();
  }
  ipcMain.handle('torrent-add', async (_event, { magnet, directory, extract } = {}) => {
    if (typeof magnet !== 'string' || !/^magnet:\?/i.test(magnet)) throw new Error('Magnet inválido.');
    if (directory) confereDestino(directory);
    const target = directory || path.join(app.getPath('downloads'), 'Lume');
    await fs.mkdir(target,{recursive:true});
    // Falha cedo e informa a unidade correta, antes de o WebTorrent alocar peças.
    try { const s=await fs.statfs(target); const free=Number(s.bavail)*Number(s.bsize); if(free<1024*1024*1024) throw new Error(`Pouco espaço livre em ${path.parse(target).root}: ${Math.floor(free/1048576)} MB disponíveis.`); } catch(e) { if(e.code!=='ENOSYS') throw e; }
    const torrent = (await getClient()).add(enrichMagnet(magnet), { path: target });
    const job = { id: `torrent:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, name: 'Obtendo metadados…', torrent, paused: false, metadataTimer: null, target, extract: Boolean(extract) && typeof extractArchive === 'function' };
    jobs.set(job.id, job);
    const publish = () => send(snapshot(job));
    const stopMetadataTimer=()=>{if(job.metadataTimer){clearTimeout(job.metadataTimer);job.metadataTimer=null}};
    torrent.on('metadata', () => { stopMetadataTimer(); job.name = torrent.name || 'Torrent'; publish(); });
    torrent.on('wire', publish); torrent.on('download', publish); torrent.on('done', ()=>{stopMetadataTimer();publish();extractJob(job, publish)});
    torrent.on('error', error => { stopMetadataTimer(); job.error = error.message; publish(); });
    // Evita a fila ficar eternamente em “Obtendo metadados” quando o swarm não existe.
    job.metadataTimer=setTimeout(()=>{if(!torrent.ready&&!(torrent.files||[]).length){job.error='Não foi possível obter os metadados: nenhum peer respondeu.';publish()}},90000);
    publish();
    return { id: job.id };
  });
  ipcMain.handle('torrent-list', () => [...jobs.values()].map(snapshot));
  ipcMain.handle('torrent-open-extracted', (_event, id) => { const job = jobs.get(String(id)); if (!job || job.extractState !== 'extraido' || !openPath) return false; openPath(job.extractPath); return true; });
  ipcMain.handle('torrent-pause', (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; job.paused = true; if(typeof job.torrent.pause==='function')job.torrent.pause(); if(job.torrent.swarm?.pause)job.torrent.swarm.pause(); send(snapshot(job)); return true; });
  ipcMain.handle('torrent-resume', (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; job.paused = false; if(typeof job.torrent.resume==='function')job.torrent.resume(); if(job.torrent.swarm?.resume)job.torrent.swarm.resume(); send(snapshot(job)); return true; });
  ipcMain.handle('torrent-remove', async (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; if(job.metadataTimer)clearTimeout(job.metadataTimer); jobs.delete(String(id)); await new Promise(resolve=>{try{job.torrent.destroy({destroyStore:false},resolve)}catch{resolve()}}); send({id:String(id),removed:true}); return true; });
}

module.exports = { registerTorrentEngine, OPCOES_WEBTORRENT, erroDeRedePassageiro };
