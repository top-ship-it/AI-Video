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
- `research [--query "..."]` → starts a topic research job in `research/<date>-<query>/` (Claude runs the last30days skill, writes brief.md + topics.json); `research-add <folder>` checks the drafted topics and adds them to the bank **switched off** for the owner to review (Topic bank → "research" chip, **Find new topics** button). Settings: `settings.json` → `research`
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
- **Reel score (2026-12-11)**: the export step scores every reel out of 5, Creedom-style (`factory/scorecard.mjs` →
  `reels/<id>/scorecard.json` + `meta.scorecard`, dashboard → Reel score): Hook (0–3 s: movement, voice at once, payoff
  not a generic opener), Body (scenes ≤ 7 s, no voice pause > 1.5 s, no frozen picture), Close (voice over the end card,
  last line = a comment question), plus Pacing / Hook / Ending / Visuals / Audio, the one thing to fix first and the
  change since the last render. It never blocks a reel. `validate` warns about the hook and close before the voice is
  made; `node factory/run.mjs score <id>` re-scores. Rules come from what Creedom marked down on our posted reels.
- **Score gate (2026-12-11)**, settings.json `"scorecard": { "enforce": true, "target": 5, "maxRounds": 3,
  "improveRounds": 1, "creedom": false }`:
  1. `validate` refuses a generic opener without a payoff and a last line without a comment question (before the voice);
  2. the `data` stage predicts the score from the real word timings + scene windows (`predictReel`) and stops the reel
     as invalid until it reaches the target: Claude repairs it in the next run (max `maxRounds`, then it renders with
     the open points); the owner's own recordings are never changed, only spec fixes count for them;
  3. after export a reel under the target (own score, or Creedom's when `creedom.json` exists) gets an `improve-score`
     task once (`improveRounds`): `improve <id>` → re-made → re-scored. `creedom <id>` records Creedom's card.
  `"enforce": false` turns 1–2 back into warnings.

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

## Motion graphics only (2026-12-04)
- `settings.json` → `"visuals": "motion-graphics"` (and `images.enabled: false`): reels show NO photos and NO AI images.
  The owner saw AI pictures with broken faces and the same folder photos in every reel.
- What changes: the brief drops the photo list and the AI-image section and explains the drawn templates; the variety
  planner swaps `reveal` / `gallery` (photo templates) for drawn ones; `validate` stops any `tg/` or `gen/` picture,
  `spec.images`, `reveal`, `gallery` and cards without `draw`; the `images` stage does nothing; the engine copy of the
  spec is cleaned (`bg: "none"` everywhere, `photo: "none"` on blueprint / lines / rope, no card photos, thumbs or
  compare photos), so no template can fall back to a default photo.
- Engine: `blueprint`, `lines` and `rope` accept `"photo": "none"` (rope then draws a twisted steel cable close-up).
- Back to photos later: set `"visuals": "mixed"` (and `images.enabled: true` for AI images).

## Google Flow reels + the owner's own recordings first (2026-12-05)
**Your recordings first.** 11 of the 46 Gujarati recordings in `factory/voiceovers/gujarati/` say only confirmed
facts (`useAudio` on in topics.json). The topic picker (`scripts/variety.mjs`) now takes an unused one of those
first, so the reel uses the owner's own voice and ElevenLabs makes no voice (only the cheap word timing). The other
35 say ચારસો કિલો, સો ટકા, a 10-year warranty, નાયલોન or "cut in 10 seconds", so they stay off.
**Flow reels.** Google Flow (labs.google/flow, Veo) has no API and its credits only work on the Flow website, so:
`node factory/run.mjs flow-plan [--topic id] [--shots N]` (dashboard → Reels → **Flow reel**) picks a topic with a
clean recording, copies the recording in as `voice.mp3` + `script.md`, and writes `flow-prompts.md` / `flow.json`:
one Veo prompt per voice line (`factory/flow.mjs`: 9:16, 8 s, no close-up faces, no text, the invisible grill
described as thin cables; shots before Top Grills is named show an open balcony). The owner makes the clips in Flow,
uploads them on the reel page (**Upload Flow clips** → **Done**), and the clip-edit pipeline (CLIPS.md) cuts the reel to
the recording. The reel is a clip reel with `meta.flow: true`; its credits say "AI video made with Google Flow (Veo)".
Motion reels stay motion-graphics only; Flow clips are the one place AI video is used, checked clip by clip.
**Automatic clips (Gemini key).** Veo left the Gemini API on 22 Oct 2026; its replacement there is **Gemini Omni Flash**
(`gemini-omni-1.2-flash`, Interactions API). With `GEMINI_API_KEY` saved (same key as the AI images, billing on), the
Flow panel's **Generate clips** button runs `node factory/run.mjs flow-auto <reel>` (`factory/omni.mjs`): one 9:16, 6 s,
720p clip per shot into `clips/NN-omni.mp4`, about $0.07/s (~$3 a reel), capped by `settings.flowAuto.maxDollarsPerReel`
(5). Shots that already have a clip are skipped, so hand-made Flow clips and Omni clips mix. Billing/quota errors stop
the run (shown on the panel); Google's last odd reply is kept in `omni-last-error.json`. When every shot has a clip the
reel turns `clips-uploaded` and Claude edits it (Omni clips have AI sound: muted). Mock test: `node factory/tests/omni.test.mjs`.

**Automatic clips (ElevenLabs key, 18 Dec 2026).** The second provider of the same step: an ElevenLabs video model
(default **HappyWan**, `happy-wan`) with `ELEVENLABS_API_KEY`, the voice's key. Dashboard: Flow step → **Or let ElevenLabs
make them** → Generate clips; CLI: `node factory/run.mjs flow-auto <id> --provider elevenlabs` (or `settings.flowAuto.provider`).
Code: `factory/eleven-video.mjs` (`POST /v1/flows/video`, then `GET /v1/flows/video/{id}` until `content_url`).
- Clips land in `clips/NN-eleven.mp4`; the usual clip check, edit, captions, music and end card make the reel.
- Each prompt asks for one continuous take with no voice lines, music, text or logos (`generate_audio` off: the reel's
  voice and music carry it). Grill shots send `factory/house/material/material.jpg` as `@Image1` (real material).
- Paid in ElevenLabs credits and needs a **paid ElevenLabs plan** (a free plan refuses video). The voice uses the same
  credits, so the run stops before the account falls under `reserveCredits` (800), checked before every clip.
- Settings, all optional, in `settings.flowAuto.eleven`: `model`, `resolution` (720p), `seconds` (6), `maxClips` (10),
  `creditsPerSecond` (unknown until the first run: the run saves what it really cost in `flow.json` →
  `auto.creditsPerSecondSeen`; copy it here to get estimates), `maxCreditsPerReel` (a cap, used once the price is known),
  `reserveCredits`, `materialRef` (true).
- HappyWan was not in the ElevenLabs SDK's typed model list (v2.77); the factory calls the REST API directly. If
  ElevenLabs refuses the model id, set `model` to `bytedance-seedance-v2.5` or `veo-3.1-fast-generate-001`.
- Mock test (no key, no credits): `node factory/tests/eleven-video.test.mjs`.
**Concept shots (since 5 Dec 2026, owner: "no child with a balloon … make a conceptual and realistic script").** The
word-matched prompts missed the story, so `flow-plan` now stops at **needs-flow-prompts** and Claude writes the shots
as a film (`factory/FLOW.md`): a concept, one fixed cast, one place, one shot per story beat with subject / action /
camera / light / grill. `node factory/run.mjs flow-check <reel>` checks them (every voice line covered, no grill before
Top Grills is named, no close-up faces or text, no net/cage, banned claims), builds the prompts (cast looks word for
word in every prompt, so Flow keeps the same family) and writes `flow-prompts.md` → **uploading**. The dashboard starts
Claude right after **Flow reel**. Test: `node factory/tests/flow-plan.test.mjs`.
**No Flow credits: Antigravity pictures (15 Dec 2026, owner: "flow can't make clips, engine has to use gemini or
antigravity").** `node factory/picture-clips.mjs make <reel>` asks Google Antigravity (`agy`, the owner's Google AI Pro
sign-in) to draw one vertical 9:16 picture per shot with its image-generator (Nano Banana), from the shot's own Flow
prompt plus the same reference photos the robot attaches (main character, material). Pictures go to
`pictures/shot-NN.png` (reused on a rerun; `--redraw` draws again); ffmpeg moves a camera over each (push-in, pull-out,
pan or tilt read from the shot's camera line, eased, 8 s, 1080×1920) into `clips/NN<a>-antigravity.mp4`, where Flow takes
go. Then the reel is `clips-uploaded` (`meta.clipSource` "antigravity-pictures") and the normal clip edit runs. The
dashboard does it by itself when `settings.clipMaker` is `"pictures"`, or when the Flow robot stopped because the account
has too few credits (`settings.pictureClips.enabled: false` turns it off). About 1.5 min a picture, no Flow credits, no
API key. **Only the AI chosen in the dashboard's AI engine draws** (owner, 17 Dec 2026: "when AI is selected from AI
engine all the factory work should be completed by that AI only"): Codex with its image tool, Antigravity with Nano
Banana, Claude / Gemini / OpenCode / Copilot with whatever image tool they have; no other AI stands in and
`settings.pictureClips.drawer` no longer pins one (`askAgent` in picture-clips.mjs runs any of the six headless). People
stand still in a picture, so Flow stays first when it has credits. Test:
`node factory/tests/picture-clips.test.mjs`.

## Topic mix: buyer topics at least every other reel (2026-12-05)
Owner: "why are all scripts for festivals only? there should be more topics for customer attraction". The picker
(`scripts/variety.mjs` suggest) puts every topic in a group: **story** (Gujarati home life, festivals), **child**
(child & pet safety) or **buyer** (price, proof, myths, quality, comparisons, how it works). After a story/child reel the
next one is a buyer topic, and story + child take at most 2 of the last 4 reels (all reel kinds count, by creation
time). Inside a group: least-used category first, then the owner's clean recordings, then the language's own topics.
Festival topics have `season: ["MM-DD","MM-DD"]` in topics.json (Holi Feb 10–Mar 31, Diwali Oct 1–Nov 20, Uttarayan
Dec 20–Jan 16, monsoon Jun–Sep …) and are only picked then; `flow-plan` follows the season too. New category
**Buyer Questions & Proof** (9 topics): exact price for your balcony, comment your size, cost per year over the 20-year
life, 80 sq ft minimum, windows (khidki), 8 places it fits, why we refuse SS 304, the truth about a cheap quote, iron
vs invisible grill.

## The owner's recordings are final (2026-12-05)
Owner: "there are so many voices and scripts in the folder, I want to use them one by one for Flow videos", then later
the same day: "don't cut anything from my audio or script, I finalised all of them". So every one of the 46 Gujarati
recordings is used **exactly as recorded** (`voiceover.final: true` in topics.json): never cut, shortened or reworded,
even where it says something the brand rules ban (ચારસો કિલો, સો ટકા …). Brand rules and banned words still apply to every
text Claude adds on screen, and `validate` skips only the recorded voice (`ownerVoice` in run.mjs).
`scripts/clean_recordings.mjs` and the cut copies in `factory/voiceovers/gujarati/clean/` are kept but no longer used.
`flow-plan` takes them one by one (in season, unused) following the topic mix; `group: "buyer"` on a topic marks a
recording that answers an objection or shows the process.

## Story reels: a cartoon family drawn in code (2026-12-05)
`node factory/run.mjs new --story [--topic id]` starts a STORY reel: a narrator tells a short family story and the
picture changes with every phrase (2–4 s each), title bar on top, captions below (like the cartoon story reels on
Instagram). No API, no AI images: the engine draws everything (`scenes/tg-story.ts`, people in `_people.ts`, rooms
in `_sets.ts`). The cast is fixed so every reel looks the same: dad (teal shirt), mom (pink saree), child (yellow tee),
grandpa (white kurta), grandma (maroon saree). 12 poses, 9 faces, blinking, talking mouths, walking.
Scene params: `set` (balcony, living, building, city, kitchen), `time` (day, sunset, night), `grill` (none, iron =
rusty cage, invisible = steel cables), `cast[{ who, x, pose, face, flip, talk, hold, scale, at, enter, changes, walkTo }]`,
`props`, `bubble{ who, kind, icons | text, at }` (icons from the icon library), `fx` (fire, rain, hearts, sparkle,
shock), `camera` (push, pull, pan, none). spec.json: `"mode": "story"`, `"story": { "title", "accent" }`.
The check validates every name, cue word and bubble icon, warns when a picture holds over 6.5 s, and skips the
grade / transition / icons-scene warnings that don't apply to stories. Story pictures hide the facts ticker and
embers. First reel: `2026-12-05-high-rise-kids` (Gujarati, Ravi Bhai). Story reels are made on request only (not in
the nightly mix yet).
Caption fix with it: the orange marker / tile behind the live word now grows to fit the word's real glyph height,
so Gujarati and Hindi marks above the line (ી, ે, ં) no longer vanish dark-on-black.

## Scenes follow the script + animated icons (2026-12-04)
The variety planner's scene list is only a starting idea: the brief ("Scenes follow the script") tells Claude to write
the voice first and give every beat the scene that shows its words. New template `icons`
(`motion-as-code/app/src/scenes/tg-icons.ts`, icon library `_icons.ts`, 30 icons): 1–4 line-drawn objects draw
themselves with the pen + spark on their cue words, then keep moving (flap, sway, buzz, tick, pulse, shimmer); tick /
cross marks, arrow / plus / VS between two. Params: `title, kicker, link, items[{ icon, label, at, mark }]`.
The check (`validate`) errors on an unknown icon and warns on: an icon without a cue word, a stats / gauge / price
scene with no spoken number, a compare scene with no comparison word, a 5+ scene reel with no icons scene.
Add an icon: one entry in `_icons.ts` (polylines in a 100x100 box, `lines` + `accent` + `motion`); the check reads
the list from the engine. Preview: `factory/templates/previews/icons.jpg`.

## 3D hero words, 3D cables, modern captions (2026-12-04)
The 3D engine draws the important words as real 3D letters (canvas-shaped text stacked in depth, so Gujarati and
Hindi work): hook title, seal big, gauge slam, reveal words, one statement line, rope big, outro brand
(`display(..., { hero: true })`, code in `motion-as-code/app/src/scenes/tg-3d.ts`). Other titles and all captions stay
flat with a blur-into-focus entrance and a gradient. The `rope` scene shows a real 3D steel wire rope (6 strands × 7
wires, chrome) and a 3D close-up in the lens. Per scene: `params.titles3d: false`, `params.rope3d: false`.
New reels rotate only through modern caption styles (keyword-stack most often) and pick a style pack on most reels,
the Top Grills website packs (site-reel-1, site-reel-5) twice as often (`scripts/variety.mjs`).

## Second engine: HyperFrames (2026-12-04)
- `engines/hyperframes/` holds HyperFrames (heygen-com/hyperframes, **Apache-2.0**) installed from npm, plus GSAP. Not copied
  into our code: update with `npm install hyperframes@latest` in that folder. Telemetry and update checks are switched off.
- `scripts/hf_build.mjs <reel dir>` turns the same `spec.json` (all 19 templates, `at` words, cues, themes, style packs,
  grades, transitions, karaoke caption styles, ticker) into a HyperFrames page `<reel>/hf/index.html`, renders it with
  headless Chrome and puts the factory's own `mix.wav` on it. Flat 2D motion graphics: no 3D rope, bloom or motion blur.
- Use it per reel with `"engine": "hyperframes"` in spec.json (or recipe.json), or for every reel with
  `"engine": "hyperframes"` in settings.json. Default stays `motion-as-code`. The runner's stills and render stages switch;
  every other stage (voice, align, mix, export, logo, post.md) is the same.
- Why: a render takes minutes instead of 1–2 hours, so it suits quick topical reels, redo requests and slower machines
  (client installs). Remotion was not added (its licence forbids reselling a copy, and it needs a company licence above
  3 people); Motion Canvas was not added (no headless render, no stable release since Dec 2024).

## Fresh pictures: AI images + drawn infographics (2026-12-04)
- The owner saw the same 13 photos in every reel. Now each reel uses **at most 2–3 real photos** (product proof), and
  validate refuses a photo used in 2 of the last 4 reels.
- **AI images per script**: spec.json `"images": { "<name>": "<prompt>" }`, used as `gen/<reel>/<name>.jpg`. New stage
  `images` (after validate) runs `scripts/gen_image.mjs`: Google Gemini when GEMINI_API_KEY is set (dashboard → API
  keys, with a free Test button), else the free Pollinations service (no key; lower resolution, 1 image per 45 s, its
  corner mark is cropped), else a least-used real photo. Settings `images`: enabled, provider (auto | gemini |
  pollinations | off), model, maxPerReel (6). Files in motion-as-code/app/public/gen/ (not in git). Calls are logged
  on the Usage page.
- **Drawn infographic backgrounds**: any template with `"bg": "none"` draws a theme gradient, a drifting light and
  glinting vertical cables instead of a photo (engine tg-kit `drawnBackdrop`).
- Render fix: on Windows the engine's browser uses ANGLE d3d11 (the default fallback lost the GPU on video readback:
  "readFinish: fence wait failed"). Renders started outside the dashboard now show live frames / time left on the
  Overview and the reel page.

## Any AI can run the factory (2026-12-11)
Dashboard → **AI engine** (was "Claude engine"): pick which AI makes the reels, **one at a time** (`settings.engine.agent`).
| AI | Program (npm) | Account sign-in from the dashboard | API key (API keys page) |
|---|---|---|---|
| Claude Code (default) | `@anthropic-ai/claude-code` | claude.ai link + code (as before) | `ANTHROPIC_API_KEY` |
| ChatGPT (Codex CLI) | `@openai/codex` | link + one-time code (`codex login --device-auth`) | `OPENAI_API_KEY` |
| Google Gemini CLI | `@google/gemini-cli` | a Gemini window opens on this computer (Google login) | `GEMINI_API_KEY` |
| OpenCode (any provider) | `@opencode/cli` | an OpenCode window opens (`opencode auth login`) | OpenRouter / OpenAI / Anthropic / Gemini / Groq / DeepSeek key + model `provider/model` |
| GitHub Copilot CLI | `@github/copilot` | link + one-time code (`copilot login --device-code`) | `COPILOT_GITHUB_TOKEN` (fine-grained, "Copilot Requests") |
- Code: `dashboard/agents.ts` (per-AI install, status, sign-in, run command, output → live feed), `dashboard/engine.ts`
  (`startAgent`, sign-in / sign-out / **Install now** via `npm install -g`). Per AI: `settings.engine.agents.<id>` =
  `{ auth: account | api-key, model, access }` (Codex only: `access` sandbox (default) or full).
- Every AI gets the same `prompts/factory-run.md`; non-Claude AIs get a short note in front (read `.claude/skills/*/SKILL.md`
  themselves, look at every image, never touch `.env.local`).
- Only Claude can run from the Claude desktop app's schedule: choosing another AI moves the schedule to **This dashboard**.
- Safety: Claude Code is blocked from `.env.local` by its tool rules; Copilot gets `--deny-tool read(.env.local)`; Codex
  (sandbox), Gemini and OpenCode are only *told* not to read it. Unknown output lines show as log lines, never crash a run.
- Usage limits of any AI are recognised (Codex "Try again at 3:20 PM" too) and retried like Claude's.
- Not yet tried with a real reel on Codex / Gemini / OpenCode / Copilot (none installed on 11 Dec 2026): the first run of
  each should be watched on the AI engine page. Image review quality differs per AI.

## Drama reels: acted stories with feelings in the voices (17 Dec 2026)
The owner sent five reference reels (16 Dec 2026: "new motion graphics, new concept, new style, new voice with
emotions … with any AI"). The factory studied them (boards, transcripts, pitch/pace/pause numbers:
`factory/drama/LEARNED.md`, `style.json`) and can now make them: the recipe is `factory/DRAMA.md`, the code
`scripts/drama.mjs`, the commands `run.mjs drama-new` and `run.mjs drama check|draw|layers|voice|stills|render <id>`, and the
planner gives any AI a `drama-reel` task. New: every line acted on its own with eleven_v3 + an emotion tag and joined
with written pauses; the factory then measures the acting (pitch range, pace) and listens (speech-to-text) and re-acts a
garbled line; new motion blocks (cables over a view, printed-cable macro, equal-gap measure, quotation sheet, warranty
rings from facts, polaroid); two-tier captions; navy end card; music ducked, dropped and swelled per beat, -14 LUFS.
Test reel (17 Dec 2026): a 52 s toy-car drama, `factory/drama/references/test-toycar-1fps.jpg`.

## Tests
- `bun factory/tests/agents.test.ts`: the AI-engine adapters (status, sign-in link + code, run commands, output of all
  five CLIs, the .cmd shim on Windows). Runs no AI.
- `node factory/tests/facts-flow.test.mjs [--render]`: checks that every brand fact reaches the reel (contact, name,
  website / spoken closing line, product facts, missing facts, rules, banned words on voice and screen, Gujarat allowed,
  reel length, language and tone, lists, ticker, last-screen contact, post.md). Uses a copy of the facts and a hidden
  test reel; never changes real files. --render also renders stills + exports (a few minutes).
- `bun factory/tests/dashboard-ui.test.ts`: the dashboard's phone pass (slim reel lists for the badges and Reels page,
  the phone bottom bar and menu, 44 px taps, 16 px inputs, palette, relative links). Starts no server.
- `node factory/tests/eleven-video.test.mjs`: ElevenLabs video clips against a fake ElevenLabs (request, polling, download,
  plan / key / credit refusals, the material reference picture). Spends nothing.
- `node factory/tests/picture-clips.test.mjs`: clips from Antigravity pictures (camera moves, the request, when the
  dashboard draws instead of Flow, one real ffmpeg clip). Calls no AI.
- `node factory/tests/drama.test.mjs`: drama reels (DRAMA.md): the formula and the website facts the check refuses,
  timing from the acted voice, the listening score, the acting numbers, and the page build (with FACTORY_ROOT pointing at
  a folder where engines/hyperframes is installed). Calls no AI.
- `bun factory/tests/motion-cards.test.ts`: the motion cards (Creator Motion 70 skill in `.agents/skills/`, CLIPS.md
  "Motion cards"): 77 designs, the top_grills theme, the edit checks (sample words, retired looks, proof cards, overlap),
  the wiring into validate / render / face check, and one card drawn in a headless browser (skipped without one).
- 2026-11-27: ElevenLabs upgraded to Creator: voice mode switched to automatic (API, Raju, ~900 credits per reel). Nightly reels now go to "Ready for review" without a manual voice step.
