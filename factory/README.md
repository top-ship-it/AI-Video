# Top Grills reel factory

Goal: one new, different 9:16 reel every day, made overnight with the Claude Code login on this laptop, reviewed
in a glassy dashboard in the morning, posted by hand (auto-posting maybe later).

## Folders
| Path | What |
|---|---|
| `brand/facts.json` | The ONLY facts a reel may state (from topgrills.in), contact block, brand rules |
| `topics/topics.json` | Topic bank (60 topics, 9 website categories), with status/usedOn for the 30-day no-repeat rule |
| `reels/<date>-<slug>/` | One folder per reel: `script.md`, `voice.mp3`, `alignment.json`, `spec.json`, exports |
| `../motion-as-code/` | The video engine (git branch `top-grills`, 9:16) |

## Dashboard (built 2026-11-25)
Start: `npm run dashboard` (or `bun factory/dashboard/server.ts`) → http://localhost:4321 (this laptop only).
Pages: Overview · Reels (review: player, approve / request changes / reject / mark posted, caption + script copy,
QA stills, voice upload when a reel "needs voice") · Topic bank (add / edit / delete / pin / make now) · Style Clone
(upload reference reels) · Variety map · Templates · Brand facts (JSON editor) · Automation (schedule, voice mode,
variety + sound settings, queue, run history) · API keys (add / edit / remove / test; stored in `.env.local`,
shown masked).
Files it reads/writes: `settings.json`, `topics/topics.json`, `brand/facts.json`, `reels/*/meta.json`,
`queue/*.json` (jobs for the factory runner), `runs/*.json` + `runs/current.json` (progress), `styles/*/`.
Reel status flow: needs-voice → voice-received → ready → approved / changes-requested / rejected → posted.

