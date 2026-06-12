import path from "node:path";

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
} from "electron";

import { AudioService } from "./audio-service.mjs";
import {
  installAppProtocol,
  registerAppScheme,
} from "./app-protocol.mjs";
import { registerIpcHandlers } from "./ipc.mjs";
import { createLogger } from "./logger.mjs";
import { runProcess } from "./process-runner.mjs";

registerAppScheme(protocol);

let mainWindow = null;
let audioService = null;
let logger = null;
let cleanupRequested = false;

async function resolveAudioBinaryPaths() {
  if (app.isPackaged) {
    return {
      ffmpegPath: path.join(
        process.resourcesPath,
        "bin",
        "ffmpeg.exe",
      ),
      ffprobePath: path.join(
        process.resourcesPath,
        "bin",
        "ffprobe.exe",
      ),
    };
  }

  const [{ default: ffmpegPath }, { default: ffprobeStatic }] =
    await Promise.all([
      import("ffmpeg-static"),
      import("ffprobe-static"),
    ]);
  return {
    ffmpegPath,
    ffprobePath: ffprobeStatic.path,
  };
}

const createWindow = () => {
  const preloadPath = path.resolve(
    import.meta.dirname,
    "..",
    "preload",
    "preload.cjs",
  );
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 760,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    title: "音频剪切工具",
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url !== "app://bundle/index.html") event.preventDefault();
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  void mainWindow.loadURL("app://bundle/index.html");
};

function getMainWindow() {
  return mainWindow;
}

async function startApplication() {
  app.setAppUserModelId("com.local.audio-trimmer");
  Menu.setApplicationMenu(null);

  logger = createLogger({
    logDirectory: path.join(
      app.getPath("appData"),
      "音频剪切工具",
      "logs",
    ),
  });
  logger.info("应用启动");

  const binaryPaths = await resolveAudioBinaryPaths();
  audioService = new AudioService({
    ...binaryPaths,
    tempRoot: path.join(app.getPath("temp"), "audio-trimmer"),
    logger,
    processRunner: runProcess,
  });
  await audioService.initialize();

  installAppProtocol({
    protocol,
    net,
    rendererRoot: path.resolve(
      import.meta.dirname,
      "..",
      "renderer",
    ),
    audioService,
  });
  registerIpcHandlers({
    ipcMain,
    dialog,
    audioService,
    getMainWindow,
  });
  createWindow();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(startApplication).catch((error) => {
    logger?.error(error);
    dialog.showErrorBox(
      "音频剪切工具启动失败",
      `发生了什么：软件无法完成启动。\n\n可能原因：程序文件不完整或 FFmpeg 无法使用。\n\n怎么办：重新安装软件后再试。\n\n详细信息：${error.message}`,
    );
    app.quit();
  });
}

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && audioService) {
    createWindow();
  }
});

app.on("window-all-closed", () => {
  app.quit();
});

app.on("before-quit", (event) => {
  if (cleanupRequested) return;
  cleanupRequested = true;
  event.preventDefault();
  Promise.resolve(audioService?.cleanup())
    .catch((error) => logger?.error(error))
    .finally(() => app.quit());
});
