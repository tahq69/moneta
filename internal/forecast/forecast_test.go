package forecast

import (
	"reflect"
	"testing"
)

const today = "2026-11-18"

func keys(list []Event) []string {
	out := make([]string, len(list))
	for i, e := range list {
		out[i] = e.Key
	}
	return out
}

func TestBuild(t *testing.T) {
	salary := Event{Key: "salary", Series: 1, Name: "Salary", Kind: KindIn, Account: 1, Date: "2026-11-25", Amount: 2000_00}
	rent := Event{Key: "rent", Series: 2, Name: "Rent", Kind: KindOut, Account: 1, Date: "2026-11-20", Amount: 600_00}
	accounts := []Account{{ID: 1, Balance: 1000_00, Counted: true}, {ID: 2, Balance: 300_00, Counted: true}, {ID: 3, Balance: 50_00}}

	tests := []struct {
		name       string
		events     []Event
		wantPayday string
		wantUntil  string
		wantFree   int64
		wantKeys   []string
	}{
		{
			name:       "free is what is there and what comes, until the day before payday",
			events:     []Event{rent, salary},
			wantPayday: "2026-11-25", wantUntil: "2026-11-24", wantFree: 700_00, wantKeys: []string{"rent", "salary"},
		},
		{
			name:       "what comes on payday itself is not free yet",
			events:     []Event{salary, {Key: "late-bill", Kind: KindOut, Account: 1, Date: "2026-11-25", Amount: 10_00}},
			wantPayday: "2026-11-25", wantUntil: "2026-11-24", wantFree: 1300_00, wantKeys: []string{"late-bill", "salary"},
		},
		{
			name:       "no income: until the end of the month",
			events:     []Event{rent, {Key: "next", Kind: KindOut, Account: 1, Date: "2026-12-02", Amount: 100_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 700_00, wantKeys: []string{"rent", "next"},
		},
		{
			name:       "the account of an event is not counted: it is left out",
			events:     []Event{rent, {Key: "card", Kind: KindOut, Account: 3, Date: "2026-11-21", Amount: 40_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 700_00, wantKeys: []string{"rent"},
		},
		{
			name:       "a move from an account that is not counted to one that is adds money",
			events:     []Event{{Key: "top-up", Kind: KindMove, Account: 3, To: 1, Date: "2026-11-21", Amount: 50_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 1350_00, wantKeys: []string{"top-up"},
		},
		{
			name:       "a move between two counted accounts changes nothing",
			events:     []Event{{Key: "save", Kind: KindMove, Account: 1, To: 2, Date: "2026-11-21", Amount: 100_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 1300_00, wantKeys: []string{"save"},
		},
		{
			name:       "a past day that is not paid lands on today",
			events:     []Event{{Key: "old", Kind: KindOut, Account: 1, Date: "2026-11-10", Amount: 100_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 1200_00, wantKeys: []string{"old"},
		},
		{
			name: "the payday that people chose wins over a larger income",
			events: []Event{
				salary,
				{Key: "bonus", Series: 3, Kind: KindIn, Account: 1, Date: "2026-11-22", Amount: 3000_00},
				{Key: "pay", Series: 4, Kind: KindIn, Account: 1, Date: "2026-11-28", Amount: 100_00, Payday: true},
			},
			wantPayday: "2026-11-28", wantUntil: "2026-11-27", wantFree: 6300_00, wantKeys: []string{"bonus", "salary", "pay"},
		},
		{
			name: "without a choice the largest income is the payday",
			events: []Event{
				salary,
				{Key: "small", Series: 3, Kind: KindIn, Account: 1, Date: "2026-11-22", Amount: 100_00},
			},
			wantPayday: "2026-11-25", wantUntil: "2026-11-24", wantFree: 1400_00, wantKeys: []string{"small", "salary"},
		},
		{
			name:       "a move in is no income, so there is no payday",
			events:     []Event{{Key: "in-move", Kind: KindMove, Account: 3, To: 1, Date: "2026-11-22", Amount: 900_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 2200_00, wantKeys: []string{"in-move"},
		},
		{
			name:       "beyond how far people can look is left out",
			events:     []Event{{Key: "far", Kind: KindOut, Account: 1, Date: "2027-06-01", Amount: 10_00}},
			wantPayday: "", wantUntil: "2026-11-30", wantFree: 1300_00, wantKeys: []string{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Build(today, accounts, tt.events)
			if got.Payday != tt.wantPayday || got.Until != tt.wantUntil || got.Start != 1300_00 || got.Free != tt.wantFree {
				t.Errorf("payday %q until %q start %d free %d, want %q %q 130000 %d",
					got.Payday, got.Until, got.Start, got.Free, tt.wantPayday, tt.wantUntil, tt.wantFree)
			}
			if !reflect.DeepEqual(keys(got.Events), tt.wantKeys) {
				t.Errorf("events %v, want %v", keys(got.Events), tt.wantKeys)
			}
		})
	}
}

func TestBuildMarks(t *testing.T) {
	got := Build(today,
		[]Account{{ID: 1, Balance: 10_00, Counted: true}},
		[]Event{
			{Key: "a", Series: 1, Kind: KindIn, Account: 1, Date: "2026-11-25", Amount: 100_00},
			{Key: "b", Series: 1, Kind: KindIn, Account: 1, Date: "2026-12-25", Amount: 100_00},
			{Key: "c", Series: 2, Kind: KindIn, Account: 1, Date: "2026-11-26", Amount: 50_00},
			{Key: "old", Kind: KindOut, Account: 1, Date: "2026-11-10", Amount: 5_00},
		})
	for _, e := range got.Events {
		switch e.Key {
		case "a", "b":
			if !e.Payday {
				t.Errorf("%s: every income of the payday series is marked", e.Key)
			}
		case "c":
			if e.Payday {
				t.Error("c: another income is not the payday")
			}
		case "old":
			if e.Date != today || e.Late != "2026-11-10" {
				t.Errorf("old: date %s late %s", e.Date, e.Late)
			}
		}
	}
}

// What is there now and what comes add up to the balance of the last day.
func TestFreeIsTheBalanceOfTheLastDay(t *testing.T) {
	accounts := []Account{{ID: 1, Balance: 500_00, Counted: true}, {ID: 2, Balance: 100_00, Counted: true}}
	events := []Event{
		{Key: "1", Kind: KindOut, Account: 1, Date: "2026-11-19", Amount: 120_00},
		{Key: "2", Kind: KindMove, Account: 1, To: 2, Date: "2026-11-20", Amount: 80_00},
		{Key: "3", Kind: KindIn, Account: 2, Date: "2026-11-21", Amount: 30_00},
		{Key: "4", Kind: KindOut, Account: 2, Date: "2026-11-30", Amount: 1_00},
	}
	got := Build(today, accounts, events)
	counted := func(id int64) bool { return id == 1 || id == 2 }
	var sum int64
	for _, e := range got.Events {
		sum += Change(e, counted)
	}
	if got.Free != got.Start+sum {
		t.Errorf("free %d, start %d + events %d", got.Free, got.Start, sum)
	}
	if want := int64(600_00 - 120_00 + 30_00 - 1_00); got.Free != want {
		t.Errorf("free %d, want %d", got.Free, want)
	}
}
