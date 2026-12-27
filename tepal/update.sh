#!/usr/bin/env bash
# Installs and updates Tepal, an unofficial interface for the T3 Code desktop app.
# Not affiliated with T3 Tools, Inc.
#
#   bash update.sh                install, or update to the latest build
#   bash update.sh --schedule     check at login, every 6 hours and when T3 Code updates (macOS), without sudo
#   bash update.sh --unschedule   stop checking
#   bash update.sh --rollback     go back to the previous build and skip the current one
#   bash update.sh --uninstall    remove Tepal and the schedule
#
# It writes to one folder, ~/.local/share/tepal, plus one schedule file if you ask for it.
#
#   TEPAL_DIR          install somewhere else (absolute path)
#   TEPAL_APP_VERSION  your T3 Code version, where it can't be detected (Linux)
set -euo pipefail
umask 022

BASE=${TEPAL_RELEASES_URL:-https://github.com/PunGrumpy/tepal/releases}
DIR=${TEPAL_DIR:-$HOME/.local/share/tepal}
LABEL=io.github.pungrumpy.tepal.update
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
APP_PLISTS=("/Applications/T3 Code (Nightly).app/Contents/Info.plist" "$HOME/Applications/T3 Code (Nightly).app/Contents/Info.plist")
UNITS=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user

say() { printf 'tepal: %s\n' "$*"; }
die() { say "$*" >&2; exit 1; }
field() { sed -n "s/^$2=//p" "$1" | head -n 1; }

fetch() { # url output
  local proto='=https'
  case $1 in http://127.0.0.1:*) proto='=http' ;; esac
  curl -fsSL --proto "$proto" --proto-redir "$proto" --connect-timeout 20 --max-time 900 -o "$2" "$1"
}

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -c1-64; }

app_version() {
  if [ -n "${TEPAL_APP_VERSION:-}" ]; then echo "$TEPAL_APP_VERSION"; return; fi
  local plist
  for plist in "${APP_PLISTS[@]}"; do
    if [ -f "$plist" ]; then
      /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist"
      return
    fi
  done
}

# 0.1.19-nightly.20261227.6859 -> one number per field, so versions compare as text.
sortable() { echo "$1" | awk -F'[.-]' 'NF == 6 && $4 == "nightly" { printf "%05d%05d%05d%08d%08d", $1, $2, $3, $5, $6 }'; }

check_app() { # version the build was made for
  local have want
  have=$(app_version)
  want=$(sortable "$1")
  [ -n "$want" ] || die "the release names an unknown T3 Code version: $1"
  if [ -z "$(sortable "$have")" ]; then
    # The app is missing for a moment while it updates itself, and the schedule runs again once it is back.
    if [ "$(uname -s)" = Darwin ] && [ -f "$DIR/current.txt" ]; then die "couldn't find T3 Code Nightly. Nothing was changed."; fi
    say "couldn't detect T3 Code Nightly. This build is for $1 or newer."
  elif [[ $(sortable "$have") < $want ]]; then
    die "this build needs T3 Code $1 or newer, and you have $have. Update T3 Code first. Nothing was changed."
  fi
}

owned() { [ -f "$DIR/.tepal" ] && [ ! -L "$DIR" ]; }

claim() {
  if [ -e "$DIR" ] || [ -L "$DIR" ]; then
    owned || die "$DIR already exists and Tepal didn't create it. Set TEPAL_DIR to another folder."
  fi
  mkdir -p "$DIR"
  echo "Managed by Tepal's update.sh, which may delete files here." >"$DIR/.tepal"
}

lock() {
  if ! mkdir "$DIR/lock" 2>/dev/null; then
    [ -n "$(find "$DIR/lock" -maxdepth 0 -mmin +60)" ] || die "another update is running"
  fi
  LOCKED=1
}

# Unpacks a build into next/ and refuses anything but plain files and folders.
unpack() { # tarball
  if tar -tzf "$1" | grep -qE '^/|(^|/)\.\.(/|$)'; then die "the build has an unsafe path"; fi
  rm -rf "${DIR:?}/next"
  mkdir "$DIR/next"
  tar -xzf "$1" -C "$DIR/next"
  [ -f "$DIR/next/app/index.html" ] || die "the build has no index.html"
  [ -z "$(find "$DIR/next" ! -type f ! -type d | head -n 1)" ] || die "the build has something other than files"
}

# A running window still loads the old build's files, so new files go in beside them, index.html goes last,
# and only files that neither this build nor the one before it uses are removed.
apply() { # old file list
  (cd "$DIR/next/app" && find . -type f | sort) >"$DIR/next/files"
  mkdir -p "$DIR/app"
  (cd "$DIR/next/app" && find . -type d) | while IFS= read -r d; do mkdir -p "$DIR/app/$d"; done
  grep -vxF ./index.html "$DIR/next/files" | while IFS= read -r f; do mv -f "$DIR/next/app/$f" "$DIR/app/$f"; done
  mv -f "$DIR/next/app/index.html" "$DIR/app/index.html"
  (cd "$DIR/app" && find . -type f | sort) | cat "$DIR/next/files" "$1" - | sort | uniq -u |
    while IFS= read -r f; do rm -f "${DIR:?}/app/${f:?}"; done
  find "$DIR/app" -mindepth 1 -type d -empty -delete
  mv -f "$DIR/next/files" "$DIR/files"
  if [ -f "$DIR/next/update.sh" ]; then mv -f "$DIR/next/update.sh" "$DIR/update.sh"; fi
  rm -rf "${DIR:?}/next"
}

