# 音频剪切工具

一个简洁、小巧、功能专一的 Windows 音频剪切工具。

只做一件事：打开音频，在波形上拖动选择要保留的片段，然后保存为 WAV 或 MP3。

## 特点

- 界面简洁，没有复杂时间线和多余面板
- 打开文件后直接显示波形
- 拖动选区两端即可确定剪切范围
- 支持试听整段或选区
- 原文件只读，剪切结果保存为新文件
- FFmpeg 随软件提供，无需另外配置

## 支持格式

- 输入：WAV、MP3、M4A、FLAC、OGG、AAC
- 输出：WAV（PCM 16-bit）或 MP3（320 kbps）

## 下载

不需要开发环境的用户可以直接从 GitHub Releases 下载 Windows 安装程序。

## 开发运行

```powershell
npm install
npm start
```

如果 Electron 或 FFmpeg 从 GitHub 下载缓慢，可只对本次安装使用镜像：

```powershell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:FFMPEG_BINARIES_URL='https://npmmirror.com/mirrors/ffmpeg-static'
npm install
```

## 测试

```powershell
npm test
```

测试会调用随项目安装的 FFmpeg 和 FFprobe，实际生成、打开并剪切测试音频。

## 打包

生成免安装目录：

```powershell
npm run pack
```

生成 Windows 安装程序：

```powershell
npm run dist
```

输出位于 `dist` 目录。安装程序默认建议安装到：

```text
D:\2-2-Other\音频剪切工具
```

安装时可以更改路径。

## 日志

发生错误时，详细日志位于：

```text
%APPDATA%\音频剪切工具\logs\app.log
```
