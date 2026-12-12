# Top Grills Instagram editing: effects catalogue

Source: all 16 reels on instagram.com/topgrillsindia, fetched 2026-12-09 and checked frame by frame at 30 fps.
Each effect lists how many of the 16 reels use it, then a recipe.
Positions are % of a 1080x1920 frame; times are frames at 30 fps; colours are sampled from compressed frames, so they are close, not exact.
"Factory" says whether the clip renderer (`scripts/clip_render.mjs`) can do it today.

The account has used one editing template since about November; most reels follow it.

**Built 2026-12-09** (`"captions": "house"`, see CLIPS.md "The house edit"; `scripts/house_overlay.py`):
- three-row caption with all four hero entries, and the script accent word;
- logo watermark and end card;
- light leak (short and long), smear (horizontal and vertical) and blur-cut;
- face bubble with a ring;
- glass cards (checklist with ✓/× and strikethrough, call-to-action pill, stepper, equation, status rows) and callout pills.

Not built yet:
- spin, slice-panel and zoom-through cuts;
- callouts that follow moving footage;
- icon and coin badges, comparison tiles, the ₹ counter;
- the older reels' stickers, splatter and blue insert scenes.

The "Factory" notes below describe the state before this build.
The 4 oldest reels (De…) add motion-graphic inserts and stickers.

## 1. Captions: the house style (16/16)

**Three-row hero caption.** Factory: partly (behind-text lockups and `word` captions exist, but not this layout or this entry).
- **Lead line:** white, lowercase, Poppins SemiBold, about 2–2.5 % of the frame height. Left-aligned to the hero's left edge, about 0.5 % above it.
- **Hero:** 1–2 key words, UPPERCASE, Poppins ExtraBold/Black.
  - Cap height about 4–7 % of the frame height; width up to about 84 % of the frame.
  - Never enlarged to fill the width: a short word like "KAL" stays small.
- **Hero colour:** vertical gradient with a soft dark shadow (0 2–4 px, 6–8 px blur, black at about 40 %) and a faint glow in the accent colour.
  - Cyan: #2EFDF9 / #41FAFC at the top to #A8FCFF / #DEFFFC at the bottom.
  - Mint (the newest reels): #54FFD6 at the top to #B1FFF6 at the bottom.
- **Tail line:** same style as the lead line, right-aligned to the hero's right edge, just below it.
- **Position:** hero centre at about 62–72 % of the frame height. It moves to the top band (10–20 %) when hands or the body fill the lower half.
- **Timing:** each word appears as it is spoken. The caption stays on across hard cuts and is replaced when the next phrase starts.
  - Exit: a hard cut, or the whole block fading over 3 frames with a little blur.
- **On b-roll with no presenter:** one small white lowercase word at a time, centred at about 60 %, about 3 % of the frame height.

**Hero entry, used for every hero word (16/16).** Factory: no.
- **Feathered wipe** (most common): a mask moves left to right over 4–7 frames. Its leading edge is blurred (about 12 px) and feathered over about 15–30 % of the word's width.
- **Per-letter blur** (reels DgR1/DgU3): letters 1 frame apart, each fading in from opacity 0 and blur 10 px over about 4 frames.
- **Blur pop** (reel Dgrp and small words): the whole word goes from opacity 0 and blur about 12 px to sharp over 2–3 frames, drifting up about 1 %.
- **Smear slide** (first word, after a whip, the phone number): starts about 25 % of the width off to the side with a horizontal smear and lands in 2–5 frames.

**Script accent word (6/16).** Factory: no.
- A white handwritten script word ("Grill", "gharo me", "free", "Option"), Great Vibes style.
- About 60 % of the hero's height, 60–100 % opacity, overlapping the hero's lower right by about 30 %.
- Fades in over 2–6 frames, or writes on like a pen over 10–12 frames, about 10–15 frames after the hero lands.

**Others:**
- Small uppercase cyan full-line caption (2/16).
- Strikethrough drawn across the hero: white, about 6 px, round caps, left to right over 5 frames, 1 % overshoot (2/16).
- Yellow second highlight colour #F2EE1E with a navy outline (1/16).
- Condensed 3D skin: Bebas/Anton style, cyan→blue gradient, navy outline plus a 4 px extrusion, smear-slide entry, white sheen sweep (1/16).

## 2. Always on (16/16)

**Logo watermark.** Factory: no.
- The lion plus "TOPGRILLS", top-right: x 81–96 %, y 0–11 %, about 8–16 % of the width.
- Always on top; it fades only in the last dip or leak.

