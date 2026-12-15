"""Ten-second left-to-right installation, followed by a slow open view."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grill_kit import _node, build_kit
from balcony_set import build_set
from shot_common import camera, ease, key, new_scene, parent, run, shoot

PREVIEW = (1, 36, 79, 150, 165, 195, 232, 300)


def arrival_highlight(material):
    """Use one shared shader per jacket and a separate pulse on each object."""
    t = material.node_tree
    rim = t.nodes['Principled BSDF'].inputs['Emission Color']
    original = rim.links[0].from_socket
    info = _node(t, 'ObjectInfo', -750, -670)
    # Alpha stays at one on the horizontal support and all resting wires.
    pulse = _node(t, 'Math', -510, -670)
    pulse.operation = 'SUBTRACT'
    pulse.inputs[0].default_value = 1
    t.links.new(info.outputs['Alpha'], pulse.inputs[1])
    shine = _node(t, 'MixRGB', -215, -365, "Sun on descending jacket")
    shine.blend_type = 'ADD'
    shine.inputs[2].default_value = (9.5, 7.2, 4.8, 1)
    t.links.new(pulse.outputs[0], shine.inputs[0])
    t.links.new(original, shine.inputs[1])
    t.links.new(shine.outputs[0], rim)


def fit(c, parts, point, start, duration):
    pivot = parent(c, "Seat fitting", parts, point)
    for f in range(start, start+duration+1):
        pivot.scale = (max(0.00001, ease(f, start, start+duration)),)*3
        key(pivot, f, 'scale')


def build_scene(samples=8):
    sc = new_scene(samples, 300)
    kit = build_kit(width=2.09, height=2.9, sill=0.96, exterior=False)
    build_set(sc, kit, sunset=True)
    cam = camera(sc, 28, 2.35)
    n = len(kit.cables)
    for obj in (kit.cables[0], kit.printed):
        arrival_highlight(obj.active_material)
    for i, wire in enumerate(kit.cables):
        u = i/(n-1)
        start = round(14 + 138*(1.47*u - 0.47*u*u))
        duration = round(23-9*u)
        for offset, alpha in ((-7, 1), (-3, 0.74), (-1, 0), (3, 1)):
            wire.color[3] = alpha
            key(wire, start+duration+offset, 'color')
        # Feed full-size geometry through the slot from the far side of the
        # ceiling. This keeps diameter, lay pitch and print scale constant.
        for f in range(start, start+duration+1):
            wire.location.z = kit.height+0.012 - (kit.height-kit.sill+0.002)*ease(
                f, start, start+duration)
            key(wire, f)
        if i == 0:
            fit(kit.root, kit.support.tails[0], (wire.location.x, 0, kit.sill), start+duration-2, 4)
        elif i == n-1:
            fit(kit.root, kit.support.tails[1], (wire.location.x, 0, kit.height), start+2, 4)
    bar = kit.support
    left = bar.line.location.x
    z = kit.support_z
    fit(kit.root, bar.ends[0], (left, 0, z), 171, 6)
    fit(kit.root, bar.ends[1], (-left, 0, z), 221, 6)
    # Park the leading end inside the left pier before the first ferrule appears.
    feed = 2*left-0.026
    for f in range(174, 225):
        bar.line.location.x = left+feed*(1-ease(f, 174, 224))
        key(bar.line, f)
    for wire, parts in zip(kit.cables, bar.clips):
        x = wire.location.x
        arrival = next(f for f in range(174, 225) if feed*(1-ease(f, 174, 224))-left >= x)
        fit(kit.root, parts, (x, 0, z), arrival-1, 5)
    for f in range(1, 301):
        u = ease(f, 1, 284)
        pan = ease(f, 9, 173)
        shoot(cam, f, (-0.40+0.49*u, -2.48-1.29*u, 1.755-0.195*u),
              (-0.232*(1-pan), 0, 1.916-0.36*u))
    sc.frame_set(1)
    return sc, kit


if __name__ == '__main__':
    run("install", build_scene, PREVIEW)
