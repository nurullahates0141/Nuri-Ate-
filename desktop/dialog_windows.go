//go:build windows

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	ofnOverwritePrompt = 0x00000002
	ofnHideReadOnly    = 0x00000004
	ofnPathMustExist   = 0x00000800
	ofnFileMustExist   = 0x00001000
	ofnExplorer        = 0x00080000
)

type openFileName struct {
	lStructSize       uint32
	hwndOwner         uintptr
	hInstance         uintptr
	lpstrFilter       *uint16
	lpstrCustomFilter *uint16
	nMaxCustFilter    uint32
	nFilterIndex      uint32
	lpstrFile         *uint16
	nMaxFile          uint32
	lpstrFileTitle    *uint16
	nMaxFileTitle     uint32
	lpstrInitialDir   *uint16
	lpstrTitle        *uint16
	flags             uint32
	nFileOffset       uint16
	nFileExtension    uint16
	lpstrDefExt       *uint16
	lCustData         uintptr
	lpfnHook          uintptr
	lpTemplateName    *uint16
	pvReserved        uintptr
	dwReserved        uint32
	flagsEx           uint32
}

var (
	comdlg32            = windows.NewLazySystemDLL("comdlg32.dll")
	procGetSaveFileName = comdlg32.NewProc("GetSaveFileNameW")
	procGetOpenFileName = comdlg32.NewProc("GetOpenFileNameW")
)

func utf16Filter(parts ...string) *uint16 {
	var encoded []uint16
	for _, part := range parts {
		chunk, _ := windows.UTF16FromString(part)
		encoded = append(encoded, chunk...)
	}
	encoded = append(encoded, 0)
	return &encoded[0]
}

func chooseFile(owner uintptr, title, initial, filterLabel, pattern string, save bool) (string, bool) {
	buf := make([]uint16, 32768)
	if initial != "" {
		copied, _ := windows.UTF16FromString(initial)
		copy(buf, copied)
	}
	titlePtr, _ := windows.UTF16PtrFromString(title)
	ofn := openFileName{
		hwndOwner:    owner,
		lpstrFilter:  utf16Filter(filterLabel, pattern),
		nFilterIndex: 1,
		lpstrFile:    &buf[0],
		nMaxFile:     uint32(len(buf)),
		lpstrTitle:   titlePtr,
		flags:        ofnExplorer | ofnHideReadOnly | ofnPathMustExist,
	}
	ofn.lStructSize = uint32(unsafe.Sizeof(ofn))
	proc := procGetOpenFileName
	if save {
		ofn.flags |= ofnOverwritePrompt
		proc = procGetSaveFileName
	} else {
		ofn.flags |= ofnFileMustExist
	}
	ok, _, _ := proc.Call(uintptr(unsafe.Pointer(&ofn)))
	if ok == 0 {
		return "", false
	}
	return windows.UTF16ToString(buf), true
}

func (h *host) exportState() (any, error) {
	path, ok := chooseFile(h.hwnd, "Çizelgeyi dışa aktar", "nobet-cizelgesi.json", "JSON", "*.json", true)
	if !ok {
		return map[string]any{"canceled": true}, nil
	}
	state, err := readJSON(h.file(stateFile))
	if err != nil {
		return map[string]any{"error": "Dosya yazılamadı."}, nil
	}
	if state == nil {
		state = map[string]any{}
	}
	if err := writeJSON(path, state); err != nil {
		return map[string]any{"error": "Dosya yazılamadı."}, nil
	}
	return map[string]any{"ok": true, "filePath": path}, nil
}

func (h *host) importState() (any, error) {
	path, ok := chooseFile(h.hwnd, "Çizelge içe aktar", "", "JSON", "*.json", false)
	if !ok {
		return map[string]any{"canceled": true}, nil
	}
	data, err := readJSON(path)
	if err != nil || data == nil {
		return map[string]any{"error": "Dosya okunamadı."}, nil
	}
	if err := writeJSON(h.file(stateFile), data); err != nil {
		return map[string]any{"error": "Dosya okunamadı."}, nil
	}
	return map[string]any{"ok": true, "data": data}, nil
}

func (h *host) saveSheet(payload json.RawMessage) (any, error) {
	var req struct {
		DefaultPath string `json:"defaultPath"`
		Data        []int  `json:"data"`
	}
	if err := decodePayload(payload, &req); err != nil {
		return nil, err
	}
	name := req.DefaultPath
	if name == "" {
		name = "nobet-cizelgesi"
	}
	path, ok := chooseFile(h.hwnd, "Çizelgeyi kaydet", filepath.Base(name), "Tüm dosyalar", "*.*", true)
	if !ok {
		return map[string]any{"canceled": true}, nil
	}
	bytes := make([]byte, len(req.Data))
	for i, value := range req.Data {
		bytes[i] = byte(value)
	}
	if err := os.WriteFile(path, bytes, 0o644); err != nil {
		return map[string]any{"error": "Dosya yazılamadı."}, nil
	}
	return map[string]any{"ok": true, "filePath": path}, nil
}
