"""A single wire takes the load as the lift table drops away."""

import math
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grill_kit import (build_kit, _box, _collection, _lathe, _loop, _material,
                       _node, _object, _pin, _rope)
from shot_common import camera, ease, key, light, new_scene, parent, run, shoot, studio

PREVIEW = (1, 78, 101, 109, 120, 240)
SEAT = 101
TRAVEL = 0.027
CLEARANCE = 0.024
FERRULE = 1.265 + CLEARANCE


def brushed_steel():
    m = _material("Cast iron weight | matte black", (0.045, 0.048, 0.052), 0.35, 0.55)
    t = m.node_tree
    p = t.nodes['Principled BSDF']
    uv = _node(t, 'TexCoord', -1000, 150)
    scale = _node(t, 'VectorMath', -810, 150)
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = (4, 4, 1060)
    t.links.new(uv.outputs['Object'], scale.inputs[0])
    noise = _node(t, 'TexNoise', -603, 150)
    noise.inputs['Scale'].default_value = 3
    noise.inputs['Detail'].default_value = 3
    t.links.new(scale.outputs[0], noise.inputs[0])
    rough = _node(t, 'MapRange', -335, 175)
    rough.inputs[3].default_value = 0.16
    rough.inputs[4].default_value = 0.46
    t.links.new(noise.outputs[0], rough.inputs[0])
    t.links.new(rough.outputs[0], p.inputs['Roughness'])
    bump = _node(t, 'Bump', -312, -91)
    bump.inputs['Strength'].default_value = 0.15
    bump.inputs['Distance'].default_value = 0.00016
    t.links.new(noise.outputs[0], bump.inputs['Height'])
    t.links.new(bump.outputs[0], p.inputs['Normal'])
    return m


def hardware(sc, kit):
    c = _collection("Load and bow shackle", sc.collection)
    steel = brushed_steel()
    polished = _material("Forged steel", (0.46, 0.49, 0.53), 0.88, 0.225)
    dark = _material("Oxide", (0.041, 0.05, 0.065), 0.74, 0.34)
    # Recessed top face, cut grooves and rolled bevels on a single solid plate.
    rings = [(-43, 140), (-42.7, 141), (-38, 145.7), (-37, 146),
             (-31, 146), (-30.2, 145), (-29.3, 145), (-28.5, 146),
             (28.5, 146), (29.3, 145), (30.2, 145), (31, 146), (37, 146),
             (38, 145.7), (42.7, 141), (43, 140), (43, 126), (42.8, 125),
             (39, 121), (38.7, 120), (38.7, 52), (39, 51), (42.8, 47), (43, 46)]
    plate = _lathe("Solid load plate", [(z/1000, r/1000) for z, r in rings], steel, 192)
    _object(c, "Load plate", plate, (0, 0, 1.111))
    for z, radius, thickness, mat in [(1.155, 0.040, 0.002, dark), (1.159, 0.036, 0.007, polished),
                                      (1.165, 0.027, 0.007, steel)]:
        _object(c, "Lifting boss", _pin("Boss", radius, thickness, mat, 80), (0, 0, z))
    _box(c, "Lifting tang", (0, 0, 1.181), (0.019, 0.029, 0.041), steel, 0.006)
    # Shackle pin crosses the lifting lug and both ears.
    for x in (-0.018, 0.018):
        _object(c, "Bow ears", _pin("Boss", 0.012, 0.013, polished),
                (x, 0, 1.188)).rotation_euler.y = math.pi/2
    for x, r, length, sides, mat in [(0, 0.007, 0.061, 48, dark),
                                     (-0.028, 0.01, 0.007, 6, polished),
                                     (0.028, 0.010, 0.007, 6, polished)]:
        _object(c, "Retaining pin", _pin("Pin", r, length, mat, sides),
                (x, 0, 1.188)).rotation_euler.y = math.pi/2
    bow = _loop(c, [(x/1000, 0, 1.188+z/1000) for x, z in
                    [(-18, 0), (-18, 15), (-21, 29), (-15, 44),
                     (0, 50), (15, 44), (21, 29), (18, 15), (18, 0)]], polished)
    bow.data.bevel_depth = 0.0062
    bow.data.bevel_resolution = 6
    # The cable eye runs perpendicular to the bow.
    _loop(c, [(0, y/1000, 1.238+z/1000) for y, z in
              [(0, 27), (-4, 14), (-8, 0), (0, -8), (8, 0), (4, 14), (2.6, 32)]],
          polished)
    _box(c, "Crimped return", (0, 0.001, FERRULE-CLEARANCE), (0.0058, 0.0094, 0.016), steel, 0.002)
    load = parent(kit.root, "Suspended load", list(c.objects))

    frame = _collection("Compression table", sc.collection)
    for s in (-1, 1):
        x = s*0.218
        _box(frame, "Upright", (x, 0, 1.204), (0.02, 0.042, 0.412), dark, 0.002)
        _box(frame, "Steel facing", (x, -0.021, 1.204), (0.006, 0.001, 0.399), dark, 0.0004)
        for z in (1.009, 1.397):
            _object(frame, "Post bolt", _pin("Cap", 0.0055, 0.002, polished, 6),
                    (x, -0.022, z)).rotation_euler.x = math.pi/2
    _box(frame, "Bench", (0, 0, 0.992), (0.475, 0.275, 0.016), dark, 0.003)
    # Two pads straddle the lower rail.
    pads, rods = [], []
    for y in (-0.072, 0.072):
        pads.append(_box(frame, "Pad", (0, y, 1.062), (0.196, 0.038, 0.012), dark, 0.002))
        for x in (-0.069, 0.069):
            rods.append(_object(frame, "Ram", _pin("Ram", 0.012, 0.085, polished),
                                (x, y, 1.0)))
            _object(frame, "Ram guide", _pin("Socket", 0.018, 0.021, steel), (x, y, 1.0105))
    return load, parent(frame, "Lowering table", pads), rods


