import fs from "node:fs";
import path from "node:path";
import util from "node:util";

function serialize(value) {
  if (value instanceof Error) return value.stack || value.toString();
  if (typeof value === "string") return value;
  return util.inspect(value, { depth: 5, breakLength: 120 });
}

export function createLogger({ logDirectory }) {
  fs.mkdirSync(logDirectory, { recursive: true });
  const logPath = path.join(logDirectory, "app.log");

  function write(level, value) {
    const line = `${new Date().toISOString()} [${level}] ${serialize(value)}\n`;
    fs.appendFileSync(logPath, line, "utf8");
  }

  return {
    path: logPath,
    info(value) {
      write("INFO", value);
    },
    error(value) {
      write("ERROR", value);
    },
  };
}
