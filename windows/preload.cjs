const { contextBridge, ipcRenderer } = require('electron');

if (location.pathname === '/ui/index.html') {
  contextBridge.exposeInMainWorld('collection', {
    request: (command, data) => ipcRenderer.invoke('collection', command, data),
    subscribe: handler => ipcRenderer.on('changed', (_, state) => handler(state)),
  });
} else if (location.pathname === '/web/index.html') {
  contextBridge.exposeInMainWorld('desktop', {
    postMessage: message => ipcRenderer.send('pet', message),
    onCall(callback) {
      let clip;
      ipcRenderer.on('call', (_, method, ...args) => {
        if (method === 'sound' && !args[0] && clip) clip.pause();
        if (method !== 'clip') return callback(method, ...args);
        clip?.pause();
        clip = new Audio(args[0]);
        clip.onplaying = () => callback('talk', true);
        clip.onpause = clip.onended = clip.onerror = () => callback('talk', false);
        clip.play().catch(() => callback('talk', false));
      });
      navigator.getBattery?.().then(battery => {
        const update = () => callback('battery', !battery.charging && battery.level <= 0.2);
        battery.onchargingchange = battery.onlevelchange = update;
        update();
      }).catch(() => {});
    },
  });
  addEventListener('pointerdown', () => ipcRenderer.send('pressed', true), true);
  for (const event of ['pointerup', 'pointercancel']) {
    addEventListener(event, () => ipcRenderer.send('pressed', false), true);
  }
}
