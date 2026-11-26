---
name: motion-as-code
description: Cinematic motion graphics rendered from code with the pdoom-video engine (three.js + WebGL, 1920x1080 60fps, motion blur, bloom, grain, engraved 3D, karaoke words synced to a voice or song). Use when I ask for a "motion as code" / pdoom-style / After-Effects-style explainer, or mention the Motion-as-Code guide.
---

# Motion as Code (pdoom-video engine)

Set up 2026-11-24 from Siddhant's "Motion-as-Code-Workflow-Guide.pdf" (copy in `reference/motion-as-code/`).
The guide's own zip (9 plates, align_vo.py, 28 SFX) was NOT in the Drive folder, so this is the public engine
it is built on: github.com/mexicat/pdoom-video (MIT), cloned to `D:\AI Video\motion-as-code\`.
It still contains the original P(doom) music video. That song is not ours: never publish it.

**Read first:** `motion-as-code/docs/ENGINE.md` (scene API, rules), `app/src/timeline.ts`, `app/src/engine/scene.ts`.
Do not edit `app/src/engine/` unless the user agrees (e.g. for 9:16, see below).

## Commands (run from `motion-as-code/app`)
bun is installed by winget but may not be on PATH in an old shell. Full path:
`C:\Users\Manthan\AppData\Local\Microsoft\WinGet\Packages\Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe\bun-windows-x64\bun.exe`
(in PowerShell, refresh first: `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`)

- Preview: `.claude/launch.json` config **motion-as-code** → http://localhost:5173/?t=62 (space play, [ ] scenes, h hide UI)
- Stills: `bun scripts/render.ts stills --t 12.5,40 --only <entry> --out ../out/wip` then LOOK at the PNGs.
  The first still of a fresh run can come out blank (white, broken-image icon, ~9 KB): just re-run it.
- Clip: `bun scripts/render.ts video --from 60 --to 64 --samples 4 --preset veryfast --out ../out/wip/clip.mp4`
- Full: `bun scripts/render.ts video --samples auto --shutter 0.2 --out ../out/final.mp4` (ask the user first)
- **Renders on Windows:** render.ts cannot spawn its own server (winget gives `bunx` as an alias only). Start one yourself first: PowerShell `$env:PDOOM_NO_HMR='1'; bun x vite --port 5191 --strictPort` (background), then pass `--url http://localhost:5191 --workers 1`. Never render against the live-reload preview (it failed with "fence wait failed"). Our 2D plates render at ~4.3 fps (--samples 4): 58 s in ~14 min.

## Speed on this laptop (measured)
`--samples 4` runs at about 0.7 fps, so 4 s took 6 min and a 90 s video is about 35 min. `--samples auto` is
several times slower. Use stills and `--samples 4` drafts, and render in full only after approval. Never 4K without asking.
Output is about 125 Mbit/s (film grain). For Instagram, re-encode with ffmpeg, e.g. `-crf 20 -maxrate 25M -bufsize 50M`.

## Our voiceover workflow (built 2026-11-24, git branch `top-grills`; the demo stays on `main`)
1. Script in `reels/<slug>/script.md` (`## Voice` section, *stars* = key words, numbers as Hindi words). Wait for approval.
2. User makes the voice on elevenlabs.io (Raju), saves it as `reels/<slug>/voice.mp3`; `node scripts/align.mjs reels/<slug>/script.md`.
3. `node scripts/mac_data.mjs reels/<slug>` → `data/lyrics.json` (one line per script line), `data/audio.json`
   (voice envelope, word onsets, nominal 120 bpm grid, +1.2 s tail) and `audio/track.mp3`.
4. Plates `app/src/scenes/tg-*.ts` built on `tg-kit.ts` (TgPlate base: ink sheet, graph paper, plotter pen + spark,
   karaoke captions that turn "chaar sau tees" into 430 etc., stamps, photo cover). Times come from `wordT(lyrics,'word',nth)`,
   cuts in `app/src/timeline.ts` from `cut('first words of line')`, so a re-read of the same script re-times everything.
   Photos: `app/public/tg/` (website images without text overlays + logo.png).
5. `node scripts/mac_mix.mjs reels/<slug>` → `mix.wav` (voice + "Curiosity" bed at -21 dB with sidechain ducking + SFX
   cues placed on word times, peak-aligned, -14 LUFS) → `audio/track.mp3`. Cue list is in the script; written to `cues.json`.
6. Stills of every plate → contact sheet → fix → draft video → full render after approval.
- The original P(doom) timeline is kept as `app/src/timeline.pdoom.ts.txt`.
- **Plates**: one file per scene in `app/src/scenes/`, a pure function of time, wired in `app/src/timeline.ts` with
  `cut('first words of line')`.
- **9:16 reels**: on branch `top-grills` the engine is 1080x1920 (W/H in `src/engine/gl.ts`, viewport/clip/OW/OH in `scripts/render.ts`, `index.html`). The demo on `main` stays 16:9.
- Look: ink / bone / signal-orange palette, Archivo, IBM Plex Mono, Cormorant Garamond, plotter fonts, bloom, halation, grain.
  Keep `LICENSE` (MIT, mexicat) with any project built on it.
