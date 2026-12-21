#!/usr/bin/env bash
# The Android app on an emulator (.github/workflows/android.yml): does it open, survive a trip home, carry on after
# Android takes its process back, and stay up when the web page's own process dies? A picture and the log of each step
# go into smoke/. Fails when the app is not running at the end of any of them.
set -u
APK="$1"
APP=com.calynx.blockyleague
mkdir -p smoke
fail=0
shot() { adb exec-out screencap -p > "smoke/$1.png"; }
up() {
  if [ -z "$(adb shell pidof $APP | tr -d '\r')" ]; then
    echo "FAILED: the app is not running after: $1"
    fail=1
  else
    echo "ok: $1"
  fi
}
open() { adb shell am start -W -n $APP/.MainActivity | grep -E "Status|TotalTime|LaunchState"; }

adb install -r "$APK"
adb logcat -c
open
sleep 35
shot 1-title; up "opening"
size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1)
w=${size%x*}; h=${size#*x}
# (Landscape: the long side is across. The title starts on a tap in the middle.)
adb shell input tap $((h / 2)) $((w / 2)); sleep 8
shot 2-hub; up "tap to play"

adb shell input keyevent KEYCODE_HOME; sleep 6
open; sleep 6
shot 3-back; up "home and back"

adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell am kill $APP; sleep 2
open; sleep 25
shot 4-killed-and-reopened; up "killed in the background and reopened"

# The web page's process alone (what Android reclaims first): the app must bring the game back, not close.
adb root > /dev/null 2>&1; sleep 3
page=$(adb shell ps -A | grep -E 'webview.*sandboxed|sandboxed_process' | awk '{print $2}' | head -1)
if [ -n "$page" ]; then
  adb shell kill -9 "$page"; sleep 25
  shot 5-page-killed; up "the page's process killed"
fi

adb logcat -d > smoke/logcat.txt
grep -E "FATAL EXCEPTION|ANR in $APP|chromium.*(Uncaught|SyntaxError)" smoke/logcat.txt | head -20
grep -c "Capacitor" smoke/logcat.txt
if grep -q "FATAL EXCEPTION" smoke/logcat.txt && grep -A2 "FATAL EXCEPTION" smoke/logcat.txt | grep -q "$APP"; then
  echo "FAILED: a crash is in the log"
  fail=1
fi
exit $fail
