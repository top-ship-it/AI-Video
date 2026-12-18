# Cable macro

`grill_kit.py` builds a 3.2 m wide balcony with a 2.95 m ceiling by default. Its 61 coated cables measure 2.5 mm across on 50.8 mm centres. `build_kit(width, height, track_colour)` adjusts the count and supports dark or white covered tracks. One cable carries the generated dot print `TopGrills 2.5 MM SS Wire 316` every 250 mm.

`shot_cable_macro.py` moves up the cable for 240 frames at 30 fps. The entire line fits from frames 55 through 179. I inspected three preview rounds and checked the tracks, T-clips and crimped eyes in separate detail views. The full sequence remains unrendered as requested.

## Last preview

Blender 5.3.1 EEVEE, 1080 × 1920, 8 samples. Times include writing the PNGs.

| Frame | Seconds |
| --- | ---: |
| 1 | 39.54 |
| 120 | 1.63 |
| 240 | 1.67 |

Only the first frame exceeded the 10-second target. Blender reported a permissions warning for its user extensions cache. All three images saved successfully.

## Differences from the photos

The strand relief and clear jacket use a generated normal map and a smooth coat shader. The twists and dots are more regular than in the handheld close-up. The hardware dimensions are estimated from the photos. The simplified skyline has warmer golden-hour light than the daylight reference.


# Product shots

All four scripts import `build_kit` and use Blender 5.3.1 EEVEE at 1080 × 1920, 30 fps. The tables give seconds per PNG in the last preview run at 8 samples, including file writes. Each first frame includes startup work and exceeded 10 seconds. Subsequent frames took under two seconds each. Only previews were rendered.

I inspected the PNGs and checked the animated positions across the full timelines. The editor margins run from the top to pixel 180 and from pixel 1640 to the bottom. Paths below are relative to this folder.

## Exploded assembly

[`shot_exploded.py`](shot_exploded.py) opens on seven vertical wires, the horizontal support and clips, two graphite angles, washer-backed fixings and separate covers. The camera orbits 30°. The last cover seats at frame 157, followed by a soft travelling reflection. The rails stay between rows 296 and 1597. I reviewed two preview rounds.

| Frame | 1 | 86 | 120 | 194 | 240 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seconds | 19.33 | 1.36 | 1.59 | 1.22 | 1.10 |

[Separated parts](out/exploded/preview_0001.png) · [Finished section](out/exploded/preview_0240.png)

The graphite finish follows the dark samples in `material-details.jpg`. The individual track close-ups show white covers. The centre wire shows the ink pattern, but the letters are too small to read at assembly scale. The clip profiles and folded ends approximate the photographs.

## Pull test

[`shot_pull_test.py`](shot_pull_test.py) uses the printed centre wire between the upper rail and a bow shackle. The pads lower a brushed-steel plate until the cable straightens at frame 101. They then withdraw while the plate settles and the camera moves closer. The highest part of the rig stays below row 683. I reviewed three preview rounds.

| Frame | 1 | 78 | 101 | 109 | 120 | 240 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Seconds | 23.48 | 1.41 | 1.11 | 1.32 | 1.23 | 1.25 |

[Slack cable](out/pull-test/preview_0001.png) · [Suspended plate](out/pull-test/preview_0240.png)

The rig, shackle and turned plate are illustrative props. Only the loaded wire is shown, so the other verticals and lateral support seen in the installation photos are absent. The animation does not establish a load rating.

## Gap test

[`shot_gap_test.py`](shot_gap_test.py) places the camera 0.80 m above the marble. An 18 cm ball bounces, rolls into the gap between two wires at frame 94 and rebounds. The two wires flex about 5 mm and return to rest. The ball stays between rows 1065 and 1592. I reviewed two preview rounds.

| Frame | 1 | 8 | 64 | 94 | 101 | 120 | 240 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Seconds | 20.64 | 1.73 | 1.26 | 1.21 | 1.35 | 1.22 | 1.24 |

[Contact](out/gap-test/preview_0094.png) · [Rebound](out/gap-test/preview_0120.png)

I used a 9 mm threshold in place of the photographed parapet so the rolling ball can reach the 2.5 mm cables on 50.8 mm centres. The ball partly obscures their brief deflection. The bounce and flex are animated estimates.

## Installation

[`shot_install.py`](shot_install.py) opens on the two fixed tracks. Forty cables feed down from the soffit, accelerating from left to right. The last seats at frame 166. The lateral wire and 40 T-clips follow, and the camera eases back to a finished view by frame 284. The active cable ends stay between rows 373 and 1553. I reviewed three preview rounds.

| Frame | 1 | 79 | 150 | 195 | 232 | 300 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Seconds | 19.00 | 1.48 | 1.45 | 1.22 | 1.20 | 1.61 |

[Open balcony](out/install/preview_0001.png) · [Support in progress](out/install/preview_0195.png) · [Finished view](out/install/preview_0300.png)

The marble, teak, planter and sunset are staged. The skyline in both balcony shots uses procedural towers and vegetation. Its façades are more repetitive than the photograph, and the thin cables can lose contrast over distant windows.

## Cable macro recheck

The updated shader gives the jacketed wire a cooler light-grey body. Strand pitch, individual wires, ink position, density and dot shape now vary slightly. The [new frame 120](out/cable-macro/preview_0120.png) shows the whole line `TopGrills 2.5 MM SS Wire 316`. The simulated jacket and ink remain cleaner than the handheld sample.

The unchanged `shot_cable_macro.py` ran once with `--preview` after the four product shots. Its three PNGs took 20.60, 1.32 and 1.16 seconds for frames 1, 120 and 240 respectively.


## Close-up assembly film (18 Dec 2026)

[`shot_assembly.py`](shot_assembly.py) → `out/assembly/`. The owner rejected the grill pinned over footage ("disgusting") and asked for a real assembly. This is 400 frames (13.3 s) in the golden-hour balcony set, with hard cuts:
1. Frames 1–78: the top track rises to the soffit, its cover slides on, the cover screws spin in.
2. Frames 79–165: a look out through the opening as the cables drop to the ledge, left to right, and each anchor seats.
3. Frames 166–245: macro up the printed cable `TopGrills 2.5 MM SS Wire 316`, then a pluck that rings out.
4. Frames 246–305: the lateral support zips across and the T-clips close.
5. Frames 306–400: pull back to the finished grill.

Daylight (`sunset=False`) shows a flat grey band through the opening for cameras looking straight out, so the shot uses golden hour. A full render at 16 samples took about 10 min (1.3–2.3 s a frame). Encode it with `ffmpeg -framerate 30 -i out/assembly/frames/%04d.png -c:v libx264 -crf 16 -pix_fmt yuv420p grill-assembly.mp4`.
