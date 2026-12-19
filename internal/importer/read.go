package importer

import (
	"bytes"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/encoding/unicode"
)

// ErrNotText means a file that is not text: a picture, a spreadsheet, a PDF.
var ErrNotText = errors.New("not a text file")

// Decode turns the bytes of a file into text: UTF-8 with or without a BOM, UTF-16 with a
// BOM (Excel's "Unicode text"), anything else as Windows-1257, the old code page of the
// Baltic banks.
func Decode(raw []byte) (string, error) {
	if bytes.HasPrefix(raw, []byte{0xff, 0xfe}) || bytes.HasPrefix(raw, []byte{0xfe, 0xff}) {
		text, err := unicode.UTF16(unicode.LittleEndian, unicode.ExpectBOM).NewDecoder().Bytes(raw)
		if err != nil {
			return "", ErrNotText
		}
		raw = text
	}
	raw = bytes.TrimPrefix(raw, []byte("\xef\xbb\xbf"))
	if bytes.IndexByte(raw, 0) >= 0 {
		return "", ErrNotText
	}
	if utf8.Valid(raw) {
		return string(raw), nil
	}
	text, err := charmap.Windows1257.NewDecoder().Bytes(raw)
	if err != nil {
		return "", ErrNotText
	}
	return string(text), nil
}

// Split cuts text into rows of trimmed cells. Quotes work as in CSV; empty lines are left out.
func Split(text, separator string) [][]string {
	if separator == SeparatorSpaces { // schedules only
		return splitSpaces(text)
	}
	r := csv.NewReader(strings.NewReader(text))
	r.Comma, _ = utf8.DecodeRuneInString(separator)
	r.LazyQuotes = true
	r.FieldsPerRecord = -1
	var rows [][]string
	for {
		record, err := r.Read()
		if errors.Is(err, io.EOF) {
			return rows
		}
		if err != nil {
			return splitPlain(text, separator)
		}
		if row := trimmed(record); row != nil {
			rows = append(rows, row)
		}
	}
}

// splitPlain is for text that is not CSV after all: no quotes, one row per line.
func splitPlain(text, separator string) [][]string {
	var rows [][]string
	for line := range strings.Lines(text) {
		if row := trimmed(strings.Split(strings.TrimRight(line, "\r\n"), separator)); row != nil {
			rows = append(rows, row)
		}
	}
	return rows
}

// trimmed trims every cell; a row of empty cells is nil.
func trimmed(cells []string) []string {
	empty := true
	for i, cell := range cells {
		cells[i] = strings.TrimSpace(cell)
		empty = empty && cells[i] == ""
	}
	if empty {
		return nil
	}
	return cells
}

// Statuses of a line. Known (already in the account) is decided by the service.
const (
	StatusNew     = "new"
	StatusKnown   = "known"
	StatusSkipped = "skipped"
	StatusProblem = "problem"
)

// Line is one line of a statement and what it means.
type Line struct {
	// The row of the statement, from 1.
	Line   int
	Status string
	// "2026-03-05"
	Date string
	// "2026-03-05T18:03:00": the bank's local time, if the statement has it.
	When                                  string
	Who, Description, Reference, Currency string
	// Cents; negative = money out. The fee is what the bank took on top, never negative.
	Amount, Fee int64
	// Unique in the account, the same each time the statement is read (spec §8.1).
	ID string
	// Why a line is skipped or cannot be read: a text in internal/i18n with Value for its %s,
	// and the column to blame (-1: none).
	Problem, Value string
	Column         int
	Cells          []string
	balance        *int64
}

// Result is what a statement means.
type Result struct {
	Lines    []Line
	From, To string
	// Cents: the balance before the first payment and after the last one, if the statement says.
	Opening, Closing *int64
	// The account number the statement names, as it is written there.
	Key string
	// The currency of the payments; lines in another one are skipped.
	Currency string
	// The number of columns of the widest row.
	Width int
}

// Read reads the rows of a statement with the settings. The settings must pass Check.
func Read(rows [][]string, s Settings) Result {
	var res Result
	var opening, closing *int64
	keyOf := func(row []string) {
		if res.Key == "" {
			res.Key = cell(row, s.column("accountKey"))
		}
	}
	for i, row := range rows {
		res.Width = max(res.Width, len(row))
		number := i + 1
		if number < s.FirstLine {
			continue
		}
		if isOpening := s.Opening.matches(row); isOpening || s.Closing.matches(row) {
			if amount, problem := s.amount(row); problem == nil {
				if isOpening {
					opening = &amount
				} else {
					closing = &amount
				}
			}
			keyOf(row)
			continue
		}
		line := Line{
			Line: number, Column: -1, Cells: row,
			Who: cell(row, s.column("who")), Description: s.description(row), Reference: cell(row, s.column("reference")),
		}
		if s.Payments != nil && !s.Payments.matches(row) {
			line.Status, line.Problem, line.Value = StatusSkipped, "import.says", cell(row, s.Payments.Column)
			res.Lines = append(res.Lines, line)
			continue
		}
		if !s.Complete() {
			continue
		}
		keyOf(row)
		res.Lines = append(res.Lines, s.payment(line, row))
	}
	res.skipOtherCurrencies()
	res.balancesFromColumn()
	if opening != nil {
		res.Opening = opening
	}
	if closing != nil {
		res.Closing = closing
	}
	res.giveIDs()
	return res
}