def test_wire(kit):
    # Replace the through run with the same jacket and stamp cut to the gauge
    # length. Interpolate circular arcs of constant centreline length. At full
    # load the arc angle and the deformation are both exactly zero.
    for ob in kit.cables:
        ob.hide_render = ob != kit.printed
    for ob in kit.support.parts + sum(kit.support.tails, []):
        ob.hide_render = True
    wire = kit.printed
    length = kit.height-0.010-FERRULE
    wire.data = _rope(length, wire.data.materials[0], 0.07)
    wire.location = (0, 0, FERRULE)
    wire.shape_key_add(name="Under tension")
    co = np.empty(len(wire.data.vertices)*3, dtype=np.float32)
    wire.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    keys = []
    for i in range(1, 17):
        a = i*0.08
        r = length/(2*a)
        theta = (co[:, 2]*2/length-1)*a
        bent = co.copy()
        bent[:, 0] = (r+co[:, 0])*np.cos(theta)-r*math.cos(a)
        bent[:, 2] = (r+co[:, 0])*np.sin(theta) + length-r*math.sin(a)
        sk = wire.shape_key_add(name=f"Slack {i}")
        sk.data.foreach_set("co", bent.ravel())
        keys.append(sk)
    for f in range(1, SEAT+1):
        slack = TRAVEL*(1-ease(f, 16, SEAT))
        low, high = 0, 1.28
        for _ in range(24):
            a = (low+high)/2
            if length*(1-math.sin(a)/a) < slack:
                low = a
            else:
                high = a
        for i, sk in enumerate(keys, 1):
            sk.value = max(0, 1-abs(i-low/0.08))
            key(sk, f, 'value')


def build_scene(samples=8):
    sc = new_scene(samples)
    kit = build_kit(width=0.416, height=1.408, exterior=False)
    studio(sc, 1.266, warm=False)
    light(sc, "Front card", (-0.32, -0.54, 1.16), (0, 0, 1.17),
          4, (0.96, 0.98, 1), (0.068, 0.58))
    light(sc, "Right card", (0.38, -0.34, 1.14), (0, 0, 1.19),
          5, (0.8, 0.9, 1), (0.16, 0.69))
    cam = camera(sc, 71, 11)
    load, table, rods = hardware(sc, kit)
    test_wire(kit)
    for f in range(1, sc.frame_end+1):
        t = ease(f, 1, 240)
        # close on the clamped cable and shackle so the 2.5 mm cable reads clearly (round 2 review)
        radius = 0.98 - 0.22*t
        shoot(cam, f, (radius*0.16, -radius*0.986, 1.30+0.04*radius),
              (0, 0, 1.30), focus=radius*0.999)
        h = CLEARANCE + TRAVEL*(1-ease(f, 16, SEAT))
        # Tiny damped angular settle about the pin, with no change of wire length.
        dt = max(0, (f-SEAT-5)/30)
        tilt = 0.011*math.sin(16*dt)*math.exp(-3.7*dt)
        load.rotation_euler.x = tilt
        load.location = (0, 1.188*math.sin(tilt), h+1.188*(1-math.cos(tilt)))
        key(load, f, 'location', 'rotation_euler')
        table.location.z = h - (CLEARANCE+0.034)*ease(f, SEAT, 159)
        key(table, f)
        for rod in rods:
            length = 0.057+table.location.z
            rod.scale.z = length/0.085
            rod.location.z = 1.0 + length/2
            key(rod, f, 'location', 'scale')
    sc.frame_set(1)
    return sc, kit


if __name__ == '__main__':
    run("pull-test", build_scene, PREVIEW)
