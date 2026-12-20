package service

import (
	"testing"
	"time"
)

func TestThrottle(t *testing.T) {
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	th := newThrottle()
	th.now = func() time.Time { return now }

	for i := range maxFailures - 1 {
		th.failed("anna")
		if th.blocked("anna") {
			t.Fatalf("blocked after %d failures", i+1)
		}
	}
	th.failed("anna")
	if !th.blocked("anna") {
		t.Fatal("not blocked after the last allowed failure")
	}
	if th.blocked("jānis") {
		t.Error("another name has to wait too")
	}

	now = now.Add(lockFor - time.Second)
	if !th.blocked("anna") {
		t.Error("the wait ended early")
	}
	now = now.Add(time.Second)
	if th.blocked("anna") {
		t.Error("still blocked after the wait")
	}
	// The count starts again after a wait.
	for range maxFailures - 1 {
		th.failed("anna")
	}
	if th.blocked("anna") {
		t.Error("the failures before the wait still count")
	}
}

func TestThrottleSuccessForgets(t *testing.T) {
	th := newThrottle()
	for range maxFailures - 1 {
		th.failed("anna")
	}
	th.succeeded("anna")
	th.failed("anna")
	if th.blocked("anna") {
		t.Error("a good login does not clear the failures")
	}
}

func TestThrottleForgetsOldNames(t *testing.T) {
	now := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	th := newThrottle()
	th.now = func() time.Time { return now }
	for range maxFailures {
		th.failed("guess")
	}
	now = now.Add(lockFor)
	th.blocked("anyone")
	if len(th.tries) != 0 {
		t.Errorf("%d names kept after their wait", len(th.tries))
	}
}
