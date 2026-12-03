// Gera os assets do Lume Games PS4: atlas de fonte, capas fictícias, logo e catálogo.
// Uso (na pasta ps4-sdl):  <electron.exe> tools/gen-assets      (log em tools/gen-assets/gen.log)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const LOG = path.join(__dirname, 'gen.log');
fs.writeFileSync(LOG, '');
const log = (m) => fs.appendFileSync(LOG, m + '\n');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false, width: 800, height: 600, webPreferences: { nodeIntegration: true, contextIsolation: false } });
    win.webContents.on('console-message', (e) => log('[page] ' + (e.message || '')));
    await win.loadFile(path.join(__dirname, 'gen.html'));
    log('pagina carregada');
    const out = await win.webContents.executeJavaScript('window.generate()');
    log(out);
    log('OK');
  } catch (e) { log('FALHOU ' + (e && e.stack || e)); process.exitCode = 1; }
  app.quit();
});
