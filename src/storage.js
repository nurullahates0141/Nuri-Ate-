(function (root) {
  const STATE_KEY = "nobet-cizelgesi-state";
  const CONFIG_KEY = "nobet-cizelgesi-config";

  function hasElectron() {
    return Boolean(root.nobetAPI && root.nobetAPI.loadState);
  }

  async function loadState() {
    if (hasElectron()) return root.nobetAPI.loadState();
    try {
      const raw = root.localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function saveState(state) {
    if (hasElectron()) return root.nobetAPI.saveState(state);
    root.localStorage.setItem(STATE_KEY, JSON.stringify(state));
    return { ok: true };
  }

  async function loadConfig() {
    if (hasElectron()) return root.nobetAPI.loadConfig();
    try {
      const raw = root.localStorage.getItem(CONFIG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function saveConfig(config) {
    if (hasElectron()) return root.nobetAPI.saveConfig(config);
    root.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    return { ok: true };
  }

  async function exportState(state) {
    if (hasElectron()) return root.nobetAPI.exportState();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nobet-cizelgesi.json";
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  }

  async function importState() {
    if (hasElectron()) return root.nobetAPI.importState();
    return new Promise(function (resolve) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/json";
      input.onchange = function () {
        const file = input.files && input.files[0];
        if (!file) {
          resolve({ canceled: true });
          return;
        }
        const reader = new FileReader();
        reader.onload = function () {
          try {
            resolve({ ok: true, data: JSON.parse(String(reader.result)) });
          } catch {
            resolve({ error: "Dosya okunamadı." });
          }
        };
        reader.readAsText(file, "utf8");
      };
      input.click();
    });
  }

  async function fetchJson(method, url, headers, body) {
    const res = await fetch(url, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let parsed = {};
    try {
      parsed = await res.json();
    } catch {
      parsed = { error: "Yanıt okunamadı." };
    }
    return { status: res.status, body: parsed };
  }

  async function syncHealth(config) {
    if (hasElectron()) return root.nobetAPI.syncHealth();
    if (!config.workerUrl) return { error: "Worker adresi girilmedi." };
    try {
      return await fetchJson("GET", config.workerUrl.replace(/\/+$/, "") + "/health");
    } catch (err) {
      return { error: err.message || String(err) };
    }
  }

  async function syncPull(config) {
    if (hasElectron()) return root.nobetAPI.syncPull();
    if (!config.workerUrl || !config.syncKey || !config.syncToken) {
      return { error: "Senkron için Worker adresi, okul kodu ve jeton gerekli." };
    }
    try {
      return await fetchJson("GET", config.workerUrl.replace(/\/+$/, "") + "/v1/roster", {
        Authorization: "Bearer " + config.syncToken,
        "X-Sync-Key": config.syncKey,
      });
    } catch (err) {
      return { error: err.message || String(err) };
    }
  }

  async function syncPush(config, payload) {
    if (hasElectron()) return root.nobetAPI.syncPush(payload);
    if (!config.workerUrl || !config.syncKey || !config.syncToken) {
      return { error: "Senkron için Worker adresi, okul kodu ve jeton gerekli." };
    }
    try {
      return await fetchJson(
        "PUT",
        config.workerUrl.replace(/\/+$/, "") + "/v1/roster",
        {
          Authorization: "Bearer " + config.syncToken,
          "X-Sync-Key": config.syncKey,
          "Content-Type": "application/json",
        },
        payload
      );
    } catch (err) {
      return { error: err.message || String(err) };
    }
  }

  root.NobetStorage = {
    loadState: loadState,
    saveState: saveState,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    exportState: exportState,
    importState: importState,
    syncHealth: syncHealth,
    syncPull: syncPull,
    syncPush: syncPush,
    hasElectron: hasElectron,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
