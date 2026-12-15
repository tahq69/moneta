package i18n

import (
	"strings"
	"testing"
)

func TestEveryTextExistsInEveryLanguage(t *testing.T) {
	for _, lang := range Languages {
		if len(messages[lang]) != len(messages[Default]) {
			t.Errorf("%s has %d texts, %s has %d", lang, len(messages[lang]), Default, len(messages[Default]))
		}
		for key, english := range messages[Default] {
			text := messages[lang][key]
			if strings.TrimSpace(text) == "" {
				t.Errorf("%s: %q is missing", lang, key)
			}
			if strings.Count(text, "%s") != strings.Count(english, "%s") {
				t.Errorf("%s: %q has other placeholders than English", lang, key)
			}
		}
	}
}

func TestMatch(t *testing.T) {
	tests := map[string]string{
		"":                        "en",
		"lv":                      "lv",
		"ru-RU,ru;q=0.9,en;q=0.8": "ru",
		"de,lv;q=0.5":             "lv",
		"en;q=0.1,lv;q=0.9":       "lv",
		"de-DE":                   "en",
		"uk":                      "en", // close to Russian, but not the same language
		"not a header;;;":         "en",
	}
	for header, want := range tests {
		if got := Match(header); got != want {
			t.Errorf("Match(%q) = %q, want %q", header, got, want)
		}
	}
}
