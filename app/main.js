const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, shell, systemPreferences } = require("electron");
const path = require("path");
const fs = require("fs");

const APP_NAME = "奶蛙桌宠";
const BASE = { w: 340, h: 300 };
const state = {
  win: null,
  tray: null,
  scale: 1,
  hidden: false,
  dragging: null,
  clickThrough: true,
  hookReady: false,
  hookStarted: false,
  hookMessage: "",
  firstRun: true
};

const storePath = () => path.join(app.getPath("userData"), "naifrog-pet.json");
function loadStore() {
  try { return JSON.parse(fs.readFileSync(storePath(), "utf8")); } catch { return {}; }
}
function saveStore(patch) {
  const next = Object.assign(loadStore(), patch);
  try { fs.mkdirSync(path.dirname(storePath()), { recursive: true }); fs.writeFileSync(storePath(), JSON.stringify(next, null, 2)); } catch {}
}

function iconPath() {
  const p = path.join(__dirname, "build", "icon.png");
  return fs.existsSync(p) ? p : null;
}

function defaultPosition(size) {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: Math.round(wa.x + wa.width - size.w - 36), y: Math.round(wa.y + wa.height - size.h - 24) };
}

function createWindow() {
  const stored = loadStore();
  state.scale = stored.scale || 1;
  const size = { w: Math.round(BASE.w * state.scale), h: Math.round(BASE.h * state.scale) };
  let pos = stored.x != null ? { x: stored.x, y: stored.y } : defaultPosition(size);
  const onScreen = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return pos.x < a.x + a.width - 40 && pos.x + size.w > a.x + 40 &&
           pos.y < a.y + a.height - 40 && pos.y + size.h > a.y + 40;
  });
  if (!onScreen) pos = defaultPosition(size);

  state.win = new BrowserWindow({
    width: size.w,
    height: size.h,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  state.win.setAlwaysOnTop(true, "screen-saver");
  state.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  state.win.setIgnoreMouseEvents(true, { forward: true });
  state.win.loadFile("renderer.html");
  state.win.once("ready-to-show", () => {
    state.win.showInactive();
    setTimeout(() => {
      if (!state.win) return;
      state.win.webContents.send("scale", state.scale);
      state.win.webContents.send("hook-status", { ok: state.hookReady, message: state.hookMessage || "" });
      const stored = loadStore();
      if (!stored.seen) {
        state.win.webContents.send("first-run");
        saveStore({ seen: true });
      }
    }, 700);
  });
  state.win.on("closed", () => { state.win = null; });
}

// ---------------------------------------------------------------- input

// libuiohook 在 macOS 上创建的是 active event tap（kCGEventTapOptionDefault），
// 需要的是「辅助功能」权限，而不是「输入监控」。没权限时 hook_run() 直接返回
// UIOHOOK_ERROR_AXAPI_DISABLED；而 uIOhook.start() 是异步的、不会抛异常，
// 所以必须自己用 AXIsProcessTrusted 判断，否则界面会显示"已开启"但一个键都收不到。
function axTrusted() {
  if (process.platform !== "darwin") return true;
  try { return systemPreferences.isTrustedAccessibilityClient(false); } catch (e) { return false; }
}

// 用户去设置里勾上权限后不需要重启 App：轮询到已授权就自己把钩子挂上。
let axWatchTimer = null;
function watchAccessibility() {
  if (process.platform !== "darwin" || axWatchTimer) return;
  axWatchTimer = setInterval(() => {
    if (!axTrusted()) return;
    clearInterval(axWatchTimer);
    axWatchTimer = null;
    startKeyHook(true);
  }, 2000);
}

function startKeyHook(retry) {
  if (state.hookStarted && !retry) return;
  if (!axTrusted()) {
    notifyHook(false, "需要「辅助功能」权限：系统设置 → 隐私与安全性 → 辅助功能 → 勾选 NaiFrogPet");
    try { systemPreferences.isTrustedAccessibilityClient(true); } catch (e) {}
    watchAccessibility();
    return;
  }
  let hook;
  try {
    hook = require("uiohook-napi");
  } catch (e) {
    console.warn("uiohook-napi unavailable:", e.message);
    notifyHook(false, "未安装 uiohook-napi，键盘监听不可用");
    return;
  }
  const { uIOhook, UiohookKey } = hook;
  const labels = {};
  try {
    Object.keys(UiohookKey).forEach((k) => {
      const v = UiohookKey[k];
      if (typeof v === "number") labels[v] = k.length === 1 ? k : k.replace("Arrow", "").replace("Numpad", "N");
    });
  } catch {}

  uIOhook.on("mouseup", () => {
    if (state.dragging && state.win) {
      const b = state.win.getBounds();
      state.dragging = null;
      saveStore({ x: b.x, y: b.y });
    }
  });

  uIOhook.on("keydown", (e) => {
    if (!state.win || state.hidden) return;
    const label = labels[e.keycode] || "·";
    state.win.webContents.send("key", label);
  });

  state.hookStarted = true;
  try {
    uIOhook.start();
    notifyHook(true, "");
  } catch (e) {
    state.hookStarted = false;
    notifyHook(false, "全局键盘监听启动失败，请确认已授予「辅助功能」权限");
  }
}

function notifyHook(ok, message) {
  state.hookReady = ok;
  state.hookMessage = message;
  // 落盘一份状态，方便排查"给了权限但没反应"（读 userData/naifrog-pet.json 即可看到）
  saveStore({ hookOk: !!ok, hookMsg: message || "" });
  if (state.win) state.win.webContents.send("hook-status", { ok, message });
  if (state.tray) buildTrayMenu();
}

// ---------------------------------------------------------------- cursor

let cursorTimer = null;
function startCursorLoop() {
  clearInterval(cursorTimer);
  cursorTimer = setInterval(() => {
    if (!state.win || state.hidden) return;
    const c = screen.getCursorScreenPoint();
    const b = state.win.getBounds();
    if (state.dragging) {
      const dx = c.x - state.dragging.cx;
      const dy = c.y - state.dragging.cy;
      state.win.setBounds({ x: state.dragging.wx + dx, y: state.dragging.wy + dy, width: b.width, height: b.height });
      return;
    }
    state.win.webContents.send("cursor", { x: c.x - b.x, y: c.y - b.y, sx: c.x, sy: c.y });
  }, 33);
}

ipcMain.on("hover", (_, over) => {
  if (!state.win || state.dragging) return;
  const wantThrough = !over;
  if (wantThrough !== state.clickThrough) {
    state.clickThrough = wantThrough;
    state.win.setIgnoreMouseEvents(wantThrough, { forward: true });
  }
});

ipcMain.on("drag-start", (_, p) => {
  if (!state.win) return;
  const b = state.win.getBounds();
  state.dragging = { cx: p.sx, cy: p.sy, wx: b.x, wy: b.y };
});

ipcMain.on("drag-end", () => {
  if (!state.win) return;
  const b = state.win.getBounds();
  state.dragging = null;
  saveStore({ x: b.x, y: b.y });
});

function openSettings() {
  if (process.platform === "darwin") {
    // libuiohook 用 active event tap，缺的是「辅助功能」，不是「输入监控」
    shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility");
  } else if (process.platform === "win32") {
    shell.openExternal("ms-settings:privacy-broadfilesystemaccess");
  }
}
ipcMain.on("open-settings", openSettings);

ipcMain.on("request-quit", () => app.quit());

ipcMain.on("open-menu", () => {
  if (state.tray) state.tray.popUpContextMenu();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (state.win) { state.win.showInactive(); state.win.setAlwaysOnTop(true, "screen-saver"); }
  });
}

