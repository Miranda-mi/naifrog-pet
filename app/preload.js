const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("petBridge", {
  onKey: (cb) => ipcRenderer.on("key", (_, label) => cb(label)),
  onCursor: (cb) => ipcRenderer.on("cursor", (_, p) => cb(p)),
  onScale: (cb) => ipcRenderer.on("scale", (_, s) => cb(s)),
  onHookStatus: (cb) => ipcRenderer.on("hook-status", (_, s) => cb(s)),
  onFirstRun: (cb) => ipcRenderer.on("first-run", () => cb()),
  hover: (over) => ipcRenderer.send("hover", over),
  dragStart: (p) => ipcRenderer.send("drag-start", p),
  dragEnd: () => ipcRenderer.send("drag-end"),
  openSettings: () => ipcRenderer.send("open-settings"),
  menu: () => ipcRenderer.send("open-menu"),
  quit: () => ipcRenderer.send("request-quit")
});