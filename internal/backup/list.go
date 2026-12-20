package backup

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"regexp"
	"slices"
	"time"
)

const (
	ReasonAuto       Reason = "auto"
	ReasonManual     Reason = "manual"
	ReasonPreRestore Reason = "pre-restore"
)

// Info is one backup file in a folder.
type Info struct {
	// Name is the file name: moneta-20261130-061200-auto.db
	Name string
	// At is when it was made (UTC), from the name.
	At     time.Time
	Reason Reason
	Bytes  int64
}

var namePattern = regexp.MustCompile(`^moneta-(\d{8}-\d{6})-(auto|manual|pre-update|pre-restore)(?:-\d+)?\.db$`)

// ParseName reads when and why a backup was made from its file name.
func ParseName(name string) (Info, bool) {
	m := namePattern.FindStringSubmatch(name)
	if m == nil {
		return Info{}, false
	}
	at, err := time.Parse("20060102-150405", m[1])
	if err != nil {
		return Info{}, false
	}
	return Info{Name: name, At: at, Reason: Reason(m[2])}, true
}

// List returns the backups in dir, newest first. Other files are not backups and are left out.
// A folder that is not there gives an error that satisfies errors.Is(err, fs.ErrNotExist).
func List(dir string) ([]Info, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("reading the backup folder: %w", err)
	}
	var out []Info
	for _, e := range entries {
		info, ok := ParseName(e.Name())
		if !ok || !e.Type().IsRegular() {
			continue
		}
		st, err := e.Info()
		if errors.Is(err, fs.ErrNotExist) {
			continue // deleted while we looked
		}
		if err != nil {
			return nil, fmt.Errorf("looking at a backup: %w", err)
		}
		info.Bytes = st.Size()
		out = append(out, info)
	}
	slices.SortFunc(out, func(a, b Info) int { return b.At.Compare(a.At) })
	return out, nil
}

// Rotation (spec §9.4): of the automatic backups one for each of the last 14 days and one for each of the 8 weeks
// before; the ones made before an update or a restore for 90 days; manual ones until people delete them.
const (
	dailyDays   = 14
	weeklyDays  = 8 * 7
	keepAroundD = 90
)

// Expired returns the backups of all that rotation removes at now.
func Expired(all []Info, now time.Time) []Info {
	today := day(now)
	sorted := slices.SortedFunc(slices.Values(all), func(a, b Info) int { return b.At.Compare(a.At) }) // newest first
	taken := map[string]bool{}                                                                         // the days and weeks that have their backup
	var out []Info
	for _, b := range sorted {
		age := int(today.Sub(day(b.At)).Hours() / 24)
		switch b.Reason {
		case ReasonManual:
		case ReasonPreUpdate, ReasonPreRestore:
			if age > keepAroundD {
				out = append(out, b)
			}
		default:
			var key string
			switch {
			case age < dailyDays:
				key = day(b.At).Format(time.DateOnly)
			case age < dailyDays+weeklyDays:
				year, week := b.At.UTC().ISOWeek()
				key = fmt.Sprintf("%d-W%02d", year, week)
			default:
				out = append(out, b)
				continue
			}
			if taken[key] {
				out = append(out, b)
			}
			taken[key] = true
		}
	}
	return out
}

func day(t time.Time) time.Time {
	y, m, d := t.UTC().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}
