"""Balcony set shared by the two wide shots. All geometry uses metres."""

import math
from pathlib import Path
import random

import bpy
from mathutils import Vector

from grill_kit import (_box, _collection, _lathe, _material,
                       _mesh, _node, _object, _pin)
from shot_common import gradient, light


def skyline(tree, direction, sunset):
    """Project the distant district onto the world, fixed to the horizon.

    Intersect the camera ray with a plane facing the balcony. The two cameras
    look out at different angles. Keep the original sky for the light probes.
    """
    angle = 0.073 if sunset else 0.86
    cs, sn = math.cos(angle), math.sin(angle)
    width = 1.05 if sunset else 0.97

    def dot(axis, y):
        node = _node(tree, 'VectorMath', -2020, y)
        node.operation = 'DOT_PRODUCT'
        tree.links.new(direction, node.inputs[0])
        node.inputs[1].default_value = axis
        return node.outputs['Value']

    depth = _node(tree, 'Math', -1800, 990)
    depth.operation = 'MAXIMUM'
    depth.inputs[1].default_value = 0.1
    tree.links.new(dot((sn, cs, 0), 980), depth.inputs[0])
    xy = _node(tree, 'CombineXYZ', -1800, 1290)
    tree.links.new(dot((cs, -sn, 0), 1450), xy.inputs[0])
    tree.links.new(dot((0, 0, 1), 1210), xy.inputs[1])
    project = _node(tree, 'VectorMath', -1590, 1260)
    project.operation = 'DIVIDE'
    tree.links.new(xy.outputs[0], project.inputs[0])
    tree.links.new(depth.outputs[0], project.inputs[1])
    uv = _node(tree, 'VectorMath', -1380, 1260)
    uv.operation = 'MULTIPLY_ADD'
    uv.inputs[1].default_value = (1/width, 1/width, 1)
    uv.inputs[2].default_value = (0.5, 0.37 if sunset else 0.34, 0)
    tree.links.new(project.outputs[0], uv.inputs[0])
    plate = _node(tree, 'TexImage', -1140, 1260, "Ahmedabad | distant skyline")
    path = Path(__file__).resolve().parent / "assets" / "ahmedabad.png"
    plate.image = bpy.data.images.load(str(path), check_existing=True)
    plate.extension = 'EXTEND'
    tree.links.new(uv.outputs[0], plate.inputs[0])
    grade = _node(tree, 'VectorMath', -820, 1260)
    grade.operation = 'MULTIPLY'
    grade.inputs[1].default_value = (1.75, 1.31, 1.12) if sunset else (1.35, 1.53, 1.78)
    tree.links.new(plate.outputs[0], grade.inputs[0])
    return grade.outputs[0]


