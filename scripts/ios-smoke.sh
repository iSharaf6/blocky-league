#!/usr/bin/env bash
# The iPhone app in the simulator (.github/workflows/ios.yml): does it open, survive a trip away, and come straight back
# after iOS takes the game's page (its WebContent process) while it is in the background? A picture of each step and the
# app's log go into smoke/. Fails when the app is not running, or the page never comes back.
set -u
# A simulator command that never comes back (one held a run for 40 minutes) is given up on, and said so.
within() {
  local s=$1; shift
  perl -e 'alarm shift; exec @ARGV or exit 127' "$s" "$@"
  local r=$?
  [ $r -eq 142 ] && echo "GAVE UP after ${s}s: $*" >&2
  return $r
}
APP_PATH="$1"
APP=com.calynx.blockyleague
mkdir -p smoke
fail=0
pick=$(within 90 xcrun simctl list devices available -j | python3 -c '
import json, sys
best = None
for rt, ds in json.load(sys.stdin)["devices"].items():
    if "iOS" not in rt: continue
    v = tuple(int(x) for x in rt.split("iOS-")[1].split("-"))
    for d in ds:
        if d["name"].startswith("iPhone") and (best is None or v > best[0]): best = (v, d["udid"], d["name"])
print(best[1], best[2], ".".join(map(str, best[0])))')
SIM=${pick%% *}
echo "simulator: $pick"
within 90 xcrun simctl boot "$SIM"; within 600 xcrun simctl bootstatus "$SIM" -b > /dev/null
xcrun simctl spawn "$SIM" log stream --level default --style compact --predicate 'process == "App" OR (process CONTAINS "WebContent" AND eventMessage CONTAINS "blocky")' > smoke/app.log 2>&1 &
LOG=$!
# (The Mac's own process list, not simctl: a simulated app is a process like any other here, and on a runner short of
# breath `simctl spawn launchctl` hung for good while the game itself was back and playing. 21 December 2026.)
running() { ps -axo pid,command | grep "CoreSimulator.*/App\.app/App" | grep -v grep | awk '{print $1}' | head -1; }
page() { ps -axo pid,command | grep "WebKit.WebContent" | grep CoreSimulator | grep -v grep | awk '{print $1}'; }
shot() { within 90 xcrun simctl io "$SIM" screenshot "smoke/$1.png" > /dev/null 2>&1; }
up() {
  if [ -z "$(running)" ]; then echo "FAILED: the app is not running after: $1"; fail=1; else echo "ok: $1 (app $(running), page $(page | tr '\n' ' '))"; fi
}
away() { within 90 xcrun simctl launch "$SIM" com.apple.Preferences > /dev/null; sleep "$1"; }

within 90 xcrun simctl install "$SIM" "$APP_PATH"
# (The first launch after a cold start waits for the simulator to finish its own housekeeping: up to four minutes.)
within 240 xcrun simctl launch "$SIM" $APP; sleep 30
shot 1-title; up "opening"
first=$(page)
first_app=$(running)

away 6
within 90 xcrun simctl launch "$SIM" $APP > /dev/null; sleep 6
shot 2-back; up "away and back"
[ "$(running)" = "$first_app" ] || { echo "FAILED: a different app process after a trip away"; fail=1; }

# What iOS does when memory is short: the page's process goes while the app itself stays.
away 4
for p in $(page); do kill -9 "$p"; done
sleep 3
within 90 xcrun simctl launch "$SIM" $APP > /dev/null; sleep 24
shot 3-page-killed; up "the page killed in the background"
if [ -z "$(page)" ]; then echo "FAILED: the page never came back"; fail=1; fi
[ "$(page)" != "$first" ] && echo "ok: a new page process"

# And the whole app closed and opened again.
within 90 xcrun simctl terminate "$SIM" $APP; sleep 2
within 90 xcrun simctl launch "$SIM" $APP > /dev/null; sleep 16
shot 4-reopened; up "closed and opened again"

kill $LOG 2> /dev/null
grep -iE "terminated|did not come back|\[error\]|uncaught|exception" smoke/app.log | cut -c1-240 | sort | uniq -c | sort -rn | head -20
ls ~/Library/Logs/DiagnosticReports 2> /dev/null | grep -i "^App" && { echo "FAILED: a crash report"; cp ~/Library/Logs/DiagnosticReports/App* smoke/; fail=1; }
exit $fail
