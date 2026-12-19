package debts

import "testing"

func TestReferenceIn(t *testing.T) {
	tests := []struct {
		name      string
		reference string
		texts     []string
		want      string
	}{
		{"the column of the bank", "QL-9032", []string{"Contract QL-9032, principal"}, "QL-9032"},
		{"after a colon", "", []string{"Aizdevuma pamatsumma: 12-345678"}, "12-345678"},
		{"a word with digits", "", []string{"Northern Credit", "Loan (NC-5518), interest"}, "NC-5518"},
		{"a short number is no contract", "", []string{"Payment 12"}, ""},
		{"a reference without digits is not used", "ABCD", []string{"Agreement CL-20871"}, "CL-20871"},
		{"nothing", "", []string{"Corner shop"}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ReferenceIn(tt.reference, tt.texts...); got != tt.want {
				t.Errorf("ReferenceIn() = %q, want %q", got, tt.want)
			}
		})
	}
}
