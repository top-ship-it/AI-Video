# Deploying the reel factory on a VPS

## What the VPS needs
| | Minimum | Why |
|---|---|---|
| OS | Ubuntu 24.04 LTS (x86-64) | the setup script uses apt, systemd and Python 3.12 |
| CPU / RAM | 4 vCPU, 8 GB RAM (8 vCPU / 16 GB better) | ffmpeg renders of 1080x1920 clip reels, MediaPipe checks |
| Disk | 100 GB SSD (60 GB minimum) | a reel takes ~0.9 GB (clips, shots, master): ~100 reels before a clean-up |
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
4. Claude login for factory runs: after step 8, on the dashboard's AI engine page press **Log in with Claude**, open
   the link, press **Authorize**, and paste the code the Claude page shows into the dashboard's code box. (If that
   ever fails: over SSH run `sudo -u factory -H /home/factory/.local/bin/claude`, type `/login` and do the same there.)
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

## Every login on the server
Everything the factory signs in to, and how it works on a server with no screen. API keys are typed in on the
dashboard's **API keys** page (stored in `.env.local` on the server, never in the zip). Or copy your PC's `.env.local`
over with `scp` and `chown factory:` it.
| What | Used for | How it signs in on the server |
|---|---|---|
| Dashboard | you, from phone / PC | your own password, created once through the SSH tunnel (step 7) |
| **Claude** (Pro / Max plan) | runs the factory (scripts, edits, reviews) | AI engine page, **Log in with Claude**: link + paste the code. Or API-key mode with `ANTHROPIC_API_KEY` (pay per use) |
| ChatGPT / Codex | other AI engine, if chosen | AI engine page: link + one-time code (device login) works from any browser. Or `OPENAI_API_KEY` |
| GitHub Copilot | other AI engine, if chosen | AI engine page: link + one-time code. Or `COPILOT_GITHUB_TOKEN` |
| Gemini CLI | other AI engine, if chosen | **API key only on a server** (`GEMINI_API_KEY`): its Google sign-in needs a window on the machine itself |
| OpenCode | other AI engine, if chosen | **API key only on a server** (OpenRouter / OpenAI / Groq / DeepSeek / Gemini key) |
| **Google Flow** (Flow robot) | makes the video clips with your Flow credits | sign in once in the robot's Chrome on the virtual screen, seen through VNC over SSH (see "Flow robot sign-in"). Your PC's Chrome login can't be copied: Chrome encrypts it for that Windows user |
| ElevenLabs | AI voices, word timings, the speech-to-text voice check | API key `ELEVENLABS_API_KEY` |
| Gemini API | AI images, automatic Flow clips with Gemini (paid, capped) | API key `GEMINI_API_KEY` |
| Telegram | messages to you | `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (see Notifications) |
| Instagram | checking the account (never posts) | `INSTAGRAM_ACCESS_TOKEN` + `INSTAGRAM_BUSINESS_ID`, optional |
Only one AI engine runs the factory at a time (AI engine page). The factory was built and tested with Claude; the
others are untested on real reels.

## Notifications (Telegram)
The factory messages you on Telegram when something waits for you, with a link to the reel page:
- a reel is **ready for your approval** (with its score, and any open points the self-check could not fix)
- the **Flow robot stopped** for you (Google sign-in / captcha, out of credits, the per-reel credit cap)
- the **scheduled run couldn't start** (for example Claude logged out) or a Claude run failed
- a **render failed twice**

Set it up once:
1. In Telegram, open **@BotFather**, send `/newbot`, pick a name, and copy the token.
2. Send your new bot any message ("hi"). Then open `https://api.telegram.org/bot<token>/getUpdates` in a browser and
   copy the number after `"chat":{"id":`.
