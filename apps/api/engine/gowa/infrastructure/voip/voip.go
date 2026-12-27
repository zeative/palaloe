// Package voip says whether this build can call. Upstream it fetches a closed
// worker and watches over it; here the open library is part of the program.
package voip

import "context"

type Info struct {
	Enabled   bool   `json:"enabled"`
	Available bool   `json:"available"`
	State     string `json:"state"`
	Version   string `json:"version,omitempty"`
}

func Status(enabled bool) Info {
	if !enabled {
		return Info{State: "disabled"}
	}
	return Info{Enabled: true, Available: true, State: "available", Version: "meowcaller"}
}

// VideoAvailable: calls are answered by voice alone.
func (Info) VideoAvailable() bool { return false }

// Start has nothing to fetch.
func Start(context.Context, string, string) {}
