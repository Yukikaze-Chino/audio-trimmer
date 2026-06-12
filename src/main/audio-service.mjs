import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  buildExportArgs,
  buildPreviewArgs,
  buildProbeArgs,
  inferOutputFormat,
  parseProbeOutput,
  parseProgressLine,
} from "./audio-core.mjs";

function explainError(problem, cause, remedy, error) {
  const details = error?.message ? ` 详细信息：${error.message}` : "";
  return new Error(
    `${problem}。可能原因：${cause}。处理方法：${remedy}。${details}`,
    { cause: error },
  );
}

async function removePath(filePath) {
  await fs.promises.rm(filePath, { recursive: true, force: true });
}

export class AudioService {
  constructor({
    ffmpegPath,
    ffprobePath,
    tempRoot,
    logger = console,
    processRunner,
  }) {
    this.ffmpegPath = ffmpegPath;
    this.ffprobePath = ffprobePath;
    this.tempRoot = path.resolve(tempRoot);
    this.logger = logger;
    this.processRunner = processRunner;
    this.sessionDirectory = null;
    this.source = null;
    this.previewFiles = new Map();
  }

  async initialize() {
    if (path.basename(this.tempRoot).toLowerCase() !== "audio-trimmer") {
      throw new Error(
        `拒绝使用非专用临时目录：${this.tempRoot}`,
      );
    }

    await fs.promises.mkdir(this.tempRoot, { recursive: true });
    const entries = await fs.promises.readdir(this.tempRoot);
    for (const entry of entries) {
      const target = path.resolve(this.tempRoot, entry);
      if (path.dirname(target) !== this.tempRoot) {
        throw new Error(`临时目录路径无效：${target}`);
      }
      await removePath(target);
    }

    this.sessionDirectory = path.join(
      this.tempRoot,
      `session-${crypto.randomUUID()}`,
    );
    await fs.promises.mkdir(this.sessionDirectory, { recursive: true });
  }

  async openSource(sourcePath) {
    let pendingPreviewPath = null;
    try {
      const absolutePath = path.resolve(sourcePath);
      const stat = await fs.promises.stat(absolutePath);
      if (!stat.isFile()) throw new Error("所选路径不是文件");
      if (!this.sessionDirectory) await this.initialize();

      const metadata = await this.#probe(absolutePath);
      const previewToken = crypto.randomUUID();
      pendingPreviewPath = path.join(
        this.sessionDirectory,
        `${previewToken}.mp3`,
      );
      await this.processRunner(
        this.ffmpegPath,
        buildPreviewArgs(absolutePath, pendingPreviewPath),
      );

      await this.#discardCurrentPreview();
      this.previewFiles.set(previewToken, pendingPreviewPath);
      this.source = {
        path: absolutePath,
        name: path.basename(absolutePath),
        previewToken,
        ...metadata,
      };
      this.logger.info?.(`已打开音频：${absolutePath}`);
      return this.currentSource();
    } catch (error) {
      if (pendingPreviewPath) await removePath(pendingPreviewPath);
      this.logger.error?.(error);
      throw explainError(
        "无法打开音频",
        "文件不存在、被占用、已损坏，或编码不受支持",
        "确认文件能在播放器中播放，再选择 WAV、MP3、M4A、FLAC、OGG 或 AAC 文件",
        error,
      );
    }
  }

  currentSource() {
    if (!this.source) return null;
    return { ...this.source };
  }

  previewPathForToken(token) {
    return this.previewFiles.get(token) || null;
  }

  async exportSelection({
    outputPath,
    startSeconds,
    endSeconds,
    onProgress,
  }) {
    if (!this.source) {
      throw explainError(
        "无法保存剪切结果",
        "尚未打开音频",
        "先点击“打开音频”并完成选区",
      );
    }

    const absoluteOutputPath = path.resolve(outputPath);
    const format = inferOutputFormat(absoluteOutputPath);
    const extension = path.extname(absoluteOutputPath);
    const temporaryOutputPath = path.join(
      path.dirname(absoluteOutputPath),
      `${path.basename(
        absoluteOutputPath,
        extension,
      )}.${crypto.randomUUID()}.tmp${extension}`,
    );
    const selectionDuration = Number(endSeconds) - Number(startSeconds);

    try {
      const args = buildExportArgs({
        sourcePath: this.source.path,
        outputPath: temporaryOutputPath,
        startSeconds,
        endSeconds,
        sourceDuration: this.source.durationSeconds,
        format,
      });
      onProgress?.(0);
      await this.processRunner(this.ffmpegPath, args, {
        onStdoutLine(line) {
          const progress = parseProgressLine(line, selectionDuration);
          if (progress !== null) onProgress?.(progress);
        },
      });
      await fs.promises.copyFile(temporaryOutputPath, absoluteOutputPath);
      await removePath(temporaryOutputPath);
      const metadata = await this.#probe(absoluteOutputPath);
      onProgress?.(100);
      this.logger.info?.(`已保存音频：${absoluteOutputPath}`);
      return {
        path: absoluteOutputPath,
        format,
        ...metadata,
      };
    } catch (error) {
      await removePath(temporaryOutputPath);
      this.logger.error?.(error);
      throw explainError(
        "保存剪切结果失败",
        "保存目录无写入权限、磁盘空间不足、目标文件被占用，或 FFmpeg 转码失败",
        "换一个文件名或保存目录后重试",
        error,
      );
    }
  }

  async cleanup() {
    if (this.sessionDirectory) {
      const resolvedSession = path.resolve(this.sessionDirectory);
      if (path.dirname(resolvedSession) !== this.tempRoot) {
        throw new Error(`拒绝清理非会话目录：${resolvedSession}`);
      }
      await removePath(resolvedSession);
    }
    this.previewFiles.clear();
    this.source = null;
    this.sessionDirectory = null;
  }

  async #probe(filePath) {
    const result = await this.processRunner(
      this.ffprobePath,
      buildProbeArgs(filePath),
    );
    return parseProbeOutput(result.stdout);
  }

  async #discardCurrentPreview() {
    if (!this.source?.previewToken) return;
    const previewPath = this.previewFiles.get(this.source.previewToken);
    if (previewPath) await removePath(previewPath);
    this.previewFiles.delete(this.source.previewToken);
  }
}
