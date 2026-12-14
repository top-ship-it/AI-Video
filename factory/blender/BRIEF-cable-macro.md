# Brief for Astra: Top Grills grill kit + shot "cable-macro" (Blender 5.3.1)

You are building 3D product shots for Top Grills (invisible balcony grills, Gujarat) in Blender 5.3.1 (Python `bpy`).
Blender is at `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`; run it with `-b --factory-startup -P <script> -- <args>`.
Render engine: `BLENDER_EEVEE` only (this PC has Intel graphics, no Cycles). Target under ~10 s per 1080x1920 frame.
Work only inside this folder. The photos in `refs/` show the REAL product: copy them, never invent a different product.

## 1. `grill_kit.py` (reusable, every future shot imports it)
A module with `build_kit(...)` that builds, in metres, true to the photos:
- **Cables**: many identical vertical stainless-steel wire ropes, **2.5 mm** diameter, **50.8 mm (2 inch)** apart,
  light grey under a clear glossy coating; up close the twisted strands show through the coating (`material-cable.jpg`,
  `astra-cable-print.png`). Thin and straight, never thick rope, never gold, never chrome-shiny.
- **The print** on one cable: small dark-grey **dot-matrix** ink along the cable, reading exactly
  `TopGrills 2.5 MM SS Wire 316` (letter for letter, same case). Draw it as a texture you generate in code
  (e.g. a small 5x7 dot font into an image buffer), repeated along the cable every ~25 cm.
- **Tracks**: a slim dark-grey stainless-steel angle track fixed under the ceiling edge and a matching one on top of
  the low balcony wall; a row of bolt heads on black washers under a flat cover strip (`material-track-top.jpg`,
  `material-track-bottom.jpg`, `material-details.jpg`). Never a chunky open channel, brass or round swivel fittings.
- **Support cable**: one thin horizontal cable across the verticals with small silver **T-clips** where they cross
  (`material-tclip.jpg`), crimped end loops at its ends.
- **Balcony shell** (premium high-rise): light marble floor, low cream wall ~1 m, ceiling slab, a modern city skyline
  far behind (simple tower blocks + Blender's sky texture is fine; it will be out of focus). No people, no text, no logos.
- Parameters: balcony width, height, cable count from width, track colour ("dark" default, "white" option).

## 2. `shot_cable_macro.py` (imports `grill_kit`)
- 1080x1920 (9:16), 30 fps, 8 s = 240 frames.
- A slow macro camera move gliding up along the printed cable so the full `TopGrills 2.5 MM SS Wire 316` print passes
  through frame, sharp, readable; the neighbouring cables soft; shallow depth of field; the skyline a warm blurred
  bokeh behind. Golden-hour light from the side so the coating catches a highlight. Calm, premium, real-photo look.
- Args after `--`: `--preview` renders frames 1, 120, 240 to `out/cable-macro/preview_####.png`;
  `--final` renders all frames to `out/cable-macro/frames/####.png`. `--samples N` optional.

## 3. Check your own work (required)
Run `--preview`. Open the preview PNGs and compare them with `refs/`: cable thickness and colour, coating, twist,
the print (every letter), track, T-clips, framing, focus, light. Fix and re-render. Do at most 3 rounds, then stop.
Do NOT run `--final` (it is slow; the factory runs it). Finish with a short `NOTES.md`: what you built, the render
time per preview frame, and anything that still differs from the photos.
