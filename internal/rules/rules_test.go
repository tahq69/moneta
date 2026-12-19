package rules

import (
	"testing"
)

func text(place, fit string, words ...string) Condition {
	return Condition{Kind: KindText, Place: place, Fit: fit, Words: words}
}

func TestFits(t *testing.T) {
	shop := Payment{Account: 1, Amount: -1250, Who: "SIA  Rimi Latvija", Description: "Pirkums 4402 Rīga", Reference: "RF-77"}
	wage := Payment{Account: 2, Amount: 250000, Who: "Employer Ltd", Description: "Darba alga par martu"}
	tests := []struct {
		name       string
		conditions []Condition
		payment    Payment
		want       bool
	}{
		{"nothing fits nothing", nil, shop, false},
		{"contains in the name", []Condition{text(PlaceWho, FitContains, "rimi")}, shop, true},
		{"letter case does not count", []Condition{text(PlaceWho, FitContains, "RIMI LATVIJA")}, shop, true},
		{"spaces are one", []Condition{text(PlaceWho, FitContains, "sia rimi")}, shop, true},
		{"marks over letters do not count", []Condition{text(PlaceDescription, FitContains, "riga")}, shop, true},
		{"marks in the words do not count", []Condition{text(PlaceDescription, FitContains, "Pīrkums")}, shop, true},
		{"one of the words is enough", []Condition{text(PlaceAny, FitContains, "maxima", "rimi")}, shop, true},
		{"none of the words", []Condition{text(PlaceAny, FitContains, "maxima", "lidl")}, shop, false},
		{"empty words never fit", []Condition{text(PlaceAny, FitContains, " ", "")}, shop, false},
		{"any is the name and the description", []Condition{text(PlaceAny, FitContains, "latvija pirkums")}, shop, true},
		{"the name is not the description", []Condition{text(PlaceDescription, FitContains, "rimi")}, shop, false},
		{"a space at the end is kept", []Condition{text(PlaceWho, FitContains, "rimi ")}, shop, true},
		{"a space at the end is a word end", []Condition{text(PlaceWho, FitContains, "rim ")}, shop, false},
		{"reference", []Condition{text(PlaceReference, FitContains, "rf-77")}, shop, true},
		{"any is not the reference", []Condition{text(PlaceAny, FitContains, "rf-77")}, shop, false},
		{"is the whole text", []Condition{text(PlaceWho, FitIs, "sia rimi latvija")}, shop, true},
		{"is not a part", []Condition{text(PlaceWho, FitIs, "rimi")}, shop, false},
		{"starts", []Condition{text(PlaceDescription, FitStarts, "darba alga")}, wage, true},
		{"starts not in the middle", []Condition{text(PlaceDescription, FitStarts, "alga")}, wage, false},
		{"money in", []Condition{{Kind: KindDirection, Direction: DirectionIn}}, wage, true},
		{"money out", []Condition{{Kind: KindDirection, Direction: DirectionOut}}, wage, false},
		{"account", []Condition{{Kind: KindAccount, Account: 1}}, shop, true},
		{"another account", []Condition{{Kind: KindAccount, Account: 2}}, shop, false},
		{"amount is, without its sign", []Condition{{Kind: KindAmount, Fit: AmountIs, Amount: 1250}}, shop, true},
		{"amount is not", []Condition{{Kind: KindAmount, Fit: AmountIs, Amount: 1251}}, shop, false},
		{"about is 10% more", []Condition{{Kind: KindAmount, Fit: AmountAbout, Amount: 1137}}, shop, true},
		{"about is 10% less", []Condition{{Kind: KindAmount, Fit: AmountAbout, Amount: 1380}}, shop, true},
		{"about, too far", []Condition{{Kind: KindAmount, Fit: AmountAbout, Amount: 1100}}, shop, false},
		{"between, both ends count", []Condition{{Kind: KindAmount, Fit: AmountBetween, Amount: 1000, To: 1250}}, shop, true},
		{"between, outside", []Condition{{Kind: KindAmount, Fit: AmountBetween, Amount: 1300, To: 2000}}, shop, false},
		{
			"all conditions must fit",
			[]Condition{text(PlaceWho, FitContains, "rimi"), {Kind: KindDirection, Direction: DirectionIn}},
			shop, false,
		},
		{
			"all conditions fit",
			[]Condition{text(PlaceWho, FitContains, "rimi"), {Kind: KindAccount, Account: 1}, {Kind: KindDirection, Direction: DirectionOut}},
			shop, true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Fits(tt.conditions, tt.payment); got != tt.want {
				t.Errorf("Fits() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestCheck(t *testing.T) {
	tests := []struct {
		name       string
		conditions []Condition
		ok         bool
	}{
		{"none", nil, false},
		{"text", []Condition{text(PlaceAny, FitContains, "rimi")}, true},
		{"text without words", []Condition{text(PlaceAny, FitContains, " ")}, false},
		{"unknown place", []Condition{text("somewhere", FitContains, "rimi")}, false},
		{"unknown fit", []Condition{text(PlaceAny, "ends", "rimi")}, false},
		{"direction", []Condition{{Kind: KindDirection, Direction: DirectionOut}}, true},
		{"unknown direction", []Condition{{Kind: KindDirection, Direction: "up"}}, false},
		{"account", []Condition{{Kind: KindAccount, Account: 3}}, true},
		{"no account", []Condition{{Kind: KindAccount}}, false},
		{"amount", []Condition{{Kind: KindAmount, Fit: AmountAbout, Amount: 100}}, true},
		{"amount of nothing", []Condition{{Kind: KindAmount, Fit: AmountIs}}, false},
		{"between", []Condition{{Kind: KindAmount, Fit: AmountBetween, Amount: 100, To: 100}}, true},
		{"between backwards", []Condition{{Kind: KindAmount, Fit: AmountBetween, Amount: 100, To: 99}}, false},
		{"unknown kind", []Condition{{Kind: "weather"}}, false},
		{"too many words", []Condition{text(PlaceAny, FitContains, make([]string, maxWords+1)...)}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := Check(tt.conditions); (err == nil) != tt.ok {
				t.Errorf("Check() = %v, want ok %v", err, tt.ok)
			}
		})
	}
}

func TestClean(t *testing.T) {
	got := Clean([]Condition{
		{Kind: KindText, Place: PlaceWho, Fit: FitContains, Words: []string{"  Rimi  Latvija ", "", " "}, Account: 4},
		{Kind: KindAmount, Fit: AmountIs, Amount: -500, To: 900},
	})
	if len(got[0].Words) != 1 || got[0].Words[0] != "Rimi Latvija" || got[0].Account != 0 {
		t.Errorf("text = %+v", got[0])
	}
	if got[1].Amount != 500 || got[1].To != 0 {
		t.Errorf("amount = %+v", got[1])
	}
}

func TestDecide(t *testing.T) {
	shop := Payment{Account: 1, Amount: -900, Who: "Corner Shop"}
	rules := []Rule{
		{ID: 1, On: false, Conditions: []Condition{text(PlaceWho, FitContains, "corner")}},
		{ID: 2, On: true, Conditions: []Condition{text(PlaceWho, FitContains, "garden")}},
		{ID: 3, On: true, Conditions: []Condition{text(PlaceWho, FitContains, "shop")}},
		{ID: 4, On: true, Conditions: []Condition{text(PlaceWho, FitContains, "corner")}},
	}
	if got := Decide(rules, shop); got == nil || got.ID != 3 {
		t.Errorf("Decide() = %+v, want rule 3: rules that are off are skipped, the first that fits wins", got)
	}
	if got := Decide(rules[:2], shop); got != nil {
		t.Errorf("Decide() = %+v, want none", got)
	}
}
