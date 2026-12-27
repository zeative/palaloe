// From GOWA (MIT), without the parts that spoke to its worker.
package whatsapp

import (
	"crypto/rand"
	"time"

	domainCall "github.com/aldinokemal/go-whatsapp-web-multidevice/domains/call"
	"github.com/aldinokemal/go-whatsapp-web-multidevice/infrastructure/voip/wire"
	pkgError "github.com/aldinokemal/go-whatsapp-web-multidevice/pkg/error"
)

type browserVideo struct {
	token    string
	frames   chan []byte
	keyframe chan struct{}
	asked    time.Time // last request forwarded to the peer
}

// askPeerLocked keeps drops and browser requests from flooding the
// worker's command queue, which also carries audio and control.
func (video *browserVideo) askPeerLocked(call voiceCall) {
	if time.Since(video.asked) >= 200*time.Millisecond {
		video.asked = time.Now()
		call.RequestVideoKeyframe()
	}
}

func (video *browserVideo) requestKeyframe() {
	select {
	case video.keyframe <- struct{}{}:
	default:
	}
}

func (s *voiceSession) markActive() {
	if s.status.State != "active" {
		s.status.State = "active"
		if s.timer != nil {
			s.timer.Stop()
		}
	}
}

func (v *VoiceCalls) bindVideoLocked(s *voiceSession) string {
	video := &browserVideo{token: rand.Text(), frames: make(chan []byte, 2), keyframe: make(chan struct{}, 1)}
	s.video = video
	s.call.ReceiveVideo(func(frame []byte, orientation int) {
		v.mu.Lock()
		defer v.mu.Unlock()
		if v.current != s || s.status.State == "calling" || !wire.ValidVideo(frame, orientation) {
			return
		}
		s.markActive()
		s.status.ReceivedVideoFrames++
		// Keep the first picture in the same bounded queue during attachment.
		data := make([]byte, 1+len(frame))
		data[0] = byte(orientation)
		copy(data[1:], frame)
		if video.token == "" && len(video.frames) == cap(video.frames) {
			// A slow browser loses a picture here. Attachment requests its own IDR.
			video.askPeerLocked(s.call)
		}
		enqueueFrame(video.frames, data)
	}, video.requestKeyframe)
	return video.token
}

func (v *VoiceCalls) OpenVideo(id, token string) (*domainCall.MediaStream, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	s := v.current
	if s == nil || s.status.CallID != id || s.busy || s.audio == nil || s.video == nil || !callTokenMatches(s.video.token, token) {
		return nil, pkgError.ErrCallNotFound
	}
	a, video := s.audio, s.video
	video.token = ""
	if s.status.State != "calling" {
		// Early frames may have arrived before the sink or fallen out of the queue.
		s.call.RequestVideoKeyframe()
	}
	if a.token == "" {
		a.timeout.Stop()
	}
	return &domainCall.MediaStream{
		Receive: video.frames, Keyframe: video.keyframe, Done: a.done,
		RequestKeyframe: func() {
			v.mu.Lock()
			defer v.mu.Unlock()
			// The worker only accepts this after an answer.
			if v.current == s && (s.status.State == "active" || s.status.State == "connecting") {
				video.askPeerLocked(s.call)
			}
		},
		Send: func(data []byte) {
			if len(data) < 2 || !wire.ValidVideo(data[1:], int(data[0])) {
				return
			}
			v.mu.Lock()
			allowed := v.current == s && !s.busy && a.token == "" && (s.status.State == "active" || s.status.State == "connecting")
			v.mu.Unlock()
			if allowed {
				s.call.SendVideo(data[1:], int(data[0]))
			}
		},
		Close: func() { v.dropAudio(s, false) },
	}, nil
}
