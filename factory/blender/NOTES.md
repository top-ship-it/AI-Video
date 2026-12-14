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

