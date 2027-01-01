package whatsapp

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"

	"github.com/rs/zerolog"
)

// unplayedSound passes on one thing of all that meowcaller logs: that a phone
// sends sound it cannot play, which is otherwise only heard as silence. The rest
// names numbers and addresses, and goes nowhere.
type unplayedSound struct {
	mu   sync.Mutex
	seen map[string]bool
}

func unplayed() zerolog.Logger {
	return zerolog.New(&unplayedSound{seen: map[string]bool{}}).Level(zerolog.DebugLevel)
}

func (u *unplayedSound) Write(line []byte) (int, error) {
	var said struct {
		Message    string `json:"message"`
		Toc        int    `json:"toc_byte"`
		SampleRate int    `json:"sample_rate"`
		FrameMs    int    `json:"frame_ms"`
	}
	if json.Unmarshal(line, &said) != nil {
		return len(line), nil
	}
	why := ""
	switch {
	case strings.HasPrefix(said.Message, "dropping unsupported"):
		why = "unsupported"
	case strings.HasPrefix(said.Message, "concealing malformed"):
		why = "malformed"
	case strings.Contains(said.Message, "standard-Opus packet"):
		why = "opus"
	default:
		return len(line), nil
	}
	// Once for each kind: a phone says the same sixteen times a second.
	kind := fmt.Sprint(why, said.Toc)
	u.mu.Lock()
	defer u.mu.Unlock()
	if !u.seen[kind] && len(u.seen) < 50 {
		u.seen[kind] = true
		fmt.Fprintf(os.Stderr, "{\"unplayed\":%q,\"first\":%d,\"rate\":%d,\"ms\":%d}\n", why, said.Toc, said.SampleRate, said.FrameMs)
	}
	return len(line), nil
}
