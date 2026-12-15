"""Seven-wire cutaway. Float the original kit parts apart, then seat them."""

import math
from pathlib import Path
import sys

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grill_kit import build_kit
from shot_common import aim, camera, ease, key, light, new_scene, parent, run, shoot, studio

PREVIEW = (1, 86, 120, 194, 240)


def build_scene(samples=8):
    sc = new_scene(samples)
    kit = build_kit(width=0.416, height=1.55, exterior=False)
    center = (kit.sill + kit.height) / 2
    studio(sc, center)
    cam = camera(sc, 70, 11)
    sweep = light(sc, "Travelling reflection", (0, -0.08, center), (0, 0, center),
                  0, (1, 0.965, 0.89), (0.034, 0.71))
    # Offsets are relative to the actual assembled positions. Each group
    # lands at identity, so there is no second copy of the finished section.
    moves = []
    for side, track, s, gap in (("Upper", kit.upper, 1, 0.16), ("Lower", kit.lower, -1, 0.218)):
        moves.extend([
            (parent(kit.root, side+" angle", track.rail), (0, 0, s*gap), 38, 137),
            (parent(kit.root, side+" fixings", track.bolts), (0, -0.029, s*(gap-0.046)), 40, 137),
            (parent(kit.root, side+" cover", track.cover), (0, -0.066, s*(gap-0.09)), 53, 157),
        ])
    support = parent(kit.root, "Support assembly", kit.support.parts)
    for i, cable in enumerate(kit.cables):
        parts = [cable]
        if i == 0:
            parts += kit.support.tails[0]
        if i == len(kit.cables)-1:
            parts += kit.support.tails[1]
        moves.append((parent(kit.root, "Wire group", parts),
                      (0.003*(i-3), 0.027, 0), 24+i*3, 90+i*3))

    for f in range(1, sc.frame_end+1):
        for obj, delta, a, b in moves:
            obj.location = Vector(delta) * (1-ease(f, a, b))
            key(obj, f)
        support.location = (0, -0.081*(1-ease(f, 85, 145)),
                            (kit.sill-0.059-kit.support_z)*(1-ease(f, 9, 113)))
        key(support, f)
        t = ease(f, 1, 170)
        az = math.radians(22 - 30*t)
        radius = (1.42 - 0.546*ease(f, 31, 164))*cam.data.lens/36
        target = Vector((0, 0, center + (-0.006 - 0.036*(1-t))))
        shoot(cam, f, target+Vector((math.sin(az), -math.cos(az), 0.064-0.045*t))*radius,
              target)
        x = -0.31 + 0.62*ease(f, 159, 235)
        aim(sweep, (x, -0.092, center), (x, 0, center))
        sweep.data.energy = 1.35*ease(f, 160, 183)*(1-ease(f, 212, 236))
        key(sweep, f, 'location', 'rotation_euler')
        key(sweep.data, f, 'energy')
    sc.frame_set(1)
    return sc, kit


if __name__ == '__main__':
    run('exploded', build_scene, PREVIEW)