def daylight(sc, sunset):
    sc.world = bpy.data.worlds.new("Late afternoon" if sunset else "Clear morning")
    t = sc.world.node_tree
    co = _node(t, 'TexCoord', -1250, 0).outputs['Generated']
    sep = _node(t, 'SeparateXYZ', -1050, 0)
    t.links.new(co, sep.inputs[0])
    alt = _node(t, 'MapRange', -850, 0)
    alt.inputs[1].default_value = -0.15
    alt.inputs[2].default_value = 0.58
    t.links.new(sep.outputs['Z'], alt.inputs[0])
    sky = gradient(t, alt.outputs[0], [
        (0, (0.6, 0.52, 0.45)), (0.18, (1.32, 0.85, 0.55)),
        (0.253, (2.55, 1.31, 0.63)), (0.405, (1.52, 1.10, 0.89)),
        (0.7, (0.54, 0.79, 1.20)), (1, (0.23, 0.46, 0.81))] if sunset else [
        (0, (0.44, 0.49, 0.55)), (0.21, (1.89, 1.97, 2.11)),
        (0.5, (0.67, 1.16, 1.93)), (1, (0.12, 0.43, 0.95))], -620, 80)
    freq = _node(t, 'VectorMath', -1020, -365)
    freq.operation = 'MULTIPLY'
    freq.inputs[1].default_value = (3, 4, 13)
    t.links.new(co, freq.inputs[0])
    cloud = _node(t, 'TexNoise', -810, -348)
    t.links.new(freq.outputs[0], cloud.inputs[0])
    cloud.inputs['Scale'].default_value = 3.9
    cloud.inputs['Detail'].default_value = 5
    cloud.inputs['Distortion'].default_value = 0.18
    mix = _node(t, 'MapRange', -565, -348)
    mix.inputs[1].default_value = 0.48
    mix.inputs[2].default_value = 0.69
    mix.inputs[4].default_value = 0.6
    t.links.new(cloud.outputs[0], mix.inputs[0])
    veil = _node(t, 'MixRGB', -258, 0)
    t.links.new(mix.outputs[0], veil.inputs[0])
    t.links.new(sky, veil.inputs[1])
    veil.inputs[2].default_value = (2.39, 1.67, 1.22, 1) if sunset else (2.5, 2.47, 2.4, 1)
    sun = Vector((0.166, 1, 0.109) if sunset else (-0.78, 1, 0.63)).normalized()
    dist = _node(t, 'VectorMath', -730, 406)
    dist.operation = 'DISTANCE'
    t.links.new(co, dist.inputs[0])
    dist.inputs[1].default_value = sun
    glow = gradient(t, dist.outputs['Value'], [
        (0.010, (52, 34, 15)), (0.0115, (5.8, 2.53, 0.69)),
        (0.052, (2.95, 1.03, 0.28)), (0.18, (0.74, 0.225, 0.039)),
        (0.36, (0, 0, 0))], -450, 410)
    add = _node(t, 'MixRGB', -28, 100)
    add.blend_type = 'ADD'
    add.inputs[0].default_value = 1
    # Fade from the photographic horizon to the original high sky, then
    # add the same sun disc and atmospheric halo used by the lighting.
    high = _node(t, 'MapRange', -584, 845)
    high.interpolation_type = 'SMOOTHSTEP'
    high.inputs[1].default_value = 0.14
    high.inputs[2].default_value = 0.45
    t.links.new(sep.outputs['Z'], high.inputs[0])
    vista = _node(t, 'MixRGB', -326, 826)
    t.links.new(high.outputs[0], vista.inputs[0])
    t.links.new(skyline(t, co, sunset), vista.inputs[1])
    t.links.new(veil.outputs[0], vista.inputs[2])
    ray = _node(t, 'LightPath', -40, -260)
    scene = _node(t, 'MixRGB', -95, 615)
    t.links.new(ray.outputs['Is Camera Ray'], scene.inputs[0])
    t.links.new(veil.outputs[0], scene.inputs[1])
    t.links.new(vista.outputs[0], scene.inputs[2])
    t.links.new(scene.outputs[0], add.inputs[1])
    t.links.new(glow, add.inputs[2])
    bg = t.nodes['Background']
    bg.location = (220, 100)
    t.links.new(add.outputs[0], bg.inputs[0])
    # Preserve a bright sky in camera while reducing ambient light under cover.
    exposure = _node(t, 'MapRange', 156, -250)
    exposure.inputs[3].default_value = 0.34 if sunset else 0.39
    exposure.inputs[4].default_value = 0.82
    t.links.new(ray.outputs['Is Camera Ray'], exposure.inputs[0])
    t.links.new(exposure.outputs[0], bg.inputs[1])
    direct = light(sc, "Sunlight", sun*50, (0, 0, 0), 3.6 if sunset else 3.15,
                   (1, 0.59, 0.27) if sunset else (1, 0.898, 0.74), shadow=True)
    direct.data.specular_factor = 0.145 if sunset else 0.42
    direct.data.angle = math.radians(1.75 if sunset else 3.5)
    light(sc, "Bounce from the room", (-1.9, -2.9, 1.85), (0, 0, 1.3),
          38 if sunset else 39, (1, 0.833, 0.65) if sunset else (0.88, 0.92, 1),
          (2.2, 2.9))
    light(sc, "Sky opening", (0, 0.45, 2.3), (0, -1, 0), 29, (0.84, 0.91, 1),
          (2.5, 1.15), True)


