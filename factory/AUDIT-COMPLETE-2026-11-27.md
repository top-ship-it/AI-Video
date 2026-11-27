# Complete audit: dashboard, automation, reports and reel making (27 Nov 2026)

Earlier audits (`AUDIT-2026-11-26.md` for the dashboard, `AUDIT-BACKEND-2026-11-26.md` for the backend) are fixed and
tested. This audit adds what they didn't cover: what happens when things go wrong overnight, reports, and whether
**everything you taught me** actually reaches new reels.

Done today: **the logo is now transparent** (no dark box), with a soft shadow made from its own shape so it stays
readable on bright photos. New reels no longer draw the small "TOP GRILLS" corner text, so the corner shows only the lion
(checked with a real engine still, `factory/brand/logo-transparent-preview.png`). The two older reels keep their current
files (with the dark badge), because their corner text is baked into the render; making them transparent needs a re-render of about 2 hours each.

## Part A: errors, tasks, automation, reports
| # | Finding | Effect |
|---|---|---|
| A1 | **A missed 01:00 run is not made up.** If the laptop sleeps through 01:00 (more than 3 h), the 13:00 run never makes the new reel (only the main run may) | No reel that day; the next try is the following night |
| A2 | **The dashboard doesn't start by itself** when the laptop starts, and the laptop may sleep at night | Tonight's run only happens if the dashboard is open and the laptop is awake |
| A3 | **A failed Claude run writes no report** (not logged in, Pro usage limit reached, crash). Only the Claude engine page shows it | Automation → Run reports looks like "nothing happened" |
| A4 | **No time limit**: a Claude run or render that hangs blocks everything after it forever | The factory silently stops |
| A5 | **Pro usage limit**: when Claude's limit is reached the run fails and isn't tried again until the next slot | Lost day, no clear message |
| A6 | **Login expiry** (25 Dec) is not warned about in advance | Runs start failing on that day |
| A7 | The **Reel page doesn't show why a reel failed** or is "Needs fixing" (the error and problems are saved but not displayed) | You see "Failed" with no reason |
| A8 | **Overview doesn't show the latest report** or "what you need to do"; you have to open Automation | Easy to miss a reel waiting for your voice |
| A9 | Two separate run lists (Automation "Run history" = runner steps; Claude engine "Runs") | Confusing |
| A10 | Reports only append. There is no daily summary and no clean-up of old ones (14 days shown) | Fine for now |
| A11 | No notification when a reel needs your voice or is ready (only the dashboard) | You must check the dashboard |

## Part B: what you taught me vs what new reels actually use
| What you taught / we built | Where it lives | Used in new reels? |
|---|---|---|
| 20 scene templates (hook … outro) | factory engine | ✅ All 20, rotated through 8 formats |
| 6 themes, 6 caption styles, 6 transitions, 9 music tracks | factory engine | ✅ Least-used is picked each time |
| Contact on the last screen, 5 hashtags, keywords in the caption's first line | runner + brief | ✅ Checked automatically |
| No iron bars / "pinjra" / Mumbai, no competitor names | validator | ✅ Blocked |
| **Real photos in every scene** | engine photos | ⚠ Only **7 of the 13** photos are listed for Claude, so reels repeat the same photos. No video clips at all |
| Raw footage (`Top Grills Raw Footage`, 10 .MOV) and the website photo library | your folders | ❌ The .MOV files are empty cloud placeholders (0 bytes) and the website photo folder in Downloads no longer exists |
| **Sound effects**: 50 (Drive pack) + 21 (9000+ pack cuts) + 26 Mixkit | `audio/` | ❌ Only **10 fixed sounds** are ever used, always the same one per moment |
| **Style packs** learned from your reference reels (B&W cinematic, condensed titles) | Style Clone | ❌ Only used when you press "Use for next reel"; never rotated in automatically |
| **16 fonts** (Unbounded, Bebas Neue, Anton, Playfair …) | engine fonts | ❌ Only through style packs; every normal reel uses the same base font |
| Looks: B&W / warm grade, grain, bloom, vignette, halation, zoom punch | engine | ❌ Only through style packs |
| **BTS style** (music-led, beat cuts, title hero, slate words, light leaks, 2×2 grids, collage pop-ins, freeze-frame tags, depth titles, speed ramps, LED countdown, REC frame) | old Remotion reels (`src/reels/Bts*`) | ❌ Not in the factory: it only makes voice explainers |
| Talking-head effect packs (24 + 51 effects: glass widgets, orbit, phone fan …) | skills | ❌ Need a talking-head video; the factory has none |
| Approved caption look (Unbounded 900 caps, word pop, gold tile, ≤3 words, bottom) | old Remotion reel | ⚠ Similar "accent tile" style exists, but not that exact look or font |
| YouTube Shorts title + tags, Instagram alt text | taught on 20 Nov | ❌ `post.md` has only the Instagram caption |
| Logo in the upper corner | export | ✅ Now transparent |

