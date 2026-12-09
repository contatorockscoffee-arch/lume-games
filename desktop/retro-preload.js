// Ponte da janela do jogo (player) com o processo principal. Só fala do jogo aberto nesta janela.
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('lumeRetro',{
  info:()=>ipcRenderer.invoke('retro-player-info'),
  cover:()=>ipcRenderer.invoke('retro-player-cover'),
  readSram:()=>ipcRenderer.invoke('retro-sram-read'),
  writeSram:data=>ipcRenderer.invoke('retro-sram-write',data),
  readState:slot=>ipcRenderer.invoke('retro-state-read',slot),
  writeState:(data,slot,thumb)=>ipcRenderer.invoke('retro-state-write',data,slot,thumb),
  listStates:()=>ipcRenderer.invoke('retro-state-list'),
  exit:()=>ipcRenderer.invoke('retro-player-exit'),
  setFullscreen:on=>ipcRenderer.invoke('retro-player-fullscreen',Boolean(on)),
  setVideo:(consoleId,patch)=>ipcRenderer.invoke('retro-video-set',consoleId,patch),
  buttonsGet:()=>ipcRenderer.invoke('retro-buttons-get'),
  buttonsSet:data=>ipcRenderer.invoke('retro-buttons-set',data),
  onFlush:callback=>ipcRenderer.on('retro-flush',()=>callback())
});
