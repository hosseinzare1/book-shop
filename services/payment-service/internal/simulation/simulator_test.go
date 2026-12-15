package simulation

import "testing"

func TestDefaultSimulator(t *testing.T) {
	for _, tc := range []struct{ name, card, status, code string }{
		{"approval", "4242424242424242", "SUCCEEDED", ""},
		{"decline", "4000000000000002", "DECLINED", "card_declined"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := (DefaultSimulator{}).Decide(Request{CardNumber: tc.card, AmountMinor: 4500000}, Config{Mode: "normal"})
			if got.Status != tc.status || got.Code != tc.code || got.Delay != 0 {
				t.Errorf("unexpected outcome: %+v", got)
			}
		})
	}
}
