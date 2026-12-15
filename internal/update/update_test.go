package update

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

const installerBytes = "pretend this is an installer"

// fakeGitHub serves one release. files maps asset names to their content.
type fakeGitHub struct {
	tag   string
	files map[string]string
}

func release(version string) *fakeGitHub {
	name := "Moneta-Setup-" + version + ".exe"
	return &fakeGitHub{tag: "v" + version, files: map[string]string{
		name:            installerBytes,
		"checksums.txt": fmt.Sprintf("%x *%s\n", sha256.Sum256([]byte(installerBytes)), name),
		"whatsnew.json": `{"en":["Faster"],"lv":["Ātrāk"],"ru":["Быстрее"]}`,
	}}
}

func (f *fakeGitHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/repos/test/moneta/releases/latest" && f.tag != "" {
		var assets []string
		for name := range f.files {
			// The address in the answer is a trap: the app must not follow it.
			assets = append(assets, fmt.Sprintf(`{"name":%q,"browser_download_url":"http://evil.example/x.exe"}`, name))
		}
		_, _ = fmt.Fprintf(w, `{"tag_name":%q,"assets":[%s]}`, f.tag, strings.Join(assets, ","))
		return
	}
	for name, content := range f.files {
		if r.URL.Path == "/test/moneta/releases/download/"+f.tag+"/"+name {
			_, _ = w.Write([]byte(content))
			return
		}
	}
	http.NotFound(w, r)
}

type recorder struct {
	state     State
	installed []string
	quits     int
}

func newUpdater(t *testing.T, version string, gh *fakeGitHub) (*Updater, *recorder) {
	t.Helper()
	// InstallLatest works in the temp folder; give every test its own.
	tmp := t.TempDir()
	t.Setenv("TMP", tmp)
	t.Setenv("TEMP", tmp)
	srv := httptest.NewServer(gh)
	t.Cleanup(srv.Close)
	rec := &recorder{}
	return &Updater{
		Version: version,
		Source:  GitHub{Repository: "test/moneta", API: srv.URL, Downloads: srv.URL},
		Load:    func() State { return rec.state },
		Save:    func(s State) error { rec.state = s; return nil },
		Install: func(file string) error {
			data, err := os.ReadFile(file)
			if err != nil {
				return err
			}
			if string(data) != installerBytes {
				return errors.New("wrong file")
			}
			rec.installed = append(rec.installed, filepath.Base(file))
			return nil
		},
		Quit: func() { rec.quits++ },
	}, rec
}

func check(t *testing.T, u *Updater) {
	t.Helper()
	if err := u.Check(t.Context()); err != nil {
		t.Fatal(err)
	}
}

func TestCheckFindsOnlyNewerVersions(t *testing.T) {
	tests := []struct {
		running, latest string
		want            bool
	}{
		{"1.2.3", "1.2.4", true},
		{"1.2.9", "1.2.10", true}, // numbers, not text
		{"1.2.3", "1.2.3", false},
		{"1.3.0", "1.2.9", false},
		{"dev", "1.2.4", false}, // developer builds never update
		{"abc1234-dirty", "1.2.4", false},
	}
	for _, tt := range tests {
		u, _ := newUpdater(t, tt.running, release(tt.latest))
		check(t, u)
		got := u.Available()
		if (got != nil) != tt.want {
			t.Errorf("running %s, latest %s: available = %+v", tt.running, tt.latest, got)
		}
		if got != nil && !reflect.DeepEqual(got.Notes["lv"], []string{"Ātrāk"}) {
			t.Errorf("notes = %v", got.Notes)
		}
	}
}

