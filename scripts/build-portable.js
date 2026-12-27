const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const desktop = path.join(root, "desktop");
const web = path.join(desktop, "web");
const dist = path.join(root, "dist");
const out = path.join(dist, "NobetCizelgesi-1.0.0-portable.exe");

function run(cmd, args, cwd, env) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: false, env: env || process.env });
  if (result.status !== 0) process.exit(result.status || 1);
}

fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });
for (const name of fs.readdirSync(path.join(root, "src"))) {
  fs.copyFileSync(path.join(root, "src", name), path.join(web, name));
}
fs.copyFileSync(path.join(root, "assets", "icon.ico"), path.join(desktop, "icon.ico"));
fs.mkdirSync(dist, { recursive: true });
const rsrc = path.join(process.env.GOPATH || path.join(require("os").homedir(), "go"), "bin", "rsrc");
if (fs.existsSync(rsrc)) {
  run(rsrc, ["-ico", path.join(desktop, "icon.ico"), "-o", path.join(desktop, "rsrc_windows_amd64.syso")], desktop);
}

run("go", ["mod", "download"], desktop);
run(
  "go",
  ["build", "-trimpath", "-ldflags", "-H windowsgui -s -w", "-o", out],
  desktop,
  Object.assign({}, process.env, { GOOS: "windows", GOARCH: "amd64", CGO_ENABLED: "0" })
);

const packed = spawnSync("upx", ["-9", "-q", out], { stdio: "inherit" });
if (packed.error || packed.status !== 0) {
  console.log("upx yok veya sıkıştırma olmadı; sıkıştırılmamış exe bırakıldı.");
}

const size = fs.statSync(out).size;
console.log(out);
console.log(size + " bytes");
