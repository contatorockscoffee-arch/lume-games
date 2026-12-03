const path = require('node:path');
const fs = require('node:fs').promises;

function registerTorrentEngine({ ipcMain, app, getWindow }) {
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
    if (!client) {
      const module = await import('webtorrent');
      const WebTorrent = module.default || module.WebTorrent || module;
      client = new WebTorrent({dht:true,tracker:true});
    }
    return client;
  }
  const snapshot = job => ({ id: job.id, name: job.name, progress: job.torrent.progress || 0, downloaded: job.torrent.downloaded || 0, total: job.torrent.length || 0, speed: job.torrent.downloadSpeed || 0, peers: job.torrent.numPeers || 0, paused: job.paused, done: job.torrent.done, error: job.error || '' });
  ipcMain.handle('torrent-add', async (_event, { magnet, directory } = {}) => {
    if (typeof magnet !== 'string' || !/^magnet:\?/i.test(magnet)) throw new Error('Magnet inválido.');
    const target = directory || path.join(app.getPath('downloads'), 'Lume');
    await fs.mkdir(target,{recursive:true});
    // Falha cedo e informa a unidade correta, antes de o WebTorrent alocar peças.
    try { const s=await fs.statfs(target); const free=Number(s.bavail)*Number(s.bsize); if(free<1024*1024*1024) throw new Error(`Pouco espaço livre em ${path.parse(target).root}: ${Math.floor(free/1048576)} MB disponíveis.`); } catch(e) { if(e.code!=='ENOSYS') throw e; }
    const torrent = (await getClient()).add(enrichMagnet(magnet), { path: target });
    const job = { id: `torrent:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, name: 'Obtendo metadados…', torrent, paused: false, metadataTimer: null };
    jobs.set(job.id, job);
    const publish = () => send(snapshot(job));
    const stopMetadataTimer=()=>{if(job.metadataTimer){clearTimeout(job.metadataTimer);job.metadataTimer=null}};
    torrent.on('metadata', () => { stopMetadataTimer(); job.name = torrent.name || 'Torrent'; publish(); });
    torrent.on('wire', publish); torrent.on('download', publish); torrent.on('done', ()=>{stopMetadataTimer();publish()});
    torrent.on('error', error => { stopMetadataTimer(); job.error = error.message; publish(); });
    // Evita a fila ficar eternamente em “Obtendo metadados” quando o swarm não existe.
    job.metadataTimer=setTimeout(()=>{if(!torrent.ready&&!(torrent.files||[]).length){job.error='Não foi possível obter os metadados: nenhum peer respondeu.';publish()}},90000);
    publish();
    return { id: job.id };
  });
  ipcMain.handle('torrent-list', () => [...jobs.values()].map(snapshot));
  ipcMain.handle('torrent-pause', (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; job.paused = true; if(typeof job.torrent.pause==='function')job.torrent.pause(); if(job.torrent.swarm?.pause)job.torrent.swarm.pause(); send(snapshot(job)); return true; });
  ipcMain.handle('torrent-resume', (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; job.paused = false; if(typeof job.torrent.resume==='function')job.torrent.resume(); if(job.torrent.swarm?.resume)job.torrent.swarm.resume(); send(snapshot(job)); return true; });
  ipcMain.handle('torrent-remove', async (_event, id) => { const job = jobs.get(String(id)); if (!job) return false; if(job.metadataTimer)clearTimeout(job.metadataTimer); jobs.delete(String(id)); await new Promise(resolve=>{try{job.torrent.destroy({destroyStore:false},resolve)}catch{resolve()}}); send({id:String(id),removed:true}); return true; });
}

module.exports = { registerTorrentEngine };
