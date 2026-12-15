package update

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/mod/semver"
)

const (
	checksumsName = "checksums.txt"
	notesName     = "whatsnew.json"

	maxSmallFile = 1 << 20   // release description, checksums, notes
	maxInstaller = 200 << 20 // far above the real size; stops a runaway download
)

// GitHub reads the releases of one public repository. Requests carry no data about the
// user or the budget.
type GitHub struct {
	// Repository is "owner/name".
	Repository string
	// API and Downloads replace https://api.github.com and https://github.com. Only
	// tests and the installer smoke test set them.
	API, Downloads string
}

func orDefault(s, def string) string {
	if s == "" {
		return def
	}
	return s
}

// latest returns the newest published release, or nil if there is none.
func (g GitHub) latest(ctx context.Context) (*Release, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	api := orDefault(g.API, "https://api.github.com")
	data, err := fetch(ctx, fmt.Sprintf("%s/repos/%s/releases/latest", api, g.Repository))
	if errors.Is(err, errNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("asking for the latest release: %w", err)
	}
	var body struct {
		Tag    string `json:"tag_name"`
		Assets []struct {
			Name string `json:"name"`
		} `json:"assets"`
	}
	if err := json.Unmarshal(data, &body); err != nil {
		return nil, fmt.Errorf("reading the latest release: %w", err)
	}
	// The version becomes part of a file name and an address: accept only real ones.
	if !semver.IsValid(body.Tag) || semver.Canonical(body.Tag) != body.Tag {
		return nil, fmt.Errorf("the latest release has an unusable version %q", body.Tag)
	}
	r := &Release{Version: strings.TrimPrefix(body.Tag, "v")}
	assets := map[string]bool{}
	for _, a := range body.Assets {
		assets[a.Name] = true
	}
	if !assets[r.installer()] || !assets[checksumsName] {
		// Still being uploaded, or a release without a Windows installer.
		return nil, nil
	}
	if assets[notesName] {
		// Nice to have: an update without notes is still an update.
		if data, err := fetch(ctx, g.asset(r, notesName)); err == nil {
			_ = json.Unmarshal(data, &r.Notes)
		}
	}
	return r, nil
}

// asset builds the address itself instead of trusting one from the answer.
func (g GitHub) asset(r *Release, name string) string {
	base := orDefault(g.Downloads, "https://github.com")
	return fmt.Sprintf("%s/%s/releases/download/v%s/%s", base, g.Repository, r.Version, name)
}

// download saves the release's installer into dir and returns its path. A file that does
// not match the release's checksum is removed.
func (g GitHub) download(ctx context.Context, r *Release, dir string) (_ string, err error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	sums, err := fetch(ctx, g.asset(r, checksumsName))
	if err != nil {
		return "", fmt.Errorf("downloading the checksums: %w", err)
	}
	want, err := findChecksum(sums, r.installer())
	if err != nil {
		return "", err
	}

	body, err := get(ctx, g.asset(r, r.installer()))
	if err != nil {
		return "", fmt.Errorf("downloading the installer: %w", err)
	}
	defer func() { _ = body.Close() }()
	path := filepath.Join(dir, r.installer())
	file, err := os.Create(path)
	if err != nil {
		return "", fmt.Errorf("saving the installer: %w", err)
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, os.Remove(path))
		}
	}()
	hash := sha256.New()
	n, copyErr := io.Copy(io.MultiWriter(file, hash), io.LimitReader(body, maxInstaller+1))
	if err := errors.Join(copyErr, file.Close()); err != nil {
		return "", fmt.Errorf("saving the installer: %w", err)
	}
	if n > maxInstaller {
		return "", errors.New("the installer is too big to be real")
	}
	if got := hash.Sum(nil); !bytes.Equal(got, want) {
		return "", fmt.Errorf("%w: got %x, want %x", ErrChecksum, got, want)
	}
	return path, nil
}

// findChecksum reads the "<sha256> *<name>" lines that sha256sum writes.
func findChecksum(sums []byte, name string) ([]byte, error) {
	lines := bufio.NewScanner(bytes.NewReader(sums))
	for lines.Scan() {
		fields := strings.Fields(lines.Text())
		if len(fields) != 2 || strings.TrimPrefix(fields[1], "*") != name {
			continue
		}
		sum, err := hex.DecodeString(fields[0])
		if err != nil || len(sum) != sha256.Size {
			return nil, fmt.Errorf("the checksum of %s is damaged", name)
		}
		return sum, nil
	}
	return nil, fmt.Errorf("no checksum for %s", name)
}

var errNotFound = errors.New("not found")

func fetch(ctx context.Context, url string) ([]byte, error) {
	body, err := get(ctx, url)
	if err != nil {
		return nil, err
	}
	defer func() { _ = body.Close() }()
	data, err := io.ReadAll(io.LimitReader(body, maxSmallFile+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxSmallFile {
		return nil, errors.New("the answer is too long")
	}
	return data, nil
}

func get(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "moneta-update") // GitHub refuses requests without one
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		_ = res.Body.Close()
		if res.StatusCode == http.StatusNotFound {
			return nil, errNotFound
		}
		return nil, fmt.Errorf("the server answered %s", res.Status)
	}
	return res.Body, nil
}
