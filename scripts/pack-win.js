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

if (process.platform === "win32" || hasWine()) {
  const ok = run("npx", ["electron-builder", "--win", "--x64"]);
  process.exit(ok ? 0 : 1);
}

console.log("Wine yok: NSIS/portable .exe üretilemiyor. win-unpacked klasörü hazırlanacak.");
const unpacked = run("npx", ["electron-builder", "--win", "--x64", "--dir"]);
if (!unpacked) process.exit(1);

const zipName = path.join(dist, "NobetCizelgesi-win-unpacked.zip");
if (fs.existsSync(zipName)) fs.unlinkSync(zipName);
const zipper =
  process.platform === "win32"
    ? spawnSync("powershell", ["Compress-Archive", "-Path", path.join(dist, "win-unpacked", "*"), "-DestinationPath", zipName])
    : spawnSync("zip", ["-r", zipName, "win-unpacked"], { cwd: dist, stdio: "inherit" });

if (zipper.status !== 0) {
  console.log("Zip oluşturulamadı; dist/win-unpacked klasörünü kullanın.");
}
console.log("Windows çalıştırılabilir klasör: dist/win-unpacked/Nöbet Çizelgesi.exe");