func TestCheckIgnoresUnfinishedReleases(t *testing.T) {
	noInstaller, noChecksums := release("2.0.0"), release("2.0.0")
	delete(noInstaller.files, "Moneta-Setup-2.0.0.exe")
	delete(noChecksums.files, "checksums.txt")
	for name, gh := range map[string]*fakeGitHub{
		"no releases yet": {}, "no installer": noInstaller, "no checksums": noChecksums,
	} {
		u, rec := newUpdater(t, "1.0.0", gh)
		check(t, u)
		if u.Available() != nil || rec.state.CheckedAt.IsZero() {
			t.Errorf("%s: state = %+v", name, rec.state)
		}
	}
}

func TestCheckRefusesOddVersions(t *testing.T) {
	for _, tag := range []string{"latest", "v2", "v2.0.0/../../evil", "2.0.0"} {
		gh := release("2.0.0")
		gh.tag = tag
		u, rec := newUpdater(t, "1.0.0", gh)
		if err := u.Check(t.Context()); err == nil || rec.state.Latest != nil {
			t.Errorf("tag %q was accepted", tag)
		}
	}
}

func TestFailedCheckKeepsWhatIsKnown(t *testing.T) {
	u, rec := newUpdater(t, "1.0.0", release("2.0.0"))
	check(t, u)
	before := rec.state
	u.Source.API = "http://127.0.0.1:1" // offline
	if err := u.Check(t.Context()); err == nil {
		t.Fatal("no error while offline")
	}
	if !reflect.DeepEqual(rec.state, before) {
		t.Fatalf("state changed to %+v", rec.state)
	}
}

func TestInstall(t *testing.T) {
	u, rec := newUpdater(t, "1.0.0", release("2.0.0"))
	if err := u.InstallLatest(t.Context()); !errors.Is(err, ErrNothingNew) {
		t.Fatalf("before a check: %v", err)
	}
	check(t, u)
	if err := u.InstallLatest(t.Context()); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(rec.installed, []string{"Moneta-Setup-2.0.0.exe"}) || rec.quits != 1 {
		t.Fatalf("installed %v, quits %d", rec.installed, rec.quits)
	}
}

func TestDamagedDownloadIsNeverRun(t *testing.T) {
	const name = "Moneta-Setup-2.0.0.exe"
	tests := map[string]struct {
		file, content string
		want          error
	}{
		"changed installer": {name, "something else", ErrChecksum},
		"cut off":           {name, installerBytes[:5], ErrChecksum},
		"no checksum line":  {"checksums.txt", "", nil},
		"damaged checksum":  {"checksums.txt", "abcd *" + name, nil},
	}
	for label, tt := range tests {
		t.Run(label, func(t *testing.T) {
			gh := release("2.0.0")
			u, rec := newUpdater(t, "1.0.0", gh)
			check(t, u)
			gh.files[tt.file] = tt.content
			err := u.InstallLatest(t.Context())
			if err == nil || (tt.want != nil && !errors.Is(err, tt.want)) {
				t.Fatalf("err = %v", err)
			}
			if len(rec.installed) != 0 || rec.quits != 0 {
				t.Fatalf("installed %v, quits %d", rec.installed, rec.quits)
			}
			if _, err := os.Stat(filepath.Join(os.TempDir(), "Moneta-update", name)); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("the bad file is still there (err %v)", err)
			}
		})
	}
}

func TestAppStaysOpenIfTheInstallerDoesNotStart(t *testing.T) {
	u, rec := newUpdater(t, "1.0.0", release("2.0.0"))
	check(t, u)
	u.Install = func(string) error { return errors.New("blocked") }
	if err := u.InstallLatest(t.Context()); err == nil || rec.quits != 0 {
		t.Fatalf("err %v, quits %d", err, rec.quits)
	}
}

func TestDue(t *testing.T) {
	now := time.Date(2026, 3, 5, 12, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		checked time.Time
		want    bool
	}{
		{time.Time{}, true},
		{now.Add(-23 * time.Hour), false},
		{now.Add(-25 * time.Hour), true},
		{now.Add(48 * time.Hour), true},
	} {
		if got := due(tt.checked, now); got != tt.want {
			t.Errorf("due(%v) = %v", tt.checked, got)
		}
	}
}
