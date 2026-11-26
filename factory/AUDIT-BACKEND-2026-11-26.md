# Backend audit, 26 Nov 2026

Scope: `factory/run.mjs` (runner), `scripts/*.mjs` (voice, align, mac_data, mac_mix, variety), `factory/style/analyze.mjs`,
the engine (`motion-as-code/app/scripts/render.ts`, `timeline.ts`, `tg-*.ts`), the skill and prompts, data files, sound
files and licences, disk and failure safety. The dashboard has its own audit (`AUDIT-2026-11-26.md`).

## What is in good shape
- Data files are consistent: 60 topics with no duplicate ids, every fact key a topic uses exists in `facts.json`, all 7
  catalogue photos and all 10 sound effects exist, both style packs are complete, and the queue is clean.
- Validation is thorough (word count, banned words, cue order, `at` words inside their scene, photos, fonts, variety).
- GPU glitches are retried (render 3×, stills 6×), and runs are logged per reel.
- Keys are read from `.env.local` only and never printed.

## High: can lose work or stop the factory
| # | Problem | Where | Effect |
|---|---|---|---|
| H1 | A reel caught in **"Rendering"** by a crash, power cut or closed laptop is never picked up again | `run.mjs` plan (no task for `rendering`) + stale `runs/current.json` | The reel stays stuck and the Overview shows a run "in progress" forever |
| H2 | **Disk is filling up**: D: has 30 GB free (86 % used). Each reel takes about 650 MB, `public/reels` holds 3.5 GB of old Remotion copies and `exports` 3.6 GB | reels, `public/reels`, `exports` | Full in about 3 months at a reel every 2 days; renders then fail |
| H3 | **No backup or version history of the code**: the 20 templates and the toolkit are untracked in git, and `factory/` is not in git | `motion-as-code`, `factory`, `scripts` | One bad edit or a disk failure loses weeks of work |
| H4 | Export ignores ffmpeg errors: if encoding fails, the **old** instagram.mp4 stays and the reel is reported "ready" | `run.mjs` export | A wrong or old video is posted (e.g. without the logo) |
| H5 | Reels Claude approved for rendering (`render-queued`) are rendered **only while the dashboard runs**; the Claude app's nightly task never renders them | plan + engine worker | Approved reels wait forever when the dashboard is closed |

## Medium
| # | Problem | Where |
|---|---|---|
| M1 | If the outro's start time can't be worked out, the logo's "hide on outro" time becomes negative and the **logo never shows** | `run.mjs` logoOverlay |
| M2 | The variety check skips a reel by its `spec.id`; a spec without `id` is compared with **nothing**, so it always passes | `scripts/variety.mjs` check |
| M3 | The run lock is checked, then written (not atomic): two runs started at the same second can both start | `run.mjs` lock |
| M4 | API voice uses `ELEVENLABS_MODEL_ID` from the keys file and ignores `settings.voice.model` | `scripts/voice.mjs` |
| M5 | Word timing (forced alignment) also uses ElevenLabs credits; the credit check doesn't count it | `run.mjs` voice stage |
| M6 | A full render doesn't stop when a scene fails to load (only the stills do) | `run.mjs` render |
| M7 | Every voice is also copied to `public/reels/<id>/voice.mp3` (left over from Remotion): wasted space | `scripts/voice.mjs`, `align.mjs` |
| M8 | Re-rendering deletes the old master first; if the new render fails, the previous master is gone | `run.mjs` render |

## Before selling (portability and licences)
| # | Problem |
|---|---|
| P1 | **Windows-only**: `tasklist` / `taskkill`, the Bun path hard-coded to this laptop, and Chrome with a macOS GPU flag in `render.ts`. A Linux VPS needs these changed |
| P2 | **Licences**: the 50 sounds in `audio/sfx-drive` come from a Google Drive folder with no licence. Mixkit music and sounds are free to use in videos but may not be redistributed inside a product. The `post.md` credits hard-code "Mixkit" |
| P3 | Top Grills built into the backend: banned words (pinjra, iron, Mumbai), "voice must say Top Grills", default hashtags, CTA "topgrills dot in" in the brief, the skill text, ticker / brand / outro defaults in `tg-kit.ts` / `tg-outro.ts` |
| P4 | Claude may run any `node` / `bun` command; the rule "never read .env.local" relies on Claude obeying, not on a hard block |
