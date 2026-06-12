import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

import { AudioService } from "../src/main/audio-service.mjs";
import { runProcess } from "../src/main/process-runner.mjs";

const ffprobePath = ffprobeStatic.path;

function createSineWave(outputPath) {
  const result = spawnSync(
    ffmpegPath,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=2",
      "-c:a",
      "pcm_s16le",
      outputPath,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(result.status, 0, result.stderr);
}

function convertAudio(sourcePath, outputPath, codecArgs) {
  const result = spawnSync(
    ffmpegPath,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      sourcePath,
      ...codecArgs,
      outputPath,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(result.status, 0, result.stderr);
}

async function probe(filePath) {
  const result = await runProcess(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "a:0",
    "-show_entries",
    "format=duration:stream=codec_name",
    "-of",
    "json",
    filePath,
  ]);
  const data = JSON.parse(result.stdout);
  return {
    durationSeconds: Number(data.format.duration),
    codecName: data.streams[0].codec_name,
  };
}

test("AudioService previews and exports accurate WAV and MP3 selections", async () => {
  const testRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "audio-trimmer-service-"),
  );
  const sourcePath = path.join(testRoot, "source.wav");
  const tempRoot = path.join(testRoot, "audio-trimmer");
  const wavOutput = path.join(testRoot, "selection.wav");
  const mp3Output = path.join(testRoot, "selection.mp3");
  const progress = [];

  try {
    createSineWave(sourcePath);
    const service = new AudioService({
      ffmpegPath,
      ffprobePath,
      tempRoot,
      processRunner: runProcess,
      logger: { info() {}, error() {} },
    });

    await service.initialize();
    const opened = await service.openSource(sourcePath);

    assert.equal(opened.name, "source.wav");
    assert.ok(Math.abs(opened.durationSeconds - 2) < 0.02);
    assert.equal(opened.codecName, "pcm_s16le");
    assert.ok(opened.previewToken);
    const previewPath = service.previewPathForToken(opened.previewToken);
    assert.ok(fs.existsSync(previewPath));

    await service.exportSelection({
      outputPath: wavOutput,
      startSeconds: 0.25,
      endSeconds: 1.25,
      onProgress(value) {
        progress.push(value);
      },
    });
    await service.exportSelection({
      outputPath: mp3Output,
      startSeconds: 0.25,
      endSeconds: 1.25,
    });

    const wav = await probe(wavOutput);
    const mp3 = await probe(mp3Output);
    assert.ok(Math.abs(wav.durationSeconds - 1) < 0.08);
    assert.ok(Math.abs(mp3.durationSeconds - 1) < 0.08);
    assert.equal(wav.codecName, "pcm_s16le");
    assert.equal(mp3.codecName, "mp3");
    assert.equal(progress.at(-1), 100);

    await service.cleanup();
    assert.equal(fs.existsSync(previewPath), false);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});

test("AudioService opens WAV, MP3, M4A, FLAC, OGG, and AAC inputs", async () => {
  const testRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "audio-trimmer-formats-"),
  );
  const sourceWav = path.join(testRoot, "source.wav");
  const formatCases = [
    ["source.wav", null],
    ["source.mp3", ["-c:a", "libmp3lame", "-b:a", "192k"]],
    ["source.m4a", ["-c:a", "aac", "-b:a", "192k"]],
    ["source.flac", ["-c:a", "flac"]],
    ["source.ogg", ["-c:a", "libvorbis", "-q:a", "5"]],
    ["source.aac", ["-c:a", "aac", "-b:a", "192k", "-f", "adts"]],
  ];

  try {
    createSineWave(sourceWav);
    for (const [name, codecArgs] of formatCases) {
      if (codecArgs) {
        convertAudio(sourceWav, path.join(testRoot, name), codecArgs);
      }
    }

    const service = new AudioService({
      ffmpegPath,
      ffprobePath,
      tempRoot: path.join(testRoot, "audio-trimmer"),
      processRunner: runProcess,
      logger: { info() {}, error() {} },
    });
    await service.initialize();

    for (const [name] of formatCases) {
      const opened = await service.openSource(path.join(testRoot, name));
      assert.equal(opened.name, name);
      assert.ok(opened.durationSeconds > 1.9, name);
      assert.ok(
        fs.existsSync(service.previewPathForToken(opened.previewToken)),
        name,
      );
    }

    await service.cleanup();
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});

test("AudioService preserves the current preview when a replacement fails", async () => {
  const testRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "audio-trimmer-replacement-"),
  );
  const firstSource = path.join(testRoot, "first.wav");
  const secondSource = path.join(testRoot, "second.wav");
  let failNextPreview = false;

  try {
    createSineWave(firstSource);
    createSineWave(secondSource);
    const guardedRunner = async (command, args, options) => {
      if (
        failNextPreview &&
        command === ffmpegPath &&
        args.at(-1)?.endsWith(".mp3")
      ) {
        throw new Error("preview failed");
      }
      return runProcess(command, args, options);
    };
    const service = new AudioService({
      ffmpegPath,
      ffprobePath,
      tempRoot: path.join(testRoot, "audio-trimmer"),
      processRunner: guardedRunner,
      logger: { info() {}, error() {} },
    });
    await service.initialize();
    const first = await service.openSource(firstSource);
    const firstPreview = service.previewPathForToken(first.previewToken);

    failNextPreview = true;
    await assert.rejects(() => service.openSource(secondSource), /无法打开音频/);

    assert.equal(service.currentSource().name, "first.wav");
    assert.equal(
      service.previewPathForToken(first.previewToken),
      firstPreview,
    );
    assert.equal(fs.existsSync(firstPreview), true);
    await service.cleanup();
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
