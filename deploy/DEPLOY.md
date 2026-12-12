# Deploying the reel factory on a VPS

## What the VPS needs
| | Minimum | Why |
|---|---|---|
| OS | Ubuntu 24.04 LTS (x86-64) | the setup script uses apt, systemd and Python 3.12 |
| CPU / RAM | 4 vCPU, 8 GB RAM (8 vCPU / 16 GB better) | ffmpeg renders of 1080x1920 clip reels, MediaPipe checks |
| Disk | 60 GB SSD free | each reel keeps its clips, shots and a ~1 GB master.mp4 |
| GPU | not needed for Flow / clip reels | only the old motion-graphics engine (motion-as-code, WebGL) wants one |
| Network | a domain pointing at the VPS | HTTPS for the dashboard (nginx + certbot) |

Software the script installs: ffmpeg, Node.js 22, Bun, Python 3.12 + the effects venv, Google Chrome, Noto fonts
(Gujarati), nginx, certbot, Xvfb, Claude Code.

## What is in the zip
- All factory code and settings: `factory/` (run.mjs, dashboard, settings.json, topics, templates, styles, brand,
  house edit, voiceover scripts), `scripts/`, `engines/hyperframes/`, `src/`, `.claude/skills/` (reel-factory,
  motion-as-code), `package.json` + lock, `.env.example`, `HOSTING.md`.
- `audio/`: the music and sound-effect library every render mixes in (licences in `audio/CREDITS.txt`).
- `factory/voiceovers/*/audio`: the owner's recorded voiceovers (the factory uses them for recorded-voice reels).
- `motion-as-code/`: the 3D engine (its `node_modules` are installed on the VPS).
- `tools/effects/models/*.tflite`: the face and person models (face check, words behind the person).
- `factory/house/refs/Dgrp_PhmUTo.mp4`: the house reel the style check compares with.
- `factory/house/endcards/*.mp4`: the 10 rotating end cards, already rendered.
- `deploy/`: this guide, `setup-ubuntu.sh`, `reel-factory.service`, `nginx-reel-factory.conf`,
  `requirements-effects.txt`, `make_zip.py`.
- `DEPLOY-MANIFEST.txt`: every file in the zip.

## Left out on purpose
- Secrets: `.env.local` (API keys), `.dashboard-auth.json` (dashboard password), `factory/data/factory.db`.
  Make new ones on the VPS.
- Reels, renders and run logs: `factory/reels`, `factory/runs`, `factory/queue`.
- Demos and tests: `factory/endcard-demos`, the test client's brand folder, `house-edit-test.mp4`, the old
  `top-grills-reel-factory-code.zip`, root WhatsApp videos, `exports/`, `out/`, `footage/`, `raw/`, `reference/`.
- Rebuilt on the VPS: `node_modules`, `tools/effects-venv`.
- Unused: `tools/models` (Whisper and RIFE, 1.5 GB). The voice check uses ElevenLabs speech-to-text.

## Steps
1. Copy the zip to the VPS: `scp reel-factory-deploy-*.zip user@vps:~`
2. On the VPS: `unzip reel-factory-deploy-*.zip && cd reel-factory && sudo bash deploy/setup-ubuntu.sh`
3. Keys (the server has none of the PC's): `sudo -u factory cp /opt/reel-factory/.env.example /opt/reel-factory/.env.local`, then fill in
   ElevenLabs, Gemini and the other keys (`sudo -u factory nano /opt/reel-factory/.env.local`).
4. Claude login for factory runs, over SSH: `sudo -u factory -H /home/factory/.local/bin/claude`. Open the link it
   prints on your PC, sign in, and paste the code back into the SSH window. (The dashboard's "Log in" button finishes
   the sign-in on the server's own localhost, so it can't complete from your browser on a server.)
5. Domain + HTTPS: set `server_name` in `/etc/nginx/sites-available/reel-factory` and `DASHBOARD_ORIGINS` in
   `/etc/systemd/system/reel-factory.service` to `https://factory.yourdomain.com`, then `sudo systemctl daemon-reload`,
   `sudo nginx -t && sudo systemctl reload nginx && sudo certbot --nginx -d factory.yourdomain.com`.
6. Start: `sudo systemctl start reel-factory`. Logs: `journalctl -u reel-factory -f`.
7. Create the dashboard password through an SSH tunnel (the public address refuses it, so nobody who finds the site
   first can claim it): on your PC `ssh -L 4321:127.0.0.1:4321 you@server`, open `http://localhost:4321`, create the
   password and keep the recovery code.
8. Open `https://factory.yourdomain.com` and log in. In the dashboard: AI engine page, Schedule card, set the runner
   to **This dashboard**. The "Claude app" runner is a desktop-app task on the PC and does not exist on the server.
9. Optional, for the activity history: copy `factory/data/factory.db` from the PC to `/opt/reel-factory/factory/data/`
   (with the service stopped), then `sudo chown factory: /opt/reel-factory/factory/data/factory.db`.

## How you use it from the server
- Everything goes through the dashboard at `https://factory.yourdomain.com` (phone or PC): reel approvals, voice
  recording / upload, Flow clip uploads, topics, settings, the schedule, logs. Finished reels download from the reel page.
- The nightly / twice-daily factory runs come from the dashboard's own scheduler (runner "This dashboard"), which
  starts Claude Code on the server with the login from step 4.
- Run the PC and the server at the same time only if they don't share the schedule: switch automation off on one.
- Backups: `factory/reels`, `factory/data/factory.db`, `.env.local` and `.dashboard-auth.json` live only on the server.

## Known limits on a Linux VPS
- **Flow robot**: it drives a Chrome window that is signed in to the Google account with Flow credits. A VPS has no
  screen: sign in once through a remote desktop (e.g. `xrdp`) or run the robot under `xvfb-run` after copying a
  signed-in Chrome profile to `factory/.flow-chrome/`. Until then, upload the Flow clips from the dashboard.
- **Paths**: the Python, Bun and Chrome paths have Linux fallbacks (`tools/effects-venv/bin/python`, `bun`,
  `/usr/bin/google-chrome`). Override them with `BUN_EXE`, `CLAUDE_BIN` or `CHROME_BIN` in the service file.
- **Fonts**: Gujarati captions use Hind Vadodara from `motion-as-code/app/public/fonts/extra`. Windows' Nirmala UI is
  replaced by Noto Sans Gujarati.
- **First run**: open one finished reel's stills on the VPS and compare them with the PC before you trust the
  nightly runs.

## Rebuilding the zip
On the PC, in the project root: `tools\effects-venv\Scripts\python.exe deploy\make_zip.py` (or any Python 3).
