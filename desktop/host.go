package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	stateFile  = "nobet-data.json"
	configFile = "nobet-sync.json"
	appFolder  = "Nöbet Çizelgesi"
)

type host struct {
	dataDir string
	hwnd    uintptr
}

type syncConfig struct {
	WorkerURL string `json:"workerUrl"`
	SyncKey   string `json:"syncKey"`
	SyncToken string `json:"syncToken"`
}

func userDataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, appFolder)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	return dir, nil
}

func (h *host) file(name string) string {
	return filepath.Join(h.dataDir, name)
}

func readJSON(path string) (any, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	var value any
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil, err
	}
	return value, nil
}

func writeJSON(path string, value any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (h *host) loadConfig() syncConfig {
	value, err := readJSON(h.file(configFile))
	if err != nil || value == nil {
		return syncConfig{}
	}
	raw, _ := json.Marshal(value)
	var cfg syncConfig
	_ = json.Unmarshal(raw, &cfg)
	return cfg
}

func workerBase(url string) string {
	return strings.TrimRight(url, "/")
}

func syncHeaders(cfg syncConfig) map[string]string {
	return map[string]string{
		"Authorization": "Bearer " + cfg.SyncToken,
		"X-Sync-Key":    cfg.SyncKey,
	}
}

func requestJSON(method, url string, headers map[string]string, body any) (map[string]any, error) {
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = strings.NewReader(string(raw))
	}
	req, err := http.NewRequest(method, url, reader)
	if err != nil {
		return map[string]any{"error": "Geçersiz Worker adresi."}, nil
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for key, value := range headers {
		req.Header.Set(key, value)
	}
	client := &http.Client{Timeout: 15 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		return map[string]any{"error": err.Error()}, nil
	}
	defer res.Body.Close()
	text, err := io.ReadAll(res.Body)
	if err != nil {
		return map[string]any{"error": err.Error()}, nil
	}
	parsed := map[string]any{}
	if len(text) > 0 {
		if err := json.Unmarshal(text, &parsed); err != nil {
			parsed = map[string]any{"error": string(text)}
		}
	}
	return map[string]any{"status": res.StatusCode, "body": parsed}, nil
}

func decodePayload(raw json.RawMessage, dest any) error {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	return json.Unmarshal(raw, dest)
}

func (h *host) invoke(method string, payload json.RawMessage) (any, error) {
	switch method {
	case "state:load":
		value, err := readJSON(h.file(stateFile))
		if err != nil {
			return nil, nil
		}
		return value, nil
	case "state:save":
		var state any
		if err := decodePayload(payload, &state); err != nil {
			return nil, err
		}
		if err := writeJSON(h.file(stateFile), state); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true}, nil
	case "config:load":
		value, err := readJSON(h.file(configFile))
		if err != nil {
			return nil, nil
		}
		return value, nil
	case "config:save":
		var cfg any
		if err := decodePayload(payload, &cfg); err != nil {
			return nil, err
		}
		if err := writeJSON(h.file(configFile), cfg); err != nil {
			return nil, err
		}
		return map[string]any{"ok": true}, nil
	case "state:export":
		return h.exportState()
	case "state:import":
		return h.importState()
	case "sheet:save":
		return h.saveSheet(payload)
	case "sync:health":
		cfg := h.loadConfig()
		if cfg.WorkerURL == "" {
			return map[string]any{"error": "Worker adresi girilmedi."}, nil
		}
		return requestJSON("GET", workerBase(cfg.WorkerURL)+"/health", nil, nil)
	case "sync:pull":
		cfg := h.loadConfig()
		if cfg.WorkerURL == "" || cfg.SyncKey == "" || cfg.SyncToken == "" {
			return map[string]any{"error": "Senkron için Worker adresi, okul kodu ve jeton gerekli."}, nil
		}
		return requestJSON("GET", workerBase(cfg.WorkerURL)+"/v1/roster", syncHeaders(cfg), nil)
	case "sync:push":
		cfg := h.loadConfig()
		if cfg.WorkerURL == "" || cfg.SyncKey == "" || cfg.SyncToken == "" {
			return map[string]any{"error": "Senkron için Worker adresi, okul kodu ve jeton gerekli."}, nil
		}
		var body any
		if err := decodePayload(payload, &body); err != nil {
			return nil, err
		}
		return requestJSON("PUT", workerBase(cfg.WorkerURL)+"/v1/roster", syncHeaders(cfg), body)
	default:
		return nil, fmt.Errorf("bilinmeyen işlem: %s", method)
	}
}
