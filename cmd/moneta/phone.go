package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"slices"
	"strconv"
	"sync"
)

// phone lets phones on the home network use the app (spec §9.3). It owns the extra sockets: the
// app always listens on 127.0.0.1, and while phone access is on also on each address of this
// computer on the home network. Never on all addresses, and never beyond the home network.
type phone struct {
	srv  *http.Server // set before the first call
	port int

	// changes tells the tray about a switch made in Settings; only the newest one is kept.
	changes chan bool

	mu   sync.Mutex
	on   bool
	open map[string]net.Listener // by address
}

func newPhone(port int) *phone {
	return &phone{port: port, changes: make(chan bool, 1), open: map[string]net.Listener{}}
}

// Set starts or stops listening on the home network. With no network there is nothing to listen
// on yet and that is not an error: the addresses are looked for again when somebody asks.
func (p *phone) Set(on bool) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.on = on
	select {
	case <-p.changes: // an older one nobody read yet
	default:
	}
	p.changes <- on
	return p.syncLocked()
}

// Addresses are the addresses of this computer where phones can reach the app now. The network
// may have changed since the last time, so the listeners are brought up to date first.
func (p *phone) Addresses() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.syncLocked(); err != nil {
		slog.Warn("listening on the home network failed", "err", err)
	}
	addrs := make([]string, 0, len(p.open))
	for addr := range p.open {
		addrs = append(addrs, addr)
	}
	slices.Sort(addrs)
	return addrs
}

func (p *phone) Port() int { return p.port }

func (p *phone) syncLocked() error {
	want := map[string]bool{}
	if p.on {
		for _, addr := range homeAddresses() {
			want[addr] = true
		}
	}
	for addr, ln := range p.open {
		if !want[addr] {
			_ = ln.Close()
			delete(p.open, addr)
		}
	}
	var failed error
	var lc net.ListenConfig
	for addr := range want {
		if _, ok := p.open[addr]; ok {
			continue
		}
		ln, err := lc.Listen(context.Background(), "tcp", net.JoinHostPort(addr, strconv.Itoa(p.port)))
		if err != nil {
			failed = errors.Join(failed, fmt.Errorf("listening on the home network: %w", err))
			continue
		}
		p.open[addr] = ln
		go p.serve(ln)
	}
	if len(p.open) == 0 && failed != nil {
		return failed // nothing works; if some address does, the others are tried again next time
	}
	return nil
}

func (p *phone) serve(ln net.Listener) {
	if err := p.srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) && !errors.Is(err, net.ErrClosed) {
		slog.Error("serving on the home network failed", "err", err)
	}
}

// homeAddresses lists the addresses of this computer that belong to a home network: private IPv4
// addresses (10.x, 172.16-31.x, 192.168.x) of interfaces that are up and no loopback or tunnel.
func homeAddresses() []string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	var out []string
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&(net.FlagLoopback|net.FlagPointToPoint) != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			if n, ok := addr.(*net.IPNet); ok {
				if ip := n.IP.To4(); ip != nil && ip.IsPrivate() {
					out = append(out, ip.String())
				}
			}
		}
	}
	return out
}
