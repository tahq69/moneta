package api

import (
	"context"
	"database/sql"
	"net/http"

	"moneta/internal/i18n"
	"moneta/internal/packs"
	"moneta/internal/rules"
	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Condition is one thing a payment must have. Which fields count depends on kind.
type Condition struct {
	Kind      string   `json:"kind" enum:"text,direction,account,amount"`
	Place     string   `json:"place,omitempty" enum:"any,who,description,reference" doc:"text: where the words are looked for; any is the name and the description"`
	Fit       string   `json:"fit,omitempty" enum:"contains,is,starts,about,between" doc:"text: contains, is or starts; amount: is, about (10% more or less) or between"`
	Words     []string `json:"words,omitempty" nullable:"false" maxItems:"50" doc:"text: one of them is enough"`
	Direction string   `json:"direction,omitempty" enum:"in,out"`
	Account   int64    `json:"account,omitempty"`
	Amount    int64    `json:"amount,omitempty" doc:"Cents without a sign"`
	To        int64    `json:"to,omitempty" doc:"Cents: the end of between"`
}

func toConditions(in []rules.Condition) []Condition {
	out := make([]Condition, len(in))
	for i, c := range in {
		out[i] = Condition(c)
	}
	return out
}

func fromConditions(in []Condition) []rules.Condition {
	out := make([]rules.Condition, len(in))
	for i, c := range in {
		out[i] = rules.Condition(c)
	}
	return out
}

// TransferTo is the own account on the other side of transfers.
type TransferTo struct {
	Account int64 `json:"account,omitempty" doc:"Missing: an own account that is not in Moneta"`
}

func toTransferTo(account sql.NullInt64) *TransferTo { return &TransferTo{Account: account.Int64} }

// DebtTo is the debt that payments pay, and what is in them.
type DebtTo struct {
	Debt int64  `json:"debt,omitempty" doc:"Missing: the debt whose contract number stands in the payment"`
	Part string `json:"part" enum:"principal,interest,both" doc:"Only paying back, only interest, or both"`
}

func toDebtTo(r service.Rule) *DebtTo {
	if r.Action != "debt" {
		return nil
	}
	return &DebtTo{Debt: r.DebtID.Int64, Part: r.DebtPart.String}
}

// DebtLink is the debt a payment pays, and the cents of it that are interest.
type DebtLink struct {
	ID       int64 `json:"id"`
	Interest int64 `json:"interest" minimum:"0" doc:"Cents of the payment that are interest; the rest makes the debt smaller"`
}

// RuleFields is a rule as people make it.
type RuleFields struct {
	Name       string      `json:"name,omitempty" maxLength:"80" doc:"Only a name that was typed"`
	Conditions []Condition `json:"conditions" nullable:"false" maxItems:"20" doc:"All of them must fit"`
	Category   int64       `json:"category,omitempty" doc:"What the payments that fit get; it, transfer or debt is needed"`
	Transfer   *TransferTo `json:"transfer,omitempty" doc:"The payments that fit are transfers to this account, instead of getting a category"`
	Debt       *DebtTo     `json:"debt,omitempty" doc:"The payments that fit pay this debt, instead of getting a category"`
	Series     *SeriesTo   `json:"series,omitempty" doc:"The payments that fit are payments of this recurring payment; they keep their category"`
	Tags       []int64     `json:"tags,omitempty" nullable:"false" maxItems:"20" doc:"Tags that the payments that fit get, with any of the results or alone"`
}

// SeriesTo is the recurring payment that payments belong to.
type SeriesTo struct {
	ID   int64  `json:"id,omitempty" doc:"Missing: a new one, made with the pattern its payments show"`
	Name string `json:"name,omitempty" maxLength:"80" doc:"The name of a new one"`
}

func (f RuleFields) draft() service.RuleDraft {
	d := service.RuleDraft{Name: f.Name, Conditions: fromConditions(f.Conditions), Category: f.Category, Tags: f.Tags}
	if f.Transfer != nil {
		d.Transfer = &f.Transfer.Account
	}
	if f.Debt != nil {
		d.Debt = &service.DebtResult{ID: f.Debt.Debt, Part: f.Debt.Part}
	}
	if f.Series != nil {
		d.Series = &service.SeriesResult{ID: f.Series.ID, Name: f.Series.Name}
	}
	return d
}

type Rule struct {
	RuleFields
	ID       int64  `json:"id"`
	On       bool   `json:"on"`
	Payments int64  `json:"payments" doc:"How many payments it sorted"`
	Last     string `json:"last,omitempty" format:"date" doc:"The day of the newest of them"`
	Pack     string `json:"pack,omitempty" doc:"The name of the ready-made rules it came with"`
}

func toRule(ctx context.Context, r service.Rule) Rule {
	out := Rule{
		RuleFields: RuleFields{Name: r.Name, Conditions: toConditions(r.Conditions), Category: r.CategoryID.Int64, Tags: r.Tags},
		ID:         r.ID, On: r.Enabled, Payments: r.Payments, Last: r.Last,
	}
	if r.Action == "transfer" {
		out.Transfer = toTransferTo(r.TransferTo)
	}
	out.Debt = toDebtTo(r)
	if r.Action == "series" {
		out.Series = &SeriesTo{ID: r.SeriesID.Int64}
	}
	for _, p := range packs.RulePacks() {
		if p.ID == r.Pack.String {
			out.Pack = p.Name(i18n.Language(ctx))
		}
	}
	return out
}

type RulesOutput struct {
	Body struct {
		Rules []Rule `json:"rules" nullable:"false" doc:"In their order: the first one that fits decides"`
	}
}

type PreviewInput struct {
	Body struct {
		SaveRuleInput
		Rule int64 `json:"rule,omitempty" doc:"The rule that is changed; missing for a new one"`
	}
}

type Match struct {
	Transaction Transaction  `json:"transaction"`
	Group       string       `json:"group" enum:"change,same,manual,other,lost,unknown" doc:"change: gets the category; same: has it; manual: chosen by hand; other: a rule before it decides; lost: the rule sorted it and no longer fits; unknown: no debt has the contract number of this payment"`
	Rule        int64        `json:"rule,omitempty" doc:"The rule that decides now, for other"`
	Side        *Transaction `json:"side,omitempty" doc:"A rule about transfers: the payment on the other side"`
	SideKind    string       `json:"sideKind,omitempty" enum:"added,waiting" doc:"A rule about transfers without a payment on the other side: Moneta adds it, or its statement may come"`
	Debt        *DebtLink    `json:"debt,omitempty" doc:"A rule about debts: which one, and how much of the payment is interest"`
}

func toMatch(m service.Match) Match {
	out := Match{Transaction: toTransaction(m.Transaction), Group: m.Group, Rule: m.Rule, SideKind: m.SideKind}
	if m.Side != nil {
		side := toTransaction(*m.Side)
		out.Side = &side
	}
	if m.Debt != nil {
		out.Debt = &DebtLink{ID: m.Debt.ID, Interest: m.Debt.Interest}
	}
	return out
}

type PreviewOutput struct {
	Body struct {
		Checked int      `json:"checked" doc:"How many payments were looked at"`
		Changed *int     `json:"changed,omitempty" doc:"How many payments saving would change; missing: the rule cannot be saved yet"`
		Matches []Match  `json:"matches" nullable:"false"`
		Pattern *Pattern `json:"pattern,omitempty" doc:"A rule about recurring payments: how often its payments seem to come; missing: too few to tell"`
		Tagged  []int64  `json:"tagged,omitempty" nullable:"false" doc:"The payments that get a tag from the rule, when it gives something else too"`
	}
}

// SaveRuleInput is a rule with what was chosen in its preview.
type SaveRuleInput struct {
	RuleFields
	Except []int64 `json:"except,omitempty" nullable:"false" maxItems:"100000" doc:"Payments that stay as they are this time"`
	Manual bool    `json:"manual,omitempty" doc:"Also change payments whose category was chosen by hand"`
	Before []int64 `json:"before,omitempty" nullable:"false" maxItems:"1000" doc:"Rules this one goes before"`
}

func (in SaveRuleInput) extras() service.Extras {
	return service.Extras{Except: in.Except, Manual: in.Manual, Before: in.Before}
}

type DoneBody struct {
	Changed int   `json:"changed" doc:"How many payments got another category"`
	Undo    int64 `json:"undo" doc:"Undoes it, while nothing else was changed"`
	Rule    int64 `json:"rule,omitempty" doc:"The rule that was saved"`
}

type DoneOutput struct {
	Body DoneBody
}

func doneOutput(d service.Done, err error) (*DoneOutput, error) {
	if err != nil {
		return nil, err
	}
	return &DoneOutput{Body: DoneBody{Changed: d.Changed, Undo: d.Undo, Rule: d.Rule}}, nil
}

type RulePath struct {
	ID int64 `path:"id"`
}

type RuleChanges struct {
	Rule         int64         `json:"rule"`
	Transactions []Transaction `json:"transactions" nullable:"false" doc:"The payments that get its category, as they are now"`
}

type PackRule struct {
	Key        string      `json:"key" doc:"pack/rule; never changes"`
	Conditions []Condition `json:"conditions" nullable:"false"`
	Category   int64       `json:"category,omitempty" doc:"Missing: the household deleted that category, or the rule makes transfers or payments of debts"`
	Transfer   string      `json:"transfer,omitempty" enum:"outside" doc:"The rule makes transfers to an own account that is not in Moneta"`
	Debt       *DebtTo     `json:"debt,omitempty" doc:"The rule makes payments of the debt whose contract number stands in them"`
	State      string      `json:"state,omitempty" enum:"had,gone" doc:"had: the household has it; gone: it had it and deleted it"`
}

type Pack struct {
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	Bank  string     `json:"bank,omitempty" doc:"Only useful with this bank"`
	News  bool       `json:"news,omitempty" doc:"It was added before, and Moneta has learned new rules since"`
	Rules []PackRule `json:"rules" nullable:"false"`
}

func toPacks(ctx context.Context, list []service.Pack) []Pack {
	out := make([]Pack, len(list))
	for i, p := range list {
		out[i] = Pack{ID: p.ID, Name: p.Name(i18n.Language(ctx)), Bank: p.Bank, News: p.News, Rules: []PackRule{}}
		for _, r := range p.Rules {
			rule := PackRule{
				Key: p.SeedKey(r.PackRule), Conditions: toConditions(r.Conditions), Category: r.CategoryID,
				Transfer: r.Transfer, State: r.State,
			}
			if r.Debt != "" {
				rule.Debt, rule.Category = &DebtTo{Part: r.Debt}, 0
			}
			out[i].Rules = append(out[i].Rules, rule)
		}
	}
	return out
}

type PacksOutput struct {
	Body struct {
		Packs []Pack `json:"packs" nullable:"false"`
	}
}

type CheckRulesOutput struct {
	Body struct {
		Rules []RuleChanges `json:"rules" nullable:"false"`
	}
}

type SetupPacksOutput struct {
	Body struct {
		Packs      []Pack     `json:"packs" nullable:"false"`
		Categories []Category `json:"categories" nullable:"false" doc:"The ready-made categories, with ids only good for this answer"`
	}
}

type ReleaseOutput struct {
	Body struct {
		DoneBody
		Category int64       `json:"category,omitempty" doc:"What it has now; missing: no rule fits it"`
		Transfer *TransferTo `json:"transfer,omitempty" doc:"A rule made it a transfer to this account"`
		Debt     *DebtLink   `json:"debt,omitempty" doc:"A rule made it a payment of this debt"`
	}
}

type Pick struct {
	Key      string `json:"key"`
	Category int64  `json:"category,omitempty" doc:"Missing: the category of the pack"`
}

func registerRules(a huma.API, d Deps) {
	tags := []string{"rules"}

	huma.Register(a, huma.Operation{
		OperationID: "list-rules",
		Method:      http.MethodGet,
		Path:        "/api/rules",
		Summary:     "The rules in their order, with how much each one does",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*RulesOutput, error) {
		list, err := d.Rules.List(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &RulesOutput{}
		out.Body.Rules = make([]Rule, len(list))
		for i, r := range list {
			out.Body.Rules[i] = toRule(ctx, r)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "preview-rule",
		Method:      http.MethodPost,
		Path:        "/api/rules/preview",
		Summary:     "What a rule would do; nothing is saved",
		Tags:        tags,
	}, func(ctx context.Context, in *PreviewInput) (*PreviewOutput, error) {
		p, err := d.Rules.Preview(ctx, mustUser(ctx), in.Body.draft(), in.Body.Rule, in.Body.extras())
		if err != nil {
			return nil, err
		}
		out := &PreviewOutput{}
		out.Body.Checked = p.Checked
		out.Body.Changed = p.Changed
		out.Body.Pattern = toPattern(p.Pattern)
		out.Body.Tagged = p.Tagged
		out.Body.Matches = make([]Match, len(p.Matches))
		for i, m := range p.Matches {
			out.Body.Matches[i] = toMatch(m)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-rule",
		Method:        http.MethodPost,
		Path:          "/api/rules",
		Summary:       "Make a rule and give its category to the payments it fits",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body SaveRuleInput }) (*DoneOutput, error) {
		return doneOutput(d.Rules.Save(ctx, mustUser(ctx), 0, in.Body.draft(), in.Body.extras()))
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-rule",
		Method:      http.MethodPut,
		Path:        "/api/rules/{id}",
		Summary:     "Change a rule and what it gave",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		RulePath
		Body SaveRuleInput
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Rules.Save(ctx, mustUser(ctx), in.ID, in.Body.draft(), in.Body.extras()))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "set-rule-on",
		Method:        http.MethodPut,
		Path:          "/api/rules/{id}/on",
		Summary:       "Switch a rule on or off; no payment changes",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		RulePath
		Body struct {
			On bool `json:"on"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Rules.SetEnabled(ctx, mustUser(ctx), in.ID, in.Body.On)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "move-rule",
		Method:        http.MethodPut,
		Path:          "/api/rules/{id}/position",
		Summary:       "Put a rule at another place of the list; no payment changes",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		RulePath
		Body struct {
			Position int `json:"position" minimum:"0" doc:"From 0"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Rules.Move(ctx, mustUser(ctx), in.ID, in.Body.Position)
	})

	huma.Register(a, huma.Operation{
		OperationID: "delete-rule",
		Method:      http.MethodDelete,
		Path:        "/api/rules/{id}",
		Summary:     "Delete a rule; its payments keep their categories as chosen by hand, or lose them",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		RulePath
		Clear bool `query:"clear" doc:"The payments it sorted lose their category and go to the other rules"`
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Rules.Delete(ctx, mustUser(ctx), in.ID, in.Clear))
	})

	huma.Register(a, huma.Operation{
		OperationID: "check-rules",
		Method:      http.MethodGet,
		Path:        "/api/rules/check",
		Summary:     "What running all rules again would change, by rule; nothing is saved",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*CheckRulesOutput, error) {
		list, err := d.Rules.CheckAll(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &CheckRulesOutput{}
		out.Body.Rules = make([]RuleChanges, len(list))
		for i, c := range list {
			out.Body.Rules[i] = RuleChanges{Rule: c.Rule, Transactions: make([]Transaction, len(c.Transactions))}
			for j, t := range c.Transactions {
				out.Body.Rules[i].Transactions[j] = toTransaction(t)
			}
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "apply-rules",
		Method:      http.MethodPost,
		Path:        "/api/rules/apply",
		Summary:     "Run all rules again over the payments not chosen by hand",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*DoneOutput, error) {
		return doneOutput(d.Rules.ApplyAll(ctx, mustUser(ctx)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "list-rule-packs",
		Method:      http.MethodGet,
		Path:        "/api/rule-packs",
		Summary:     "The ready-made rules, and which ones the household has",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*PacksOutput, error) {
		list, err := d.Rules.Packs(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &PacksOutput{}
		out.Body.Packs = toPacks(ctx, list)
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "add-rule-packs",
		Method:        http.MethodPost,
		Path:          "/api/rule-packs",
		Summary:       "Add ready-made rules at the end of the list; no payment changes",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Picks []Pick `json:"picks" nullable:"false" minItems:"1" maxItems:"500"`
		}
	},
	) (*struct{}, error) {
		picks := make(map[string]int64, len(in.Body.Picks))
		for _, p := range in.Body.Picks {
			picks[p.Key] = p.Category
		}
		return nil, d.Rules.AddPacks(ctx, mustUser(ctx), picks)
	})

	huma.Register(a, public(huma.Operation{
		OperationID: "list-setup-rule-packs",
		Method:      http.MethodGet,
		Path:        "/api/setup/rule-packs",
		Summary:     "First run: the ready-made rules, with the ready-made categories they give",
		Description: "The categories do not exist yet, so their ids are only good for this answer.",
		Tags:        tags,
	}), func(ctx context.Context, _ *struct{}) (*SetupPacksOutput, error) {
		list, categories := service.ReadyPacks()
		out := &SetupPacksOutput{}
		out.Body.Packs = toPacks(ctx, list)
		out.Body.Categories = make([]Category, len(categories))
		for i, c := range categories {
			out.Body.Categories[i] = toCategory(c)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "release-transaction",
		Method:      http.MethodPost,
		Path:        "/api/transactions/{id}/release",
		Summary:     "Let the rules decide again about a payment whose category was chosen by hand",
		Tags:        []string{"transactions"},
	}, func(ctx context.Context, in *TransactionPath) (*ReleaseOutput, error) {
		given, done, err := d.Rules.Release(ctx, mustUser(ctx), in.ID)
		if err != nil {
			return nil, err
		}
		out := &ReleaseOutput{}
		out.Body.DoneBody = DoneBody{Changed: done.Changed, Undo: done.Undo}
		out.Body.Category = given.Category
		if given.Transfer != nil {
			out.Body.Transfer = &TransferTo{Account: *given.Transfer}
		}
		if given.Debt != nil {
			out.Body.Debt = &DebtLink{ID: given.Debt.ID, Interest: given.Debt.Interest}
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "undo",
		Method:        http.MethodPost,
		Path:          "/api/undo/{id}",
		Summary:       "Undo the newest change of rules",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ID int64 `path:"id"`
	},
	) (*struct{}, error) {
		return nil, d.Rules.Undo(ctx, mustUser(ctx), in.ID)
	})
}
