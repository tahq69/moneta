package desktop

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"os/exec"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"

	"golang.org/x/sys/windows"
)

// PickFolder shows the folder window of Windows and returns what was chosen, "" when
// people closed it.
func (Host) PickFolder(ctx context.Context) (string, error) {
	out, err := powershell(ctx, 2*time.Minute, `
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0 }
$owner.Show()
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.ShowNewFolderButton = $true
if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { $dialog.SelectedPath }
$owner.Dispose()`, true)
	if err != nil {
		return "", fmt.Errorf("showing the folder window: %w", err)
	}
	return strings.TrimSpace(string(out)), nil
}

// NetworkProblem says why phones would not get through to addrs: "public" when Windows takes
// every one of their networks for a public one, "blocked" when somebody said no to the
// firewall question. "" when nothing is known to be in the way.
func (h Host) NetworkProblem(ctx context.Context, addrs []string) string {
	var quoted []string
	for _, addr := range addrs {
		if ip := net.ParseIP(addr); ip != nil {
			quoted = append(quoted, "'"+ip.String()+"'") // the written form of an address has no quotes in it
		}
	}
	if len(quoted) == 0 {
		return ""
	}
	out, err := powershell(ctx, 15*time.Second, fmt.Sprintf(`
$ErrorActionPreference = 'Stop'
$private = $false
foreach ($ip in @(%s)) {
  $index = (Get-NetIPAddress -IPAddress $ip).InterfaceIndex
  if ((Get-NetConnectionProfile -InterfaceIndex $index).NetworkCategory -ne 'Public') { $private = $true }
}
$blocked = $false
$rules = Get-NetFirewallApplicationFilter -Program '%s' -ErrorAction SilentlyContinue | Get-NetFirewallRule
foreach ($rule in $rules) {
  if ($rule.Enabled -eq 'True' -and $rule.Direction -eq 'Inbound' -and $rule.Action -eq 'Block') { $blocked = $true }
}
@{ public = -not $private; blocked = $blocked } | ConvertTo-Json -Compress`,
		strings.Join(quoted, ","), strings.ReplaceAll(h.Exe, "'", "''")), false)
	if err != nil {
		return "" // not knowing is not a problem to show
	}
	var found struct{ Public, Blocked bool }
	if json.Unmarshal(bytes.TrimSpace(out), &found) != nil {
		return ""
	}
	switch {
	case found.Blocked:
		return "blocked"
	case found.Public:
		return "public"
	}
	return ""
}

// powershell runs a script without a window and returns what it printed.
func powershell(ctx context.Context, timeout time.Duration, script string, sta bool) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	script = "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n" + script
	units := utf16.Encode([]rune(script))
	raw := make([]byte, 0, len(units)*2)
	for _, u := range units {
		raw = append(raw, byte(u), byte(u>>8))
	}
	args := []string{"-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"}
	if sta {
		args = append(args, "-STA")
	}
	args = append(args, "-EncodedCommand", base64.StdEncoding.EncodeToString(raw))
	cmd := exec.CommandContext(ctx, "powershell.exe", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("%w: %s", err, strings.TrimSpace(stderr.String()))
	}
	return out, nil
}
