# Brief for Astra: four more Top Grills product shots (Blender 5.3.1)

Same rules as `BRIEF-cable-macro.md` (read it first): Blender at `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`,
`-b --factory-startup -P <script> -- <args>`, `BLENDER_EEVEE` only, 1080x1920, 30 fps, work only inside this folder,
copy the real product in `refs/`. Reuse `grill_kit.py` (`build_kit`) for every shot; improve the kit where a shot needs
it, but keep `shot_cable_macro.py` working (re-run its `--preview` once at the end to prove it).

## 0. Kit fix (owner's real cable is light grey, ours renders slightly too white)
Tune the coated cable so it reads **light grey** like `refs/material-cable.jpg` (not white, not chrome), and make the
strand twist and print dots a little less perfectly regular. Keep the print exactly `TopGrills 2.5 MM SS Wire 316`.

## Shots (one script each, same `--preview` / `--final` / `--samples` args as the macro shot; output to `out/<shot>/`)
Each shot is 8 s (240 frames) unless said otherwise. No people, no on-screen text or numbers (the reel's editor adds
labels later), no logos, no other brand. Calm, premium, real-photo look; golden hour or clean daylight.

1. **`shot_exploded.py` → `out/exploded/`**: an exploded product view on a clean warm-grey studio backdrop. Frame 1: the
   parts float apart in a vertical stack: top track with its bolts and cover strip, a few cables (one showing the print),
   the horizontal support cable with its T-clips, the bottom track. Over ~5 s they glide together into the assembled
   section (cables seated in both tracks, T-clips on the crossings) while the camera orbits slowly about 30 degrees; hold the
   assembled section for the last ~2 s with a soft light sweep across the cables.
2. **`shot_pull_test.py` → `out/pull-test/`**: proof of strength. One vertical cable in a short section of the grill on a
   test rig: a heavy brushed-steel weight plate hangs from the cable via a shackle; the weight lowers onto it, the cable
   goes taut and stays straight (it must NOT snap, stretch visibly or bend the tracks), a subtle camera push-in, a small
   settle bounce. Leave clear empty space in the upper third of frame for a "430 kgf" label the editor adds.
3. **`shot_gap_test.py` → `out/gap-test/`**: the 2-inch gap. Balcony at child height (camera ~0.8 m), a child's soft
   ball (~18 cm, bright colour) rolls/bounces toward the cables, hits them, the cables flex very slightly and the ball
   rebounds back onto the marble floor; the skyline stays visible through the cables. Physically believable timing.
4. **`shot_install.py` → `out/install/`** (10 s, 300 frames): the install timelapse on an open premium high-rise balcony
   at golden hour. Start with the open balcony (tracks already fixed, no cables). The cables appear one by one from the
   top track down to the bottom track, left to right, in a smooth accelerating rhythm; then the support cable with its
   T-clips runs across; the camera slowly dollies back to reveal the finished, nearly invisible grill with the skyline
   wide open. End on the clean finished view.

## Check your own work (required, like the macro shot)
For each shot run `--preview` (frames 1, mid, last, plus any frame that shows the key moment), open the PNGs, compare
with `refs/` (cable colour/thickness, print, tracks, T-clips, physics, framing in 9:16, nothing important in the top
~180 px or bottom ~280 px). Fix and re-render, at most 3 rounds per shot. Do NOT run `--final`. Append to `NOTES.md`
one section per shot: what it shows, render seconds per preview frame, what still differs from the photos.
