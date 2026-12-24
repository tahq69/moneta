package api

import (
	"context"
	"net/http"
	"slices"

	"moneta/internal/i18n"
	"moneta/internal/importer"
	"moneta/internal/service"
	"moneta/internal/store/db"

	"github.com/danielgtaylor/huma/v2"
)

// Statements are a few hundred lines; a file of years still fits.
const maxStatementBytes = 16 << 20

// Format is a statement format ("import profile" in the spec).
type Format struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Bank string `json:"bank,omitempty"`
	// own: made here. ready: came with Moneta and can be changed.
	Kind     string            `json:"kind" enum:"own,ready"`
	Changed  bool              `json:"changed,omitempty" doc:"A ready one whose columns were changed here"`
	Newer    bool              `json:"newer,omitempty" doc:"Moneta has a newer version of a ready one that was changed here"`
	LastUsed string            `json:"lastUsed,omitempty" format:"date"`
	Headers  []string          `json:"headers" nullable:"false" doc:"The names of the columns in its files"`
	Settings importer.Settings `json:"settings"`
}

func toFormat(f service.Format) Format {
	out := Format{
		ID: f.ID, Name: f.Name, Bank: f.Bank, Kind: "own", Changed: f.Changed, Newer: f.Newer,
		Headers: f.Headers, Settings: f.Settings,
	}
	if f.Ready() {
		out.Kind = "ready"
	}
	if f.LastUsed.Valid {
		out.LastUsed = f.LastUsed.String[:len("2006-01-02")]
	}
	return out
}

// Statement is a file, or text that was pasted (no file name).
type Statement struct {
	FileName string `json:"fileName" maxLength:"255"`
	Content  []byte `json:"content" doc:"The bytes of the file, base64"`
}

func (s Statement) source() service.Source {
	return service.Source{FileName: s.FileName, Content: s.Content}
}

// StatementLine is one line of a statement and what it means.
type StatementLine struct {
	Line        int    `json:"line" doc:"The line in the file, from 1"`
	Status      string `json:"status" enum:"new,known,skipped,problem"`
	Date        string `json:"date,omitempty" format:"date"`
	Who         string `json:"who,omitempty"`
	Description string `json:"description,omitempty"`
	Amount      *int64 `json:"amount,omitempty" doc:"Cents; negative = money out"`
	Fee         int64  `json:"fee,omitempty" doc:"Cents the bank took on top"`
	Problem     string `json:"problem,omitempty" doc:"Why it is left out or cannot be read"`
	Column      *int   `json:"column,omitempty" doc:"The column to blame, from 0"`
}

// Problems whose text names the cell.
var problemsWithValue = []string{"import.says", "import.not_a_date", "import.not_an_amount", "import.other_currency"}

func toLine(ctx context.Context, l importer.Line) StatementLine {
	out := StatementLine{Line: l.Line, Status: l.Status, Date: l.Date, Who: l.Who, Description: l.Description, Fee: l.Fee}
	if l.Status == importer.StatusNew || l.Status == importer.StatusKnown {
		out.Amount = &l.Amount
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

// SuggestedAccount is the account a statement seems to belong to.
type SuggestedAccount struct {
	ID  int64  `json:"id"`
	Why string `json:"why" enum:"key,last" doc:"key: the account number in the file; last: the last file in this format"`
}

// Row is a line of a statement, split into cells.
type Row []string

// Schema says that a row is never null, which a tag on a slice of slices cannot say.
func (Row) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeArray, Items: &huma.Schema{Type: huma.TypeString}}
}

// Reading is what a statement means. Nothing is saved.
type Reading struct {
	FileName  string            `json:"fileName"`
	Format    *Format           `json:"format,omitempty" doc:"The format that was used; without it the settings are a guess"`
	Fits      []Format          `json:"fits" nullable:"false" doc:"Every format that fits the file"`
	Settings  importer.Settings `json:"settings"`
	Cells     []Row             `json:"cells" nullable:"false" doc:"The first lines of the file, split into cells"`
	Lines     []StatementLine   `json:"lines" nullable:"false"`
	From      string            `json:"from,omitempty" format:"date"`
	To        string            `json:"to,omitempty" format:"date"`
	Opening   *int64            `json:"opening,omitempty" doc:"Cents: the balance before the first payment, if the statement says"`
	Closing   *int64            `json:"closing,omitempty" doc:"Cents: the balance after the last payment, if the statement says"`
	Account   *SuggestedAccount `json:"account,omitempty"`
	First     bool              `json:"first" doc:"The account has no payments yet: it takes the opening balance of the statement"`
	Connected bool              `json:"connected" doc:"Payments of the account come from a bank: the file cannot be imported"`
}

