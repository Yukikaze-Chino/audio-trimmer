import WaveSurfer from "./vendor/wavesurfer.esm.js";
import RegionsPlugin from "./vendor/regions.esm.js";

import { formatTime, selectionSummary } from "./ui-core.mjs";

const api = window.audioTrimmer;
const elements = {
  openButton: document.querySelector("#openButton"),
  fileName: document.querySelector("#fileName"),
  fileDetail: document.querySelector("#fileDetail"),
  waveform: document.querySelector("#waveform"),
  waveLoading: document.querySelector("#waveLoading"),
  currentTime: document.querySelector("#currentTime"),
  startTime: document.querySelector("#startTime"),
  endTime: document.querySelector("#endTime"),
  selectionDuration: document.querySelector("#selectionDuration"),
  playPauseButton: document.querySelector("#playPauseButton"),
  playSelectionButton: document.querySelector("#playSelectionButton"),
  saveButton: document.querySelector("#saveButton"),
  exportProgress: document.querySelector("#exportProgress"),
  statusMessage: document.querySelector("#statusMessage"),
};

let source = null;
let region = null;
let busy = false;
let playingSelection = false;

const regions = RegionsPlugin.create();
const waveSurfer = WaveSurfer.create({
  container: elements.waveform,
  height: 186,
  normalize: true,
  waveColor: "#8ea0bc",
  progressColor: "#366dd6",
  cursorColor: "#172033",
  cursorWidth: 2,
  barWidth: 2,
  barGap: 1,
  barRadius: 2,
  plugins: [regions],
});

function setStatus(message, kind = "") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.className = kind;
}

function setLoading(message, visible) {
  elements.waveLoading.textContent = message;
  elements.waveLoading.hidden = !visible;
}

function updateControls() {
  const unavailable = busy || !source;
  elements.openButton.disabled = busy;
  elements.playPauseButton.disabled = unavailable;
  elements.playSelectionButton.disabled = unavailable || !region;
  elements.saveButton.disabled = unavailable || !region;
}

function setBusy(nextBusy) {
  busy = nextBusy;
  updateControls();
}

function updateSelectionReadout() {
  const summary = selectionSummary(region?.start, region?.end);
  elements.startTime.textContent = summary.start;
  elements.endTime.textContent = summary.end;
  elements.selectionDuration.textContent = summary.duration;
}

function resetTimes() {
  elements.currentTime.textContent = formatTime(0);
  region = null;
  updateSelectionReadout();
}

function friendlyError(error) {
  const message = String(error?.message || error || "未知错误");
  return message
    .replace(/^Error invoking remote method '[^']+':\s*/i, "")
    .replace(/^Error:\s*/i, "");
}

async function openAudio() {
  setBusy(true);
  setStatus("请选择要剪切的音频。");
  try {
    const result = await api.openAudio();
    if (result.canceled) {
      setStatus(source ? "已取消打开文件。" : "请选择一个音频文件。");
      return;
    }

    playingSelection = false;
    waveSurfer.pause();
    regions.clearRegions();
    resetTimes();
    source = result.source;
    elements.fileName.textContent = source.name;
    elements.fileDetail.textContent = [
      `${formatTime(source.durationSeconds)}`,
      source.codecName.toUpperCase(),
      source.sampleRate ? `${source.sampleRate} Hz` : "",
      source.channels ? `${source.channels} 声道` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    setLoading("正在生成波形…", true);
    setStatus("正在读取音频波形…");
    await waveSurfer.load(source.previewUrl);

    const duration = waveSurfer.getDuration();
    region = regions.addRegion({
      start: 0,
      end: duration,
      color: "rgba(54, 109, 214, 0.18)",
      drag: true,
      resize: true,
    });
    updateSelectionReadout();
    setLoading("", false);
    setStatus("拖动蓝色选区两端，确定要保留的片段。");
  } catch (error) {
    setLoading(
      source ? "" : "打开音频后在这里显示波形",
      !source,
    );
    setStatus(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
}

async function playPause() {
  playingSelection = false;
  try {
    await waveSurfer.playPause();
  } catch (error) {
    setStatus(
      `无法播放音频。可能原因：系统音频设备不可用。处理方法：检查播放设备后重试。详细信息：${friendlyError(
        error,
      )}`,
      "error",
    );
  }
}

async function playSelection() {
  if (!region) return;
  playingSelection = true;
  try {
    await waveSurfer.play(region.start, region.end);
  } catch (error) {
    playingSelection = false;
    setStatus(
      `无法播放选区。可能原因：系统音频设备不可用。处理方法：检查播放设备后重试。详细信息：${friendlyError(
        error,
      )}`,
      "error",
    );
  }
}

async function saveSelection() {
  if (!region) return;
  setBusy(true);
  elements.exportProgress.hidden = false;
  elements.exportProgress.value = 0;
  setStatus("正在等待保存位置…");
  try {
    const result = await api.saveSelection({
      startSeconds: region.start,
      endSeconds: region.end,
    });
    if (result.canceled) {
      setStatus("已取消保存。");
      return;
    }
    elements.exportProgress.value = 100;
    setStatus(`已保存到：${result.outputPath}`, "success");
  } catch (error) {
    setStatus(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
}

regions.on("region-created", (createdRegion) => {
  region = createdRegion;
  updateSelectionReadout();
  updateControls();
});

regions.on("region-updated", (updatedRegion) => {
  region = updatedRegion;
  updateSelectionReadout();
});

regions.on("region-out", (exitedRegion) => {
  if (playingSelection && exitedRegion === region) {
    waveSurfer.pause();
    waveSurfer.setTime(region.end);
    playingSelection = false;
  }
});

waveSurfer.on("timeupdate", (currentTime) => {
  elements.currentTime.textContent = formatTime(currentTime);
});

waveSurfer.on("play", () => {
  elements.playPauseButton.textContent = "暂停";
});

waveSurfer.on("pause", () => {
  elements.playPauseButton.textContent = "播放";
});

waveSurfer.on("finish", () => {
  playingSelection = false;
  elements.playPauseButton.textContent = "播放";
});

elements.openButton.addEventListener("click", openAudio);
elements.playPauseButton.addEventListener("click", playPause);
elements.playSelectionButton.addEventListener("click", playSelection);
elements.saveButton.addEventListener("click", saveSelection);

const unsubscribeProgress = api.onExportProgress((progress) => {
  elements.exportProgress.hidden = false;
  elements.exportProgress.value = Number(progress) || 0;
  setStatus(`正在保存音频… ${Math.round(Number(progress) || 0)}%`);
});

window.addEventListener("beforeunload", unsubscribeProgress);
updateControls();
