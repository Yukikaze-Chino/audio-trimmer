import path from "node:path";

function problemMessage(problem, cause, remedy) {
  return `${problem}。可能原因：${cause}。处理方法：${remedy}。`;
}

function normalizeSeconds(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : Number.NaN;
}

function formatSeconds(value) {
  return Number(value.toFixed(6)).toString();
}

export function validateTrimRange(
  startSeconds,
  endSeconds,
  sourceDuration,
) {
  const start = normalizeSeconds(startSeconds);
  const end = normalizeSeconds(endSeconds);
  const duration = normalizeSeconds(sourceDuration);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    start < 0
  ) {
    return {
      ok: false,
      message: problemMessage(
        "剪切时间无效",
        "音频尚未加载，或时间值不是有效数字",
        "重新打开音频并拖动波形选区",
      ),
    };
  }

  if (end <= start) {
    return {
      ok: false,
      message: problemMessage(
        "结束时间必须晚于开始时间",
        "当前选区没有可保存的长度",
        "向右拖动选区结束边界",
      ),
    };
  }

  if (end > duration + 0.001) {
    return {
      ok: false,
      message: problemMessage(
        "选区结束时间超过了音频总时长",
        "波形选区超出了原音频范围",
        "把结束边界拖回波形以内",
      ),
    };
  }

  return {
    ok: true,
    startSeconds: start,
    endSeconds: end,
    durationSeconds: end - start,
  };
}

export function buildProbeArgs(sourcePath) {
  return [
    "-v",
    "error",
    "-select_streams",
    "a:0",
    "-show_entries",
    "format=duration,format_name:stream=codec_name,sample_rate,channels",
    "-of",
    "json",
    sourcePath,
  ];
}

export function parseProbeOutput(stdout) {
  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error(
      problemMessage(
        "无法读取音频信息",
        "文件内容损坏或 FFprobe 返回了异常结果",
        "换一个音频文件重试",
      ),
    );
  }

  const stream = data.streams?.[0];
  if (!stream?.codec_name) {
    throw new Error(
      problemMessage(
        "文件中没有可用音轨",
        "该文件可能只有视频、内容损坏或编码不受支持",
        "选择 WAV、MP3、M4A、FLAC、OGG 或 AAC 音频",
      ),
    );
  }

  const durationSeconds = Number(data.format?.duration);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error(
      problemMessage(
        "音频时长无效",
        "文件不完整、为空，或解码器无法确定时长",
        "使用播放器确认文件可播放后重新选择",
      ),
    );
  }

  return {
    durationSeconds,
    codecName: String(stream.codec_name),
    sampleRate: Number(stream.sample_rate || 0),
    channels: Number(stream.channels || 0),
    formatName: String(data.format?.format_name || ""),
  };
}

export function buildPreviewArgs(sourcePath, outputPath) {
  return [
    "-hide_banner",
    "-y",
    "-i",
    sourcePath,
    "-map",
    "0:a:0",
    "-vn",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    "-ac",
    "2",
    outputPath,
  ];
}

export function inferOutputFormat(filePath) {
  const extension = path.extname(String(filePath || "")).toLowerCase();
  if (extension === ".wav") return "wav";
  if (extension === ".mp3") return "mp3";
  throw new Error(
    problemMessage(
      "只能保存为 WAV 或 MP3",
      "保存文件的扩展名不是 .wav 或 .mp3",
      "在另存为窗口选择 WAV 或 MP3 类型",
    ),
  );
}

export function buildExportArgs({
  sourcePath,
  outputPath,
  startSeconds,
  endSeconds,
  sourceDuration,
  format,
}) {
  if (format !== "wav" && format !== "mp3") {
    inferOutputFormat(outputPath);
    throw new Error(
      problemMessage(
        "只能保存为 WAV 或 MP3",
        `不支持输出格式 ${format}`,
        "在另存为窗口选择 WAV 或 MP3 类型",
      ),
    );
  }

  const selection = validateTrimRange(
    startSeconds,
    endSeconds,
    sourceDuration,
  );
  if (!selection.ok) throw new Error(selection.message);

  const codecArgs =
    format === "wav"
      ? ["-c:a", "pcm_s16le"]
      : ["-c:a", "libmp3lame", "-b:a", "320k", "-ac", "2"];

  return [
    "-hide_banner",
    "-y",
    "-i",
    sourcePath,
    "-ss",
    formatSeconds(selection.startSeconds),
    "-t",
    formatSeconds(selection.durationSeconds),
    "-map",
    "0:a:0",
    "-vn",
    ...codecArgs,
    "-progress",
    "pipe:1",
    "-nostats",
    outputPath,
  ];
}

function timestampToSeconds(value) {
  const parts = value.split(":").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function parseProgressLine(line, selectionDuration) {
  const duration = Number(selectionDuration);
  if (!Number.isFinite(duration) || duration <= 0) return null;
  if (line === "progress=end") return 100;

  const separator = line.indexOf("=");
  if (separator < 0) return null;
  const key = line.slice(0, separator);
  const value = line.slice(separator + 1);
  let elapsedSeconds = null;

  if (key === "out_time_us" || key === "out_time_ms") {
    const microseconds = Number(value);
    if (Number.isFinite(microseconds)) {
      elapsedSeconds = microseconds / 1_000_000;
    }
  } else if (key === "out_time") {
    elapsedSeconds = timestampToSeconds(value);
  }

  if (elapsedSeconds === null) return null;
  return Math.max(
    0,
    Math.min(100, Math.round((elapsedSeconds / duration) * 100)),
  );
}
