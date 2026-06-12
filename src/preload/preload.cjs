const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("audioTrimmer", {
  openAudio() {
    return ipcRenderer.invoke("audio:open");
  },
  saveSelection(selection) {
    return ipcRenderer.invoke("audio:save", selection);
  },
  onExportProgress(callback) {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on("audio:export-progress", listener);
    return () => ipcRenderer.removeListener("audio:export-progress", listener);
  },
});
