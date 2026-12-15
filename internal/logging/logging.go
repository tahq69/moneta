// Package logging sends slog (and the standard log package) to the console or to a
// rotating file. Log lines never contain personal data: no names, texts or amounts.
package logging

import (
	"io"
	"log/slog"

	"gopkg.in/natefinch/lumberjack.v2"
)

// ToFile logs to file, keeping a few old ones. Close the result on exit.
func ToFile(file string) io.Closer {
	w := &lumberjack.Logger{Filename: file, MaxSize: 5 /* MB */, MaxBackups: 3, MaxAge: 90 /* days */}
	slog.SetDefault(slog.New(slog.NewTextHandler(w, nil)))
	return w
}

// ToConsole logs everything, debug messages included, for developers.
func ToConsole(w io.Writer) {
	slog.SetDefault(slog.New(slog.NewTextHandler(w, &slog.HandlerOptions{Level: slog.LevelDebug})))
}
