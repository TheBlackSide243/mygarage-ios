#!/usr/bin/env bash
# Screenshots for the README, taken in the iOS Simulator with the demo garage.
# Needs the Xcode project generated (xcodegen generate).
# Usage: scripts/screenshots.sh <out dir> [iphone|ipad]   (no second argument: both)
# SCREENS: the demo screens, separated by spaces; `vehicle:history` is a screen scrolled to a part.
# THEME: notte or giorno; empty for the app's own. DEMO_PHOTO: a photo for the first vehicle.
set -euo pipefail

OUT="${1:-screenshots}"
BUNDLE=com.local.mygarage
mkdir -p "$OUT"

xcodebuild -project MyGarage.xcodeproj -scheme MyGarage -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/sim CODE_SIGNING_ALLOWED=NO build > "$OUT/build.log" 2>&1 || {
    grep -E "error:" "$OUT/build.log" | sort -u | head -80
    exit 1
  }
tail -3 "$OUT/build.log"
APP="build/sim/Build/Products/Debug-iphonesimulator/MyGarage.app"
test -d "$APP"

# The newest iOS runtime's device whose name matches the first pattern that finds one.
pick() {
  xcrun simctl list devices available -j | python3 -c '
import json, re, sys
pats = sys.argv[1:]
data = json.load(sys.stdin)["devices"]
def ver(rt):
    m = re.search(r"iOS-(\d+)-(\d+)", rt)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
runtimes = sorted((rt for rt in data if "iOS" in rt), key=ver, reverse=True)
for p in pats:
    for rt in runtimes:
        for d in data[rt]:
            if re.search(p, d["name"]):
                print(d["udid"], d["name"], sep="|")
                sys.exit(0)
sys.exit(1)
' "$@"
}

shoot() {
  local kind="$1"; shift
  local found udid name data
  found="$(pick "$@")" || { echo "no simulator for $kind"; return 0; }
  udid="${found%%|*}"; name="${found#*|}"
  echo "== $kind: $name ($udid)"
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl ui "$udid" appearance dark || true
  xcrun simctl status_bar "$udid" override --time "9:41" --batteryState charged --batteryLevel 100 \
    --cellularMode active --cellularBars 4 --wifiBars 3 || true
  xcrun simctl install "$udid" "$APP"
  # The photo of the first vehicle of the demo, in the app's own Documents.
  if [ -n "${DEMO_PHOTO:-}" ] && [ -f "$DEMO_PHOTO" ]; then
    data="$(xcrun simctl get_app_container "$udid" "$BUNDLE" data 2>/dev/null || true)"
    if [ -n "$data" ]; then mkdir -p "$data/Documents" && cp "$DEMO_PHOTO" "$data/Documents/demo-photo.jpg"; fi
  fi
  local screens="${SCREENS:-welcome dial choice garage vehicle vehicle:plan vehicle:documents vehicle:history moto van agenda history spending settings task document editor empty}"
  local item s part file tries
  for item in $screens; do
    s="${item%%:*}"; part=""
    case "$item" in *:*) part="${item#*:}" ;; esac
    file="$kind-$s${part:+-$part}"
    xcrun simctl terminate "$udid" "$BUNDLE" 2>/dev/null || true
    tries=0
    until xcrun simctl launch "$udid" "$BUNDLE" -demo -screen "$s" ${part:+-part "$part"} ${THEME:+-theme "$THEME"} \
        ${DEMO_PHOTO:+-demo-photo "$DEMO_PHOTO"} -demo-credit "${DEMO_CREDIT:-}" -AppleLanguages "(it)" -AppleLocale it_IT >/dev/null; do
      tries=$((tries + 1)); [ $tries -ge 4 ] && { echo "   $file: the app did not open"; continue 2; }
      sleep 15
    done
    sleep 7
    xcrun simctl io "$udid" screenshot --type=png "$OUT/$file.png" >/dev/null
    echo "   $file.png"
  done
  xcrun simctl shutdown "$udid" || true
}

ONLY="${2:-}"
if [ -z "$ONLY" ] || [ "$ONLY" = iphone ]; then shoot iphone '^iPhone \d+ Pro$' '^iPhone \d+$' 'iPhone'; fi
if [ -z "$ONLY" ] || [ "$ONLY" = ipad ]; then shoot ipad 'iPad Pro 13' 'iPad Pro' 'iPad Air' 'iPad'; fi
# Crash reports of the app from the simulators, if any.
mkdir -p "$OUT/crashes"
find "$HOME/Library/Logs/DiagnosticReports" -iname 'MyGarage*' -newer "$APP" -exec cp {} "$OUT/crashes/" \; 2>/dev/null || true
ls -la "$OUT" "$OUT/crashes"