3. Dashboard, API keys page: add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`, then press **Test** on one of them:
   a test message arrives.
4. For the link in each message, the factory uses `DASHBOARD_ORIGINS` from the service file, or `"notify": { "url": … }`
   in `factory/settings.json`.

Options in `factory/settings.json` (all on when left out):
`"notify": { "enabled": true, "events": { "ready": true, "flow": true, "failed": true, "login": true } }`.
The same message is sent at most once in 6 hours. Failed sends are written to `factory/runs/notify-errors.log`.

## Flow robot sign-in (once)
The robot's Chrome draws on a virtual screen (`deploy/xvfb.service`, display :99). To see that screen once:
1. On the server: `sudo -u factory x11vnc -display :99 -localhost -once`
2. On your PC: `ssh -L 5900:localhost:5900 you@server`, then open a VNC viewer (e.g. RealVNC Viewer) at `localhost:5900`.
3. In the dashboard: API keys page, **Sign in to Google Flow**. The robot's Chrome opens on that screen: sign in to the Google account
   that has the Flow credits, then close the window. The login stays in `factory/.flow-chrome/` on the server.
Only the SSH tunnel can reach the VNC screen (`-localhost`), and it closes when the viewer disconnects (`-once`).

## Full automation on the server: what happens by itself
The dashboard service runs the whole loop. Nobody needs to be at the PC.
1. **Schedule** (AI engine page, runner "This dashboard", runTime India time, every 2 days): the dashboard starts
   Claude Code on the server with the reel-factory skill. `node factory/run.mjs plan` says what to do next.
2. **New reel**: the next topic (buyer topic at least every other reel), a script around one of the owner's recordings
   (or an ElevenLabs voice), the Flow shot prompts, and the prompt check.
3. **Flow clips**: the Flow robot makes the takes in Chrome on the virtual screen (settings `flowRobot`: 2 takes a shot,
   at most `maxCreditsPerReel` credits). Then the clip check (`flow-qc`) and Claude's review of every clip.
4. **Edit and checks**: edit.json → validate → stills → style check → face check → `approve-render`.
5. **Render**: the dashboard's render worker renders every `render-queued` reel (one at a time).
6. **Self-check**: machine check + face check + scorecard + Claude's final review; a "fix" re-edits and re-renders
   (up to 3 rounds).
7. **Ready**: the reel waits in the dashboard for **your approval**. Posting stays manual on purpose: download
   instagram.mp4 / youtube.mp4 and the caption from the reel page and post them yourself.
8. **Your change requests** ("Request changes" on a reel): Claude re-makes the reel within a minute, no schedule wait.
9. **Restarts**: systemd restarts the dashboard after a crash or reboot; `run.mjs recover` puts interrupted renders back.
   After a Claude usage limit the run retries by itself.

What still needs you (Telegram tells you when, see Notifications):
- **Approve and post** each finished reel (the factory never posts).
- **Flow credits**: each reel spends up to `maxCreditsPerReel` (now 200, 10 a take). When the Google plan runs out,
  the robot stops and reels wait at the clip step: top up, or upload clips by hand.
- **Logins**: Claude and Google for Flow can expire. Telegram tells you, and the dashboard's home page warns when
  Claude is logged out. Sign in again the same way (table below).
- **Disk**: Overview page, Disk card, **Free up space** (it removes master.mp4 / mix.wav of reels posted 14+ days ago), about once a month.
- **Keys and credit**: ElevenLabs (voices, speech-to-text voice check) and Gemini need credit on their accounts.

## Known limits on a Linux VPS
- **Flow robot**: Google may ask the server's sign-in to be confirmed ("Verify it's you") because the server's
  address is new to the account. Confirm it on your phone during the sign-in below. If Google asks again later, the
  robot stops (it never types passwords or solves captchas) and the reel waits: sign in again, or upload the clips.
- **Paths**: the Python, Bun and Chrome paths have Linux fallbacks (`tools/effects-venv/bin/python`, `bun`,
  `/usr/bin/google-chrome`). Override them with `BUN_EXE`, `CLAUDE_BIN` or `CHROME_BIN` in the service file.
- **Fonts**: Gujarati captions use Hind Vadodara from `motion-as-code/app/public/fonts/extra`. Windows' Nirmala UI is
  replaced by Noto Sans Gujarati.
- **First run**: open one finished reel's stills on the VPS and compare them with the PC before you trust the
  nightly runs.

## Rebuilding the zip
On the PC, in the project root: `tools\effects-venv\Scripts\python.exe deploy\make_zip.py` (or any Python 3).
