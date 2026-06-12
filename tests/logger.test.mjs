import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createLogger } from "../src/main/logger.mjs";

test("createLogger appends readable info and error lines", () => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "audio-trimmer-log-"),
  );
  try {
    const logger = createLogger({ logDirectory: directory });
    logger.info("started");
    logger.error(new Error("failed"));

    const content = fs.readFileSync(
      path.join(directory, "app.log"),
      "utf8",
    );
    assert.match(content, /\[INFO\] started/);
    assert.match(content, /\[ERROR\] Error: failed/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
