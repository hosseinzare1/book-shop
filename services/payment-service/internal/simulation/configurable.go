package simulation

import (
	"math/rand/v2"
	"sync"
	"time"
)

const (
	reasonDeclined   = "The card was declined by the simulated bank."
	reasonFunds      = "The card does not have enough funds."
	reasonProcessing = "The simulated bank failed while processing the payment."
	reasonTimeout    = "The simulated bank did not respond in time."
	reasonOutage     = "The payment simulator is unavailable."

	timeoutDelay = 5 * time.Second
)

// Float64Source supplies values in [0, 1) for flaky failures and jitter.
// Tests pass a fixed source so a run does not depend on chance.
type Float64Source interface {
	Float64() float64
}

// ConfigurableSimulator applies the admin simulation mode, the magic-card table,
// latency and jitter. Decide describes how long to wait and does not sleep.
type ConfigurableSimulator struct {
	mu     sync.Mutex
	random Float64Source
}

func NewConfigurable(random Float64Source) *ConfigurableSimulator {
	return &ConfigurableSimulator{random: random}
}

func (s *ConfigurableSimulator) Decide(r Request, cfg Config) Outcome {
	switch cfg.Mode {
	case "always_fail":
		return s.withDelay(declined(reasonDeclined), cfg, 0)
	case "timeout":
		o := technical("timeout", reasonTimeout)
		o.Delay = timeoutDelay
		return o
	case "down":
		return technical("simulated_outage", reasonOutage)
	case "", "normal":
		return s.normal(r, cfg)
	case "flaky":
		if s.fail(cfg.FailureRate) {
			return s.withDelay(technical("simulated_outage", reasonOutage), cfg, 0)
		}
		return s.normal(r, cfg)
	default:
		return technical("simulated_outage", reasonOutage)
	}
}

func (s *ConfigurableSimulator) normal(r Request, cfg Config) Outcome {
	switch r.CardNumber {
	case "4000000000000002":
		return s.withDelay(declined(reasonDeclined), cfg, 0)
	case "4000000000009995":
		return s.withDelay(Outcome{Status: "DECLINED", Code: "insufficient_funds", Reason: reasonFunds}, cfg, 0)
	case "4000000000000119":
		return s.withDelay(technical("processing_error", reasonProcessing), cfg, 0)
	case "4000000000003220":
		return s.withDelay(technical("timeout", reasonTimeout), cfg, timeoutDelay)
	default:
		return s.withDelay(Outcome{Status: "SUCCEEDED"}, cfg, 0)
	}
}

func (s *ConfigurableSimulator) fail(rate float64) bool {
	switch {
	case rate >= 1:
		return true
	case rate <= 0:
		return false
	default:
		return s.float64() < rate
	}
}

func (s *ConfigurableSimulator) withDelay(o Outcome, cfg Config, base time.Duration) Outcome {
	o.Delay = base + time.Duration(cfg.LatencyMs)*time.Millisecond + s.jitter(cfg.JitterMs)
	return o
}

func (s *ConfigurableSimulator) jitter(jitterMs int) time.Duration {
	if jitterMs <= 0 {
		return 0
	}
	// Float64 is in [0, 1), so this is an integer from 0 through jitterMs.
	n := int(s.float64() * float64(jitterMs+1))
	if n > jitterMs {
		n = jitterMs
	}
	if n < 0 {
		n = 0
	}
	return time.Duration(n) * time.Millisecond
}

func (s *ConfigurableSimulator) float64() float64 {
	if s == nil || s.random == nil {
		return rand.Float64()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.random.Float64()
}

func declined(reason string) Outcome {
	return Outcome{Status: "DECLINED", Code: "card_declined", Reason: reason}
}

func technical(code, reason string) Outcome {
	return Outcome{Status: "FAILED", Code: code, Reason: reason}
}
