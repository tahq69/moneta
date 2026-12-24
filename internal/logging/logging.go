// Package logging sends slog (and the standard log package) to the console or to a
// rotating file. Log lines never contain personal data: no names, texts or amounts.
// People attach the file to public reports, so it does not name their home folder either.
package logging

import (
	"io"
	"log/slog"
	"os"
	"regexp"
	"strings"

	"gopkg.in/natefinch/lumberjack.v2"
)

// ToFile logs to file, keeping a few old ones. Close the result on exit.
func ToFile(file string) io.Closer {
	w := &lumberjack.Logger{Filename: file, MaxSize: 5 /* MB */, MaxBackups: 3, MaxAge: 90 /* days */}
	slog.SetDefault(slog.New(slog.NewTextHandler(w, &slog.HandlerOptions{
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			switch v := a.Value.Any().(type) {
			case string:
				a.Value = slog.StringValue(HideHome(v))
			case error:
				a.Value = slog.StringValue(HideHome(v.Error()))
			}
			return a
		},
	})))
	return w
}

// ToConsole logs everything, debug messages included, for developers.
func ToConsole(w io.Writer) {
	slog.SetDefault(slog.New(slog.NewTextHandler(w, &slog.HandlerOptions{Level: slog.LevelDebug})))
}

// HideHome writes "~" for the home folder in text: its name is mostly that of a person.
func HideHome(text string) string {
	home, err := os.UserHomeDir()
	if err != nil {
		return text
	}
	return hideIn(home)(text)
}

func hideIn(home string) func(string) string {
	// Windows ignores the case, and both slashes name the same folder.
	parts := strings.FieldsFunc(home, func(r rune) bool { return r == '\\' || r == '/' })
	for i, p := range parts {
		parts[i] = regexp.QuoteMeta(p)
	}
	if len(parts) < 2 {
		return func(text string) string { return text }
	}
	pattern := regexp.MustCompile(`(?i)` + strings.Join(parts, `[\\/]+`))
	return func(text string) string { return pattern.ReplaceAllString(text, "~") }
}
