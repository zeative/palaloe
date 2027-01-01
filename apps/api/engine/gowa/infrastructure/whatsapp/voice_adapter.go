package whatsapp

import (
	"context"
	"sync"
	"time"

	"github.com/purpshell/meowcaller"
	"github.com/sirupsen/logrus"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
)

// newVoiceCalls hands the calls of one client to meowcaller. It has to happen
// before that client connects.
func newVoiceCalls(wa *whatsmeow.Client) *VoiceCalls {
	v := &VoiceCalls{}
	client := meowcaller.NewClient(wa, meowcaller.WithLogger(unplayed()), meowcaller.WithOfferGate(func(offer meowcaller.IncomingOffer) bool {
		return v.allowOffer(voiceOffer{CallID: offer.CallID, Group: offer.Group, Video: offer.Video})
	}))
	if err := client.HookError(); err != nil {
		logrus.WithError(err).Warn("Calls do not fit this version of whatsmeow")
		return nil
	}
	client.OnIncomingCall(func(call *meowcaller.Call) {
		v.mu.Lock()
		generation := v.generation
		v.mu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		caller := NormalizeJIDFromLID(ctx, call.Peer(), wa).ToNonAD()
		s := v.reserveIncoming(wrapCall(call), caller.String(), generation, false)
		if s == nil {
			return
		}
		v.mu.Lock()
		if v.current == s {
			s.busy = false
		}
		v.mu.Unlock()
	})
	v.dial = func(ctx context.Context, target string) (voiceCall, error) {
		call, err := client.Call(ctx, target)
		if err != nil {
			return nil, err
		}
		return wrapCall(call), nil
	}
	return v
}

// openCall is a meowcaller call as the rest of GOWA knows one.
type openCall struct {
	*meowcaller.Call
	mu    sync.Mutex
	ended bool
	onEnd func()
}

func wrapCall(call *meowcaller.Call) *openCall {
	c := &openCall{Call: call}
	call.OnEnd(func(string) { c.finish() })
	if call.State() == meowcaller.CallPhaseEnded {
		c.finish()
	}
	return c
}

func (c *openCall) finish() {
	c.mu.Lock()
	fn := c.onEnd
	first := !c.ended
	c.ended = true
	c.mu.Unlock()
	if first && fn != nil {
		fn()
	}
}

func (c *openCall) Peer() types.JID { return c.Call.Peer().ToNonAD() }

func (c *openCall) Ended() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.ended
}

func (c *openCall) OnEnd(fn func()) {
	c.mu.Lock()
	c.onEnd = fn
	c.mu.Unlock()
}

func (c *openCall) Abort() { c.Call.Abandon() }

func (c *openCall) Receive(sink voiceSink) {
	c.Call.Receive(meowcaller.SinkFunc(func(frame []float32) { sink(frame) }))
}

func (c *openCall) Play(source voiceSource) { c.Call.Play(steady{source}) }

// Calls are answered by voice alone.
func (c *openCall) ReceiveVideo(func([]byte, int), func()) {}
func (c *openCall) SendVideo([]byte, int)                  {}
func (c *openCall) RequestVideoKeyframe()                  {}

// steady never leaves a gap: nothing to say is said as silence.
type steady struct{ voiceSource }

func (s steady) ReadFrame() ([]float32, error) {
	frame, err := s.voiceSource.ReadFrame()
	if err == nil && len(frame) == 0 {
		frame = make([]float32, voiceSamples)
	}
	return frame, err
}

func (steady) Close() error { return nil }