func toReading(ctx context.Context, fileName string, r service.Reading) Reading {
	out := Reading{
		FileName: fileName, Fits: make([]Format, len(r.Fits)), Settings: r.Settings,
		Cells: make([]Row, len(r.Rows)), Lines: make([]StatementLine, len(r.Result.Lines)),
		From: r.Result.From, To: r.Result.To, Opening: r.Result.Opening, Closing: r.Result.Closing, First: r.First, Connected: r.Connected,
	}
	if r.Format != nil {
		f := toFormat(*r.Format)
		out.Format = &f
	}
	for i, f := range r.Fits {
		out.Fits[i] = toFormat(f)
	}
	for i, l := range r.Result.Lines {
		out.Lines[i] = toLine(ctx, l)
	}
	if r.Account != 0 {
		out.Account = &SuggestedAccount{ID: r.Account, Why: r.Why}
	}
	for i, row := range r.Rows {
		out.Cells[i] = row
	}
	return out
}

// BatchBalance compares the closing balance of a statement with Moneta's after the import.
type BatchBalance struct {
	Statement int64 `json:"statement"`
	Moneta    int64 `json:"moneta"`
}

// Batch is one import of a statement.
type Batch struct {
	ID       int64         `json:"id"`
	FileName string        `json:"fileName"`
	Format   string        `json:"format" doc:"The name of the format then"`
	Account  int64         `json:"account"`
	From     string        `json:"from" format:"date"`
	To       string        `json:"to" format:"date"`
	Added    int64         `json:"added"`
	Known    int64         `json:"known" doc:"Lines that were in Moneta already"`
	Skipped  int64         `json:"skipped" doc:"Lines that were left out or could not be read"`
	At       string        `json:"at" format:"date-time"`
	Balance  *BatchBalance `json:"balance,omitempty"`
}

func toBatch(b db.ImportBatch) Batch {
	out := Batch{
		ID: b.ID, FileName: b.FileName, Format: b.FormatName, Account: b.AccountID, From: b.DateFrom, To: b.DateTo,
		Added: b.Added, Known: b.Known, Skipped: b.Skipped, At: b.CreatedAt,
	}
	if b.StatementBalance.Valid {
		out.Balance = &BatchBalance{Statement: b.StatementBalance.Int64, Moneta: b.MonetaBalance.Int64}
	}
	return out
}

type FormatPath struct {
	ID int64 `path:"id"`
}

type FormatOutput struct {
	Body Format
}

type ReadInput struct {
	Body struct {
		Statement
		Format   int64              `json:"format,omitempty" doc:"Read with this format; without it and settings, with the one that fits"`
		Settings *importer.Settings `json:"settings,omitempty" doc:"Read with settings that are not saved yet"`
		Account  int64              `json:"account,omitempty" doc:"Compare the payments with this account"`
	}
}

type ImportInput struct {
	Body struct {
		Statement
		Format  int64 `json:"format"`
		Account int64 `json:"account"`
	}
}

type FormatFields struct {
	Name     string            `json:"name" maxLength:"60"`
	Headers  []string          `json:"headers" maxItems:"200" nullable:"false" doc:"The line above the first payment"`
	Settings importer.Settings `json:"settings"`
}

// FormatName is the new name of a format.
type FormatName struct {
	Name string `json:"name" maxLength:"60"`
}

type RenameFormatInput struct {
	FormatPath
	Body FormatName
}

// settingsEnums gives the separator and the decimal their choices, which a struct tag cannot
// hold because they contain a comma.
func settingsEnums(a huma.API) {
	schema := a.OpenAPI().Components.Schemas.Map()["Settings"]
	for name, values := range map[string][]string{"separator": importer.Separators, "decimal": importer.Decimals} {
		property := schema.Properties[name]
		property.Enum = make([]any, len(values))
		for i, v := range values {
			property.Enum[i] = v
		}
		property.PrecomputeMessages()
	}
}

