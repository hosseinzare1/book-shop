package simulation

import "time"

type Config struct {
	Mode                string
	FailureRate         float64
	LatencyMs, JitterMs int
}

type Request struct {
	CardNumber  string
	AmountMinor int64
}

type Outcome struct {
	Status       string
	Code, Reason string
	Delay        time.Duration
}

// Decide describes the delay. The caller waits so it can honour the RPC deadline.
type Simulator interface {
	Decide(Request, Config) Outcome
}

type DefaultSimulator struct{}

func (DefaultSimulator) Decide(r Request, _ Config) Outcome {
	if r.CardNumber == "4000000000000002" {
		return Outcome{Status: "DECLINED", Code: "card_declined", Reason: "The card was declined by the simulated bank."}
	}
	return Outcome{Status: "SUCCEEDED"}
}

func New() Simulator { return NewConfigurable(nil) }
