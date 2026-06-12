import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { registerIpcHandlers } from "../src/main/ipc.mjs";

test("save dialog leaves the extension to the selected WAV or MP3 filter", async () => {
  const handlers = new Map();
  let saveOptions;
  const ipcMain = {
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
  };
  const dialog = {
    async showSaveDialog(_window, options) {
      saveOptions = options;
      return { canceled: true };
    },
  };
  const audioService = {
    currentSource() {
      return {
        name: "voice.flac",
        path: "D:/audio/voice.flac",
      };
    },
  };
  registerIpcHandlers({
    ipcMain,
    dialog,
    audioService,
    getMainWindow() {
      return {};
    },
  });

  const event = {
    senderFrame: { url: "app://bundle/index.html" },
  };
  const result = await handlers.get("audio:save")(event, {
    startSeconds: 0,
    endSeconds: 1,
  });

  assert.deepEqual(result, { canceled: true });
  assert.equal(path.extname(saveOptions.defaultPath), "");
  assert.deepEqual(
    saveOptions.filters.map((filter) => filter.extensions),
    [["wav"], ["mp3"]],
  );
});