def occlude(material, spots):
    """Soft indirect shadows next to the reveals, corners and planter.
    Each ellipsoid specifies a centre, half-axes and minimum diffuse factor.
    """
    t = material.node_tree
    base = t.nodes['Principled BSDF'].inputs['Base Color']
    color = base.links[0].from_socket if base.is_linked else None
    pos = _node(t, 'NewGeometry', -1290, -670).outputs['Position']
    for j, (center, radii, depth) in enumerate(spots):
        y = -665-j*195
        delta = _node(t, 'VectorMath', -1050, y)
        delta.operation = 'SUBTRACT'
        delta.inputs[1].default_value = center
        t.links.new(pos, delta.inputs[0])
        normal = _node(t, 'VectorMath', -850, y)
        normal.operation = 'DIVIDE'
        t.links.new(delta.outputs[0], normal.inputs[0])
        normal.inputs[1].default_value = radii
        dist = _node(t, 'VectorMath', -635, y)
        dist.operation = 'LENGTH'
        t.links.new(normal.outputs[0], dist.inputs[0])
        mask = _node(t, 'MapRange', -435, y)
        mask.interpolation_type = 'SMOOTHSTEP'
        mask.inputs[3].default_value = depth
        t.links.new(dist.outputs['Value'], mask.inputs[0])
        dim = _node(t, 'VectorMath', -200, y)
        dim.operation = 'SCALE'
        t.links.new(mask.outputs[0], dim.inputs['Scale'])
        if color is not None:
            t.links.new(color, dim.inputs[0])
        else:
            dim.inputs[0].default_value = base.default_value[:3]
        color = dim.outputs[0]
    t.links.new(color, base)


def timber(vertical):
    m = _material("Oiled teak", (0.22, 0.113, 0.041), rough=0.5)
    t = m.node_tree
    co = _node(t, 'NewGeometry', -1070, 180)
    scale = _node(t, 'VectorMath', -865, 180)
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = (14, 36, 0.57) if vertical else (0.4, 42, 14)
    t.links.new(co.outputs['Position'], scale.inputs[0])
    grain = _node(t, 'TexNoise', -628, 180)
    t.links.new(scale.outputs[0], grain.inputs[0])
    grain.inputs['Scale'].default_value = 4.0
    grain.inputs['Detail'].default_value = 4
    grain.inputs['Distortion'].default_value = 0.35
    base = gradient(t, grain.outputs[0], [
        (0.2, (0.095, 0.033, 0.009)), (0.51, (0.238, 0.105, 0.037)),
        (0.78, (0.345, 0.164, 0.068))], -370, 180)
    t.links.new(base, t.nodes['Principled BSDF'].inputs[0])
    return m


