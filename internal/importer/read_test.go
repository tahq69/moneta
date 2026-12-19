package importer_test

import (
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"moneta/internal/importer"
	"moneta/internal/packs"
)

var update = flag.Bool("update", false, "rewrite the golden files")

// golden is what a test compares: the lines without the cells, which the file already shows.
type golden struct {
	From, To         string
	Opening, Closing *int64
	Key, Currency    string
	Lines            []goldenLine
}

type goldenLine struct {
	Line                        int
	Status                      string
	Date, When                  string `json:",omitempty"`
	Who, Description, Reference string `json:",omitempty"`
	Amount, Fee                 int64  `json:",omitempty"`
	ID                          string `json:",omitempty"`
	Problem, Value              string `json:",omitempty"`
	Column                      int    `json:",omitempty"`
}

func readFile(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "statements", name))
	if err != nil {
		t.Fatal(err)
	}
	text, err := importer.Decode(raw)
	if err != nil {
		t.Fatal(err)
	}
	return text
}

func ready(t *testing.T, key string) packs.Format {
	t.Helper()
	f, ok := packs.FormatByKey(key)
	if !ok {
		t.Fatalf("no format %q", key)
	}
	return f
}

func TestReadGolden(t *testing.T) {
	tests := []struct {
		file     string
		settings importer.Settings
	}{
		{"swedbank.csv", ready(t, "swedbank").Settings},
		{"revolut.csv", ready(t, "revolut").Settings},
		{"debit-credit.csv", importer.Guess(readFile(t, "debit-credit.csv"))},
	}
	for _, tt := range tests {
		t.Run(tt.file, func(t *testing.T) {
			if err := tt.settings.Check(); err != nil {
				t.Fatalf("settings: %v", err)
			}
			res := importer.Read(importer.Split(readFile(t, tt.file), tt.settings.Separator), tt.settings)
			got := golden{From: res.From, To: res.To, Opening: res.Opening, Closing: res.Closing, Key: res.Key, Currency: res.Currency}
			for _, l := range res.Lines {
				got.Lines = append(got.Lines, goldenLine{
					l.Line, l.Status, l.Date, l.When, l.Who, l.Description, l.Reference, l.Amount, l.Fee, l.ID, l.Problem, l.Value,
					l.Column + 1, // 0: none
				})
			}
			data, err := json.MarshalIndent(got, "", "  ")
			if err != nil {
				t.Fatal(err)
			}
			data = append(data, '\n')
			file := filepath.Join("testdata", tt.file+".golden.json")
			if *update {
				if err := os.MkdirAll("testdata", 0o750); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(file, data, 0o600); err != nil {
					t.Fatal(err)
				}
			}
			want, err := os.ReadFile(file)
			if err != nil {
				t.Fatalf("%v (run with -update to write it)", err)
			}
			if string(want) != string(data) {
				t.Errorf("%s differs; run go test ./internal/importer -update and check the diff\n%s", file, data)
			}
		})
	}
}

// The balance after each payment gives the balances, also when the newest payment is first.
func TestBalancesFromColumn(t *testing.T) {
	s := importer.Settings{
		Separator: ";", FirstLine: 1, Decimal: ".", Dates: "YYYY-MM-DD",
		Columns: []string{"date", "amount", "fee", "balance"},
	}
	newestFirst := [][]string{
		{"2026-11-03", "-10.00", "0.50", "89.50"},
		{"2026-11-01", "100.00", "", "100.00"},
	}
	res := importer.Read(newestFirst, s)
	if res.Opening == nil || *res.Opening != 0 || res.Closing == nil || *res.Closing != 89_50 {
		t.Errorf("opening %v, closing %v; want 0 and 8950", deref(res.Opening), deref(res.Closing))
	}
}

func deref(p *int64) any {
	if p == nil {
		return nil
	}
	return *p
}

// Two equal payments in one file are two payments, with different ids that stay the same
// each time the file is read.
func TestIDsOfEqualLines(t *testing.T) {
	s := importer.Settings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "amount"}}
	rows := [][]string{{"05.11.2026", "-4,60"}, {"05.11.2026", "-4,60"}}
	a, b := importer.Read(rows, s), importer.Read(rows, s)
	if a.Lines[0].ID == a.Lines[1].ID {
		t.Error("equal lines have the same id")
	}
	if a.Lines[1].ID != b.Lines[1].ID {
		t.Error("ids change between readings")
	}
}

func TestAmounts(t *testing.T) {
	tests := []struct {
		decimal, text string
		want          int64
		ok            bool
	}{
		{",", "1 250,00", 1250_00, true},
		{",", "1.250,5", 1250_50, true},
		{",", "-18,40", -18_40, true},
		{",", "18", 18_00, true},
		{",", "1 250,00", 1250_00, true},
		{".", "-7.40", -7_40, true},
		{".", "+200.00", 200_00, true},
		{".", "1,234.56", 1234_56, true},
		{".", "−12.30", -12_30, true},
		{",", "41,o8", 0, false},
		{",", "12,345", 0, false},
		{".", "", 0, false},
		{".", "abc", 0, false},
	}
	s := importer.Settings{Separator: ";", FirstLine: 1, Dates: "YYYY-MM-DD", Columns: []string{"date", "amount"}}
	for _, tt := range tests {
		s.Decimal = tt.decimal
		l := importer.Read([][]string{{"2026-11-01", tt.text}}, s).Lines[0]
		if ok := l.Status == importer.StatusNew; ok != tt.ok || (ok && l.Amount != tt.want) {
			t.Errorf("%q with %q: got %d (%s), want %d (ok %v)", tt.text, tt.decimal, l.Amount, l.Status, tt.want, tt.ok)
		}
	}
}