// payment reads the date, amounts and currency of a line that is a payment.
func (s Settings) payment(line Line, row []string) Line {
	line.Status = StatusProblem
	dateText := cell(row, s.column("date"))
	date, when, ok := readWhen(dateText, s.Dates)
	if !ok {
		line.Problem, line.Value, line.Column = "import.no_date", "", s.column("date")
		if dateText != "" {
			line.Problem, line.Value = "import.not_a_date", dateText
		}
		return line
	}
	line.Date, line.When = date, when
	if t := cell(row, s.column("time")); t != "" {
		line.When = s.readTime(t, date, when)
	}
	amount, problem := s.amount(row)
	if problem != nil {
		line.Problem, line.Value, line.Column = problem.key, problem.value, problem.column
		return line
	}
	line.Amount = amount
	if feeText := cell(row, s.column("fee")); feeText != "" {
		fee, ok := readAmount(feeText, s.Decimal)
		if !ok {
			line.Problem, line.Value, line.Column = "import.not_an_amount", feeText, s.column("fee")
			return line
		}
		line.Fee = abs(fee)
	}
	if b, ok := readAmount(cell(row, s.column("balance")), s.Decimal); ok {
		line.balance = &b
	}
	line.Currency = strings.ToUpper(cell(row, s.column("currency")))
	line.Status = StatusNew
	return line
}

type problem struct {
	key, value string
	column     int
}

// amount reads the amount of a row: one signed column, one with a column for the direction,
// or a column for money out and one for money in.
func (s Settings) amount(row []string) (int64, *problem) {
	if c := s.column("amount"); c >= 0 {
		v, p := need(row, c, s.Decimal)
		if p != nil {
			return 0, p
		}
		if d := s.column("direction"); d >= 0 {
			v = abs(v)
			if cell(row, d) == s.OutValue {
				v = -v
			}
		}
		return v, nil
	}
	out, in := s.column("out"), s.column("in")
	if cell(row, out) != "" {
		v, p := need(row, out, s.Decimal)
		if p != nil || v != 0 || cell(row, in) == "" {
			return -abs(v), p
		}
	}
	if in < 0 {
		return need(row, out, s.Decimal)
	}
	v, p := need(row, in, s.Decimal)
	return abs(v), p
}

// need reads the amount in a column that must have one.
func need(row []string, column int, decimal string) (int64, *problem) {
	text := cell(row, column)
	if text == "" {
		return 0, &problem{"import.no_amount", "", column}
	}
	v, ok := readAmount(text, decimal)
	if !ok {
		return 0, &problem{"import.not_an_amount", text, column}
	}
	return v, nil
}

func (s Settings) description(row []string) string {
	var parts []string
	for c, role := range s.Columns {
		if text := cell(row, c); role == "description" && text != "" {
			parts = append(parts, text)
		}
	}
	return strings.Join(parts, " ")
}

// readTime reads a column with the time of a payment: a whole date and time, or a time of the day.
func (s Settings) readTime(text, date, when string) string {
	if _, w, ok := readWhen(text, s.Dates); ok && w != "" {
		return w
	}
	if m := timeOnly.FindStringSubmatch(text); m != nil {
		return date + "T" + clock(m[1], m[2], m[3])
	}
	return when
}

func (r *LineRule) matches(row []string) bool { return r != nil && cell(row, r.Column) == r.Value }

// skipOtherCurrencies keeps the payments in the currency most of them have.
func (res *Result) skipOtherCurrencies() {
	count := map[string]int{}
	for _, l := range res.Lines {
		if l.Status == StatusNew && l.Currency != "" {
			count[l.Currency]++
			if count[l.Currency] > count[res.Currency] {
				res.Currency = l.Currency
			}
		}
	}
	for i, l := range res.Lines {
		if l.Status == StatusNew && l.Currency != "" && l.Currency != res.Currency {
			res.Lines[i].Status, res.Lines[i].Problem, res.Lines[i].Value = StatusSkipped, "import.other_currency", l.Currency
		}
	}
}

