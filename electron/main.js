const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");

const STATE_FILE = "nobet-data.json";
const CONFIG_FILE = "nobet-sync.json";

function userFile(name) {
  return path.join(app.getPath("userData"), name);
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function requestJson(method, urlString, headers, body) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(urlString);
    } catch (err) {
      reject(new Error("Geçersiz Worker adresi."));
      return;
    }
    const lib = url.protocol === "http:" ? http : https;
    const payload = body ? Buffer.from(JSON.stringify(body), "utf8") : null;
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "http:" ? 80 : 443),
        path: url.pathname + url.search,
        method,
        headers: Object.assign(
          {
            Accept: "application/json",
            ...(payload
              ? { "Content-Type": "application/json", "Content-Length": payload.length }
              : {}),
          },
          headers || {}
        ),
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : {};
          } catch {
            parsed = { error: text || "Yanıt okunamadı." };
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on("error", (err) => reject(err));
    req.setTimeout(15000, () => {
      req.destroy(new Error("Senkron zaman aşımına uğradı."));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function syncHeaders(config) {
  return {
    Authorization: "Bearer " + config.syncToken,
    "X-Sync-Key": config.syncKey,
  };
}

function workerBase(config) {
  return String(config.workerUrl || "").replace(/\/+$/, "");
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 680,
    title: "Nöbet Çizelgesi",
    icon: path.join(__dirname, "..", "assets", "icon.ico"),
    backgroundColor: "#f4efe6",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadFile(path.join(__dirname, "..", "src", "index.html"));
}

app.whenReady().then(() => {
  ipcMain.handle("state:load", () => readJson(userFile(STATE_FILE), null));
  ipcMain.handle("state:save", (_e, state) => {
    writeJson(userFile(STATE_FILE), state);
    return { ok: true };
  });
  ipcMain.handle("config:load", () => readJson(userFile(CONFIG_FILE), null));
  ipcMain.handle("config:save", (_e, config) => {
    writeJson(userFile(CONFIG_FILE), config);
    return { ok: true };
  });

  ipcMain.handle("sheet:save", async (_e, payload) => {
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showSaveDialog(win, {
      title: "Çizelgeyi kaydet",
      defaultPath: payload && payload.defaultPath ? payload.defaultPath : "nobet-cizelgesi",
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const bytes = Buffer.from((payload && payload.data) || []);
    fs.writeFileSync(result.filePath, bytes);
    return { ok: true, filePath: result.filePath };
  });

  ipcMain.handle("sheet:print", async () => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return { error: "Pencere yok." };
    return new Promise((resolve) => {
      win.webContents.print({ silent: false, printBackground: true, landscape: true, pageSize: "A4" }, (ok, failureReason) => {
        resolve(ok ? { ok: true } : { error: failureReason || "Yazdırılamadı." });
      });
    });
  });

  ipcMain.handle("state:export", async () => {
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showSaveDialog(win, {
      title: "Çizelgeyi dışa aktar",
      defaultPath: "nobet-cizelgesi.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const state = readJson(userFile(STATE_FILE), {});
    writeJson(result.filePath, state);
    return { ok: true, filePath: result.filePath };
  });

  ipcMain.handle("state:import", async () => {
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win, {
      title: "Çizelge içe aktar",
      filters: [{ name: "JSON", extensions: ["json"] }],
      properties: ["openFile"],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const data = readJson(result.filePaths[0], null);
    if (!data) return { error: "Dosya okunamadı." };
    writeJson(userFile(STATE_FILE), data);
    return { ok: true, data };
  });

  ipcMain.handle("sync:health", async () => {
    const config = readJson(userFile(CONFIG_FILE), {});
    if (!config.workerUrl) return { error: "Worker adresi girilmedi." };
    try {
      const res = await requestJson("GET", workerBase(config) + "/health");
      return { status: res.status, body: res.body };
    } catch (err) {
      return { error: err.message || String(err) };
    }
  });

  ipcMain.handle("sync:pull", async () => {
    const config = readJson(userFile(CONFIG_FILE), {});
    if (!config.workerUrl || !config.syncKey || !config.syncToken) {
      return { error: "Senkron için Worker adresi, okul kodu ve jeton gerekli." };
    }
    try {
      const res = await requestJson("GET", workerBase(config) + "/v1/roster", syncHeaders(config));
      return { status: res.status, body: res.body };
    } catch (err) {
      return { error: err.message || String(err) };
    }
  });

  ipcMain.handle("sync:push", async (_e, payload) => {
    const config = readJson(userFile(CONFIG_FILE), {});
    if (!config.workerUrl || !config.syncKey || !config.syncToken) {
      return { error: "Senkron için Worker adresi, okul kodu ve jeton gerekli." };
    }
    try {
      const res = await requestJson(
        "PUT",
        workerBase(config) + "/v1/roster",
        syncHeaders(config),
        payload
      );
      return { status: res.status, body: res.body };
    } catch (err) {
      return { error: err.message || String(err) };
    }
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
