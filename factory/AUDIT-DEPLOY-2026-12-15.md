# Deployment audit, 15 Dec 2026

Asked: "prepare a zip file for deployment if everything is perfect now; check before making zip that all functionality and
code is perfect or not". Checked on main (`D:\AI Video`, HEAD 361389d) plus this branch's fix. Result: **nothing blocking is
left**. One portability bug was fixed (below). Several should-fix items need the owner's decision; none of them stops the
factory from running.

## What was checked

| Check | Result |
|---|---|
| Full test suite in main (all 10 files in `factory/tests`, bun + node, dashboard tests included) | **10 / 10 pass** |
| Dashboard preview on port 4401 (main's code and reels, preview mode, own password file; the owner's :4321 untouched) | All 14 pages load (Overview, Reels, Approved, Removed, Topic bank, Style Clone, Templates, Music, Variety, Brand facts, AI engine, Automation, API keys, Usage & logs) and 3 reel pages. No console errors, no server errors. |
| `node factory/run.mjs validate 2026-12-15-flow-gu-bungalow` (status: ready) | exit 0, `errors: []`, `warnings: []`, 12 shots, 34.3 s |
| Relative imports in the 81 tracked `.mjs/.ts/.tsx` files | all resolve |
| `node --check` on every tracked `.mjs`; `py_compile` on every tracked `.py` | all pass |
| Secrets in tracked files (Anthropic / OpenAI / Google / Meta / GitHub key shapes, private keys, auth / cookie files) | none (only `.env.example`) |
| Test agency name and phone numbers in tracked files and commit messages | none. The only number match is Top Grills' own phone in `IG-EFFECTS.md`. |
| Hard-coded paths to this PC | one in running code (fixed); the rest are comments or old data, listed below |

## Blocking

None left.

- **Fixed (commit dd3243e):** `factory/run.mjs` started bun from `C:\Users\Manthan\AppData\...\bun.exe` on Windows. On any other
  PC every Motion-as-Code still and render would fail. It now uses `BUN_EXE`, then the current user's own winget install
  (`%LOCALAPPDATA%`), then `bun` on the PATH.

## Should fix (the owner decides)

