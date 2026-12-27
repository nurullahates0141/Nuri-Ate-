//go:build !windows

package main

import "encoding/json"

func (h *host) exportState() (any, error) {
	return map[string]any{"error": "Dosya penceresi yalnızca Windows üzerinde açılır."}, nil
}

func (h *host) importState() (any, error) {
	return map[string]any{"error": "Dosya penceresi yalnızca Windows üzerinde açılır."}, nil
}

func (h *host) saveSheet(payload json.RawMessage) (any, error) {
	return map[string]any{"error": "Dosya penceresi yalnızca Windows üzerinde açılır."}, nil
}