// Money out and in in columns of their own; the direction in a column of its own.
func TestAmountModes(t *testing.T) {
	split := importer.Settings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "out", "in"}}
	direction := importer.Settings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "amount", "direction"}, OutValue: "D"}
	tests := []struct {
		s    importer.Settings
		row  []string
		want int64
	}{
		{split, []string{"01.11.2026", "14,20", ""}, -14_20},
		{split, []string{"01.11.2026", "", "1 250,00"}, 1250_00},
		{split, []string{"01.11.2026", "-14,20", ""}, -14_20},
		{split, []string{"01.11.2026", "0,00", "5,00"}, 5_00},
		{direction, []string{"01.11.2026", "18,40", "D"}, -18_40},
		{direction, []string{"01.11.2026", "18,40", "K"}, 18_40},
	}
	for _, tt := range tests {
		l := importer.Read([][]string{tt.row}, tt.s).Lines[0]
		if l.Status != importer.StatusNew || l.Amount != tt.want {
			t.Errorf("%q: got %d (%s %s), want %d", tt.row, l.Amount, l.Status, l.Problem, tt.want)
		}
	}
}

func TestDates(t *testing.T) {
	tests := []struct {
		format, text, date, when string
	}{
		{"DD.MM.YYYY", "05.11.2026", "2026-11-05", ""},
		{"DD.MM.YYYY", "5.11.2026 8:03", "2026-11-05", "2026-11-05T08:03:00"},
		{"YYYY-MM-DD", "2026-11-01 18:03:00", "2026-11-01", "2026-11-01T18:03:00"},
		{"YYYY-MM-DD", "2026-11-01T18:03:00.123", "2026-11-01", "2026-11-01T18:03:00"},
		{"MM/DD/YYYY", "11/05/2026", "2026-11-05", ""},
		{"DD/MM/YYYY", "11/05/2026", "2026-05-11", ""},
		{"DD.MM.YYYY", "31.02.2026", "", ""},
		{"DD.MM.YYYY", "9 nov", "", ""},
	}
	for _, tt := range tests {
		s := importer.Settings{Separator: ";", FirstLine: 1, Decimal: ".", Dates: tt.format, Columns: []string{"date", "amount"}}
		l := importer.Read([][]string{{tt.text, "1"}}, s).Lines[0]
		if l.Date != tt.date || l.When != tt.when {
			t.Errorf("%q as %s: got %q %q, want %q %q", tt.text, tt.format, l.Date, l.When, tt.date, tt.when)
		}
	}
}

func TestDecode(t *testing.T) {
	tests := []struct {
		name string
		raw  []byte
		want string
		err  bool
	}{
		{"utf-8 with bom", []byte("\xef\xbb\xbfJānis"), "Jānis", false},
		{"windows-1257", []byte("J\xe2nis"), "Jānis", false},
		{"utf-16", []byte{0xff, 0xfe, 'A', 0, ';', 0, 'B', 0}, "A;B", false},
		{"picture", []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), "", true},
	}
	for _, tt := range tests {
		got, err := importer.Decode(tt.raw)
		if (err != nil) != tt.err || got != tt.want {
			t.Errorf("%s: got %q, %v", tt.name, got, err)
		}
	}
}

func TestSplit(t *testing.T) {
	got := importer.Split("a;\"b;c\";d\r\n\r\n;;\n e ;f\n", ";")
	want := [][]string{{"a", "b;c", "d"}, {"e", "f"}}
	if !slices.EqualFunc(got, want, slices.Equal) {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestFitsAndGuess(t *testing.T) {
	swedbank, revolut := ready(t, "swedbank"), ready(t, "revolut")
	text := readFile(t, "swedbank.csv")
	rows := importer.Split(text, ";")
	if !importer.Fits(swedbank.Settings, swedbank.Headers, rows) {
		t.Error("Swedbank does not fit its own file")
	}
	// The names of the columns in another language: the rule for payments still finds them.
	english := append([][]string{{"Account", "Row type", "Date", "Beneficiary", "Details", "Amount", "Currency", "D/K", "Code", "Type", "Ref", "Doc"}}, rows[1:]...)
	if !importer.Fits(swedbank.Settings, swedbank.Headers, english) {
		t.Error("Swedbank does not fit a file with English names")
	}
	if importer.Fits(revolut.Settings, revolut.Headers, importer.Split(text, ",")) {
		t.Error("Revolut fits a Swedbank file")
	}

	g := importer.Guess(readFile(t, "debit-credit.csv"))
	want := []string{"date", "who", "description", "out", "in", "balance"}
	if g.Separator != ";" || g.FirstLine != 3 || g.Decimal != "," || g.Dates != "DD.MM.YYYY" || !slices.Equal(g.Columns, want) {
		t.Errorf("guess: %+v", g)
	}
}

func TestCheck(t *testing.T) {
	good := importer.Settings{Separator: ";", FirstLine: 2, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "amount"}}
	if err := good.Check(); err != nil {
		t.Fatal(err)
	}
	bad := []func(s *importer.Settings){
		func(s *importer.Settings) { s.Separator = "|" },
		func(s *importer.Settings) { s.FirstLine = 0 },
		func(s *importer.Settings) { s.Decimal = "'" },
		func(s *importer.Settings) { s.Dates = "YY" },
		func(s *importer.Settings) { s.Columns = []string{"date", "nope"} },
		func(s *importer.Settings) { s.Columns = []string{"date", "date"} },
		func(s *importer.Settings) { s.Payments = &importer.LineRule{Column: -1} },
	}
	for i, change := range bad {
		s := good
		s.Columns = slices.Clone(good.Columns)
		change(&s)
		if s.Check() == nil {
			t.Errorf("case %d passes", i)
		}
	}
}
