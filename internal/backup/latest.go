package backup

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"slices"
)

// LatestGood returns the newest backup in the folders that passes the check, and false when
// there is none. A folder that cannot be read (a drive that is not there) is passed over.
func LatestGood(ctx context.Context, dirs ...string) (file string, info Info, ok bool, err error) {
	type found struct {
		file string
		info Info
	}
	var all []found
	for _, dir := range dirs {
		if dir == "" {
			continue
		}
		list, err := List(dir)
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			var pathError *fs.PathError
			if !errors.As(err, &pathError) {
				return "", Info{}, false, err
			}
		}
		for _, info := range list {
			all = append(all, found{filepath.Join(dir, info.Name), info})
		}
	}
	slices.SortStableFunc(all, func(a, b found) int { return b.info.At.Compare(a.info.At) })
	for _, b := range all {
		if Validate(ctx, b.file) == nil {
			return b.file, b.info, true, nil
		}
		if ctx.Err() != nil {
			return "", Info{}, false, ctx.Err()
		}
	}
	return "", Info{}, false, nil
}
