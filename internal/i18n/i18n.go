// Package i18n translates the texts the server shows to people: API errors, the
// tray menu and start-up errors. The UI has its own texts in web/src/locales.
package i18n

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"strings"

	"golang.org/x/text/language"
)

// Default is the main language and the fallback for every other one.
const Default = "en"

// Languages lists the supported languages, the main one first.
var Languages = []string{"en", "lv", "ru"}

//go:embed locales/*.json
var files embed.FS

var messages = load()

func load() map[string]map[string]string {
	out := map[string]map[string]string{}
	for _, lang := range Languages {
		data, err := files.ReadFile("locales/" + lang + ".json")
		if err != nil {
			panic(err) // embedded at build time, covered by tests
		}
		texts := map[string]string{}
		if err := json.Unmarshal(data, &texts); err != nil {
			panic(fmt.Errorf("locales/%s.json: %w", lang, err))
		}
		out[lang] = texts
	}
	return out
}

// T returns the text for key, falling back to English. args fill in fmt verbs.
func T(lang, key string, args ...any) string {
	text, ok := messages[lang][key]
	if !ok {
		if text, ok = messages[Default][key]; !ok {
			return key
		}
	}
	if len(args) == 0 {
		return text
	}
	return fmt.Sprintf(text, args...)
}

// Supported reports whether lang is one of Languages.
func Supported(lang string) bool {
	_, ok := messages[lang]
	return ok
}

// Match picks the best supported language from an Accept-Language header, or from
// a plain list like "lv-LV,en". Anything unknown gives English.
func Match(acceptLanguage string) string {
	tags, _, err := language.ParseAcceptLanguage(acceptLanguage)
	if err != nil {
		return Default
	}
	for _, tag := range tags { // sorted by preference
		base, _ := tag.Base()
		if lang := strings.ToLower(base.String()); Supported(lang) {
			return lang
		}
	}
	return Default
}

type ctxKey struct{}

// WithLanguage stores the language of a request.
func WithLanguage(ctx context.Context, lang string) context.Context {
	return context.WithValue(ctx, ctxKey{}, lang)
}

// Language returns the language of a request.
func Language(ctx context.Context) string {
	if lang, ok := ctx.Value(ctxKey{}).(string); ok {
		return lang
	}
	return Default
}