1. **Removed reels deleted for good: no automatic purge in the code.**
   - `run.mjs cleanup` (the dashboard's Storage card) skips every folder whose name starts with `_`, so it never touches
     `factory/reels/_removed`. It only deletes `master.mp4` and `mix.wav` of reels with status `posted` more than
     `storage.keepMasterDays` (14) days ago. No reel is `posted` today, so the cleanup could delete nothing.
   - The only code that deletes a removed reel is `DELETE /api/reels-removed/<id>` (`server.ts` ~line 636). The dashboard calls it
     from the "Delete for good" button on one card at a time, after a confirmation dialog. Nothing calls it on a timer or in a loop.
   - **Evidence that something outside the dashboard did it:** the one reel left in `_removed`,
     `2026-12-15-flow-gu-falling-objects-20261215-1522`, has no `removedAt` in its `meta.json`, and its name uses a
     `-YYYYMMDD-HHMM` suffix. The dashboard's Remove button always writes `removedAt` and uses `-2`, `-3` … suffixes, so this
     folder was moved by hand or by a script. `_removed` itself last changed at **15:22:32 IST**, 12 s after that folder
     arrived. Something else changed the folder at that moment, which fits the other removed reels (the Diwali, Holi and
     objection reels that sessions had listed there) being deleted then.
   - The session transcripts contain that suffixed folder name only in **"Reel factory dashboard: mobile UI/UX + full test"**
     (worktree `lucid-gauss-d376e9`). It is the most likely place to look. This is not proof: a transcript search cannot show the
     exact command.
   - Suggested fix (needs OK): write every "Delete for good" to a log (`factory/runs/deletes.jsonl`: who, when, which reel, size),
     and refuse it when the request does not come from the dashboard page (an AI running `curl` should not be able to purge).
2. **Face check fails open on a new PC.** When `scripts/face_cover_check.py` cannot run (no `tools/effects-venv`, no MediaPipe),
   `machineCheck` only adds a *warning*, so "faces are never covered" is not enforced there. Suggest: make it an error, or make
   the install script check the venv. That changes behaviour, so it needs the owner's OK.
3. **The 45–60 s rule is a default, not a hard rule.** Reels made from an owner recording are given the recording's own length
   (`run.mjs` ~line 2054, because the owner's recordings are used as recorded and never cut). The ready Bungalow reel is 34.3 s and
   passes `validate`. This is consistent with the recordings rule, but the docs say "45–60 s, validator enforces". Decide which
   rule wins and write it down.
4. **The cable print "TopGrills 2.5 MM SS Wire 316" is not checked anywhere in the code.** The real-material rule is enforced
   by the look: the `MATERIAL` prompt text, the `WRONG_MATERIAL` regex and the material photo in `factory/house/material`.
   Flow cannot draw readable print, so a check would mostly be a prompt line.
5. **Main has uncommitted code edits** in `factory/run.mjs` (an approved re-run keeps its reviewed stills), `factory/flow.mjs`
   (window reels: window wording, no balcony material photo) and `scripts/clip_render.mjs` (the house overlay's ffmpeg input
   index, which looks like a real bug fix). They are **not in the zip**, which is built from committed code. Whoever made them
   should commit them on a branch.
6. **`deploy/make_zip.py` (the VPS zip) conflicts with today's exclusion rules.** It packs the owner's voiceover recordings, the
   house reference reel and the working-tree `settings.json`. That is fine for the owner's own VPS, but not for another client's
   install. The client zip below was built separately and leaves those files out.
7. `scripts/stills.mjs` imports `@remotion/renderer` and `@remotion/bundler`, which are not in `package.json`. They come in
   through `@remotion/cli`. This is legacy Remotion, which the factory does not use.
8. Hard-coded `D:\AI Video` appears only in comments ("Usage (from D:\AI Video)"), in the `video` field of 9 old
   `factory/styles/*/analysis.json` files (data, never opened again), and in one test fixture. None of these breaks an install.
   `.claude/launch.json` (not tracked) has this PC's bun path, but it only matters for the Claude desktop preview.
9. `factory/tests/facts-flow.test.mjs` copies the owner's reel `2026-11-26-ss316-vs-ss304`, so it fails on a fresh install
   (and in worktrees). It should build its test reel from files kept in `factory/tests/`. Until then, INSTALL.md says to skip it.

## Fine: where each saved rule is enforced

| Rule | Enforced in |
|---|---|
| Clip / Flow reels only; `new` blocked without `--template` | `run.mjs` `cmdNew` (~line 2287): throws without `--template` |
| 5/5 scorecard gate | before the voice: `run.mjs` ~line 796 (`predictReel`, target 5 from `scoreCfg`, fixable problems mark the reel `invalid`); after the render: final check ~line 1317 (score below target is a problem). `REEL_SCORECARD_ENFORCE=0` turns it off. |
| Close rule: no silent tail over 2.5 s, plus a save / send ask | `scorecard.mjs` `SILENT_TAIL_S = 2.5`, `SHARE_ASK`; `run.mjs validateClips` ~lines 1815–1825 (errors; for the owner's recordings the ask must be on screen) |
| No checklist or stepper card | `run.mjs validateClips` ~lines 1752–1754 (errors) |
| Faces never covered | `faceCover` → `scripts/face_cover_check.py`, run in `machineCheck` (final check) and `approve-render` (draft). See should-fix 2. |
| Fresh words every reel | `repeatedWords` (21 days, >25 % of the shorter list, at least 3 words): errors in `validateClips` (~line 1765) and `machineCheck` |
| Reels 45–60 s | default `[45, 60]` in `cmdNew` / `clips-new`; `validateClips` ~line 1742 and `machineCheck` ~line 1193 error below the asked length. Recording reels: see should-fix 3. |
| Claims: 7-year service warranty, stainless track (never "aluminium"), banned caption words | `scripts/voice_check.mjs claimProblems` with `warrantyYears` (default 7) and `facts.json bannedWords` (400 kg, ચારસો કિલો, 10-year warranty, nylon / નાયલોન, 100 %, aluminium in English, Gujarati and Hindi …); run on scripts (`scriptClaims`), on the transcribed voice (`checkVoice`) and on screen text |
| Real material | `flow.mjs` `MATERIAL`, `WRONG_MATERIAL` (checkPlan errors), material photo as an ingredient (`shotIngredients`). The print text: see should-fix 4. |
| Premium cast, village cues refused | `flow.mjs checkPlan`: `VILLAGE`, `TRADITIONAL`, `VILLAGE_PLACE` regexes are errors; prompts say "premium modern" homes |
| The chosen AI engine runs each step | `dashboard/engine.ts agentId()` (`settings.engine.agent`) → `agents.ts` adapters; `run.mjs ai()` names it in notes; `picture-clips.mjs pictureDrawer` uses the chosen AI when it can draw. No step starts the `claude` CLI directly. |

## Deployment zip

`D:\AI Video\dist\reel-factory-client-2026-12-15.zip` (main checkout; `dist/` is not in git). Built from this branch's
committed files, not from main's working tree, so main's uncommitted edits and the owner's live `settings.json` are not in
it. It also holds the motion-as-code engine at its pinned commit (e57c870), the two public MediaPipe models, a clean default
`factory/settings.json` (automation and the Flow robot off, no owner clip list), `INSTALL.md`, `EXCLUDED.md` and
`MANIFEST.txt`. Before writing, the builder refused any file with a key-shaped string, the test agency's name or numbers, or
this PC's user path in code.

Checked after building: the zip tests clean (`testzip`), and none of the excluded paths is inside. Unpacked into an empty folder
(packages linked from main), `run.mjs status` and `validate` work and 9 of the 10 test files pass. `facts-flow` fails there
as expected (should-fix 9).
