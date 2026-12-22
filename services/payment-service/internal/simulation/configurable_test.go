package simulation

import (
	"sync"
	"testing"
	"time"
)

func TestConfigurableSimulator(t *testing.T) {
	const (
		okCard       = "4242424242424242"
		declinedCard = "4000000000000002"
		fundsCard    = "4000000000009995"
		errorCard    = "4000000000000119"
		timeoutCard  = "4000000000003220"
		otherCard    = "5555555555554444"
	)
	for _, tc := range []struct {
		name   string
		card   string
		cfg    Config
		random []float64
		status string
		code   string
		reason string
		delay  time.Duration
	}{
		{name: "normal success", card: okCard, cfg: Config{Mode: "normal"}, status: "SUCCEEDED"},
		{name: "normal other card", card: otherCard, cfg: Config{Mode: "normal"}, status: "SUCCEEDED"},
		{name: "normal empty mode", card: okCard, status: "SUCCEEDED"},
		{name: "normal declined", card: declinedCard, cfg: Config{Mode: "normal"}, status: "DECLINED", code: "card_declined", reason: reasonDeclined},
		{name: "normal insufficient funds", card: fundsCard, cfg: Config{Mode: "normal"}, status: "DECLINED", code: "insufficient_funds", reason: reasonFunds},
		{name: "normal processing error", card: errorCard, cfg: Config{Mode: "normal"}, status: "FAILED", code: "processing_error", reason: reasonProcessing},
		{name: "normal timeout card", card: timeoutCard, cfg: Config{Mode: "normal"}, status: "FAILED", code: "timeout", reason: reasonTimeout, delay: timeoutDelay},
		{name: "normal latency", card: okCard, cfg: Config{Mode: "normal", LatencyMs: 250}, status: "SUCCEEDED", delay: 250 * time.Millisecond},
		{name: "normal timeout card plus latency", card: timeoutCard, cfg: Config{Mode: "normal", LatencyMs: 100}, status: "FAILED", code: "timeout", delay: timeoutDelay + 100*time.Millisecond},
		{name: "normal ignores failure rate", card: okCard, cfg: Config{Mode: "normal", FailureRate: 1}, status: "SUCCEEDED"},
		{name: "jitter zero", card: okCard, cfg: Config{Mode: "normal", LatencyMs: 10, JitterMs: 100}, random: []float64{0}, status: "SUCCEEDED", delay: 10 * time.Millisecond},
		{name: "jitter middle", card: okCard, cfg: Config{Mode: "normal", JitterMs: 100}, random: []float64{0.5}, status: "SUCCEEDED", delay: 50 * time.Millisecond},
		{name: "jitter top", card: okCard, cfg: Config{Mode: "normal", JitterMs: 100}, random: []float64{0.999}, status: "SUCCEEDED", delay: 100 * time.Millisecond},
		{name: "jitter clamps above max", card: okCard, cfg: Config{Mode: "normal", JitterMs: 100}, random: []float64{1}, status: "SUCCEEDED", delay: 100 * time.Millisecond},
		{name: "jitter clamps negative", card: okCard, cfg: Config{Mode: "normal", JitterMs: 100}, random: []float64{-1}, status: "SUCCEEDED"},

		{name: "always fail success card", card: okCard, cfg: Config{Mode: "always_fail"}, status: "DECLINED", code: "card_declined", reason: reasonDeclined},
		{name: "always fail funds card", card: fundsCard, cfg: Config{Mode: "always_fail"}, status: "DECLINED", code: "card_declined", reason: reasonDeclined},
		{name: "always fail latency", card: okCard, cfg: Config{Mode: "always_fail", LatencyMs: 20}, status: "DECLINED", code: "card_declined", delay: 20 * time.Millisecond},

		{name: "timeout mode", card: okCard, cfg: Config{Mode: "timeout"}, status: "FAILED", code: "timeout", reason: reasonTimeout, delay: timeoutDelay},
		{name: "timeout mode ignores card", card: declinedCard, cfg: Config{Mode: "timeout"}, status: "FAILED", code: "timeout", reason: reasonTimeout, delay: timeoutDelay},
		{name: "timeout mode plus latency", card: okCard, cfg: Config{Mode: "timeout", LatencyMs: 15, JitterMs: 40}, random: []float64{0.9}, status: "FAILED", code: "timeout", delay: timeoutDelay},
		{name: "timeout mode zero latency zero jitter", card: okCard, cfg: Config{Mode: "timeout", LatencyMs: 0, JitterMs: 0}, status: "FAILED", code: "timeout", delay: timeoutDelay},
		{name: "timeout mode non-zero latency", card: okCard, cfg: Config{Mode: "timeout", LatencyMs: 250}, status: "FAILED", code: "timeout", delay: timeoutDelay},
		{name: "timeout mode non-zero jitter", card: okCard, cfg: Config{Mode: "timeout", JitterMs: 100}, random: []float64{0.999}, status: "FAILED", code: "timeout", delay: timeoutDelay},
		{name: "timeout mode latency and jitter", card: okCard, cfg: Config{Mode: "timeout", LatencyMs: 250, JitterMs: 100}, random: []float64{0.5}, status: "FAILED", code: "timeout", delay: timeoutDelay},

		{name: "down", card: okCard, cfg: Config{Mode: "down", LatencyMs: 500, JitterMs: 500}, status: "FAILED", code: "simulated_outage", reason: reasonOutage},
		{name: "down ignores card", card: declinedCard, cfg: Config{Mode: "down"}, status: "FAILED", code: "simulated_outage", reason: reasonOutage},

		{name: "flaky rate 0 success", card: okCard, cfg: Config{Mode: "flaky", FailureRate: 0}, status: "SUCCEEDED"},
		{name: "flaky rate 0 declined", card: declinedCard, cfg: Config{Mode: "flaky", FailureRate: 0}, status: "DECLINED", code: "card_declined"},
		{name: "flaky rate 0 funds", card: fundsCard, cfg: Config{Mode: "flaky", FailureRate: 0}, status: "DECLINED", code: "insufficient_funds"},
		{name: "flaky rate 0 processing", card: errorCard, cfg: Config{Mode: "flaky", FailureRate: 0}, status: "FAILED", code: "processing_error"},
		{name: "flaky rate 0 timeout card", card: timeoutCard, cfg: Config{Mode: "flaky", FailureRate: 0}, status: "FAILED", code: "timeout", delay: timeoutDelay},
		{name: "flaky rate 1 success", card: okCard, cfg: Config{Mode: "flaky", FailureRate: 1}, status: "FAILED", code: "simulated_outage", reason: reasonOutage},
		{name: "flaky rate 1 declined", card: declinedCard, cfg: Config{Mode: "flaky", FailureRate: 1}, status: "FAILED", code: "simulated_outage"},
		{name: "flaky rate 1 latency", card: okCard, cfg: Config{Mode: "flaky", FailureRate: 1, LatencyMs: 10}, status: "FAILED", code: "simulated_outage", delay: 10 * time.Millisecond},
		{name: "flaky 0.5 fails below rate", card: okCard, cfg: Config{Mode: "flaky", FailureRate: 0.5}, random: []float64{0.49}, status: "FAILED", code: "simulated_outage"},
		{name: "flaky 0.5 succeeds at rate", card: okCard, cfg: Config{Mode: "flaky", FailureRate: 0.5}, random: []float64{0.5}, status: "SUCCEEDED"},
		{name: "flaky 0.5 follows declined card", card: declinedCard, cfg: Config{Mode: "flaky", FailureRate: 0.5}, random: []float64{0.5}, status: "DECLINED", code: "card_declined"},
		{name: "flaky 0.5 zero roll fails", card: fundsCard, cfg: Config{Mode: "flaky", FailureRate: 0.5}, random: []float64{0}, status: "FAILED", code: "simulated_outage"},
		{name: "unknown mode", card: okCard, cfg: Config{Mode: "sideways", LatencyMs: 500}, status: "FAILED", code: "simulated_outage", reason: reasonOutage},
	} {
		t.Run(tc.name, func(t *testing.T) {
			start := time.Now()
			got := NewConfigurable(&fixedRandom{values: tc.random}).Decide(Request{CardNumber: tc.card, AmountMinor: 4500000}, tc.cfg)
			if time.Since(start) > 50*time.Millisecond {
				t.Fatal("Decide slept")
			}
			if got.Status != tc.status || got.Code != tc.code || got.Delay != tc.delay {
				t.Errorf("outcome status=%s code=%s delay=%s, want status=%s code=%s delay=%s", got.Status, got.Code, got.Delay, tc.status, tc.code, tc.delay)
			}
			if tc.reason != "" && got.Reason != tc.reason {
				t.Errorf("reason %q, want %q", got.Reason, tc.reason)
			}
		})
	}
}

