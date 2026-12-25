//go:build windows

package main

import (
	"embed"
	"encoding/json"
	"io/fs"
	"net"
	"net/http"
	"path"
	"strings"
	"unsafe"

	"github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

//go:embed web
var webFiles embed.FS

const bridgeJS = `(function () {
  function call(method, payload) {
    return window.nobetInvoke(method, payload === undefined ? null : payload);
  }
  window.nobetAPI = {
    loadState: function () { return call("state:load"); },
    saveState: function (state) { return call("state:save", state); },
    loadConfig: function () { return call("config:load"); },
    saveConfig: function (config) { return call("config:save", config); },
    exportState: function () { return call("state:export"); },
    importState: function () { return call("state:import"); },
    syncPull: function () { return call("sync:pull"); },
    syncPush: function (payload) { return call("sync:push", payload); },
    syncHealth: function () { return call("sync:health"); },
    saveBinary: function (payload) { return call("sheet:save", payload); },
    printPage: function () { window.print(); return Promise.resolve({ ok: true }); },
    platform: "win32"
  };
})();`

func showError(text string) {
	title, _ := windows.UTF16PtrFromString("Nöbet Çizelgesi")
	body, _ := windows.UTF16PtrFromString(text)
	_, _ = windows.MessageBox(0, body, title, windows.MB_OK|windows.MB_ICONERROR)
}

func contentType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".html":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".js":
		return "text/javascript; charset=utf-8"
	case ".json":
		return "application/json; charset=utf-8"
	case ".png":
		return "image/png"
	default:
		return "application/octet-stream"
	}
}

func startServer() (string, error) {
	root, err := fs.Sub(webFiles, "web")
	if err != nil {
		return "", err
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" || name == "." {
			name = "index.html"
		}
		data, err := fs.ReadFile(root, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", contentType(name))
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(data)
	})
	go http.Serve(listener, mux)
	return "http://" + listener.Addr().String() + "/index.html", nil
}

func main() {
	dataDir, err := userDataDir()
	if err != nil {
		showError("Kayıt klasörü açılamadı.")
		return
	}
	app := &host{dataDir: dataDir}
	url, err := startServer()
	if err != nil {
		showError("Uygulama başlatılamadı.")
		return
	}

	view := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		DataPath:  dataDir + `\webview`,
		WindowOptions: webview2.WindowOptions{
			Title:  "Nöbet Çizelgesi",
			Width:  1280,
			Height: 860,
			Center: true,
		},
	})
	if view == nil {
		showError("Microsoft Edge WebView2 bulunamadı. Windows 10/11 üzerinde WebView2 çalışma zamanını kurup yeniden deneyin.")
		return
	}
	defer view.Destroy()
	app.hwnd = uintptr(unsafe.Pointer(view.Window()))
	view.SetSize(980, 680, webview2.HintMin)
	if err := view.Bind("nobetInvoke", func(method string, payload json.RawMessage) (any, error) {
		return app.invoke(method, payload)
	}); err != nil {
		showError("Uygulama köprüsü kurulamadı.")
		return
	}
	view.Init(bridgeJS)
	view.Navigate(url)
	view.Run()
}
