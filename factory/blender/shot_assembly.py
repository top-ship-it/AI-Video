"""Close-up assembly film (owner, 18 Dec 2026: "real animation of grill assembling", the pinned grill over footage was
"disgusting"). One balcony, hard cuts between macro shots, 400 frames at 30 fps:

  1   - 78   the top track rises to the soffit, its cover slides on, the cover screws spin in
  79  - 165  a low look along the opening: the cables feed down one by one, each anchor seats as its cable lands
  166 - 245  macro up the printed cable ("TopGrills 2.5 MM SS Wire 316"), then a pluck: it rings and settles taut
  246 - 305  the lateral support zips across and the T-clips close on every crossing
  306 - 400  pull back to the finished, nearly invisible grill with the view wide open
"""

import json
import math
import os
from pathlib import Path
import sys

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy

from grill_kit import build_kit
from balcony_set import build_set
from shot_common import aim, camera, ease, key, light, new_scene, parent, run, shoot
from shot_install import arrival_highlight, fit

PREVIEW = (20, 58, 74, 100, 140, 175, 215, 232, 270, 300, 330, 400)
CUTS = (1, 79, 166, 246, 306, 401)
# RF_LOOK=dusk: the same film in low dusk light for drama reels (their references: dim, warm, a third in deep shadow;
# the sunlit golden-hour film graded down that far turned the light-grey cables black)
LOOK = os.environ.get('RF_LOOK', 'golden').lower()
NAME = 'assembly-dusk' if LOOK == 'dusk' else 'assembly'


def dusk(sc):
    """Dim the sky and sun of the golden set, light the room with its warm downlights, keep the cables catching light."""
    t = sc.world.node_tree
    for n in t.nodes:
        if n.bl_idname == 'ShaderNodeMapRange' and abs(n.inputs[4].default_value - 0.82) < 1e-3:
            n.inputs[3].default_value *= 0.45  # ambient from the sky
            n.inputs[4].default_value = 0.30   # the sky as the camera sees it
    for ob in sc.objects:
        if ob.type != 'LIGHT':
            continue
        if ob.name == 'Sunlight':
            ob.data.energy *= 0.38
            ob.data.color = (1, 0.5, 0.22)
        elif ob.name.startswith('Bounce'):
            ob.data.energy *= 0.55
            ob.data.color = (1, 0.72, 0.46)
        elif ob.name.startswith('Sky opening'):
            ob.data.energy *= 0.3
    for m in bpy.data.materials:
        if m.name == 'Recessed light' and m.node_tree:
            for n in m.node_tree.nodes:
                if 'Emission Strength' in n.inputs:
                    n.inputs['Emission Strength'].default_value *= 1.6
    # a soft warm key from the room side: the cables keep their light-grey sheen in the dim light
    light(sc, 'Cable key', (0.9, -1.1, 2.3), (0, 0, 1.8), 22, (1, 0.8, 0.6), (0.5, 1.2))
    sc.view_settings.exposure = -0.35


def spring(f, a, amp, freq=0.9, damp=0.16):
    """A rung cable: zero before a, then a decaying ring."""
    if f < a:
        return 0.0
    t = f - a
    return amp * math.exp(-damp * t) * math.sin(freq * t)


