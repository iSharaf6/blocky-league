#!/usr/bin/env bash
# The Android app on an emulator (.github/workflows/android.yml): does it open, survive a trip home, and carry on in the
# very match it was in after Android takes the whole app back, or only the page's own process? The page is asked each
# time (scripts/webview.mjs), and a picture and the log go into smoke/. Fails when any of it is not so.
set -u
APK="$1"
APP=com.calynx.blockyleague
cd "$(dirname "$0")/.."
mkdir -p smoke
fail=0
shot() { adb exec-out screencap -p > "smoke/$1.png"; }
bad() { echo "FAILED: $1"; fail=1; }
page() { node scripts/webview.mjs "$1"; }
until_page() { node scripts/webview.mjs --until "$1" "$2"; }
open() { adb shell am start -W -n $APP/.MainActivity | grep -E "TotalTime|LaunchState"; }
need() { if until_page "$2" "$3" > /dev/null; then echo "ok: $1"; else bad "$1 ($(page 'document.querySelector("#ui")?.innerText.slice(0, 160)'))"; fi; }
alive() { [ -n "$(adb shell pidof $APP | tr -d '\r')" ] || bad "the app is not running after: $1"; }
HUB='!!document.querySelector(".hub-hero")'
PAUSED='!!document.querySelector("#ui .screen.pause")'
CLOCK='JSON.parse(localStorage.getItem("blockyleague.match.v1") ?? "null")?.savedAt ?? ""'

# (Android's own one-time "Viewing full screen" card would take the first tap.)
adb shell settings put secure immersive_mode_confirmations confirmed
adb root > /dev/null 2>&1; sleep 4; adb wait-for-device
adb install -r "$APK"
adb logcat -c
open
need "the title" '!!document.querySelector("[data-a=start]")' 60
sleep 2; shot 1-title
page 'document.querySelector("[data-a=start]").click()' > /dev/null
need "the hub" "$HUB" 20
sleep 2; shot 2-hub
echo "screen: $(page '[innerWidth, innerHeight, devicePixelRatio, navigator.userAgent.match(/Chrome.[0-9]+/)?.[0], getComputedStyle(document.documentElement).getPropertyValue("--safe-area-inset-left")].join(" ")')"

page 'document.querySelector("[data-a=playnow], [data-a=quick]").click()' > /dev/null; sleep 4
page '[...document.querySelectorAll("#ui .btn-go")].pop()?.click()' > /dev/null
need "a match under way" "$CLOCK" 60
# (Three, a while apart: one half-drawn frame is the emulator's software GPU, the same one again would be ours.)
sleep 8; shot 3-match-a; sleep 5; shot 3-match-b; sleep 5; shot 3-match-c

adb shell input keyevent KEYCODE_HOME; sleep 5
open; need "home and back: paused" "$PAUSED" 20
sleep 1; shot 4-home-and-back; alive "home and back"

# The whole app, three seconds after it was left (kill -9, as Android's low memory killer does): long before the web
# view would have written anything itself.
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell kill -9 "$(adb shell pidof $APP | tr -d '\r')"; sleep 2
[ -z "$(adb shell pidof $APP | tr -d '\r')" ] || bad "the test could not kill the app"
open; need "killed while away: straight back in the match, paused" "$PAUSED" 60
sleep 2; shot 5-killed; alive "killed while away"

# The page's process alone, what Android reclaims first: the app must bring the game back, not close.
p=$(adb shell ps -A | grep -E 'webview.*sandboxed' | awk '{print $2}' | head -1)
if [ -n "$p" ]; then
  adb shell kill -9 "$p"; sleep 3
  need "the page's process killed: back in the match, paused" "$PAUSED" 60
  sleep 2; shot 6-page-killed; alive "the page's process killed"
else bad "no page process to kill"; fi

adb logcat -d > smoke/logcat.txt
grep -E "Capacitor/Console: .*(Uncaught|Error)" smoke/logcat.txt | cut -c1-220 | sort | uniq -c | sort -rn | head -8
if grep -A2 "FATAL EXCEPTION" smoke/logcat.txt | grep -q "$APP"; then grep -A12 "FATAL EXCEPTION" smoke/logcat.txt | head -30; bad "a crash is in the log"; fi
grep -q "ANR in $APP" smoke/logcat.txt && bad "the app stopped answering (ANR)"
exit $fail
