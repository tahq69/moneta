package api

import (
	"context"
	"slices"
	"strconv"

	"moneta/internal/debts"
	"moneta/internal/i18n"
	"moneta/internal/importer"
	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// DebtFields is a debt as people fill it in.
type DebtFields struct {
	Name      string `json:"name" minLength:"1" maxLength:"80"`
	Kind      string `json:"kind" enum:"loan,mortgage,card,leasing,personal,other"`
	Lender    string `json:"lender" required:"false" maxLength:"80" doc:"Empty: nobody said"`
	Reference string `json:"reference" required:"false" maxLength:"80" doc:"The number of the contract as it stands in statements; empty: there is none"`
	Original  int64  `json:"original,omitempty" minimum:"0" doc:"Cents that were borrowed; missing: nobody said"`
	Balance   int64  `json:"balance" minimum:"0" doc:"Cents that were left to pay at the end of asOf"`
	AsOf      string `json:"asOf" format:"date" doc:"Payments after this day make the balance smaller"`
	Rate      int64  `json:"rate" minimum:"0" maximum:"10000" doc:"Hundredths of a percent a year: 12.9% is 1290"`
	Payment   int64  `json:"payment" minimum:"0" doc:"Cents: the smallest payment of a month"`
	Day       int64  `json:"day" minimum:"1" maximum:"31" doc:"The day of the month it is due"`
}

func (f DebtFields) fields() service.DebtFields {
	return service.DebtFields{
		Name: f.Name, Kind: f.Kind, Lender: f.Lender, Reference: f.Reference, Original: f.Original,
		Balance: f.Balance, AsOf: f.AsOf, Rate: f.Rate, Payment: f.Payment, Day: f.Day,
	}
}

type DebtInterest struct {
	Year  int64 `json:"year" doc:"Cents of interest this year"`
	Total int64 `json:"total" doc:"Cents of interest in all the payments"`
}

type DebtDue struct {
	Date   string `json:"date" format:"date"`
	Amount int64  `json:"amount" doc:"Cents"`
}

// Debt is a debt as the pages show it. It is not DebtFields with more: there the texts may be
// left out, here they are always there.
type Debt struct {
	ID             int64        `json:"id"`
	Name           string       `json:"name"`
	Kind           string       `json:"kind" enum:"loan,mortgage,card,leasing,personal,other"`
	Lender         string       `json:"lender" doc:"Empty: nobody said"`
	Reference      string       `json:"reference" doc:"The number of the contract as it stands in statements; empty: there is none"`
	Original       int64        `json:"original,omitempty" doc:"Cents that were borrowed; missing: nobody said"`
	Balance        int64        `json:"balance" doc:"Cents that were left to pay at the end of asOf"`
	AsOf           string       `json:"asOf" format:"date"`
	Rate           int64        `json:"rate" doc:"Hundredths of a percent a year: 12.9% is 1290"`
	Payment        int64        `json:"payment" doc:"Cents: the smallest payment of a month"`
	Day            int64        `json:"day" doc:"The day of the month it is due"`
	Left           int64        `json:"left" doc:"Cents that are left to pay today"`
	Closed         string       `json:"closed,omitempty" format:"date" doc:"The day it was paid off"`
	Interest       DebtInterest `json:"interest"`
	Next           *DebtDue     `json:"next,omitempty"`
	Missing        string       `json:"missing,omitempty" format:"date" doc:"The day of a payment that was due and is not here"`
	Free           string       `json:"free,omitempty" doc:"The month of the last payment with the saved plan; missing: it is never paid off"`
	LastInstalment string       `json:"lastInstalment,omitempty" doc:"The month of the last instalment of the lender"`
}

func toDebt(v service.DebtView) Debt {
	out := Debt{
		ID: v.ID, Name: v.Name, Kind: v.Kind, Lender: v.Lender, Reference: v.Reference, Original: v.Original.Int64,
		Balance: v.Balance, AsOf: v.AsOf, Rate: v.Rate, Payment: v.Payment, Day: v.Day,
		Left: v.Left, Closed: v.ClosedOn.String, Interest: DebtInterest{Year: v.InterestYear, Total: v.InterestTotal},
		Missing: v.Missing, Free: v.Free, LastInstalment: v.LastInstalment,
	}
	if v.Next != nil {
		out.Next = &DebtDue{Date: v.Next.Date, Amount: v.Next.Amount}
	}
	return out
}

func toDebtList(list []service.DebtView) []Debt {
	out := make([]Debt, len(list))
	for i, v := range list {
		out[i] = toDebt(v)
	}
	return out
}

// DebtPlan is how the household pays its debts.
type DebtPlan struct {
	Strategy string `json:"strategy" enum:"rate,size,one" doc:"Who gets what is paid on top: the highest rate, the smallest debt, or one that people choose"`
	Extra    int64  `json:"extra" minimum:"0" doc:"Cents a month on top of the usual payments"`
	Debt     int64  `json:"debt,omitempty" doc:"For one"`
}

func (p DebtPlan) plan() debts.Plan {
	return debts.Plan{Strategy: p.Strategy, Extra: p.Extra, Debt: p.Debt}
}

func toDebtPlan(p debts.Plan) DebtPlan {
	return DebtPlan{Strategy: p.Strategy, Extra: p.Extra, Debt: p.Debt}
}

// DebtMonth is what is owed at the end of a month, by debt, and what was paid in it.
type DebtMonth struct {
	Month    string           `json:"month" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Left     map[string]int64 `json:"left" nullable:"false" doc:"Cents by the id of the debt"`
	Paid     int64            `json:"paid" doc:"Cents"`
	Interest int64            `json:"interest" doc:"Cents"`
	Extra    map[string]int64 `json:"extra,omitempty" doc:"A plan: cents on top of the usual payments, by the id of the debt that got them"`
}

func toDebtMonths(list []debts.Month) []DebtMonth {
	out := make([]DebtMonth, len(list))
	for i, m := range list {
		out[i] = DebtMonth{Month: m.Month, Left: byDebtID(m.Left), Paid: m.Paid, Interest: m.Interest}
		if len(m.Extra) > 0 {
			out[i].Extra = byDebtID(m.Extra)
		}
	}
	return out
}

// DebtCourse is how debts go down. Without free they never do.
type DebtCourse struct {
	Free       string           `json:"free,omitempty" doc:"The month the last debt is paid off"`
	Interest   int64            `json:"interest" doc:"Cents"`
	InterestBy map[string]int64 `json:"interestBy" nullable:"false" doc:"The interest in cents, by the id of the debt"`
	Months     []DebtMonth      `json:"months" nullable:"false"`
}

func toDebtCourse(c debts.Course) DebtCourse {
	return DebtCourse{Free: c.Free, Interest: c.Interest, InterestBy: byDebtID(c.InterestBy), Months: toDebtMonths(c.Months)}
}

// byDebtID names debts by the text of their id: JSON keys are texts.
func byDebtID(m map[int64]int64) map[string]int64 {
	out := make(map[string]int64, len(m))
	for id, cents := range m {
		out[strconv.FormatInt(id, 10)] = cents
	}
	return out
}

// DebtEnding is what a strategy comes to.
type DebtEnding struct {
	Free     string `json:"free,omitempty"`
	Interest int64  `json:"interest" doc:"Cents"`
}

type DebtStrategies struct {
	Rate DebtEnding `json:"rate"`
	Size DebtEnding `json:"size"`
	One  DebtEnding `json:"one"`
}

// DebtPayoff is what a plan does, beside the usual payments alone and the other strategies.
type DebtPayoff struct {
	Plan       DebtCourse     `json:"plan"`
	Baseline   DebtCourse     `json:"baseline" doc:"Only the usual payments, nothing on top"`
	Strategies DebtStrategies `json:"strategies" doc:"The same money on top, with each of the strategies"`
}

func toDebtPayoff(p debts.Payoff) DebtPayoff {
	ending := func(name string) DebtEnding {
		e := p.Strategies[name]
		return DebtEnding{Free: e.Free, Interest: e.Interest}
	}
	return DebtPayoff{
		Plan: toDebtCourse(p.Plan), Baseline: toDebtCourse(p.Baseline),
		Strategies: DebtStrategies{Rate: ending(debts.ByRate), Size: ending(debts.BySize), One: ending(debts.ByOne)},
	}
}

type DebtComparedMonth struct {
	Month   string `json:"month" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Planned int64  `json:"planned" doc:"Cents the plan wanted to be owed at the end of the month"`
	Actual  int64  `json:"actual" doc:"Cents that were owed"`
}

type DebtStep struct {
	Percent int    `json:"percent" enum:"25,50,75,100"`
	Month   string `json:"month,omitempty" doc:"The month it was or will be reached"`
	Done    bool   `json:"done"`
}

// DebtProgress is how the household keeps to its saved plan.
type DebtProgress struct {
	Since    string              `json:"since" format:"date" doc:"The day the plan was saved"`
	Months   []DebtComparedMonth `json:"months" nullable:"false"`
	Interest int64               `json:"interest" doc:"Cents of interest since then"`
	Days     *int                `json:"days,omitempty" nullable:"false" doc:"How far ahead (or behind, negative) of the plan, when the plan says it"`
	Steps    []DebtStep          `json:"steps" nullable:"false"`
}

func toDebtProgress(p *debts.Progress) *DebtProgress {
	if p == nil {
		return nil
	}
	out := &DebtProgress{
		Since: p.Since, Interest: p.Interest, Days: p.Days,
		Months: make([]DebtComparedMonth, len(p.Months)), Steps: make([]DebtStep, len(p.Steps)),
	}
	for i, m := range p.Months {
		out.Months[i] = DebtComparedMonth{Month: m.Month, Planned: m.Planned, Actual: m.Actual}
	}
	for i, s := range p.Steps {
		out.Steps[i] = DebtStep{Percent: s.Percent, Month: s.Month, Done: s.Done}
	}
	return out
}

// UnknownLoan is a contract number in payments that no debt has.
type UnknownLoan struct {
	Reference string `json:"reference"`
	Lender    string `json:"lender"`
	Payments  int64  `json:"payments"`
	Last      string `json:"last" format:"date"`
}

// DebtsOverview is the page of all debts.
type DebtsOverview struct {
	Today    string        `json:"today" format:"date"`
	Debts    []Debt        `json:"debts" nullable:"false"`
	Plan     DebtPlan      `json:"plan" doc:"The saved plan"`
	Payoff   DebtPayoff    `json:"payoff" doc:"What the saved plan does"`
	Past     []DebtMonth   `json:"past" nullable:"false" doc:"The months since the plan was saved, up to now"`
	Progress *DebtProgress `json:"progress,omitempty" doc:"Missing while there is nothing to compare: the plan is new"`
	Unknown  []UnknownLoan `json:"unknown" nullable:"false" doc:"Contract numbers in payments that no debt has"`
}

func toDebtsOverview(o service.DebtsOverview) DebtsOverview {
	out := DebtsOverview{
		Today: o.Today, Debts: toDebtList(o.Debts), Plan: toDebtPlan(o.Plan), Payoff: toDebtPayoff(o.Payoff),
		Past: toDebtMonths(o.Past), Progress: toDebtProgress(o.Progress), Unknown: make([]UnknownLoan, len(o.Unknown)),
	}
	for i, u := range o.Unknown {
		out.Unknown[i] = UnknownLoan{Reference: u.Reference, Lender: u.Lender, Payments: u.Payments, Last: u.Last}
	}
	return out
}

// InstalmentFields is an instalment as people type it.
type InstalmentFields struct {
	Date      string `json:"date" format:"date"`
	Principal int64  `json:"principal" minimum:"0" doc:"Cents"`
	Interest  int64  `json:"interest" minimum:"0" doc:"Cents"`
	Fee       int64  `json:"fee" minimum:"0" doc:"Cents"`
}

func (f InstalmentFields) fields() service.InstalmentFields {
	return service.InstalmentFields{Date: f.Date, Principal: f.Principal, Interest: f.Interest, Fee: f.Fee}
}

type InstalmentPaid struct {
	Date   string `json:"date" format:"date"`
	Amount int64  `json:"amount" doc:"Cents"`
}

// Instalment is a row of the schedule of the lender.
type Instalment struct {
	InstalmentFields
	ID    int64           `json:"id"`
	Left  int64           `json:"left" doc:"Cents that are owed after it"`
	State string          `json:"state" enum:"done,part,late,missing,next,later" doc:"done: paid. part: not all of it came. late: paid, but after its day. missing: its day is over. next: the coming one"`
	Paid  *InstalmentPaid `json:"paid,omitempty" doc:"What came for it, and when"`
}

func toInstalment(i service.Instalment) Instalment {
	out := Instalment{
		InstalmentFields: InstalmentFields{Date: i.Date, Principal: i.Principal, Interest: i.Interest, Fee: i.Fee},
		ID:               i.ID, Left: i.Left, State: i.State,
	}
	if i.PaidOn != "" {
		out.Paid = &InstalmentPaid{Date: i.PaidOn, Amount: i.PaidAmount}
	}
	return out
}

// DebtPayment is a payment of a debt and the instalment it was for.
type DebtPayment struct {
	Transaction Transaction `json:"transaction"`
	Due         string      `json:"due,omitempty" format:"date" doc:"The date of the instalment it was for"`
	Extra       bool        `json:"extra,omitempty" doc:"It was more than the instalments asked"`
}

// DebtDetails is the page of one debt.
type DebtDetails struct {
	Debt     Debt          `json:"debt"`
	Schedule []Instalment  `json:"schedule" nullable:"false" doc:"By date; empty: there is no schedule"`
	Payments []DebtPayment `json:"payments" nullable:"false" doc:"The newest first"`
	Past     []DebtMonth   `json:"past" nullable:"false" doc:"What was left of it at the end of the months since its first payment"`
	Course   DebtCourse    `json:"course" doc:"What will be left of it with the saved plan"`
	Rules    []int64       `json:"rules" nullable:"false" doc:"The ids of the rules about this debt"`
}

func toDebtDetails(d service.DebtDetails, rules []int64) DebtDetails {
	out := DebtDetails{
		Debt: toDebt(d.Debt), Schedule: make([]Instalment, len(d.Schedule)), Payments: make([]DebtPayment, len(d.Payments)),
		Past: toDebtMonths(d.Past), Course: toDebtCourse(d.Course), Rules: slices.Clone(rules),
	}
	if out.Rules == nil {
		out.Rules = []int64{}
	}
	for i, r := range d.Schedule {
		out.Schedule[i] = toInstalment(r)
	}
	for i, p := range d.Payments {
		out.Payments[i] = DebtPayment{Transaction: toTransaction(p.Transaction), Due: p.Due, Extra: p.Extra}
	}
	return out
}

// ---- Reading a schedule ----

// ScheduleLine is one line of a schedule file and what it means.
type ScheduleLine struct {
	Line      int    `json:"line" doc:"The line in the file, from 1"`
	Status    string `json:"status" enum:"good,problem"`
	Date      string `json:"date,omitempty" format:"date"`
	Principal int64  `json:"principal,omitempty" doc:"Cents"`
	Interest  int64  `json:"interest,omitempty" doc:"Cents"`
	Fee       int64  `json:"fee,omitempty" doc:"Cents"`
	Left      *int64 `json:"left,omitempty" nullable:"false" doc:"Cents that are owed after it, when the file says"`
	Problem   string `json:"problem,omitempty" doc:"Why the line cannot be read"`
	Column    *int   `json:"column,omitempty" nullable:"false" doc:"The column to blame, from 0"`
}

func toScheduleLine(ctx context.Context, l importer.ScheduleLine) ScheduleLine {
	out := ScheduleLine{Line: l.Line, Status: "problem", Date: l.Date, Principal: l.Principal, Interest: l.Interest, Fee: l.Fee, Left: l.Left}
	if l.Status == importer.StatusNew {
		out.Status = "good"
	}
	if l.Problem != "" {
		var args []any
		if slices.Contains(problemsWithValue, l.Problem) {
			args = append(args, l.Value)
		}
		out.Problem = i18n.T(i18n.Language(ctx), l.Problem, args...)
	}
	if l.Column >= 0 {
		out.Column = &l.Column
	}
	return out
}

// ScheduleTerms are what the debt gets from a schedule.
type ScheduleTerms struct {
	Balance int64  `json:"balance" doc:"Cents"`
	Rate    int64  `json:"rate" doc:"Hundredths of a percent a year"`
	Payment int64  `json:"payment" doc:"Cents"`
	Day     int    `json:"day"`
	Last    string `json:"last" format:"date" doc:"The date of the last instalment"`
}

// ScheduleReading is what a file with a schedule means. Nothing is saved.
type ScheduleReading struct {
	Settings importer.ScheduleSettings `json:"settings"`
	Cells    []Row                     `json:"cells" nullable:"false" doc:"The first lines of the file, split into cells"`
	Lines    []ScheduleLine            `json:"lines" nullable:"false"`
	Terms    *ScheduleTerms            `json:"terms,omitempty" doc:"What the debt gets from it; missing while nothing can be read"`
}

func toScheduleReading(ctx context.Context, r service.ScheduleReading) ScheduleReading {
	out := ScheduleReading{
		Settings: r.Settings, Cells: make([]Row, len(r.Cells)), Lines: make([]ScheduleLine, len(r.Lines)),
	}
	if out.Settings.Columns == nil {
		out.Settings.Columns = []string{}
	}
	for i, row := range r.Cells {
		out.Cells[i] = row
	}
	for i, l := range r.Lines {
		out.Lines[i] = toScheduleLine(ctx, l)
	}
	if t := r.Terms; t != nil {
		out.Terms = &ScheduleTerms{Balance: t.Balance, Rate: t.Rate, Payment: t.Payment, Day: t.Day, Last: t.Last}
	}
	return out
}

// scheduleEnums gives the separator and the decimal their choices, which a struct tag cannot
// hold because they contain a comma.
func scheduleEnums(a huma.API) {
	schema := a.OpenAPI().Components.Schemas.Map()["ScheduleSettings"]
	if schema == nil {
		return
	}
	for name, values := range map[string][]string{"separator": importer.ScheduleSeparators, "decimal": importer.Decimals} {
		property := schema.Properties[name]
		if property == nil {
			continue
		}
		property.Enum = make([]any, len(values))
		for i, v := range values {
			property.Enum[i] = v
		}
		property.PrecomputeMessages()
	}
}

// ---- Inputs ----

type DebtPath struct {
	ID int64 `path:"id"`
}

type InstalmentPath struct {
	DebtPath
	Instalment int64 `path:"instalment"`
}

type DebtIDOutput struct {
	Body struct {
		ID int64 `json:"id"`
	}
}

func debtIDOutput(id int64, err error) (*DebtIDOutput, error) {
	if err != nil {
		return nil, err
	}
	out := &DebtIDOutput{}
	out.Body.ID = id
	return out, nil
}

// OnceFields is one more payment, only to see what it would do.
type OnceFields struct {
	Month  string `json:"month" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	Amount int64  `json:"amount" minimum:"0" doc:"Cents"`
}

type PreviewDebtPlanInput struct {
	Body struct {
		Plan DebtPlan    `json:"plan"`
		Once *OnceFields `json:"once,omitempty"`
	}
}

type ReadScheduleInput struct {
	DebtPath
	Body struct {
		File     []byte                     `json:"file" doc:"The bytes of the file, or pasted text, base64"`
		Settings *importer.ScheduleSettings `json:"settings,omitempty" doc:"Read with settings that are not saved yet; without them Moneta guesses"`
	}
}

type SaveScheduleInput struct {
	DebtPath
	Body struct {
		File     []byte                    `json:"file" doc:"The bytes of the file, or pasted text, base64"`
		Settings importer.ScheduleSettings `json:"settings"`
	}
}