**End card.** Factory: no.
- Background: cream #F6F2EA–#F7F4EC, with a soft radial centre.
- Lion emblem about 42–45 % wide, centred at about 32–40 % height. "TOPGRILLS" in #3A3A3A bold, embossed. The logo pushes in about 3–5 % over the card.
- Pin icon pops in, then the address types on: "601, CAPITOL ICON SARGASAN / GANDHINAGAR".
  - Poppins Bold caps, 1–2 characters per frame.
  - Left-aligned while typing, centred on 2 lines when done.
- Phone icon, then "7487970605" types on at 1 digit per 1–2 frames.
- Entry: a warm leak (the logo's colour settles sepia → maroon → navy over about 6–15 frames), a dip to black, a whip slide or a hard cut.
- Length about 3–5 s.

## 3. Presenter over b-roll

**Round face bubble (picture in picture, 9/16).** Factory: no.
- The presenter's talking clip plays in a circle on top of full-frame b-roll.
- Size 22–40 % of the width. Usual position: top-right (centre about 76–78 % x, 22 % y). Also top-centre or right-middle.
- Rim: none, or white about 4–6 px.
- Entry: fades in over 3 frames (with a scale of about 92→100 % or with blur), or arrives inside the transition.
- It stays on across hard b-roll cuts, and the clip inside can cut to another take.
- Exit: carried off by a whip or a blur dissolve.

**Jump cuts (16/16).** Factory: yes (`punch` and `pull` moves).
- Tight ↔ wide framing on the same take (about 115–160 %) at phrase breaks.

**Noun-length b-roll inserts (newest reels).** Factory: yes (edit plan timing).
- Each insert lasts as long as the spoken noun, 15–45 frames.

## 4. Dark glass cards (8/16): the newest template. Factory: no

**Panel:**
- Position: top-left, x 3.5–78 % (x 5–50 % beside a bubble), y from about 6 %; or a 23–27 % wide corner card.
- Fill #1F2A2C–#3A4246 at 80–88 % opacity, radius about 2–3 % of the width.
- 1 px border in the accent colour at about 35 %.
- Title: accent colour, uppercase, bold, letter-spacing about 0.12–0.15 em, with a 1 px divider below.
- Entry: from a pale, blurred state (white overlay plus about 12 px blur) to sharp over 3–6 frames. Exit: the reverse, or gone on a cut.
- Each item appears on its spoken word, fading in over 2–4 frames.

**Variants:**
- **Checklist:** retired for new reels (owner, 12 Dec 2026, the "NOT JUST BALCONIES" ticked card): validate refuses it.
  - Ticks can pop in 2 frames apart at the end.
- **Negative list:** grey outlined circles turn red (#E5484D) with an ×, and the labels get a strikethrough and go grey, in 1–2 frames.
- **Stepper:** retired for new reels (owner, 12 Dec 2026: the "4 ANSWERS" card covered the main character's face): validate refuses it. Was 3–5 numbered nodes joined by a line.
  - Inactive: dark node with a #4F5759 ring. Active: accent fill with a glow. Done: accent fill with ✓.
  - When a step advances: the line fills left to right over 3 frames, the node fills in 1 frame, and the label fades in over 3 frames.
  - It advances on the cut to the matching b-roll.
  - Top-strip version: 3 pills, each 21 % × 4.5 %, at y 4–8.5 %.
- **Equation:** accent-outlined pills with icons ("FITTINGS + TRACK + WIRE"), each on its own b-roll cut, then "= INVISIBLE GRILL ✓".
- **Status rows:** icon and label, with a right-aligned pill "DIKHTA HAI ✓" (accent) or "NAHI DIKHTA ×" (red #E0566A).
- **Comparison:** two tiles with ₹ fill bars that grow over about 5 frames, "SASTA/EXPENSIVE" tags, and a "vs" circle that flips to "?".
- **Spec card:** a header, a cross-section icon, and label/value rows ("WIRE 1.5 mm").
- **Call-to-action pill:** "→ ASK THE MANUFACTURER" or "CONTACT KIJIYE", accent outline on a dark teal fill.

**Callout pill with a leader line (5/16).** Factory: no.
- Build: an accent dot (about 1.2 % of the width, glowing), then a 1–2 px line that draws to the label over 2–6 frames, then the "• LABEL" pill.
- The pill: dark fill, accent outline, white bold uppercase.
- In 3 reels it is pinned to the object and moves with the footage (needs tracking).

**Icon badges (1/16).**
- A row of 3 dark frosted circles, each about 20 % wide.
- A cyan ring draws 0→360° over 8 frames, then a line icon appears with a white label underneath.

**Coin badges with a pill (1/16).**
- A numbered disc flips in like a coin over 3 frames.
- Then a cyan pill grows to the right out of it over 9 frames.

## 5. Transitions

| Transition | Reels | Recipe | Factory |
|---|---|---|---|
| Light leak | 15/16 | **Short (5–8 frames):** the out-clip washes to cream #FFE2B0 / #F6E8D2 in 2 frames, with orange #F2B27A rising from the bottom or right; cut at the peak; the in-clip has an orange-then-magenta cast that fades over 3–6 frames. **Long (14–20 frames):** a magenta #B868C8 glow at the edge, then yellow #F2C440 rising, then a peach wash, then the cut. Overlays usually leave on a leak. | no (motion engine only) |
| Whip / smear | 10/16 | The out-clip gets 1–2 frames of directional blur (about 60–100 px). The in-clip starts offset about 30 % with a smear and settles over 5–8 frames. Horizontal, vertical or diagonal. | yes (`whip`): check the look |
| Blur dissolve | 4/16 | The out-clip blurs 0→25–30 px over 3–5 frames, captions and bubble included; cut; the in-clip goes 30→0 px over 4–5 frames. | partly (`blur`) |
| Zoom-blur push | 5/16 | Scale 1→1.5–2 with radial blur over 5–6 frames, then a cut. Variants: mirrored edges; the in-clip zooming out from 250–300 %. | partly (`zoom`) |
| Dip / fade to black | 5/16 | 4–12 frames down, 1–3 frames of black, 5–12 frames up. | yes (`dip`, `fade`) |
| Defocus open | 3/16 | The first 8 frames go from 15 px blur to 0 and from 108 % scale to 100 %. | no |
| Spin | 1/16 | About 180° of rotation with radial blur, 12 frames. | no |
| Slice panels | 1/16 | White seams; the panels slide apart to reveal the next shot; 12 frames. | no |

## 6. Motion-graphic inserts (older reels, 3/16). Factory: the motion engine has related scenes

- **Bokeh-blue product scene:**
  - Navy #16305E→#1B3A6B background with blurred teal #2BB8C4 blobs and slowly turning arc lines.
  - The grill picture on a glowing disc.
  - Title: a white word on a navy→teal gradient box, sliding in with blur over 4 frames, then drifting; a glint sweeps across it.
- **Chart scene:**
  - A navy→white gradient background with a baseline that draws on.
  - PRICE vs VALUE bars grow up over 5 frames.
  - A ❌/✅ card.
- **Thumbnail list:** white-rimmed rounded photos, each with a label, fading in on cue.
- **₹ counter:** the number counts up with ease-out over about 1.6 s.

## 7. Older-reel extras (1–3 reels each). Factory: mostly no

- **Stickers:** wallet, STOP "RISK", SAFETY tag, ✓ figure, house, photo cut-outs.
  - 12–25 % of the width, at the hero's upper-right, usually behind its letters.
  - Scale 10 %→105 %→100 % over 4–6 frames, then a slow wobble.
- **Words or cards behind the head:** words, a photo card at y 2–36 %, a money burst. Factory: yes (behind-text).
- **Gradient highlight-bar list:** a white term on a navy→teal bar about 4 % tall that wipes in over 10–12 frames; rows 4.5 % apart.
- **Navy box wiping in under stacked uppercase terms.**
- **A yellow line drawn across the frame.**
- **A red ink-splatter takeover.**
- **A grey desaturation with a red 🚫 "NAHI!" pop.**
- **Rounded photo cards in the top third** during the hook: they blur in, with a slow Ken Burns move.

## 8. Look (16/16)

- Full-bleed 9:16, bright and clean, cool-neutral (pale teal warehouse walls). Mild contrast. No grain, chromatic aberration or letterbox.
- Some reels add a black gradient over the bottom 35 % (transparent at 60 % height, #0A0A0A at the bottom), or a white haze in the corners (high-key).
- Rhythm: a cut every 2–6 s in older reels; every 0.5–1.5 s in the newest (Dgrp, Dgjy), with about one graphic event every 2–3 s.
- Not used: emoji captions, letterbox, grain, glitch, speed ramps, freeze frames, split screens.
