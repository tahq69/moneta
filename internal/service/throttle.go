package service

import (
	"sync"
	"time"
)

const (
	maxFailures = 5               // wrong passwords in a row before the wait
	lockFor     = 1 * time.Minute // how long the wait is
)

// throttle makes repeated wrong passwords wait (spec §9.3). It is kept per username, also
// for names that do not exist, so the answer never tells which names are real. It lives in
// memory: a restart of the app clears it, which is fine for a wait of a minute.
type throttle struct {
	now func() time.Time

	mu    sync.Mutex
	tries map[string]*tries
}

type tries struct {
	failures int
	until    time.Time // the wait ends; zero while there is none
}

func newThrottle() *throttle {
	return &throttle{now: time.Now, tries: map[string]*tries{}}
}

// blocked reports whether name has to wait.
func (t *throttle) blocked(name string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.forget()
	e := t.tries[name]
	return e != nil && t.now().Before(e.until)
}

// failed counts a wrong password; the maxFailures-th one starts the wait.
func (t *throttle) failed(name string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.forget()
	e := t.tries[name]
	if e == nil {
		e = &tries{}
		t.tries[name] = e
	}
	e.failures++
	if e.failures >= maxFailures {
		e.failures = 0
		e.until = t.now().Add(lockFor)
	}
}

// succeeded forgets the failures of name.
func (t *throttle) succeeded(name string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.tries, name)
}

// forget drops the names whose wait is over and that have no failures left, so guessing
// many names cannot fill the memory for long. The caller holds the lock.
func (t *throttle) forget() {
	now := t.now()
	for name, e := range t.tries {
		if e.failures == 0 && !now.Before(e.until) {
			delete(t.tries, name)
		}
	}
}
