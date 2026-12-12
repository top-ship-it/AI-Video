# Canva-style effects for clip reels

Added on 2026-12-12. The owner sent a reel made in Canva and asked for its effects (and Canva's) in the factory.

The reference was a 29.6 s 9:16 reel with a CCTV installation, people on a ladder, a DVR screen and a logo reveal. It was read every 0.25 s. Effect names come from Canva's own help pages:
- shader animations: Shake Zoom, Brush Slide, Old TV, Chroma Wave;
- text animations: Typewriter, Stomp, Rise, Tumble, Block, Pop and others;
- transitions: Dissolve, Slide, Circle wipe, Line wipe, Match & Move.

Everything here is drawn by `scripts/bts_fx.py`. The cuts are wired in `scripts/clip_render.mjs`, and `scripts/clip_spec.mjs` lists the names.

Copy the effects only. Never copy the reference's words, footage, logo or brand.

## What the reference does, second by second

| Time | Effect | Factory name |
|---|---|---|
| 0–6.5 s | Text-only intro. A flat dark-grey card (#333) with bold yellow (#F5C400) heavy capitals, one phrase per beat, 1–2 lines. | `words` with `"card": "#333333"` |
| 6.6 s | The first shot spins in from upside down. | `spin-in` (existing) |
| 8.8–11 s | A yellow serif title types in letter by letter, mid-frame, over the action. | `words` item `"anim": "typewriter"` |
| 9.5 s | Vertical motion-blur slide. | `smear-v` (existing) |
| 11.2 s | Spinning zoom blur with a red/blue colour fringe. | transition `spin-blur` |
| 13.3 s | The shot turns away as a 3D card over black, with ghost copies trailing it, and the next one turns in. | transition `flip` |
| 15.3 s | Liquid melt: the picture bends into waves, smears and splits colour. | transition `flow` |
| 17.8 s | The new shot flies in as tiles that land over the old frame. | transition `chop` |
| 20.3 s | Flash to white. | `flash` (existing) |
| 21.3 s | Fast vertical slide with blur. | `slide` / `smear-v` (existing) |
| 24.5 s | White fade to the logo build. The logo draws itself, then the name wipes in letter by letter. | end card (house), or `words` + `"anim": "typewriter"` |

## Transitions (`"transition"` on the shot it cuts INTO)

These are drawn on the shots' own edge frames, so each one is still a hard cut. Shot lengths and timing do not change.

- `flow`: liquid wave melt out of the old shot and into the new one (0.2 s out, 0.27 s in).
- `spin-blur`: a spinning zoom blur with a colour fringe on both sides of the cut.
- `flip`: the old shot turns away as a 3D card with ghost trails over black, and the new shot turns in.
- `chop`: the new shot arrives as 15 tiles that fly in and land over the old shot's last frame (0.4 s).
- `brush`: Canva's Brush Slide. A ragged brush stroke paints the new shot in from left to right (0.35 s).

## Shot effects (`"fx": [{ "type": ..., "at", "until" }]`)

- `shake-zoom`: Canva's Shake Zoom. A punch-in that shakes and settles ("dur" 0.4, "amount" 0.18). Put it on a hit word or a new shot.
- `chroma-wave`: Canva's Chroma Wave. Red and blue ripple sideways down the frame and fade out over "dur" ("hold": true keeps it going, "amount" sets the strength).
- `old-tv`: Canva's Old TV. Washed colour, scanlines, noise, vignette, flicker and the odd tear line over the window. Use it for "before" or flashback shots only.

## Text animations (`"words"` items, `"anim"`)

- `typewriter`: letters appear one by one from the left, and the line stays where it will end ("cps", default 16 letters a second).
- `stomp`: the word crashes in from huge and shakes the frame as it lands.
- `rise`: the line lifts into place while it fades in.
- `tumble`: the word falls in upside down from above and settles upright with a small overshoot.
- `block`: a coloured block sweeps across and leaves the text behind ("block": "#F5C400").
- `pop`: the default, a quick scale settle.

A `words` effect with `"card": "#333333"` paints a flat colour card under its words for the effect's at–until window. This is the reference's text-only intro: put it on the hook shot's first 1–2 s, one phrase per word item.

Example:

```jsonc
{ "clip": "clips/01a-....mp4", "in": 0.4, "out": 3.4,
  "fx": [{ "type": "words", "at": 0, "until": 1.6, "card": "#333333",
           "items": [{ "t": "4 SAWAAL", "at": 0, "until": 0.8, "anim": "stomp", "font": "poppins", "color": "#F5C400", "size": 0.1 },
                     { "t": "PEHLA PUCHHO", "at": 0.8, "until": 1.6, "anim": "typewriter", "font": "poppins", "color": "#F5C400", "size": 0.09 }] },
         { "type": "shake-zoom", "at": 1.6 }] },
{ "clip": "clips/02a-....mp4", "in": 1.0, "out": 3.0, "transition": "flow" },
{ "clip": "clips/03a-....mp4", "in": 0.5, "out": 2.5, "transition": "chop" }
```

## Editing rules

- At most 2–3 Canva cuts in one reel, never the same one twice in a row. The house cuts (smear, blur-cut, leak) stay the base.
- Never put `flip` or `chop` on a face close-up: a face torn into tiles or turned edge-on looks broken. Use them on hands, product, cables and rooms.
- `old-tv` only for a "before" moment, and `chroma-wave` only on a beat (a hit word, a number).
- The Canva text animations draw with PIL, so their words must be English or digits, like the house layer (no Gujarati letters).
- Every effect counts as an effect moment for the 8+ effects rule (`validate`).
