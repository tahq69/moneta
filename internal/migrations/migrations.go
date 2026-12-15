// Package migrations embeds the database schema as goose SQL files.
//
// Migrations are append-only: never edit one that was released.
package migrations

import "embed"

//go:embed *.sql
var FS embed.FS
