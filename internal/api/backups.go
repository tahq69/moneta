package api

import (
	"context"
	"io"
	"net/http"
	"time"

	"moneta/internal/store"

	"github.com/danielgtaylor/huma/v2"
)

type Backup struct {
	Name   string    `json:"name" example:"moneta-20261130-061200-auto.db"`
	At     time.Time `json:"at" doc:"When it was made, in UTC"`
	Reason string    `json:"reason" enum:"auto,manual,pre-update,pre-restore" doc:"Why it was made"`
	Size   int64     `json:"size" doc:"Bytes"`
}

type BackupFolder struct {
	Kind    string `json:"kind" enum:"app,documents,onedrive,drive,other"`
	Path    string `json:"path"`
	Missing bool   `json:"missing,omitempty" doc:"The folder cannot be reached; until it is back, backups go to the folder of Moneta"`
}

// Contents is what a budget holds, to see what a restore would bring and what it would take away.
type Contents struct {
	Household string `json:"household"`
	Payments  int64  `json:"payments"`
	Accounts  int64  `json:"accounts"`
	Newest    string `json:"newest,omitempty" format:"date" doc:"The day of the newest payment"`
}

func toContents(c store.Contents) Contents { return Contents(c) }

type BackupsOutput struct {
	Body struct {
		Today   string         `json:"today" format:"date" doc:"Today on this computer"`
		Backups []Backup       `json:"backups" nullable:"false" doc:"The newest first"`
		Folder  BackupFolder   `json:"folder" doc:"Where new backups go"`
		Folders []BackupFolder `json:"folders" nullable:"false" doc:"Where they could be kept"`
		Now     Contents       `json:"now" doc:"What the budget holds now"`
	}
}

type BackupNameInput struct {
	Name string `path:"name" example:"moneta-20261130-061200-auto.db"`
}

type BackupFileInput struct {
	RawBody []byte `contentType:"application/octet-stream" doc:"A backup file (moneta-….db)"`
}

type ContentsOutput struct{ Body Contents }

type BackupFolderInput struct {
	Body struct {
		Path string `json:"path" minLength:"1" doc:"A folder on this computer"`
	}
}

type PickedFolderOutput struct {
	Body struct {
		Folder *BackupFolder `json:"folder,omitempty" doc:"Missing when the window was closed without a choice"`
	}
}

type OpenFolderInput struct {
	Body struct {
		Which string `json:"which" enum:"data,backups"`
	}
}

