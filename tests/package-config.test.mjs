import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const projectRoot = path.resolve(import.meta.dirname, "..");
const packagePath = path.join(projectRoot, "package.json");

test("package pins desktop and audio dependencies", () => {
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));

  assert.equal(packageJson.devDependencies.electron, "42.4.0");
  assert.equal(packageJson.devDependencies["electron-builder"], "26.15.2");
  assert.equal(packageJson.devDependencies["wavesurfer.js"], "7.12.8");
  assert.equal(packageJson.devDependencies["ffmpeg-static"], "5.3.0");
  assert.equal(packageJson.devDependencies["ffprobe-static"], "3.1.0");
  assert.equal(packageJson.dependencies, undefined);
});

test("installer is assisted and contains bundled audio binaries", () => {
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));

  assert.equal(packageJson.build.nsis.oneClick, false);
  assert.equal(
    packageJson.build.nsis.allowToChangeInstallationDirectory,
    true,
  );
  assert.equal(packageJson.build.nsis.include, "build/installer.nsh");
  assert.deepEqual(
    packageJson.build.extraResources.map((item) => item.to),
    ["bin/ffmpeg.exe", "bin/ffprobe.exe"],
  );
});

test("installer suggests the configured software directory", () => {
  const installer = fs.readFileSync(
    path.join(projectRoot, "build", "installer.nsh"),
    "utf8",
  );

  assert.match(installer, /D:\\2-2-Other\\音频剪切工具/);
});

test("custom protocol is registered as secure and restricts file access", () => {
  const source = fs.readFileSync(
    path.join(projectRoot, "src", "main", "app-protocol.mjs"),
    "utf8",
  );

  assert.match(source, /standard:\s*true/);
  assert.match(source, /secure:\s*true/);
  assert.match(source, /supportFetchAPI:\s*true/);
  assert.match(source, /stream:\s*true/);
  assert.match(source, /audioService\.previewPathForToken/);
  assert.match(source, /path\.relative/);
});

test("IPC validates renderer origin and exposes only open and save operations", () => {
  const ipcSource = fs.readFileSync(
    path.join(projectRoot, "src", "main", "ipc.mjs"),
    "utf8",
  );
  const preloadSource = fs.readFileSync(
    path.join(projectRoot, "src", "preload", "preload.cjs"),
    "utf8",
  );

  assert.match(ipcSource, /app:\/\/bundle\//);
  assert.match(ipcSource, /audio:open/);
  assert.match(ipcSource, /audio:save/);
  assert.match(ipcSource, /audio:export-progress/);
  assert.doesNotMatch(preloadSource, /audioTrimmer:\s*ipcRenderer/);
  assert.match(preloadSource, /openAudio/);
  assert.match(preloadSource, /saveSelection/);
  assert.match(preloadSource, /onExportProgress/);
  assert.match(preloadSource, /return\s+\(\)\s*=>\s*ipcRenderer\.removeListener/);
});

test("main process creates a secure single-instance desktop window", () => {
  const source = fs.readFileSync(
    path.join(projectRoot, "src", "main", "main.mjs"),
    "utf8",
  );

  assert.match(source, /requestSingleInstanceLock/);
  assert.match(source, /setAppUserModelId\("com\.local\.audio-trimmer"\)/);
  assert.match(source, /contextIsolation:\s*true/);
  assert.match(source, /nodeIntegration:\s*false/);
  assert.match(source, /sandbox:\s*true/);
  assert.match(source, /"preload\.cjs"/);
  assert.match(source, /setWindowOpenHandler/);
  assert.match(source, /will-navigate/);
  assert.match(source, /app:\/\/bundle\/index\.html/);
});

test("main process initializes audio before the window and cleans it on quit", () => {
  const source = fs.readFileSync(
    path.join(projectRoot, "src", "main", "main.mjs"),
    "utf8",
  );

  const initializeIndex = source.indexOf("await audioService.initialize()");
  const createWindowIndex = source.indexOf("createWindow()");
  assert.ok(initializeIndex >= 0);
  assert.ok(createWindowIndex > initializeIndex);
  assert.match(source, /before-quit/);
  assert.match(source, /audioService\?\.cleanup/);
  assert.match(source, /process\.resourcesPath/);
  assert.match(source, /"bin",\s*"ffmpeg\.exe"/);
  assert.match(source, /"bin",\s*"ffprobe\.exe"/);
});