## Part C: needs your decision
| # | Question |
|---|---|
| D1 | **Gujarat.** `facts.json` says "Architectural Safety Systems · Gujarat" with 8 Gujarat service hubs, and the **Hubs** template shows those 8 cities. You asked me to remove "Gujarat + Mumbai" from the first reel. Should reels **never** mention Gujarat or the cities (then the Hubs template is removed from rotation), or is showing the Gujarat cities fine? |
| D2 | Should the factory also make **music-led BTS reels** (no voice) from your raw footage? That needs the footage downloaded (the .MOV files are cloud placeholders) and a new "BTS" format in the engine. It is a big piece of work. |
| D3 | Re-render the two older reels so their logo is transparent too (about 2 h each)? |

## Suggested fix order
1. **Overnight safety**: A1 catch-up run, A3 reports for failed runs, A4 time limits, A5 usage-limit retry, A6 login warning,
   A7 show errors on the Reel page, A8 "Your to-do" + latest report on Overview, A9 one run list.
2. **Use everything taught, one by one**: all 13 photos in the catalogue; rotate sound effects from all packs (each moment
   gets the least-used fitting sound); rotate style packs, fonts and looks like themes; YouTube title/tags + alt text in `post.md`.
3. **Bigger additions** (after D1–D2): BTS format, video clips in scenes, the approved Unbounded caption look as a 7th caption style.
4. Before selling: the P1–P4 items from the backend audit.

## Fixed on 27 Nov 2026 (steps 1 and 2), tested on a throw-away test reel
- A1 make-up run: when a reel is overdue by half a day, any run makes it (tested: an 11:00 run now creates the new reel).
- A2 "Keep the laptop awake" (on; only while the dashboard runs the schedule; closing the lid still sleeps) and
  "Start the dashboard with Windows" (switch in Automation → Schedule, off until you turn it on).
- A3 every failed, stopped or silent Claude run, every failed render and every finished render adds a line to the run report.
- A4 time limits: Claude runs stop after 90 min, renders after 5 h (settings.engine.maxClaudeMinutes / maxRenderMinutes).
- A5 Claude usage limit: the run is retried after 60 min (max 3 times a day) and the report says so.
- A6–A8 Overview "Your to-do" (record voice, review, login problems or expiry within 5 days, failed runs, low disk) +
  "Latest report"; the Reel page shows why a reel failed or needs fixing. A9 the runner list is now "Reel steps history".
- Photos: all 13 in the catalogue, listed least-used first in each brief.
- Sounds: `factory/sfx/library.json`, 60 sounds in 12 roles from all three packs (new roles: price "ka-ching", logo "shine"),
  least-used per reel and levelled automatically (tested: every role used a different file than the last reel).
- Looks: style packs, 10 font pairs (incl. Unbounded caps) and 7 looks (clean, film, warm, cinematic, mono, glow, punchy)
  rotate like themes; the engine reads fonts/look from the spec (tested: Bebas Neue titles + warm look in real stills).
- post.md: Instagram alt text, YouTube Shorts title and YouTube tags (tested).
Still open: D1 Gujarat, D2 BTS reels, D3 re-render the two older reels; step 3 (BTS format, video clips, 7th caption style).
