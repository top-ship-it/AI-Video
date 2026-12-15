"""Child-height view. A soft 18 cm ball bounces, rolls and rebounds."""

import math
from pathlib import Path
import sys

from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from balcony_set import build_set
from grill_kit import DIAMETER, SPACING, TAU, _material, _mesh, _node, _object, build_kit
from shot_common import camera, ease, key, light, new_scene, run, shoot

HIT = 94
RADIUS = 0.09
PREVIEW = (1, 8, 64, HIT, 101, 120, 240)


def rubber(name, color):
    mat = _material(name, color, rough=0.48)
    t = mat.node_tree
    co = _node(t, 'TexCoord', -930, 0)
    stipple = _node(t, 'TexVoronoi', -740, 0)
    stipple.inputs['Scale'].default_value = 615
    stipple.inputs['Randomness'].default_value = 0.53
    t.links.new(co.outputs['Object'], stipple.inputs[0])
    bump = _node(t, 'Bump', -345, 0)
    bump.invert = True
    bump.inputs['Strength'].default_value = 0.31
    bump.inputs['Distance'].default_value = 0.00024
    t.links.new(stipple.outputs[0], bump.inputs['Height'])
    t.links.new(bump.outputs[0], t.nodes['Principled BSDF'].inputs['Normal'])
    return mat


def play_ball(sc):
    colors = [rubber("Tangerine", (0.98, 0.068, 0.008)), rubber("Vanilla", (1, 0.82, 0.48)),
              rubber("Peacock blue", (0.008, 0.138, 0.207)), rubber("Piping", (0.32, 0.026, 0.003))]
    verts, faces, ids = [], [], []
    # Curved panels, two pale gores and a pair of inset blue bands.
    for j in range(129):
        b = math.pi*(j/128-0.5)
        for i in range(256):
            a = TAU*i/256 + 0.32*math.sin(b*3)
            edge = min(i%32, 32-i%32)
            r = RADIUS-(0.00095 if edge == 0 else 0.00031 if edge == 1 else 0)
            verts.append((r*math.cos(b)*math.cos(a), r*math.cos(b)*math.sin(a), r*math.sin(b)))
            if j:
                u = (j-1)*256+i
                v = (j-1)*256+(i+1)%256
                faces.append((u, v, v+256, u+256))
                stripe = i%128
                color = 1 if stripe < 32 else 2 if 36 <= stripe < 44 else 0
                ids.append(3 if i%32 == 0 else 2 if j < 8 or j > 121 else color)
    data = _mesh("Soft play ball", verts, faces, colors[0], True)
    for m in colors[1:]:
        data.materials.append(m)
    data.polygons.foreach_set('material_index', ids)
    contact = _object(sc.collection, "Ball compression", None)
    ball = _object(sc.collection, "Rolling panels", data)
    ball.parent = contact
    ball.rotation_mode = 'QUATERNION'
    return contact, ball


def bend(kit, middle):
    # Displacement falls to zero at the rail and the first lateral tie. Only
    # the two wires that the sphere actually touches deflect.
    keys = []
    for obj in kit.cables[middle:middle+2]:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.shape_key_add(name="At rest")
        sk = obj.shape_key_add(name="Contact")
        sk.slider_min = -1
        for pt in sk.data:
            z = pt.co.z + obj.location.z
            falloff = min((z-kit.sill-0.023)/(RADIUS-kit.sill-0.023),
                          (kit.support_z-z)/(kit.support_z-RADIUS))
            pt.co.y += 0.0052 * max(0, falloff)
        keys.append(sk)
    return keys


def floor_height(t):
    # First drop hits at frame 8. Subsequent flights use g and a declining
    # take-off speed until the remaining bounce is smaller than a millimetre.
    g = 9.81
    t0 = 7/30
    if t < t0:
        return 0.5*g*(t0*t0-t*t)
    t -= t0
    v = t0*g*0.57
    while v > 0.14:
        if t < 2*v/g:
            return max(0, v*t-0.5*g*t*t)
        t -= 2*v/g
        v *= 0.57
    return 0


def path(f, x):
    dt = (f-HIT)/30
    offset = math.sqrt((RADIUS+DIAMETER/2)**2 - (SPACING/2)**2)
    if dt <= 0:
        # Constant rolling resistance on marble before impact.
        y = dt*(0.268-0.028*dt)
        d = Vector((0.395*y, y, 0))
    else:
        duration = 3.72
        t = min(dt, duration)
        d = Vector((0.074, -0.207, 0)) * (t-t*t/(2*duration))
    squash = max(0, 1-abs(f-HIT)/1.3)
    d.y += 0.009*squash
    return Vector((x, -offset, RADIUS+floor_height((f-1)/30)))+d, squash


def build_scene(samples=8):
    sc = new_scene(samples)
    kit = build_kit(width=2.35, height=2.92, sill=0.009, exterior=False)
    root, ball = play_ball(sc)
    build_set(sc, kit, sunset=False, contact=root)
    cam = camera(sc, 32, 2.8)
    # grazing side light so every cable catches a highlight (round 2 review)
    light(sc, "Cable rake", (-1.6, -0.35, 0.9), (0.2, 0.0, 0.45), 60, (1.0, 0.93, 0.84), (0.6, 1.4))
    light(sc, "Cable rake 2", (1.7, -0.45, 1.1), (-0.2, 0.0, 0.5), 35, (0.85, 0.92, 1.0), (0.6, 1.4))
    mid = len(kit.cables)//2
    x = kit.cables[mid].location.x+SPACING/2
    wires = bend(kit, mid)
    attitude = Quaternion((0, 1, 0), 0.7)
    prev, _ = path(1, x)
    for f in range(1, 241):
        pos, squash = path(f, x)
        travel = pos-prev
        axis = Vector((-travel.y, travel.x, 0))
        if axis.length > 1e-7:
            attitude = Quaternion(axis.normalized(), axis.length/RADIUS) @ attitude
        ball.rotation_quaternion = attitude
        key(ball, f, 'rotation_quaternion')
        prev = pos.copy()
        landing = max(0, 1-abs(f-8)/1.12) + 0.45*max(0, 1-abs(f-16)/1.2)
        root.scale = (1+0.034*landing+0.025*squash, 1+0.034*landing-0.044*squash,
                      1-0.07*landing+0.019*squash)
        pos.z += RADIUS*(root.scale.z-1)
        root.location = pos
        key(root, f, 'location', 'scale')
        for sk in wires:
            dt = max(0, f-HIT)
            sk.value = squash - 0.28*math.sin(dt*1.82)*math.exp(-dt*0.51)
            key(sk, f, 'value')
        track = ease(f, 2, 101)
        release = ease(f, 98, 224)
        # round 2 review: lower and closer, so the cables fill the frame where the ball hits
        eye = Vector((-0.30, -1.55+0.80*track-0.10*release, 0.52))
        target = (-0.072+0.15*track+0.048*release, -0.265+0.208*track-0.268*release,
                  0.281+0.058*track)
        shoot(cam, f, eye, target, (pos-eye).length)
    sc.frame_set(1)
    return sc, kit


if __name__ == '__main__':
    run("gap-test", build_scene, PREVIEW)