def marble(contact=None):
    m = _material("Vein-cut ivory marble", (0.77, 0.74, 0.69), rough=0.265)
    t = m.node_tree
    uv = _node(t, 'NewGeometry', -1350, 150)
    scale = _node(t, 'VectorMath', -1140, 140)
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = (0.82, 1.78, 1)
    t.links.new(uv.outputs['Position'], scale.inputs[0])
    stone = _node(t, 'TexNoise', -885, 185)
    stone.inputs['Scale'].default_value = 1.83
    stone.inputs['Detail'].default_value = 7.7
    stone.inputs['Roughness'].default_value = 0.53
    stone.inputs['Distortion'].default_value = 0.35
    t.links.new(scale.outputs[0], stone.inputs[0])
    veins = gradient(t, stone.outputs[0], [
        (0.25, (0.56, 0.54, 0.49)), (0.37, (0.745, 0.714, 0.65)),
        (0.403, (0.463, 0.459, 0.45)), (0.412, (0.61, 0.59, 0.54)),
        (0.464, (0.82, 0.78, 0.71)), (0.59, (0.745, 0.70, 0.65)),
        (0.67, (0.59, 0.552, 0.53))], -650, 180)
    if contact:
        co = _node(t, 'TexCoord', -1020, -240)
        co.object = contact
        dist = _node(t, 'VectorMath', -758, -225)
        dist.operation = 'LENGTH'
        t.links.new(co.outputs['Object'], dist.inputs[0])
        falloff = _node(t, 'MapRange', -498, -232)
        falloff.interpolation_type = 'SMOOTHSTEP'
        falloff.inputs[1].default_value = 0.093
        falloff.inputs[2].default_value = 0.169
        falloff.inputs[3].default_value = 0.048
        t.links.new(dist.outputs['Value'], falloff.inputs[0])
        ao = _node(t, 'VectorMath', -270, 67)
        ao.operation = 'SCALE'
        t.links.new(veins, ao.inputs[0])
        t.links.new(falloff.outputs[0], ao.inputs['Scale'])
        veins = ao.outputs[0]
    t.links.new(veins, t.nodes['Principled BSDF'].inputs[0])
    return m


def planter(c, x, y):
    rng = random.Random(464)
    pot = _material("Unglazed ceramic", (0.46, 0.38, 0.275), rough=0.7)
    occlude(pot, [((x, y, 0), (0.48, 0.48, 0.14), 0.112),
                  ((x, y+0.125, 0.21), (0.295, 0.24, 0.58), 0.33)])
    soil = _material("Soil", (0.035, 0.023, 0.016))
    stem = _material("Leaf stems", (0.073, 0.127, 0.041))
    leaves = [_material("Foliage", color, rough=0.39) for color in
              ((0.042, 0.108, 0.033), (0.089, 0.163, 0.044), (0.137, 0.219, 0.065))]
    _object(c, "Planter", _lathe("Stoneware", [
        (0, 0.112), (0.009, 0.127), (0.084, 0.168), (0.288, 0.185),
        (0.35, 0.178), (0.356, 0.172), (0.356, 0.161), (0.324, 0.158)], pot, 88),
        (x, y, 0))
    _object(c, "Soil", _pin("Soil", 0.163, 0.02, soil, 72), (x, y, 0.323))
    for i in range(31):
        theta = i*2.4
        angle = rng.uniform(0.15, 1.18)
        d = Vector((math.cos(theta), math.sin(theta), 0))
        across = Vector((-d.y, d.x, 0))
        up = Vector((0, 0, 1))
        start = Vector((x, y, 0.325))+d*rng.uniform(0, 0.08)
        end = start+d*0.22*math.sin(angle)+up*math.cos(angle)*rng.uniform(0.274, 0.481)
        stalk = _object(c, "Stem", _pin("Stem", 0.0032, (end-start).length, stem, 8),
                        (start+end)/2)
        stalk.rotation_euler = (end-start).to_track_quat('Z', 'Y').to_euler()
        verts, faces = [], []
        length, width = rng.uniform(0.18, 0.378), rng.uniform(0.038, 0.078)
        twist = rng.uniform(-0.79, 0.79)
        for j in range(19):
            u = j/18
            a = angle+u*0.69
            mid = end + (d*math.sin(a)+up*math.cos(a))*u*length
            normal = up*math.sin(a)-d*math.cos(a)
            half = width*math.sin(u*math.pi)**0.7
            for k in (-1, 0, 1):
                v = mid + k*half*across + (k*twist-0.26*k*k)*half*normal
                verts.append(tuple(v))
            if j:
                for n in (3*j-3, 3*j-2):
                    faces.append((n, n+3, n+4, n+1))
        _object(c, "Leaf", _mesh("Leaf blade", verts, faces, rng.choice(leaves), True))


