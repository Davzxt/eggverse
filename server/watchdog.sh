#!/usr/bin/env bash
# Eggverse watchdog: keeps the game server and the HTTPS tunnel alive.
# install.sh runs it every minute (cron) and once at boot. Safe to run by hand any time:
#   bash server/watchdog.sh          check once and fix what is down
#   bash server/watchdog.sh --loop   keep checking every 30 s (used when there is no cron)
#   bash server/watchdog.sh --status show what is running
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_DIR="${EGG_HOME:-$HOME/.eggverse}"
export PATH="$HOME_DIR/node/bin:$HOME_DIR/bin:$PATH"
DATA="$HERE/data"; mkdir -p "$DATA"
LOG="$DATA/watchdog.log"
set -a; [ -f "$HERE/.env" ] && . "$HERE/.env"; set +a
PORT="${PORT:-8787}"
URL_FILE="$DATA/public-url.txt"

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"; }
trim_log() { [ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 2000 ] && tail -n 1000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"; }
local_ok() { curl -fsS -m 5 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; }
public_ok() { [ -n "$1" ] && curl -fsS -m 12 "$1/health" >/dev/null 2>&1; }
current_url() { cat "$URL_FILE" 2>/dev/null; }

start_server() {
  pkill -f eggverse-run 2>/dev/null; pkill -f "src/server.js" 2>/dev/null; sleep 1
  nohup "$HOME_DIR/bin/eggverse-run" >/dev/null 2>&1 &
  for i in $(seq 1 15); do local_ok && return 0; sleep 1; done; return 1
}

start_tunnel() {
  pkill -f "cloudflared tunnel" 2>/dev/null; sleep 1
  nohup cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" > "$DATA/tunnel.log" 2>&1 &
  local url=""
  for i in $(seq 1 40); do url="$(grep -ao 'https://[a-z0-9-]*\.trycloudflare\.com' "$DATA/tunnel.log" | head -1)"; [ -n "$url" ] && break; sleep 1; done
  [ -z "$url" ] && { log "tunnel did not give an address (see tunnel.log)"; return 1; }
  # a brand-new quick tunnel can take a few seconds before it answers
  for i in $(seq 1 20); do public_ok "$url" && break; sleep 2; done
  local old; old="$(current_url)"
  echo "$url" > "$URL_FILE"
  log "tunnel up: $url"
  if [ "$url" != "$old" ]; then
    if out="$(cd "$HERE" && node src/publish-url.js "$url" 2>&1)"; then log "$out"; else log "$out"; fi
  fi
}

check() {
  # 1) the game server
  if ! pgrep -f eggverse-run >/dev/null 2>&1; then
    log "server runner not running: starting it"; start_server || log "server did not answer after start (see server.log)"
  elif ! local_ok; then
    sleep 5
    if ! local_ok; then log "server not answering on port $PORT: restarting"; start_server || log "server did not answer after restart (see server.log)"; fi
  fi
  # 2) the HTTPS tunnel (only when this server uses one)
  [ "${TUNNEL:-}" = "quick" ] || return 0
  command -v cloudflared >/dev/null 2>&1 || { log "cloudflared missing: run install.sh again"; return 0; }
  local url; url="$(current_url)"
  if [ -z "$url" ]; then url="$(grep -ao 'https://[a-z0-9-]*\.trycloudflare\.com' "$DATA/tunnel.log" 2>/dev/null | head -1)"; [ -n "$url" ] && echo "$url" > "$URL_FILE"; fi
  if ! pgrep -f "cloudflared tunnel" >/dev/null 2>&1; then
    log "tunnel not running: starting it"; start_tunnel
  elif ! public_ok "$url"; then
    sleep 10
    if ! public_ok "$url"; then log "tunnel address $url not answering: new tunnel"; start_tunnel; fi
  fi
}

locked() { if command -v flock >/dev/null 2>&1; then ( flock -n 9 || exit 0; check; trim_log ) 9>"$DATA/watchdog.lock"; else check; trim_log; fi; }

case "${1:-}" in
  --status)
    echo "server runner: $(pgrep -f eggverse-run >/dev/null && echo running || echo STOPPED)"
    echo "server on port $PORT: $(local_ok && echo answering || echo NOT answering)"
    if [ "${TUNNEL:-}" = "quick" ]; then
      echo "tunnel: $(pgrep -f 'cloudflared tunnel' >/dev/null && echo running || echo STOPPED)"
      echo "public address: $(current_url) ($(public_ok "$(current_url)" && echo answering || echo NOT answering))"
    fi
    echo "GitHub auto-publish: $([ -n "${GITHUB_TOKEN:-}" ] && echo on || echo off)"
    echo "last watchdog lines:"; tail -n 5 "$LOG" 2>/dev/null ;;
  --loop)
    while true; do locked; sleep 30; done ;;
  *)
    locked ;;
esac
