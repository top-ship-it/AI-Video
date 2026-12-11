# Top Grills reel factory

The whole factory: code, settings, the motion-as-code engine (submodule, branch
`engine/motion-as-code`) and `audio/` (Mixkit music + ambience, SFX packs, synth SFX;
licences in audio/CREDITS.txt). Keep this repo **private**: the Mixkit tracks may not be shared publicly.

Not in git on purpose: reels and renders, raw footage, owner voiceover audio, node_modules,
Python venvs and models, the SQLite activity database, logins and API keys.

## Set up on a new machine
1. `git clone --recurse-submodules https://github.com/top-ship-it/AI-Video.git`
   (already cloned: `git submodule update --init`).
2. Install Node 20+, Bun, FFmpeg, Python 3.12, Google Chrome and Claude Code (logged in),
   or any AI CLI from the dashboard's AI engine page.
3. `npm install` here, `bun install` in `motion-as-code/app`, `npm install` in `engines/hyperframes`.
4. Copy `.env.example` to `.env.local` and fill in the keys.
5. Rebuild the Python effects env: `python -m venv tools/effects-venv`, then
   `tools/effects-venv/Scripts/pip install pillow opencv-python numpy scipy librosa soundfile soxr numba
   mediapipe scenedetect matplotlib fonttools freetype-py uharfbuzz torch torchaudio`
6. `npm run dashboard` -> http://localhost:4321 (set a new dashboard password on first visit).

## Limits for a web host
- Renders use a GPU browser (WebGL) and take 15-150 min; shared hosting cannot run them. Needs a VPS or PC.
- Factory runs call the local AI CLI with its own login.
- The Flow robot drives a signed-in Chrome window.
- A few Windows paths have defaults (Chrome, Bun, Windows fonts); set BUN_EXE / CLAUDE_BIN on Linux.
