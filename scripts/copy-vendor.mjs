import fs from "node:fs";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const vendorDirectory = path.join(
  projectRoot,
  "src",
  "renderer",
  "vendor",
);

const files = [
  {
    source: path.join(
      projectRoot,
      "node_modules",
      "wavesurfer.js",
      "dist",
      "wavesurfer.esm.js",
    ),
    destination: path.join(vendorDirectory, "wavesurfer.esm.js"),
  },
  {
    source: path.join(
      projectRoot,
      "node_modules",
      "wavesurfer.js",
      "dist",
      "plugins",
      "regions.esm.js",
    ),
    destination: path.join(vendorDirectory, "regions.esm.js"),
  },
];

fs.mkdirSync(vendorDirectory, { recursive: true });

for (const file of files) {
  if (!fs.existsSync(file.source)) {
    throw new Error(`缺少前端依赖文件：${file.source}`);
  }
  fs.copyFileSync(file.source, file.destination);
}
