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
  nginx certbot python3-certbot-nginx xvfb x11vnc

echo "== 1b. time zone (the factory schedule is in India time)"
timedatectl set-timezone Asia/Kolkata || true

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
cp "$APP/deploy/xvfb.service" /etc/systemd/system/xvfb.service
cp "$APP/deploy/reel-factory.service" /etc/systemd/system/reel-factory.service
systemctl daemon-reload
systemctl enable --now xvfb
systemctl enable reel-factory
cp "$APP/deploy/nginx-reel-factory.conf" /etc/nginx/sites-available/reel-factory
ln -sf /etc/nginx/sites-available/reel-factory /etc/nginx/sites-enabled/reel-factory
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo "== 7. what is left for you"
cat <<EOM
  a) Keys:      sudo -u $USER_NAME cp $APP/.env.example $APP/.env.local && sudo -u $USER_NAME nano $APP/.env.local
  b) Claude:    sudo -u $USER_NAME -H /home/$USER_NAME/.local/bin/claude   (log in once over SSH: open the link it
                prints on your PC, paste the code back; the dashboard's own login button can't finish on a server)
  c) Domain:    edit server_name in /etc/nginx/sites-available/reel-factory AND DASHBOARD_ORIGINS in
                /etc/systemd/system/reel-factory.service (https://<your domain>), then
                sudo systemctl daemon-reload && sudo nginx -t && sudo systemctl reload nginx && sudo certbot --nginx -d <your domain>
  d) Start:     sudo systemctl start reel-factory && journalctl -u reel-factory -f
  e) Password:  from your PC: ssh -L 4321:127.0.0.1:4321 <you>@<server>, open http://localhost:4321 and create the
                dashboard password (it is refused through the public address, so nobody else can claim it)
  f) Dashboard: https://<your domain>, log in; AI engine page > Schedule: choose "This dashboard"
  g) Flow robot: sign in to Google once on the virtual screen (deploy/DEPLOY.md, "Flow robot sign-in")
EOM
