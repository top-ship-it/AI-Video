#!/usr/bin/env bash
# One-time setup of the reel factory on an Ubuntu 24.04 VPS.
# Run as a sudo user from the unzipped folder:   sudo bash deploy/setup-ubuntu.sh
# It installs the system tools, creates the "factory" user, puts the app in /opt/reel-factory, builds the Node /
# Bun / Python dependencies and installs the systemd service + nginx site. Secrets (.env.local) are NOT in the zip:
# copy .env.example to .env.local and fill in the keys yourself (step 7 below prints the reminder).
set -euo pipefail

APP=/opt/reel-factory
USER_NAME=factory
SRC="$(cd "$(dirname "$0")/.." && pwd)"

echo "== 1. system packages"
apt-get update
apt-get install -y curl ca-certificates gnupg unzip git build-essential \
  ffmpeg python3.12 python3.12-venv python3-pip \
  fonts-noto-core fonts-noto-ui-core fontconfig \
  nginx certbot python3-certbot-nginx xvfb

echo "== 2. Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "== 3. Google Chrome (Flow robot + motion engine renders)"
if ! command -v google-chrome >/dev/null; then
  curl -fsSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  apt-get install -y /tmp/chrome.deb && rm /tmp/chrome.deb
fi

echo "== 4. the factory user and the app folder"
id "$USER_NAME" >/dev/null 2>&1 || useradd -m -s /bin/bash "$USER_NAME"
mkdir -p "$APP"
if [ "$SRC" != "$APP" ]; then cp -a "$SRC/." "$APP/"; fi
mkdir -p "$APP/factory/reels" "$APP/factory/runs" "$APP/factory/queue" "$APP/factory/data" "$APP/factory/house/endcards"
chown -R "$USER_NAME:$USER_NAME" "$APP"

echo "== 5. Bun, Claude Code, npm / bun packages, Python effects venv (as $USER_NAME)"
sudo -u "$USER_NAME" -H bash -lc "
  set -euo pipefail
  command -v bun >/dev/null || [ -x ~/.bun/bin/bun ] || curl -fsSL https://bun.sh/install | bash
  [ -x ~/.local/bin/claude ] || curl -fsSL https://claude.ai/install.sh | bash
  export PATH=\$HOME/.bun/bin:\$HOME/.local/bin:\$PATH
  cd $APP
  npm ci --no-audit --no-fund
  (cd motion-as-code/app && bun install)
  (cd engines/hyperframes && npm ci --no-audit --no-fund || npm install --no-audit --no-fund)
  python3.12 -m venv tools/effects-venv
  tools/effects-venv/bin/pip install --upgrade pip
  tools/effects-venv/bin/pip install -r deploy/requirements-effects.txt
"

echo "== 6. systemd service + nginx site"
cp "$APP/deploy/reel-factory.service" /etc/systemd/system/reel-factory.service
systemctl daemon-reload
systemctl enable reel-factory
cp "$APP/deploy/nginx-reel-factory.conf" /etc/nginx/sites-available/reel-factory
ln -sf /etc/nginx/sites-available/reel-factory /etc/nginx/sites-enabled/reel-factory
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo "== 7. what is left for you"
cat <<EOM
  a) Keys:      sudo -u $USER_NAME cp $APP/.env.example $APP/.env.local && sudo -u $USER_NAME nano $APP/.env.local
  b) Claude:    sudo -u $USER_NAME -H ~/.local/bin/claude      (log in once; factory runs use this login)
  c) Domain:    edit server_name in /etc/nginx/sites-available/reel-factory, then
                sudo nginx -t && sudo systemctl reload nginx && sudo certbot --nginx -d <your domain>
  d) Start:     sudo systemctl start reel-factory && journalctl -u reel-factory -f
  e) Dashboard: open https://<your domain>, set a new dashboard password on the first visit.
  f) Flow robot: needs Chrome signed in to the Google account with Flow credits (see deploy/DEPLOY.md).
EOM
