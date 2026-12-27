const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nobetAPI", {
  loadState: () => ipcRenderer.invoke("state:load"),
  saveState: (state) => ipcRenderer.invoke("state:save", state),
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (config) => ipcRenderer.invoke("config:save", config),
  exportState: () => ipcRenderer.invoke("state:export"),
  importState: () => ipcRenderer.invoke("state:import"),
  syncPull: () => ipcRenderer.invoke("sync:pull"),
  syncPush: (payload) => ipcRenderer.invoke("sync:push", payload),
  syncHealth: () => ipcRenderer.invoke("sync:health"),
  saveBinary: (payload) => ipcRenderer.invoke("sheet:save", payload),
  printPage: () => ipcRenderer.invoke("sheet:print"),
  platform: process.platform,
});
