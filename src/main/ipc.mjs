import path from "node:path";

const TRUSTED_RENDERER_PREFIX = "app://bundle/";

const AUDIO_FILTER = {
  name: "音频文件",
  extensions: ["wav", "mp3", "m4a", "flac", "ogg", "aac"],
};

function assertTrustedSender(event) {
  const senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || "";
  if (!senderUrl.startsWith(TRUSTED_RENDERER_PREFIX)) {
    throw new Error("已拒绝来自非应用页面的操作请求");
  }
}

function publicSource(source) {
  return {
    name: source.name,
    durationSeconds: source.durationSeconds,
    codecName: source.codecName,
    sampleRate: source.sampleRate,
    channels: source.channels,
    formatName: source.formatName,
    previewUrl: `${TRUSTED_RENDERER_PREFIX}preview/${source.previewToken}`,
  };
}

export function registerIpcHandlers({
  ipcMain,
  dialog,
  audioService,
  getMainWindow,
}) {
  let exportInProgress = false;

  ipcMain.handle("audio:open", async (event) => {
    assertTrustedSender(event);
    if (exportInProgress) {
      throw new Error("正在保存音频，请等待当前任务完成后再打开文件");
    }

    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: "打开音频",
      properties: ["openFile"],
      filters: [
        AUDIO_FILTER,
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const source = await audioService.openSource(result.filePaths[0]);
    return { canceled: false, source: publicSource(source) };
  });

  ipcMain.handle("audio:save", async (event, selection) => {
    assertTrustedSender(event);
    if (exportInProgress) {
      throw new Error("正在保存音频，请勿重复提交");
    }

    const source = audioService.currentSource();
    if (!source) throw new Error("尚未打开音频");
    const baseName = path.basename(source.name, path.extname(source.name));
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: "保存剪切结果",
      defaultPath: path.join(
        path.dirname(source.path),
        `${baseName}_剪切`,
      ),
      filters: [
        { name: "WAV 音频", extensions: ["wav"] },
        { name: "MP3 音频", extensions: ["mp3"] },
      ],
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
    if (result.canceled || !result.filePath) return { canceled: true };

    exportInProgress = true;
    try {
      const exported = await audioService.exportSelection({
        outputPath: result.filePath,
        startSeconds: selection?.startSeconds,
        endSeconds: selection?.endSeconds,
        onProgress(progress) {
          event.sender.send("audio:export-progress", progress);
        },
      });
      return {
        canceled: false,
        outputPath: exported.path,
      };
    } finally {
      exportInProgress = false;
    }
  });
}