def build_scene(samples=8):
    sc = new_scene(samples, 400)
    kit = build_kit(width=2.09, height=2.9, sill=0.96, exterior=False)
    build_set(sc, kit, sunset=True)
    if LOOK == 'dusk':
        dusk(sc)
    cam = camera(sc, 50, 2.8)
    top, low = kit.height, kit.sill
    n = len(kit.cables)
    xs = [w.location.x for w in kit.cables]
    hero = kit.cables.index(kit.printed)

    # 1. the top track: the angle rises to the soffit, the cover slides on, its screws spin in
    rail = parent(kit.root, "Upper angle | rising", kit.upper.rail, (0, 0, top))
    for f in range(1, 31):
        rail.location.z = top - 0.085 * (1 - ease(f, 1, 30))
        key(rail, f)
    cover, rest = kit.upper.cover[0], kit.upper.cover[1:]
    body = parent(kit.root, "Upper cover | sliding", [cover], (0, 0, top))
    for f in range(24, 45):
        body.location.y = -0.05 * (1 - ease(f, 24, 44))
        body.location.z = top - 0.012 * (1 - ease(f, 24, 40))
        key(body, f)
    # each screw travels with its two recess slots; spin about the screw's axis (world Y) as it drives in
    for i in range(0, len(rest), 3):
        group = rest[i:i + 3]
        p = Vector(group[0].location)
        pivot = parent(kit.root, "Cover screw | driving", group, p)
        a = 44 + 4 * (i // 3)
        for f in range(1, 79):
            u = ease(f, a, a + 16)
            pivot.location = p + Vector((0, -0.016 * (1 - u), 0)) if f >= 40 else p + Vector((0, -0.4, 0))
            pivot.rotation_euler.y = -7 * math.pi * (1 - u)
            key(pivot, f, 'location', 'rotation_euler')

    # 2. the cables feed down through the soffit slot, accelerating left to right; anchors seat as each lands
    for obj in (kit.cables[0], kit.printed):
        arrival_highlight(obj.active_material)
    bolts = {}
    for track in (kit.upper, kit.lower):
        for j in range(0, len(track.bolts), 2):
            bolts.setdefault(j // 2, []).extend(track.bolts[j:j + 2])
    lands = []
    for i, wire in enumerate(kit.cables):
        u = i / (n - 1)
        start = round(84 + 66 * (1.35 * u - 0.35 * u * u))
        dur = round(16 - 6 * u)
        end = start + dur
        lands.append(end)
        for offset, alpha in ((-7, 1), (-3, 0.74), (-1, 0), (3, 1)):
            wire.color[3] = alpha
            key(wire, end + offset, 'color')
        base = wire.location.z
        for f in range(start - 1, end + 14):
            drop = (top + 0.012 - base) * (1 - ease(f, start, end))
            # a little rebound as the end meets the bottom track (millimetres)
            wire.location.z = base + drop + spring(f, end, 0.004, 1.3, 0.35)
            key(wire, f)
        upper_a, upper_b, lower_a, lower_b = bolts[i]
        fit(kit.root, [lower_a, lower_b], (wire.location.x, 0, low), end - 1, 4)
        fit(kit.root, [upper_a, upper_b], (wire.location.x, 0, top), end + 1, 4)
        if i == 0:
            fit(kit.root, kit.support.tails[0], (wire.location.x, 0, low), end - 2, 4)
        elif i == n - 1:
            fit(kit.root, kit.support.tails[1], (wire.location.x, 0, top), end + 2, 4)

    # 3. the printed cable is plucked and rings until it hangs dead straight
    pr = kit.printed
    x0 = pr.location.x
    for f in range(lands[hero] + 14, 400):
        pr.location.x = x0 + spring(f, 214, 0.0026, 1.05, 0.11)
        key(pr, f)

    # 4. the lateral support zips across, the T-clips close on each crossing
    bar = kit.support
    left = bar.line.location.x
    z = kit.support_z
    fit(kit.root, bar.ends[0], (left, 0, z), 248, 6)
    fit(kit.root, bar.ends[1], (-left, 0, z), 296, 6)
    feed = 2 * left - 0.026
    for f in range(1, 300):
        bar.line.location.x = left + feed * (1 - ease(f, 250, 296))
        key(bar.line, f)
    for x, parts in zip(xs, bar.clips):
        arrival = next((f for f in range(250, 297) if feed * (1 - ease(f, 250, 296)) - left >= x), 296)
        fit(kit.root, parts, (x, 0, z), arrival - 1, 5)

    # a warm light that slides along the cables for the reveal
    sweep = light(sc, "Reveal sweep", (-1.2, -0.35, 1.9), (-1.2, 0, 1.9), 0, (1, 0.93, 0.8), (0.06, 2.2))

    # the camera: one move per shot, hard cuts between them (every frame is keyed)
    sx = xs[min(range(len(xs)), key=lambda k: abs(xs[k] - 0.52))]
    for f in range(1, 401):
        if f < 79:  # under the soffit track, looking up at a cover screw
            u = ease(f, 1, 78)
            cam.data.lens = 50
            shoot(cam, f, (0.43 + 0.05 * u, -0.215 + 0.04 * u, top - 0.155 + 0.02 * u), (0.523, -0.014, top - 0.012))
        elif f < 166:  # low along the opening, the cables landing towards the camera
            u = ease(f, 79, 165)
            cam.data.lens = 30
            shoot(cam, f, (0.50 - 0.20 * u, -1.70 + 0.25 * u, 1.55), (-0.08 - 0.22 * u, 0, 1.70), 1.6)
        elif f < 246:  # macro up the printed cable to the legend
            u = ease(f, 166, 236)
            cam.data.lens = 85
            zc = kit.stamp.z - 0.17 + 0.16 * u
            shoot(cam, f, (x0 - 0.035, -0.205, zc - 0.012), (x0, 0, zc), 0.206)
        elif f < 306:  # at a crossing as the support runs through
            u = ease(f, 246, 305)
            cam.data.lens = 60
            shoot(cam, f, (sx - 0.20 + 0.06 * u, -0.25 + 0.02 * u, z + 0.075), (sx - 0.02, 0, z - 0.005))
        else:  # the reveal
            u = ease(f, 306, 398)
            cam.data.lens = 28
            shoot(cam, f, (0.16 - 0.08 * u, -1.15 - 2.45 * u, 1.62 - 0.05 * u), (0.02, 0, 1.66 - 0.10 * u))
        key(cam.data, f, 'lens')
        s = ease(f, 318, 395)
        aim(sweep, (-1.2 + 2.4 * s, -0.35, 1.9), (-1.2 + 2.4 * s, 0, 1.9))
        sweep.data.energy = 60 * ease(f, 312, 330) * (1 - ease(f, 380, 398))
        key(sweep, f, 'location', 'rotation_euler')
        key(sweep.data, f, 'energy')
    # the sound cues (frames) for scripts/house_film.mjs: it lays the film's own foley on these
    clips = sorted(next((f for f in range(250, 297) if feed * (1 - ease(f, 250, 296)) - left >= x), 296) + 2 for x in xs)
    cues = {"fps": 30, "frames": 400, "cuts": list(CUTS[1:-1]), "rail": 6, "cover": 30,
            "screws": [44 + 4 * k + 10 for k in range(len(rest) // 3)], "lands": lands, "pluck": 214,
            "zip": [250, 296], "clips": clips, "reveal": 318}
    out = Path(__file__).resolve().parent / 'out' / NAME
    out.mkdir(parents=True, exist_ok=True)
    (out / 'cues.json').write_text(json.dumps(cues), encoding='utf-8')
    sc.frame_set(1)
    return sc, kit


if __name__ == '__main__':
    run(NAME, build_scene, PREVIEW)
