const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  return result.status === 0;
}

function hasWine() {
  const probe = spawnSync(process.platform === "win32" ? "where" : "which", ["wine"], { encoding: "utf8" });
  return probe.status === 0;
}

const dist = path.join(__dirname, "..", "dist");
fs.mkdirSync(dist, { recursive: true });

const portable = run("node", [path.join(__dirname, "build-portable.js")]);
if (!portable) process.exit(1);

if (process.platform === "win32" || hasWine()) {
  const installer = run("npx", ["electron-builder", "--win", "nsis", "--x64"]);
  process.exit(installer ? 0 : 1);
}

console.log("Wine yok: NSIS kurulum dosyası üretilemedi. Portable exe hazır.");