func registerBackups(a huma.API, d Deps) {
	op := func(id, method, path, summary string) huma.Operation {
		return huma.Operation{OperationID: id, Method: method, Path: path, Summary: summary, Tags: []string{"backups"}}
	}
	noContent := func(o huma.Operation) huma.Operation {
		o.DefaultStatus = http.StatusNoContent
		return o
	}
	withFile := func(o huma.Operation) huma.Operation {
		o.MaxBodyBytes = maxBackupBytes
		return o
	}

	huma.Register(a, op("list-backups", http.MethodGet, "/api/backups", "The backups, where they are kept and what the budget holds now"),
		func(ctx context.Context, _ *struct{}) (*BackupsOutput, error) {
			o, err := d.Backups.Overview(ctx)
			if err != nil {
				return nil, err
			}
			out := &BackupsOutput{}
			out.Body.Today = o.Today
			out.Body.Backups = make([]Backup, len(o.Backups))
			for i, b := range o.Backups {
				out.Body.Backups[i] = Backup{Name: b.Name, At: b.At, Reason: string(b.Reason), Size: b.Bytes}
			}
			out.Body.Folder = BackupFolder(o.Folder)
			out.Body.Folders = make([]BackupFolder, len(o.Folders))
			for i, f := range o.Folders {
				out.Body.Folders[i] = BackupFolder(f)
			}
			out.Body.Now = toContents(o.Now)
			return out, nil
		})

	huma.Register(a, noContent(op("create-backup", http.MethodPost, "/api/backups", "Make a backup now")),
		func(ctx context.Context, _ *struct{}) (*struct{}, error) { return nil, d.Backups.Create(ctx) })

	huma.Register(a, withFile(op("look-into-backup-file", http.MethodPost, "/api/backups/look", "What is in a backup file, without restoring it")),
		func(ctx context.Context, in *BackupFileInput) (*ContentsOutput, error) {
			c, err := d.Backups.Look(ctx, in.RawBody)
			if err != nil {
				return nil, err
			}
			return &ContentsOutput{Body: toContents(c)}, nil
		})

	huma.Register(a, noContent(withFile(op("restore-backup-file", http.MethodPost, "/api/backups/restore", "Replace the budget with a backup file; everybody logs in again"))),
		func(ctx context.Context, in *BackupFileInput) (*struct{}, error) {
			return nil, restore(ctx, d, in.RawBody)
		})

	huma.Register(a, op("look-into-backup", http.MethodPost, "/api/backups/{name}/look", "What is in a backup of the list, without restoring it"),
		func(ctx context.Context, in *BackupNameInput) (*ContentsOutput, error) {
			source, err := readBackup(d, in.Name)
			if err != nil {
				return nil, err
			}
			c, err := d.Backups.Look(ctx, source)
			if err != nil {
				return nil, err
			}
			return &ContentsOutput{Body: toContents(c)}, nil
		})

	huma.Register(a, noContent(op("restore-backup", http.MethodPost, "/api/backups/{name}/restore", "Replace the budget with a backup of the list; everybody logs in again")),
		func(ctx context.Context, in *BackupNameInput) (*struct{}, error) {
			source, err := readBackup(d, in.Name)
			if err != nil {
				return nil, err
			}
			return nil, restore(ctx, d, source)
		})

	huma.Register(a, op("download-backup", http.MethodGet, "/api/backups/{name}/file", "The backup as a file"),
		func(_ context.Context, in *BackupNameInput) (*huma.StreamResponse, error) {
			f, err := d.Backups.Open(in.Name)
			if err != nil {
				return nil, err
			}
			return &huma.StreamResponse{Body: func(hctx huma.Context) {
				defer func() { _ = f.Close() }()
				hctx.SetHeader("Content-Type", "application/octet-stream")
				hctx.SetHeader("Content-Disposition", `attachment; filename="`+in.Name+`"`) // Open checked the name: moneta-<date>-<reason>.db
				_, _ = io.Copy(hctx.BodyWriter(), f)
			}}, nil
		})

	huma.Register(a, noContent(op("delete-backup", http.MethodDelete, "/api/backups/{name}", "Delete a backup")),
		func(_ context.Context, in *BackupNameInput) (*struct{}, error) { return nil, d.Backups.Delete(in.Name) })

	huma.Register(a, noContent(op("set-backup-folder", http.MethodPut, "/api/backups/folder", "Keep the backups in another folder; the ones that exist are copied there. Only on this computer")),
		func(ctx context.Context, in *BackupFolderInput) (*struct{}, error) {
			if err := onlyOnPc(ctx); err != nil {
				return nil, err
			}
			return nil, d.Backups.SetFolder(ctx, in.Body.Path)
		})

	huma.Register(a, op("pick-backup-folder", http.MethodPost, "/api/backups/folder/pick", "Show the folder window of Windows. Only on this computer"),
		func(ctx context.Context, _ *struct{}) (*PickedFolderOutput, error) {
			if err := onlyOnPc(ctx); err != nil {
				return nil, err
			}
			folder, err := d.Backups.PickFolder(ctx)
			if err != nil {
				return nil, err
			}
			out := &PickedFolderOutput{}
			if folder != nil {
				picked := BackupFolder(*folder)
				out.Body.Folder = &picked
			}
			return out, nil
		})

	huma.Register(a, noContent(op("open-folder", http.MethodPost, "/api/computer/open-folder", "Show the data folder or the backup folder in Windows. Only on this computer")),
		func(ctx context.Context, in *OpenFolderInput) (*struct{}, error) {
			if err := onlyOnPc(ctx); err != nil {
				return nil, err
			}
			return nil, d.Backups.OpenFolder(in.Body.Which)
		})
}

// restore replaces the budget. All logins end with it, this one too: the person logs in again.
func restore(ctx context.Context, d Deps, source []byte) error {
	if err := d.Backups.Restore(ctx, source); err != nil {
		return err
	}
	return d.Sessions.End(ctx)
}

// readBackup reads a backup of the list the way an uploaded one is read, so both go the same way.
func readBackup(d Deps, name string) ([]byte, error) {
	f, err := d.Backups.Open(name)
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	return io.ReadAll(f)
}