// balancesFromColumn takes the balances from the column of the balance after each payment.
// Statements list the newest payment first or last: the dates tell which.
func (res *Result) balancesFromColumn() {
	var first, last *Line
	for i := range res.Lines {
		if l := &res.Lines[i]; l.Status == StatusNew && l.balance != nil {
			if first == nil {
				first = l
			}
			last = l
		}
	}
	if first == nil {
		return
	}
	if first.Date > last.Date {
		first, last = last, first
	}
	opening := *first.balance - first.Amount + first.Fee
	res.Opening, res.Closing = &opening, last.balance
}

// giveIDs gives each payment a stable id: a hash of its cells, and a counter for lines that
// are the same in one statement (two coffees on one day are two payments).
func (res *Result) giveIDs() {
	seen := map[string]int{}
	for i, l := range res.Lines {
		if l.Status != StatusNew {
			continue
		}
		res.From = minDate(res.From, l.Date)
		res.To = max(res.To, l.Date)
		sum := sha256.Sum256([]byte(strings.Join(l.Cells, "\x1f")))
		id := hex.EncodeToString(sum[:16])
		if n := seen[id]; n > 0 {
			res.Lines[i].ID = fmt.Sprintf("%s-%d", id, n)
		} else {
			res.Lines[i].ID = id
		}
		seen[id]++
	}
}

func minDate(a, b string) string {
	if a == "" || b < a {
		return b
	}
	return a
}

var (
	datePatterns = map[string]*regexp.Regexp{
		"DD.MM.YYYY": regexp.MustCompile(`^(?P<d>\d{1,2})\.(?P<m>\d{1,2})\.(?P<y>\d{4})` + timePart),
		"YYYY-MM-DD": regexp.MustCompile(`^(?P<y>\d{4})-(?P<m>\d{1,2})-(?P<d>\d{1,2})` + timePart),
		"DD/MM/YYYY": regexp.MustCompile(`^(?P<d>\d{1,2})/(?P<m>\d{1,2})/(?P<y>\d{4})` + timePart),
		"MM/DD/YYYY": regexp.MustCompile(`^(?P<m>\d{1,2})/(?P<d>\d{1,2})/(?P<y>\d{4})` + timePart),
	}
	timeOnly = regexp.MustCompile(`^(\d{1,2}):(\d{2})(?::(\d{2}))?$`)
)

const timePart = `(?:[ T](?P<h>\d{1,2}):(?P<min>\d{2})(?::(?P<s>\d{2})(?:\.\d+)?)?)?$`

// readWhen reads a date, perhaps with a time: "2026-03-05", "2026-03-05T18:03:00".
func readWhen(text, format string) (date, when string, ok bool) {
	re := datePatterns[format]
	m := re.FindStringSubmatch(text)
	if m == nil {
		return "", "", false
	}
	part := func(name string) string { return m[re.SubexpIndex(name)] }
	y, _ := strconv.Atoi(part("y"))
	mo, _ := strconv.Atoi(part("m"))
	d, _ := strconv.Atoi(part("d"))
	t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
	if t.Year() != y || int(t.Month()) != mo || t.Day() != d {
		return "", "", false
	}
	date = t.Format(time.DateOnly)
	if part("h") != "" {
		when = date + "T" + clock(part("h"), part("min"), part("s"))
	}
	return date, when, true
}

func clock(h, m, s string) string {
	hour, _ := strconv.Atoi(h)
	if s == "" {
		s = "00"
	}
	return fmt.Sprintf("%02d:%s:%s", hour, m, s)
}

var amountPatterns = map[string]*regexp.Regexp{
	",": regexp.MustCompile(`^(\d{1,3}(?:[ .]\d{3})+|\d{1,15})(?:,(\d{1,2}))?$`),
	".": regexp.MustCompile(`^(\d{1,3}(?:[ ,']\d{3})+|\d{1,15})(?:\.(\d{1,2}))?$`),
}

// readAmount reads "1 250,00", "-7.40" or "+12" as cents.
func readAmount(text, decimal string) (int64, bool) {
	text = strings.Map(func(r rune) rune {
		if r == ' ' || r == ' ' {
			return ' '
		}
		return r
	}, strings.TrimSpace(text))
	negative := false
	for _, sign := range []string{"-", "−", "+"} {
		if rest, found := strings.CutPrefix(text, sign); found {
			negative, text = sign != "+", strings.TrimSpace(rest)
			break
		}
	}
	m := amountPatterns[decimal].FindStringSubmatch(text)
	if m == nil {
		return 0, false
	}
	whole, err := strconv.ParseInt(strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, m[1]), 10, 64)
	if err != nil {
		return 0, false
	}
	cents, _ := strconv.ParseInt((m[2] + "00")[:2], 10, 64)
	v := whole*100 + cents
	if negative {
		v = -v
	}
	return v, true
}

func cell(row []string, column int) string {
	if column < 0 || column >= len(row) {
		return ""
	}
	return row[column]
}

func abs(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}
