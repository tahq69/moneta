package packs

import (
	"testing"

	"moneta/internal/rules"
)

func TestRulePacks(t *testing.T) {
	keys := map[string]string{} // category key → kind
	for kind, tops := range Categories() {
		for _, top := range tops {
			keys[top.Key] = kind
			for _, child := range top.Inside {
				keys[child.Key] = kind
			}
		}
	}
	packs := RulePacks()
	if len(packs) == 0 || packs[len(packs)-1].Bank != "" {
		t.Fatalf("packs of banks come first, then the others: %v", packs)
	}
	for _, p := range packs {
		for _, lang := range []string{"en", "lv", "ru"} {
			if p.Names[lang] == "" {
				t.Errorf("%s: no name in %s", p.ID, lang)
			}
		}
		seen := map[string]bool{}
		for _, r := range p.Rules {
			if r.Key == "" || seen[r.Key] {
				t.Errorf("%s: a key is missing or used twice: %q", p.ID, r.Key)
			}
			seen[r.Key] = true
			switch {
			case r.Transfer != "" && (r.Transfer != TransferOutside || r.Category != "" || r.Debt != ""):
				t.Errorf("%s: a transfer goes outside and gives no category", p.SeedKey(r))
			case r.Debt != "" && (r.Category != "" || (r.Debt != "principal" && r.Debt != "interest" && r.Debt != "both")):
				t.Errorf("%s: a debt is principal, interest or both, and gives no category", p.SeedKey(r))
			case r.Transfer == "" && r.Debt == "":
				if _, ok := keys[r.Category]; !ok {
					t.Errorf("%s: no ready-made category %q", p.SeedKey(r), r.Category)
				}
			}
			if err := rules.Check(r.Conditions); err != nil {
				t.Errorf("%s: %v", p.SeedKey(r), err)
			}
		}
	}
}

// The rules of a pack are tried in their order: a longer text that means something else stands
// before the shorter one.
func TestRulePacksOrder(t *testing.T) {
	var latvia RulePack
	for _, p := range RulePacks() {
		if p.ID == "latvia" {
			latvia = p
		}
	}
	decide := func(who string) string {
		var list []rules.Rule
		for i, r := range latvia.Rules {
			list = append(list, rules.Rule{ID: int64(i), On: true, Conditions: r.Conditions})
		}
		if r := rules.Decide(list, rules.Payment{Amount: -100, Who: who}); r != nil {
			return latvia.Rules[r.ID].Category
		}
		return ""
	}
	for who, want := range map[string]string{
		"Rigas Satiksme stavvieta": "parking",
		"Rīgas satiksme":           "public-transport",
		"CSDD tehniska apskate":    "car-maintenance",
		"CSDD":                     "taxes",
		"Bite Latvija":             "phone",
		"Bitenieks":                "",
	} {
		if got := decide(who); got != want {
			t.Errorf("%q: %q, want %q", who, got, want)
		}
	}
}

// The DIY store is written "DEPO-VEIKALS": "depo" alone is also the start of a deposit.
func TestRepairsAreNotDeposits(t *testing.T) {
	var repairs []rules.Condition
	for _, p := range RulePacks() {
		for _, r := range p.Rules {
			if p.SeedKey(r) == "latvia/repairs" {
				repairs = r.Conditions
			}
		}
	}
	for who, want := range map[string]bool{
		"DEPO-VEIKALS":  true,
		"Depo-veikals":  true,
		"Optimera":      true,
		"Ksenukai":      true,
		"Būvmateriāli":  true,
		"K-Rauta":       true,
		"Ligo-serviss":  true,
		"Deposit":       false,
		"Depozīts":      false,
		"Term depozita": false,
	} {
		if got := rules.Fits(repairs, rules.Payment{Amount: -100, Who: who}); got != want {
			t.Errorf("%q: %v, want %v", who, got, want)
		}
	}
}
