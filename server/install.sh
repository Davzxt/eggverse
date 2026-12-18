#!/usr/bin/env bash
# Eggverse server installer. Run on the VPS from the repository folder:
#   bash server/install.sh
# Options (environment variables):
#   PORT=8787                      port for the server
#   ORIGINS=https://x.vercel.app   site origins allowed to connect (default: *)
#   SERVE_SITE=1                   also serve the website from this VPS
#   TUNNEL=quick                   start a free Cloudflare quick tunnel (gives an https:// address, changes on restart)
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
HOME_DIR="${EGG_HOME:-$HOME/.eggverse}"
mkdir -p "$HOME_DIR/bin" "$HERE/data"
export PATH="$HOME_DIR/node/bin:$HOME_DIR/bin:$PATH"

say() { printf '\033[1;33m[eggverse]\033[0m %s\n' "$*"; }

# 1) Node.js 22 (installed into ~/.eggverse/node if the system has none, no root needed)
need_node=1
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]')"; [ "$major" -ge 18 ] && need_node=0
fi
if [ "$need_node" = 1 ]; then
  arch="$(uname -m)"; case "$arch" in x86_64) a=x64;; aarch64|arm64) a=arm64;; armv7l) a=armv7l;; *) echo "unsupported CPU $arch"; exit 1;; esac
  ver="v22.12.0"; say "Installing Node.js $ver ($a) into $HOME_DIR/node"
  curl -fsSL "https://nodejs.org/dist/$ver/node-$ver-linux-$a.tar.xz" -o /tmp/node.tar.xz
  rm -rf "$HOME_DIR/node" && mkdir -p "$HOME_DIR/node" && tar -xJf /tmp/node.tar.xz -C "$HOME_DIR/node" --strip-components=1
fi
say "Node $(node -v)"

# 2) dependencies
cd "$HERE" && npm install --omit=dev --no-audit --no-fund

# 3) config file
if [ ! -f "$HERE/.env" ]; then
  cat > "$HERE/.env" <<CFG
PORT=${PORT:-8787}
HOST=0.0.0.0
DATA_DIR=$HERE/data
SITE_DIR=$ROOT/site
ORIGINS=${ORIGINS:-*}
SERVE_SITE=${SERVE_SITE:-0}
CLUTCH_SIZE=24
CFG
  say "Wrote $HERE/.env (edit it to change settings)"
fi

# 4) run script that restarts the server if it crashes
cat > "$HOME_DIR/bin/eggverse-run" <<RUN
#!/usr/bin/env bash
export PATH="$HOME_DIR/node/bin:\$PATH"
set -a; . "$HERE/.env"; set +a
cd "$HERE"
while true; do node --no-warnings src/server.js >> "$HERE/data/server.log" 2>&1; echo "restarting in 3s" >> "$HERE/data/server.log"; sleep 3; done
RUN
chmod +x "$HOME_DIR/bin/eggverse-run"

# 5) start it: systemd if we are root with systemd, otherwise nohup + @reboot cron
if [ "$(id -u)" = 0 ] && command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  cat > /etc/systemd/system/eggverse.service <<UNIT
[Unit]
Description=Eggverse game server
After=network-online.target
[Service]
ExecStart=$HOME_DIR/bin/eggverse-run
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload && systemctl enable --now eggverse && systemctl restart eggverse
  say "Started with systemd (systemctl status eggverse)"
else
  pkill -f eggverse-run 2>/dev/null || true; pkill -f "src/server.js" 2>/dev/null || true
  nohup "$HOME_DIR/bin/eggverse-run" >/dev/null 2>&1 &
  if command -v crontab >/dev/null 2>&1; then (crontab -l 2>/dev/null | grep -v eggverse-run; echo "@reboot $HOME_DIR/bin/eggverse-run >/dev/null 2>&1") | crontab -; fi
  say "Started in the background (logs: $HERE/data/server.log)"
fi
sleep 2
. "$HERE/.env"
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null; then say "Server is up on port $PORT"; else say "Server did not answer yet; check $HERE/data/server.log"; fi

# 6) optional free HTTPS address through Cloudflare (needed because the Vercel site is https)
if [ "${TUNNEL:-}" = "quick" ]; then
  if ! command -v cloudflared >/dev/null 2>&1; then
    case "$(uname -m)" in x86_64) c=amd64;; aarch64|arm64) c=arm64;; *) c=arm;; esac
    curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$c" -o "$HOME_DIR/bin/cloudflared" && chmod +x "$HOME_DIR/bin/cloudflared"
  fi
  pkill -f "cloudflared tunnel" 2>/dev/null || true
  nohup cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" > "$HERE/data/tunnel.log" 2>&1 &
  for i in $(seq 1 30); do url="$(grep -ao 'https://[a-z0-9-]*\.trycloudflare\.com' "$HERE/data/tunnel.log" | head -1 || true)"; [ -n "$url" ] && break; sleep 1; done
  if [ -n "${url:-}" ]; then say "Public HTTPS address: $url"; say "Put it in site/js/config.js as server: '$url'"; else say "Tunnel did not start; see $HERE/data/tunnel.log"; fi
fi