func TestNewUsesConfigurableSimulator(t *testing.T) {
	got := New().Decide(Request{CardNumber: "4000000000009995", AmountMinor: 4500000}, Config{Mode: "normal"})
	if got.Status != "DECLINED" || got.Code != "insufficient_funds" || got.Delay != 0 {
		t.Fatalf("unexpected outcome: %+v", got)
	}
}

func TestConfigurableSimulatorConcurrent(t *testing.T) {
	sim := NewConfigurable(&fixedRandom{values: []float64{0.9, 0.1, 0.9, 0.1, 0.9, 0.1}})
	cfg := Config{Mode: "flaky", FailureRate: 0.5, JitterMs: 4}
	var wg sync.WaitGroup
	for range 32 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			got := sim.Decide(Request{CardNumber: "4242424242424242", AmountMinor: 1000}, cfg)
			if got.Status != "SUCCEEDED" && got.Status != "FAILED" {
				t.Errorf("unexpected status %s", got.Status)
			}
			if got.Delay < 0 || got.Delay > 4*time.Millisecond {
				t.Errorf("delay %s outside jitter", got.Delay)
			}
		}()
	}
	wg.Wait()
}

type fixedRandom struct {
	values []float64
	i      int
}

func (f *fixedRandom) Float64() float64 {
	if f.i >= len(f.values) {
		return 0
	}
	v := f.values[f.i]
	f.i++
	return v
}
