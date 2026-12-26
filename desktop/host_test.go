package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestStateRoundTrip(t *testing.T) {
	dir := t.TempDir()
	app := &host{dataDir: dir}
	loaded, err := app.invoke("state:load", nil)
	if err != nil {
		t.Fatal(err)
	}
	if loaded != nil {
		t.Fatalf("expected empty state, got %#v", loaded)
	}
	payload, _ := json.Marshal(map[string]any{"schoolName": "Deneme Okulu"})
	if _, err := app.invoke("state:save", payload); err != nil {
		t.Fatal(err)
	}
	loaded, err = app.invoke("state:load", nil)
	if err != nil {
		t.Fatal(err)
	}
	state, ok := loaded.(map[string]any)
	if !ok || state["schoolName"] != "Deneme Okulu" {
		t.Fatalf("saved state was not read back: %#v", loaded)
	}
	if _, err := os.Stat(filepath.Join(dir, stateFile)); err != nil {
		t.Fatal(err)
	}
}

func TestSyncRequiresCredentials(t *testing.T) {
	app := &host{dataDir: t.TempDir()}
	result, err := app.invoke("sync:pull", nil)
	if err != nil {
		t.Fatal(err)
	}
	body := result.(map[string]any)
	if body["error"] != "Senkron için Worker adresi, okul kodu ve jeton gerekli." {
		t.Fatalf("unexpected result: %#v", body)
	}
}

func TestWorkerBase(t *testing.T) {
	if workerBase("https://ornek.workers.dev/") != "https://ornek.workers.dev" {
		t.Fatal("trailing slash was kept")
	}
}