## The reel spec (Phase 1, done 2026-11-25)
A reel is described by one `spec.json` (type in `motion-as-code/app/src/spec.ts`):
- `theme`, `ticker`, `brand`, `contact`, `music`, `captionStyle`
- `scenes[]`: `{ plate, cue, params }`. The scene starts 0.18 s before the spoken words in `cue`;
  `params.at` names the word that triggers each animation (searched from the scene's start).

The engine reads `motion-as-code/data/spec.json` (copy the reel's spec there before rendering).
Example: `reels/2026-11-24-safety-jo-dikhti-nahi/spec.json` rebuilds the first reel pixel-for-pixel.

### Scene templates (motion-as-code/app/src/scenes/tg-*.ts)
| Template | Use it for | Main params |
|---|---|---|
| `hook` | Opening: big word slam, spark line, optional "ghost" fade | kicker, title, sub1, sub2, ghost |
| `blueprint` | Pen-drawn opening, real photo X-rays in | title, chip, label, photo |
| `rope` | 3D wire rope, magnifier, spec labels | big, bigSub, dim, chip, stamp, photo |
| `gauge` | Any number counting up on a dial | value, max, unit, slam, chip, showWeight |
| `lines` | Lines drawn into the opening, hot flash, stamp | n, dimLabel, chip, stamp, photo |
| `reveal` | Full-screen photo wipe + two big words | photo, card, word1, word2, chip |
| `cards` | 3 stacked photo / drawing cards | cards[{label, photo or draw, at}], stamp |
| `steps` | 3-step process with thumbnails / tape | title, steps[{n, a, b, sub, at, thumb or tape}] |
| `seal` | Ring seal + giant number or word | kicker, big, sub |
| `outro` | Logo, tagline, phone / Instagram / website | tag1, tag2, chip (contact from spec) |
Every template also takes `chapter` and `bg` (photo path or {src, dark, z0, z1, px0, px1}).

## Pipeline (per reel)
1. Script → `script.md` (`## Voice` section, numbers as Hindi words, *stars* = key words)
2. Voice → `voice.mp3` (see "Voice" below), then `node scripts/align.mjs` → `alignment.json`
3. `node scripts/mac_data.mjs <reel dir>` → engine timing data
4. `spec.json` → `motion-as-code/data/spec.json`
5. `node scripts/mac_mix.mjs <reel dir>` → music + SFX mix
6. Stills → Claude checks them → draft/final render → Instagram / YouTube / master exports + `post.md`

## Decisions so far
- 2026-11-25: no paid ElevenLabs plan. Voice options under evaluation (see the plan).
- 2026-11-25: manual posting to start.
- 2026-11-25: add "Style Clone": copy a reference reel's look into a reusable style pack.

## Variety (Phase 2, done 2026-11-26)
- 20 scene templates (`tg-*.ts`): hook, statement, blueprint, rope, gauge, stats, lines, myth, compare, checklist,
  reveal, gallery, cards, hubs (not in the rotation yet; places are allowed since 2026-12-04), chat, steps, timeline, price, seal, outro. Previews: `templates/previews/*.jpg`.
- Spec fields: `theme` (ink-signal, royal-gold, blueprint, crimson, emerald, violet-neon), `captionStyle` (orange-tile,
  glass-pill, underline, giant, typewriter, glow), `transitions` (rotation of sweep, iris, slats, flash, glitch,
  shutter; or per-scene `transition`), `numbers` (extra spoken numbers → digits), `music` (from `music/library.json`).
- Key words in captions = the *starred* words of the script (`mac_data.mjs` flags them).
- `node scripts/mac_mix.mjs <reel dir>` derives every SFX cue from the spec (transition sounds, hits on titles /
  stamps / big numbers, pops on list items, ticks while counting).
- `node scripts/variety.mjs suggest` → next recipe (least-used topic category, theme, captions, transitions, music,
  format + scene plan); `check <spec.json>` → fails (exit 1) if > 50 % ingredients overlap any of the last 14 reels.
- Folders in `reels/` starting with `_` are tests (e.g. `_showcase`): ignored by the dashboard and the checker.
- Renders: blank first frames (GPU context loss on this laptop) are detected and re-rendered automatically.

## Factory runner (Phase 3, done 2026-11-26)
`node factory/run.mjs` (or `npm run factory --`):
- `new [--topic id]` → recipe from variety.mjs, folder `reels/<date>-<topic>/` with `recipe.json` + `brief.md`, status needs-script
- `continue <id> [--pause-after-stills] [--quality draft|final] [--from <stage>] [--force]` → validate → voice → align
  → data → mix → stills → render → export → done. Stops at needs-voice (manual voice mode) / stills-ready / invalid.
- `validate <id>` (banned words, word count, digits, templates, cues in order, `at` words inside their scene, photos,
  variety) · `queue` (next job from `queue/`) · `status [<id>]`
- Claude's part (script + spec + still review + fixes): `.claude/skills/reel-factory/SKILL.md`.
- Live progress `runs/current.json` (dashboard), history `runs/*.json`, full log `reels/<id>/run.log`, lock `runs/lock`.
- Outputs per reel: `master.mp4`, `instagram.mp4` (30 fps), `youtube.mp4`, `poster.jpg`, `post.md`, `stills/NN-<template>.jpg`.
- Template catalog (params + examples + photos): `templates/catalog.json`.
- Timing: stills ≈ 30 s; draft render 15–30 min (heavier templates take longer); final ≈ 80–150 min.

## Style Clone (Phase 4, done 2026-11-25)
- Drop a reference reel in the dashboard (Style Clone) → `styles/<id>/reference.mp4` + queued `style-clone` job.
- `node factory/run.mjs queue` (or `style-analyze <id>`) → `factory/style/analyze.mjs`: cuts + pacing, 8-colour palette,
  brightness / saturation / contrast, motion, loudness + BPM + punches → `analysis.json`, `sheets/`, `shots/`.
- Claude reads the sheets and writes `styles/<id>/style.json` (see the reel-factory skill, step 6): theme tokens,
  fonts (from `motion-as-code/app/public/fonts/extra/fonts.json`, 16 free Google Fonts), captionStyle, transitions,
  chrome on/off (grid, ticker, brackets, embers, chapter), look (photoFilter CSS grade, photoDark, grain, bloom,
  vignette, halation, ca), punch, music mood, pacing notes.
- `node factory/run.mjs style-preview <id> [--reel <id>]` → `styles/<id>/preview/*.jpg` on a finished reel, status ready.
- A reel uses it with `"style": "<id>"` in spec.json (runner copies style.json to the engine; it wins over the spec's look).
  Dashboard "Use for next reel" queues a reel job with that style.
- Packs so far: `2026-11-25-bts-cinematic` (ref1: B&W, Playfair serif, warm beige, no chrome),
  `2026-11-25-condensed-bts-titles-ref2` (ref2: Bebas Neue caps, giant-word captions, glitch + flash, warm colour).
- **Website house style (2026-12-04)**: the 8 Instagram reels on the topgrills.in home page (downloaded from
  `topgrills.in/videos/reels/<id>.mp4` into `styles/2026-12-04-site-reel-1..8/`). They share one look, so they make 2 packs:
  `2026-12-04-site-reel-1` (Poppins, 7 reels merged; the other folders have status `merged`) and `2026-12-04-site-reel-5`
  (condensed Oswald). Look: bright natural photos, only the lion logo, hard cuts with a leak / whip / zoom between sections,
  whoosh on cuts + pop on key words, and the new **`keyword-stack`** caption style (engine `tg-kit.ts`): small white lead-in
  words, the starred key word huge in cyan→teal caps that blurs into focus, small trailing words under its right edge.
  Not copied: presenters / footage (the round face bubble needs the owner's own clips), their lines, music, and the
  address on their end card (our no-street-address rule wins). `keyword-stack` is also in the normal caption rotation.

## Nightly automation (Phase 6, done 2026-11-25)
- Claude app scheduled task **top-grills-reel-factory** (Auto mode), cron `5 1,13 * * *`: 01:05 = main run, 13:05 =
  picks up voices / change requests sent during the day. Prompt: `C:\Users\Manthan\.claude\scheduled-tasks\top-grills-reel-factory\SKILL.md`.
  It needs the laptop on and the Claude desktop app open (a missed run happens when the app next opens).
- Each run: `node factory/run.mjs plan` → tasks in order (finish-reel, review-stills-and-render, fix-reel, repair-reel,
  analyse-style, write-style-pack, write-script, new-reel[-from-queue]) following the reel-factory skill (section 0)
  → report in `runs/reports/<date>.md` (dashboard → Automation → Run reports).
- Pause / resume: dashboard → Automation → "Automation on" (settings.json automation.enabled). New reels only in the
  main run, only every `frequency` days (state in `runs/state.json`), and never while a reel still waits for a script or voice.
- If the run time changes in the dashboard, ask Claude to update the task's schedule too.

## Next phases
3. Factory command: topic → script → voice → spec → QA → render → exports, in one run
4. Style Clone: reference reel → style pack
5. Glassy dashboard
6. Nightly automation + one-week test

## Claude engine in the dashboard (product Phase A, 2026-11-25)
- Page **Claude engine**: checks Claude Code is installed and logged in (`claude auth status`; the owner's own plan, never an
  API key), **Run now / Stop**, a live activity feed, run history (`runs/engine/`), the render queue and who runs the schedule.
- `engine.ts` runs `claude -p` with `prompts/factory-run.md` (stdin, stream-json, acceptEdits + a tool allow-list, `.env.local` denied).
- In dashboard mode Claude never renders: it runs `node factory/run.mjs approve-render <reel>` → status `render-queued`, and
  the dashboard renders it (`continue <reel>`), one job at a time.
- Schedule: `settings.automation.runner` = `claude-app` (desktop scheduled task, this laptop) or `dashboard` (built-in timer
  at runTime + 12 h; for servers and clients). Product plan: `PRODUCT.md`.

## Logo on every reel (2026-11-26)
- The export stage puts `settings.logo.file` (default `factory/brand/logo.png`, the lion) in the upper corner of
  `instagram.mp4`, `youtube.mp4` and `poster.jpg`, on a dark rounded badge. It is hidden from the outro on, which already shows
  the big logo. `master.mp4` stays clean. Settings: dashboard → Automation → "Logo on every reel" (corner, size, badge, outro).
- With the logo on, the engine no longer draws the small "brand" text in that corner (`spec.brand` is set to "" in the engine copy).
- `node factory/run.mjs export <reel>` re-makes a finished reel's exports (for example after changing the logo) and keeps its status.

## Login, Claude API key, Instagram (2026-11-27)
- **Dashboard password** (`dashboard/auth.ts`): on first open you create a password and get a **recovery code** (shown
  once). Every page, video and API call needs the login; sessions last 7 days; 5 wrong tries → 5 minutes wait.
  Sidebar → Password: change it (logs out other devices) or make a new recovery code. Log out in the sidebar.
  Forgot it: "Forgot password?" + recovery code. Lost both: `bun factory/dashboard/reset-password.ts` on this computer.
  Stored in `D:\AI Video\.dashboard-auth.json` (hashes only, not in the git backup).
- **API keys**: Claude API key (`ANTHROPIC_API_KEY`, with a test), Instagram token + account ID, Pexels, Pixabay, Freesound,
  or any custom name. Claude engine → "My Claude plan" or "Claude API key" (pay per use; only when a key is saved).
- **Instagram**: connected with an official Meta access token (Instagram API, professional account), tested from the
  dashboard. No Instagram password is ever stored. Posting stays manual (automatic posting needs the reels online at a
  public URL, a later step).

## Style Clone copies the sound pattern too (2026-11-27)
- `scripts/audio_profile.mjs` measures a reference's **sound profile** (numbers only, the audio is never reused):
  tempo + beat grid, energy, music level, sound-effect pattern (kind of sound on cuts, accent sound, how many per 10 s,
  share of cuts with a sound) and whether it cuts on the beat. Style Clone writes it to `styles/<id>/sound.json`
  automatically (`node factory/run.mjs style-sound <id>` re-measures an existing pack).
- `node scripts/music_analyze.mjs` measures the music library (tempo, beat grid, energy → `music/library.json`); run it
  after adding tracks.
- Reels with a style pack: the closest-tempo / energy track is picked (`musicFor` in variety.mjs), and `mac_mix.mjs` uses
  the profile's music level, cut sound on the same share of cuts, accent sound, density (2–8 per 10 s) and, for
  beat-cut references, starts the music where its beats land on the scene cuts.

## Gujarati reels and the owner's voiceovers (2026-12-04)
- Reels now come in two languages, **Hinglish** and **Gujarati**, alternating (least used of the last 6 reels; force one
  with `new --language gujarati`). Switch languages on/off in Automation → Voice → Languages (`settings.languages.enabled`).
  Per-language length, speed (Gujarati 2.33 words/s), number style and tone live in `brand/facts.json` → `voice.languages`.
- `voiceovers/gujarati/`: the owner's 46 Gujarati voiceovers (`scripts/*.txt`, `audio/*.mp3`, audio not in git) and
  `GUIDE.md`, the house style learned from them (family hook → worry → "ટોપ ગ્રીલ્સની પ્રીમિયમ ઈન્વિઝિબલ ગ્રીલ" → payoff →
  "કોમેન્ટમાં KEYWORD લખો"). Every Gujarati brief includes the guide plus 3 example scripts.
- Each recording is a topic `gu-*` in `topics/topics.json` with `voiceover.audio`: a reel on that topic uses the owner's
  recording as its voice (script copied word for word) instead of ElevenLabs: 11 topics. The other 35 recordings say
  unconfirmed claims, so those topics are style-only (`voiceover.useAudio: false`, `avoid`): a new script in the same
  style with confirmed facts only, voiced by the library voice.
- Confirmed facts (owner, 2026-12-04): 430 kgf per line, 7-year warranty, 2-inch gap between cables (`cableGapInches`).
  Banned words now hold the unconfirmed claims (400 kg, 10-year warranty, 10-second cut, nylon, 100%), in Hinglish and
  Gujarati; banned words match whole words in any script.
- New Gujarati scripts alternate between **Chinmay** and **Ravi Bhai** (eleven_v4; least used of the last 8 reels,
  never the same twice in a row); Maahir and Bhavesh are off. The owner's "Himanshu" voice
  (VOymE1pWcJOkhMkUQiQx) is gone from the original account too, so it cannot be used. A voice from another ElevenLabs
  account can still be added with `keyEnv` (its key's name in `.env.local`). Samples, incl. the library voices closest
  in pitch to the recordings (Ravi Bhai, Ritesh, Kaanha): `exports/gujarati-voice-samples/`.
- Rules relaxed 2026-12-04 (owner): Gujarat, cities and festivals may be named, and comparing with old iron grills is
  allowed. Never the office street address.
- Engine: words are matched in any script; scene templates whose default cue words are Hinglish fall back to early cues
  and drop their Hinglish default text; Gujarati text is drawn without letter spacing. A Linux VPS needs a Gujarati font
  (Noto Sans Gujarati); Windows uses Nirmala UI.

## Tests
- `node factory/tests/facts-flow.test.mjs [--render]`: checks that every brand fact reaches the reel (contact, name,
  website / spoken closing line, product facts, missing facts, rules, banned words on voice and screen, Gujarat allowed,
  reel length, language and tone, lists, ticker, last-screen contact, post.md). Uses a copy of the facts and a hidden
  test reel; never changes real files. --render also renders stills + exports (a few minutes).
- 2026-11-27: ElevenLabs upgraded to Creator: voice mode switched to automatic (API, Raju, ~900 credits per reel). Nightly reels now go to "Ready for review" without a manual voice step.