// ---------------------------------------------------------------- tray

function buildTrayMenu() {
  if (!state.tray) return;
  const scaleItems = [0.75, 1, 1.25, 1.5].map((s) => ({
    label: (state.scale === s ? "✓ " : "   ") + Math.round(s * 100) + "%",
    click: () => applyScale(s)
  }));
  const menu = Menu.buildFromTemplate([
    { label: state.hidden ? "显示奶蛙" : "躲起来", click: toggleHidden },
    { type: "separator" },
    { label: "大小", submenu: scaleItems },
    { label: "回到右下角", click: resetPosition },
    { type: "separator" },
    { label: "键盘监听：" + (state.hookReady ? "已开启" : "未开启"), enabled: false },
    { label: "打开辅助功能设置…", click: openSettings },
    { type: "separator" },
    { label: "退出", click: () => app.quit() }
  ]);
  state.tray.setContextMenu(menu);
}

function applyScale(s) {
  if (!state.win) return;
  state.scale = s;
  saveStore({ scale: s });
  const b = state.win.getBounds();
  const w = Math.round(BASE.w * s), h = Math.round(BASE.h * s);
  state.win.setBounds({ x: Math.round(b.x + (b.width - w) / 2), y: Math.round(b.y + b.height - h), width: w, height: h });
  state.win.webContents.send("scale", s);
  buildTrayMenu();
}

function resetPosition() {
  if (!state.win) return;
  const b = state.win.getBounds();
  const p = defaultPosition({ w: b.width, h: b.height });
  state.win.setBounds({ x: p.x, y: p.y, width: b.width, height: b.height });
  saveStore({ x: p.x, y: p.y });
}

function toggleHidden() {
  if (!state.win) return;
  state.hidden = !state.hidden;
  if (state.hidden) state.win.hide(); else state.win.showInactive();
  buildTrayMenu();
}

// ---------------------------------------------------------------- app

app.whenReady().then(() => {
  app.setName(APP_NAME);
  if (process.platform === "darwin" && app.dock) app.dock.hide();

  createWindow();
  startKeyHook();
  startCursorLoop();

  const trayIconPath = iconPath();
  if (trayIconPath) {
    const img = nativeImage.createFromPath(trayIconPath).resize({ width: 22, height: 22 });
    state.tray = new Tray(img);
    state.tray.setToolTip(APP_NAME);
  }
  buildTrayMenu();

  // keep on top when other apps take focus
  setInterval(() => {
    if (state.win && !state.hidden) state.win.setAlwaysOnTop(true, "screen-saver");
  }, 4000);
});

app.on("window-all-closed", () => { /* keep running in the tray */ });
app.on("activate", () => { if (!state.win) createWindow(); });