func registerImports(a huma.API, d Deps) {
	tags := []string{"imports"}
	defer settingsEnums(a)

	huma.Register(a, huma.Operation{
		OperationID: "list-formats",
		Method:      http.MethodGet,
		Path:        "/api/formats",
		Summary:     "The statement formats of the household",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*struct {
		Body []Format `nullable:"false"`
	}, error,
	) {
		formats, err := d.Imports.Formats(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &struct {
			Body []Format `nullable:"false"`
		}{Body: make([]Format, len(formats))}
		for i, f := range formats {
			out.Body[i] = toFormat(f)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-format",
		Method:        http.MethodPost,
		Path:          "/api/formats",
		Summary:       "Save the columns of a new statement format",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body FormatFields }) (*FormatOutput, error) {
		return formatOutput(d.Imports.SaveFormat(ctx, mustUser(ctx), 0, formatInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-format",
		Method:      http.MethodPut,
		Path:        "/api/formats/{id}",
		Summary:     "Change the columns of a statement format",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		FormatPath
		Body FormatFields
	},
	) (*FormatOutput, error) {
		return formatOutput(d.Imports.SaveFormat(ctx, mustUser(ctx), in.ID, formatInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "rename-format",
		Method:      http.MethodPut,
		Path:        "/api/formats/{id}/name",
		Summary:     "Rename a statement format",
		Tags:        tags,
	}, func(ctx context.Context, in *RenameFormatInput) (*FormatOutput, error) {
		return formatOutput(d.Imports.RenameFormat(ctx, mustUser(ctx), in.ID, in.Body.Name))
	})

	huma.Register(a, huma.Operation{
		OperationID: "reset-format",
		Method:      http.MethodPost,
		Path:        "/api/formats/{id}/reset",
		Summary:     "Put a ready-made format back as it comes with Moneta",
		Tags:        tags,
	}, func(ctx context.Context, in *FormatPath) (*FormatOutput, error) {
		return formatOutput(d.Imports.ResetFormat(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "delete-format",
		Method:        http.MethodDelete,
		Path:          "/api/formats/{id}",
		Summary:       "Delete a statement format made by the household",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *FormatPath) (*struct{}, error) {
		return nil, d.Imports.DeleteFormat(ctx, mustUser(ctx), in.ID)
	})

	huma.Register(a, huma.Operation{
		OperationID:  "read-statement",
		Method:       http.MethodPost,
		Path:         "/api/imports/read",
		Summary:      "What a statement means; nothing is saved",
		Tags:         tags,
		MaxBodyBytes: maxStatementBytes,
	}, func(ctx context.Context, in *ReadInput) (*struct{ Body Reading }, error) {
		b := in.Body
		r, err := d.Imports.Read(ctx, mustUser(ctx), b.source(), service.How{Format: b.Format, Settings: b.Settings, Account: b.Account})
		if err != nil {
			return nil, err
		}
		return &struct{ Body Reading }{Body: toReading(ctx, b.FileName, r)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "import-statement",
		Method:        http.MethodPost,
		Path:          "/api/imports",
		Summary:       "Add the new payments of a statement to an account",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
		MaxBodyBytes:  maxStatementBytes,
	}, func(ctx context.Context, in *ImportInput) (*struct{ Body Batch }, error) {
		b := in.Body
		batch, err := d.Imports.Import(ctx, mustUser(ctx), b.source(), b.Format, b.Account)
		if err != nil {
			return nil, err
		}
		return &struct{ Body Batch }{Body: toBatch(batch)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "list-imports",
		Method:      http.MethodGet,
		Path:        "/api/imports",
		Summary:     "Every import, the newest first",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*struct {
		Body []Batch `nullable:"false"`
	}, error,
	) {
		batches, err := d.Imports.Batches(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &struct {
			Body []Batch `nullable:"false"`
		}{Body: make([]Batch, len(batches))}
		for i, b := range batches {
			out.Body[i] = toBatch(b)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "undo-import",
		Method:        http.MethodDelete,
		Path:          "/api/imports/{id}",
		Summary:       "Undo an import: its payments are deleted",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ID int64 `path:"id"`
	},
	) (*struct{}, error) {
		return nil, d.Imports.Undo(ctx, mustUser(ctx), in.ID)
	})
}

func formatInput(f FormatFields) service.FormatInput {
	return service.FormatInput{Name: f.Name, Headers: f.Headers, Settings: f.Settings}
}

func formatOutput(f service.Format, err error) (*FormatOutput, error) {
	if err != nil {
		return nil, err
	}
	return &FormatOutput{Body: toFormat(f)}, nil
}
