import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const rendererRoot = path.resolve(
  import.meta.dirname,
  "..",
  "src",
  "renderer",
);

test("renderer contains only the required trimming controls and a strict CSP", () => {
  const html = fs.readFileSync(
    path.join(rendererRoot, "index.html"),
    "utf8",
  );

  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.match(html, /id="openButton"/);
  assert.match(html, /id="waveform"/);
  assert.match(html, /id="playPauseButton"/);
  assert.match(html, /id="playSelectionButton"/);
  assert.match(html, /id="saveButton"/);
  assert.match(html, /id="exportProgress"/);
  assert.doesNotMatch(html, /合并|降噪|音量调整|多轨/);
});

test("renderer uses one WaveSurfer region and listens for export progress", () => {
  const source = fs.readFileSync(
    path.join(rendererRoot, "renderer.mjs"),
    "utf8",
  );

  assert.match(source, /RegionsPlugin\.create/);
  assert.match(source, /clearRegions\(\)/);
  assert.match(source, /addRegion\(/);
  assert.match(source, /region-out/);
  assert.match(source, /const api = window\.audioTrimmer/);
  assert.match(source, /api\.onExportProgress/);
  assert.match(source, /api\.openAudio/);
  assert.match(source, /api\.saveSelection/);
});
