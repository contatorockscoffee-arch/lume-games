// Fotos dos consoles para o PKG: reduz as fotos recortadas (preview/maquete/fotos-consoles, PNG sem fundo)
// para caber em 320x240 e grava em assets/consoles/<pasta>.png + CREDITOS.txt (licenças do Wikimedia Commons).
// Uso (na pasta ps4-sdl-retro): <electron.exe> tools\retro\pack-consoles.js
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'preview', 'maquete', 'fotos-consoles');
const OUT = path.join(ROOT, 'assets', 'consoles');
const MAXW = 320, MAXH = 240;
const SKIP = new Set(['famicom', 'superfamicom']); // alternativas japonesas: ficam fora do pacote por enquanto
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ show: false, webPreferences: { webSecurity: false } });
  await win.loadURL('about:blank');
  const credits = JSON.parse(fs.readFileSync(path.join(SRC, 'creditos.json'), 'utf8'));
  let total = 0, n = 0;
  for (const f of fs.readdirSync(SRC).filter(f => f.endsWith('.png'))) {
    const k = f.slice(0, -4); if (SKIP.has(k)) continue;
    const url = 'file:///' + path.join(SRC, f).replace(/\\/g, '/');
    const b64 = await win.webContents.executeJavaScript(`(async () => {
      const im = new Image(); im.src = ${JSON.stringify(url)}; await im.decode();
      const s = Math.min(1, ${MAXW} / im.naturalWidth, ${MAXH} / im.naturalHeight);
      // reduz em etapas de no máximo 2x (fica mais nítido que uma redução direta)
      let src = im, w = im.naturalWidth, h = im.naturalHeight; const tw = Math.round(w * s), th = Math.round(h * s);
      while (w / 2 > tw) { const c = document.createElement('canvas'); c.width = Math.round(w / 2); c.height = Math.round(h / 2);
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); src = c; w = c.width; h = c.height; }
      const c = document.createElement('canvas'); c.width = tw; c.height = th; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, tw, th);
      return c.toDataURL('image/png').split(',')[1];
    })()`);
    const buf = Buffer.from(b64, 'base64'); fs.writeFileSync(path.join(OUT, f), buf); total += buf.length; n++;
  }
  const lines = ['Fotos dos consoles (Lume Games)', '',
    'Fotos do Wikimedia Commons, com fundo removido e tamanho reduzido para o app.',
    'As fotos com licença CC BY-SA continuam sob a mesma licença (CC BY-SA) nesta versão recortada.',
    'Nomes e aparelhos são marcas dos respectivos fabricantes; o Lume Games não tem ligação com eles.', ''];
  for (const c of credits.filter(c => !SKIP.has(c.console)).sort((a, b) => a.console.localeCompare(b.console)))
    lines.push(`${c.console}: "${c.file}" - ${c.artist || 'autor no link'} - ${c.license} - ${c.page}`);
  fs.writeFileSync(path.join(OUT, 'CREDITOS.txt'), lines.join('\r\n') + '\r\n');
  console.log(`${n} fotos, ${(total / 1024).toFixed(0)} KB em ${OUT}`);
  app.quit();
});
