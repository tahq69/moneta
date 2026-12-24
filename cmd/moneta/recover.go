package main

import (
	"context"
	"log/slog"

	"moneta/internal/backup"
	"moneta/internal/datadir"
	"moneta/internal/i18n"
	"moneta/internal/store"
)

// offerBackup is for a damaged budget file: the app cannot open, so its page for restores
// cannot be reached either. ask shows a question with "Yes" and "No". Nothing changes without
// a yes. It reports whether a backup is in place now; found is false without a good one.
func offerBackup(ctx context.Context, dir *datadir.Dir, lang string, ask func(title, text string) (bool, error)) (restored, found bool, err error) {
	file, info, found, err := backup.LatestGood(ctx, dir.Backups(), dir.Settings().BackupDir)
	if err != nil || !found {
		return false, false, err
	}
	yes, err := ask(i18n.T(lang, "start.failed_title"), i18n.T(lang, "start.damaged_offer", info.At.Local().Format("02.01.2006 15:04")))
	if err != nil || !yes {
		return false, true, err
	}
	kept, err := store.Recover(ctx, dir.Database(), file)
	if err != nil {
		return false, true, err
	}
	slog.Info("a backup replaced the damaged database", "backup", info.Name, "kept", kept)
	return true, true, nil
}