update() {
  local release build first=0 old=/dev/null
  fetch "$BASE/latest/download/release.txt" "$TMP/release.txt" || die "couldn't reach $BASE"
  release=$(field "$TMP/release.txt" release)
  [[ $release =~ ^[A-Za-z0-9.-]+$ ]] || die "the release has a bad name"
  if owned && cmp -s "$TMP/release.txt" "$DIR/current.txt"; then say "already on $release"; return; fi
  if owned && [ "$(cat "$DIR/skip" 2>/dev/null)" = "$release" ]; then
    say "skipping $release, which you rolled back. The next build installs as usual."
    return
  fi
  check_app "$(field "$TMP/release.txt" app)"
  claim
  lock
  build=$DIR/download.tar.gz
  fetch "$BASE/download/$release/tepal.tar.gz" "$build" || die "the download failed. Nothing was changed."
  if [ "$(sha256 "$build")" != "$(field "$TMP/release.txt" sha256)" ]; then
    rm -f "${build:?}"
    die "the download doesn't match its checksum. Nothing was changed."
  fi
  unpack "$build"
  if [ -f "$DIR/files" ]; then old=$DIR/files; else first=1; fi
  apply "$old"
  if [ -f "$DIR/current.txt" ]; then
    mv -f "$DIR/current.txt" "$DIR/previous.txt"
    mv -f "$DIR/current.tar.gz" "$DIR/previous.tar.gz"
  fi
  mv -f "$build" "$DIR/current.tar.gz"
  cp "$TMP/release.txt" "$DIR/current.txt"
  rm -f "${DIR:?}/skip"
  say "installed $release"
  if [ $first = 1 ]; then
    say "in T3 Code, choose View > Use Custom Frontend…, paste $DIR/app and choose Trust and Use."
  fi
}

rollback() {
  if ! owned || [ ! -f "$DIR/previous.tar.gz" ]; then die "there is no previous build to go back to"; fi
  lock
  unpack "$DIR/previous.tar.gz"
  # Only the interface goes back; the updater stays at its newest.
  rm -f "${DIR:?}/next/update.sh"
  apply "$DIR/files"
  field "$DIR/current.txt" release >"$DIR/skip"
  mv -f "$DIR/previous.txt" "$DIR/current.txt"
  mv -f "$DIR/previous.tar.gz" "$DIR/current.tar.gz"
  say "back on $(field "$DIR/current.txt" release)"
}

schedule() {
  if ! owned || [ ! -f "$DIR/update.sh" ]; then die "install Tepal first, by running this script without options"; fi
  unschedule >/dev/null
  case $(uname -s) in
    Darwin)
      mkdir -p "$(dirname "$PLIST")"
      cat >"$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/update.sh</string></array>
<key>EnvironmentVariables</key><dict><key>TEPAL_DIR</key><string>$DIR</string></dict>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>21600</integer>
<key>WatchPaths</key><array><string>${APP_PLISTS[0]}</string><string>${APP_PLISTS[1]}</string></array>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key><string>$DIR/update.log</string>
<key>StandardErrorPath</key><string>$DIR/update.log</string>
</dict></plist>
XML
      launchctl bootstrap "gui/$(id -u)" "$PLIST"
      ;;
    Linux)
      mkdir -p "$UNITS"
      cat >"$UNITS/$LABEL.service" <<UNIT
[Unit]
Description=Update Tepal
[Service]
Type=oneshot
Environment="TEPAL_DIR=$DIR" "TEPAL_APP_VERSION=${TEPAL_APP_VERSION:-}"
ExecStart=/bin/bash "$DIR/update.sh"
UNIT
      cat >"$UNITS/$LABEL.timer" <<UNIT
[Unit]
Description=Check for a new Tepal build
[Timer]
OnStartupSec=2min
OnUnitActiveSec=6h
[Install]
WantedBy=timers.target
UNIT
      systemctl --user daemon-reload
      systemctl --user enable --now "$LABEL.timer" >/dev/null 2>&1
      ;;
    *) die "there is no schedule for $(uname -s). Run this script again to update." ;;
  esac
  say "checking at login, every 6 hours and, on macOS, when T3 Code updates"
}

unschedule() {
  case $(uname -s) in
    Darwin)
      launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
      rm -f "${PLIST:?}"
      ;;
    Linux)
      if [ -f "$UNITS/$LABEL.timer" ]; then
        systemctl --user disable --now "$LABEL.timer" >/dev/null 2>&1 || true
        rm -f "${UNITS:?}/${LABEL:?}.timer" "${UNITS:?}/${LABEL:?}.service"
        systemctl --user daemon-reload
      fi
      ;;
  esac
  say "no longer checking for updates"
}

uninstall() {
  [ -e "$DIR" ] || { say "nothing is installed in $DIR"; return; }
  owned || die "Tepal didn't create $DIR, so it stays"
  # The schedule may belong to another TEPAL_DIR.
  if grep -qsF "$DIR/update.sh" "$PLIST" "$UNITS/$LABEL.service"; then unschedule; fi
  rm -rf -- "${DIR:?}"
  say "removed $DIR. In T3 Code, choose View > Restore Bundled Frontend."
}

case $DIR in *[\"\\\&\<\>%$'\n']* | */ | */../* | */..) die "TEPAL_DIR has characters this script can't use" ;; /*/*) ;; *) die "TEPAL_DIR must be the absolute path of a folder for Tepal alone" ;; esac
TMP=$(mktemp -d)
LOCKED=0
cleanup() {
  rm -rf "${TMP:?}"
  if [ $LOCKED = 1 ]; then rmdir "$DIR/lock" 2>/dev/null || true; fi
}
trap cleanup EXIT

case ${1:-} in
  "") update ;;
  --schedule) schedule ;;
  --unschedule) unschedule ;;
  --rollback) rollback ;;
  --uninstall) uninstall ;;
  -h | --help) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "unknown option $1. Try --help." ;;
esac