def build_set(sc, kit, sunset, contact=None):
    daylight(sc, sunset)
    c = _collection("Loggia", kit.root)
    floor = marble(contact)
    ivory = _material("Lime plaster", (0.76, 0.695, 0.599), rough=0.77)
    trim = _material("Bronze anodised trim", (0.092, 0.066, 0.048), 0.52, 0.34)
    wood, ceiling = timber(True), timber(False)
    reveal = _material("Shadow gap", (0.019, 0.017, 0.015))
    w, h, sill = kit.width, kit.height, kit.sill
    px, py = -w/2+0.31, -0.47
    corners = [((s*w/2, -0.093, 0), (0.315, 0.46, 12), 0.44) for s in (-1, 1)]
    pot_shade = [((px, py, 0), (0.237, 0.237, 0.11), 0.018),
                 ((px-0.05, py-0.04, 0), (0.405, 0.51, 0.15), 0.37)] if sunset else []
    wall_shade = [((px, -0.12, 0.45), (0.52, 0.61, 0.78), 0.45)] if sunset else []
    occlude(floor, pot_shade + [((0, -0.122, 0), (12, 0.22, 0.15), 0.31)] + corners)
    occlude(ivory, corners + wall_shade + [
        ((0, -0.11, sill-0.05), (12, 0.22, 0.147), 0.39),
        ((0, -0.12, 0.067), (12, 0.15, 0.268), 0.65)])
    if sunset:
        occlude(wood, [((0, -0.16, h/2), (8, 0.47, 7), 0.43),
                       ((0, 0, 0), (8, 8, 0.32), 0.31)])
        occlude(ceiling, [((s*w/2, 0, h), (0.39, 6, 1), 0.34) for s in (-1, 1)])
    _box(c, "Floor slab", (0, -2.5, -0.105), (w+0.6, 5.15, 0.17), ivory)
    for j in range(5):
        for i in range(-2, 3):
            _box(c, "Marble", (i*1.06, 0.04-(j+0.5)*1.06, -0.011),
                 (1.059, 1.059, 0.022), floor, 0.0007)
    _box(c, "Soffit", (0, -2.43, h+0.102), (w+0.56, 5, 0.204), ivory, 0.004)
    for s in (-1, 1):
        _box(c, "Pier", (s*(w/2+0.086), -2.44, h/2), (0.172, 5.02, h), ivory, 0.004)
    _box(c, "Parapet", (0, -0.024, (sill-0.046)/2), (w, 0.168, sill-0.046), ivory, 0.006)
    _box(c, "Recess", (0, -0.016, sill-0.038), (w, 0.168, 0.018), reveal)
    _box(c, "Marble cap", (0, -0.038, sill-0.015), (w, 0.23, 0.03), floor, 0.003)
    _box(c, "Skirting", (0, -0.118, 0.036), (w, 0.027, 0.072), floor, 0.002)
    if sunset:
        _box(c, "Backing", (w/2-0.004, -1.02, h/2), (0.012, 1.59, h), trim)
        for j in range(28):
            _box(c, "Teak batten", (w/2-0.022, -0.25-0.057*j, h/2),
                 (0.038, 0.048, h), wood, 0.002)
        for j in range(15):
            _box(c, "Soffit board", (0, -0.197-j*0.11, h-0.008),
                 (w-0.085, 0.108, 0.016), ceiling, 0.0018)
        lamp = _material("Recessed light", (1, 0.63, 0.31), glow=4.9)
        for x in (-w*0.32, w*0.32):
            _object(c, "Bezel", _pin("Bezel", 0.048, 0.006, trim, 48), (x, -0.74, h-0.018))
            _object(c, "Diffuser", _pin("Opal", 0.036, 0.002, lamp, 48), (x, -0.74, h-0.021))
        planter(c, px, py)
