package api

import (
	"context"
	"net/http"

	"moneta/internal/i18n"
	"moneta/internal/whatsnew"

	"github.com/danielgtaylor/huma/v2"
)

type PhoneAccess struct {
	On      bool   `json:"on" doc:"Moneta listens on the home network, and not only on this computer"`
	Address string `json:"address,omitempty" doc:"What to type on the phone. Missing while there is no network"`
	Problem string `json:"problem,omitempty" enum:"offline,public,blocked" doc:"Why phones will not get through: no network, a network that Windows calls public, or a firewall that lets nobody in"`
}

type Computer struct {
	Language         string      `json:"language" enum:"en,lv,ru" doc:"Of the login page and of new members"`
	StartWithWindows bool        `json:"startWithWindows"`
	DataFolder       string      `json:"dataFolder"`
	Phone            PhoneAccess `json:"phone"`
}

type ComputerOutput struct{ Body Computer }

type ComputerChangeInput struct {
	Body struct {
		Language         *string `json:"language,omitempty" enum:"en,lv,ru"`
		StartWithWindows *bool   `json:"startWithWindows,omitempty"`
	}
}

type PhoneInput struct {
	Body struct {
		On bool `json:"on"`
	}
}

type Note struct {
	Text string `json:"text"`
	To   string `json:"to,omitempty" doc:"The page where people can see it"`
}

type Release struct {
	Version string `json:"version" example:"1.2.0"`
	Date    string `json:"date" format:"date"`
	Notes   []Note `json:"notes" nullable:"false" doc:"In the language of the user"`
}

type NewsOutput struct {
	Body struct {
		Releases []Release `json:"releases" nullable:"false" doc:"All versions, the newest first"`
		Unseen   int       `json:"unseen" doc:"How many of the first ones this person has not seen yet"`
	}
}

func registerComputer(a huma.API, d Deps) {
	tags := []string{"computer"}

	huma.Register(a, huma.Operation{
		OperationID: "get-computer",
		Method:      http.MethodGet,
		Path:        "/api/computer",
		Summary:     "What belongs to this computer: phone access, start with Windows, the data folder, the language for new members",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*ComputerOutput, error) {
		s, err := d.Computer.State(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		return &ComputerOutput{Body: Computer{
			Language:         s.Language,
			StartWithWindows: s.StartWithWindows,
			DataFolder:       s.DataFolder,
			Phone:            PhoneAccess(s.Phone),
		}}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "change-computer",
		Method:        http.MethodPatch,
		Path:          "/api/computer",
		Summary:       "Change the language for new members or start with Windows. Only on this computer",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *ComputerChangeInput) (*struct{}, error) {
		if err := onlyOnPc(ctx); err != nil {
			return nil, err
		}
		if in.Body.Language != nil {
			if err := d.Computer.SetLanguage(ctx, mustUser(ctx), *in.Body.Language); err != nil {
				return nil, err
			}
		}
		if in.Body.StartWithWindows != nil {
			if err := d.Computer.SetAutostart(ctx, *in.Body.StartWithWindows); err != nil {
				return nil, err
			}
		}
		return nil, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "set-phone-access",
		Method:        http.MethodPut,
		Path:          "/api/computer/phone",
		Summary:       "Let phones use Moneta on the home network, or stop it. Only on this computer",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *PhoneInput) (*struct{}, error) {
		if err := onlyOnPc(ctx); err != nil {
			return nil, err
		}
		return nil, d.Computer.SetPhone(ctx, in.Body.On)
	})

	huma.Register(a, huma.Operation{
		OperationID: "list-news",
		Method:      http.MethodGet,
		Path:        "/api/news",
		Summary:     "What each version brought, and how many of them this person has not seen",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*NewsOutput, error) {
		news, err := d.Computer.News(mustUser(ctx))
		if err != nil {
			return nil, err
		}
		lang := i18n.Language(ctx)
		out := &NewsOutput{}
		out.Body.Unseen = news.Unseen
		out.Body.Releases = make([]Release, len(news.Releases))
		for i, r := range news.Releases {
			out.Body.Releases[i] = toRelease(r, lang)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "mark-news-seen",
		Method:        http.MethodPost,
		Path:          "/api/news/seen",
		Summary:       "This person has read what the running version brought",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		return nil, d.Computer.SeenNews(ctx, mustUser(ctx))
	})
}

func toRelease(r whatsnew.Release, lang string) Release {
	notes := r.Notes[lang]
	if len(notes) == 0 {
		notes = r.Notes[i18n.Default]
	}
	out := Release{Version: r.Version, Date: r.Date, Notes: make([]Note, len(notes))}
	for i, n := range notes {
		out.Notes[i] = Note(n)
	}
	return out
}
