import { spawn } from "node:child_process";

const DEFAULT_MAX_BUFFER_BYTES = 4 * 1024 * 1024;

function appendBounded(current, chunk, maximumBytes) {
  const combined = current + chunk;
  if (Buffer.byteLength(combined, "utf8") <= maximumBytes) {
    return combined;
  }
  return combined.slice(-maximumBytes);
}

export function runProcess(
  command,
  args,
  {
    cwd,
    env,
    onStdoutLine,
    maxBufferBytes = DEFAULT_MAX_BUFFER_BYTES,
  } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let pendingLine = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      stdout = appendBounded(stdout, chunk, maxBufferBytes);
      pendingLine += chunk;
      const lines = pendingLine.split(/\r?\n/);
      pendingLine = lines.pop() || "";
      if (onStdoutLine) {
        for (const line of lines) onStdoutLine(line);
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr = appendBounded(stderr, chunk, maxBufferBytes);
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `无法启动外部音频处理程序：${error.message}`,
          { cause: error },
        ),
      );
    });

    child.on("close", (code, signal) => {
      if (pendingLine && onStdoutLine) onStdoutLine(pendingLine);
      if (code === 0) {
        resolve({ stdout, stderr, code, signal });
        return;
      }

      const details = stderr.trim() || `退出代码 ${code ?? "未知"}`;
      reject(
        new Error(
          `音频处理程序异常退出：${details}`,
          { cause: { code, signal, stderr } },
        ),
      );
    });
  });
}
