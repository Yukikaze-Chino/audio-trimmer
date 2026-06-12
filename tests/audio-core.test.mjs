import assert from "node:assert/strict";
import test from "node:test";

import {
  buildExportArgs,
  buildPreviewArgs,
  buildProbeArgs,
  inferOutputFormat,
  parseProbeOutput,
  parseProgressLine,
  validateTrimRange,
} from "../src/main/audio-core.mjs";

test("validateTrimRange accepts a non-empty selection inside the source", () => {
  assert.deepEqual(validateTrimRange(0, 1, 10), {
    ok: true,
    startSeconds: 0,
    endSeconds: 1,
    durationSeconds: 1,
  });
});

test("validateTrimRange rejects empty and out-of-range selections", () => {
  assert.equal(validateTrimRange(2, 2, 10).ok, false);
  assert.match(validateTrimRange(2, 2, 10).message, /结束时间必须晚于开始时间/);
  assert.equal(validateTrimRange(0, 11, 10).ok, false);
  assert.match(validateTrimRange(0, 11, 10).message, /超过了音频总时长/);
  assert.equal(validateTrimRange(-1, 1, 10).ok, false);
  assert.equal(validateTrimRange(Number.NaN, 1, 10).ok, false);
});

test("buildProbeArgs requests duration, codec, sample rate, and channels", () => {
  assert.deepEqual(buildProbeArgs("D:/audio/source.m4a"), [
    "-v",
    "error",
    "-select_streams",
    "a:0",
    "-show_entries",
    "format=duration,format_name:stream=codec_name,sample_rate,channels",
    "-of",
    "json",
    "D:/audio/source.m4a",
  ]);
});

test("parseProbeOutput returns normalized first-audio-stream metadata", () => {
  const metadata = parseProbeOutput(
    JSON.stringify({
      streams: [
        {
          codec_name: "aac",
          sample_rate: "48000",
          channels: 2,
        },
      ],
      format: {
        duration: "12.345",
        format_name: "mov,mp4,m4a,3gp,3g2,mj2",
      },
    }),
  );

  assert.deepEqual(metadata, {
    durationSeconds: 12.345,
    codecName: "aac",
    sampleRate: 48000,
    channels: 2,
    formatName: "mov,mp4,m4a,3gp,3g2,mj2",
  });
});

test("parseProbeOutput rejects files without a usable audio track", () => {
  assert.throws(
    () => parseProbeOutput(JSON.stringify({ streams: [], format: {} })),
    /没有可用音轨/,
  );
  assert.throws(
    () =>
      parseProbeOutput(
        JSON.stringify({
          streams: [{ codec_name: "aac" }],
          format: { duration: "0" },
        }),
      ),
    /音频时长无效/,
  );
});

test("buildPreviewArgs creates a browser-compatible stereo MP3 preview", () => {
  assert.deepEqual(
    buildPreviewArgs("input.flac", "preview.mp3"),
    [
      "-hide_banner",
      "-y",
      "-i",
      "input.flac",
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      "-ac",
      "2",
      "preview.mp3",
    ],
  );
});

test("buildExportArgs creates an accurate PCM 16-bit WAV selection", () => {
  assert.deepEqual(
    buildExportArgs({
      sourcePath: "input.flac",
      outputPath: "output.wav",
      startSeconds: 1.25,
      endSeconds: 3.5,
      sourceDuration: 10,
      format: "wav",
    }),
    [
      "-hide_banner",
      "-y",
      "-i",
      "input.flac",
      "-ss",
      "1.25",
      "-t",
      "2.25",
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "pcm_s16le",
      "-progress",
      "pipe:1",
      "-nostats",
      "output.wav",
    ],
  );
});

test("buildExportArgs creates a 320 kbps MP3 selection", () => {
  const args = buildExportArgs({
    sourcePath: "input.wav",
    outputPath: "output.mp3",
    startSeconds: 0,
    endSeconds: 2,
    sourceDuration: 5,
    format: "mp3",
  });

  assert.deepEqual(args.slice(args.indexOf("-c:a"), args.indexOf("-progress")), [
    "-c:a",
    "libmp3lame",
    "-b:a",
    "320k",
    "-ac",
    "2",
  ]);
  assert.equal(args.at(-1), "output.mp3");
});

test("buildExportArgs rejects unsupported output formats", () => {
  assert.throws(
    () =>
      buildExportArgs({
        sourcePath: "input.wav",
        outputPath: "output.flac",
        startSeconds: 0,
        endSeconds: 1,
        sourceDuration: 5,
        format: "flac",
      }),
    /只能保存为 WAV 或 MP3/,
  );
});

test("inferOutputFormat accepts only wav and mp3 extensions", () => {
  assert.equal(inferOutputFormat("D:/output/clip.WAV"), "wav");
  assert.equal(inferOutputFormat("D:/output/clip.mp3"), "mp3");
  assert.throws(() => inferOutputFormat("D:/output/clip.aac"), /只能保存为 WAV 或 MP3/);
});

test("parseProgressLine converts FFmpeg timestamps to clamped percentages", () => {
  assert.equal(parseProgressLine("out_time_us=500000", 2), 25);
  assert.equal(parseProgressLine("out_time_ms=1000000", 2), 50);
  assert.equal(parseProgressLine("out_time=00:00:01.500000", 2), 75);
  assert.equal(parseProgressLine("out_time_us=9999999", 2), 100);
  assert.equal(parseProgressLine("progress=end", 2), 100);
  assert.equal(parseProgressLine("frame=1", 2), null);
});
