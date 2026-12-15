"""Top Grills balcony in metres. X runs along the rail, +Y faces outdoors, Z is up."""

import math
import random
from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Vector


DIAMETER = 0.0025
SPACING = 0.0508
REPEAT = 0.250
LEGEND = "TopGrills 2.5 MM SS Wire 316"
LAY = 0.014
INK_WIDTH, INK_HEIGHT = 0.032, 0.002
TAU = 2 * math.pi


def _collection(name, parent):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


def _object(c, name, data, pos=(0, 0, 0)):
    obj = bpy.data.objects.new(name, data)
    c.objects.link(obj)
    obj.location = pos
    return obj


def _mesh(name, verts, faces, material, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    if smooth:
        mesh.shade_smooth()
    mesh.update()
    return mesh


def _round_edges(obj, radius):
    if radius:
        bevel = obj.modifiers.new("Edge radius", 'BEVEL')
        bevel.width = radius
        bevel.segments = 3
        bevel.harden_normals = True
    return obj


_FACES = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
          (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def _corners(size):
    x, y, z = (s / 2 for s in size)
    return [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
            (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]


def _box(c, name, pos, size, mat, bevel=0):
    data = _mesh(name, _corners(size), _FACES, mat)
    return _round_edges(_object(c, name, data, pos), bevel)


def _lathe(name, rings, mat, sides=32):
    """Revolve axial position/radius pairs about local Z."""
    verts = [(r * math.cos(a * TAU / sides), r * math.sin(a * TAU / sides), z)
             for z, r in rings for a in range(sides)]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(sides):
            a = sides * i + j
            b = sides * i + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    end = len(verts) - sides
    faces.extend([tuple(reversed(range(sides))), tuple(range(end, len(verts)))])
    data = _mesh(name, verts, faces, mat, sides > 8)
    data.polygons[-1].use_smooth = data.polygons[-2].use_smooth = False
    return data


def _pin(name, radius, length, mat, sides=32):
    h = length / 2
    lip = min(0.00032, h * 0.35)
    return _lathe(name, [(-h, radius - lip), (-h + lip, radius),
                         (h - lip, radius), (h, radius - lip)], mat, sides)


def _node(tree, kind, x, y, label=""):
    n = tree.nodes.new("ShaderNode" + kind)
    n.location = (x, y)
    n.label = label
    return n


def _material(name, color, metal=0, rough=0.45, glow=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = m.diffuse_color
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if glow:
        p.inputs['Emission Color'].default_value = m.diffuse_color
        p.inputs['Emission Strength'].default_value = glow
    return m


# Seven rows per glyph, high bit on the left. The p descends below the baseline.
_FONT = {
    'T': (31, 4, 4, 4, 4, 4, 4),
    'o': (0, 0, 14, 17, 17, 17, 14),
    'p': (0, 0, 30, 17, 17, 17, 30, 16, 16),
    'G': (14, 17, 16, 23, 17, 17, 14),
    'r': (0, 0, 22, 25, 16, 16, 16),
    'i': (4, 0, 12, 4, 4, 4, 14),
    'l': (12, 4, 4, 4, 4, 4, 14),
    's': (0, 0, 15, 16, 14, 1, 30),
    '2': (14, 17, 1, 2, 4, 8, 31),
    '.': (0, 0, 0, 0, 0, 0, 4),
    '5': (31, 16, 16, 30, 1, 17, 14),
    'M': (17, 27, 21, 21, 17, 17, 17),
    'S': (15, 16, 16, 14, 1, 1, 30),
    'W': (17, 17, 17, 21, 21, 21, 10),
    'e': (0, 0, 14, 17, 31, 16, 14),
    '3': (30, 1, 1, 14, 1, 1, 30),
    '1': (4, 12, 4, 4, 4, 4, 14),
    '6': (6, 8, 16, 30, 17, 17, 14),
}


def _image(name, rgba):
    h, w = rgba.shape[:2]
    im = bpy.data.images.new(name, width=w, height=h, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(rgba.astype(np.float32, copy=False).ravel())
    im.update()
    im.pack()
    return im


def _ink():
    # Draw just the inked part of a repeat at 64 pixels/mm. No font files.
    dots = []
    pen = 0.0
    for char in LEGEND:
        if char == ' ':
            pen += 4.1
            continue
        trim = {'.': 2, 'i': 1, 'l': 1, '1': 1}.get(char, 0)
        for row, bits in enumerate(_FONT[char]):
            for col in range(5):
                if bits & (16 >> col):
                    dots.append((pen + col - trim, 3 - row))
        pen += 6.5 - 2 * trim
    pitch = 0.000167
    w, h = 2048, 128
    px = w / INK_WIDTH
    py = h / INK_HEIGHT
    mask = np.zeros((h, w), dtype=np.float32)
    rng = random.Random(316)
    for x, y in dots:
        # Slight feed drift plus nozzle scatter. Keep every dot, including the point.
        drift = 0.105 * math.sin(x * 0.19) + 0.052 * math.sin(x * 0.57)
        cx = w / 2 + (x - (pen - 2.5) / 2 + rng.uniform(-0.084, 0.084)) * pitch * px
        cy = h / 2 + (y + drift + rng.uniform(-0.082, 0.082)) * pitch * py
        radius = pitch * rng.uniform(0.399, 0.506)
        j, i = int(cx) - 6, int(cy) - 6
        yy, xx = np.mgrid[i:i+13, j:j+13]
        dist = np.hypot((xx + 0.5 - cx) * rng.uniform(0.93, 1.08) / px, (yy + 0.5 - cy) / py)
        tile = mask[i:i+13, j:j+13]
        coverage = np.clip((radius - dist) * px + 0.5, 0, 1)
        np.maximum(tile, coverage * rng.uniform(0.85, 1.0), out=tile)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = mask[:, :, None]
    return _image(LEGEND, rgba)


def _strand_map():
    """Bake a seamless lay of helices and their finer wires in cylindrical UV.

    RGB holds the normal below the clear jacket. Alpha holds the occlusion
    in the valleys. Only the metal normal varies, keeping the coating smooth.
    """
    h, w = 1536, 768
    v = np.arange(h, dtype=np.float32)[:, None] / h
    u = np.arange(w, dtype=np.float32)[None, :] / w
    helix = (8 * (u - v) + 0.041 * np.sin(TAU * (5 * u + 2 * v))
             + 0.064 * np.cos(TAU * (2 * u - 3 * v))
             + 0.023 * np.sin(TAU * (9 * u - 5 * v)))
    across = (helix + 0.5) % 1 - 0.5
    crown = np.sqrt(1 - 3.88 * across ** 2)
    # Bend each filament over the convex surface of a larger bundle.
    wire = (1.23 * np.arcsin(1.96 * across) + 6 * v + 0.09 * np.sin(TAU * 3 * u)
            + 0.055 * np.cos(TAU * (12 * u + 5 * v)))
    fine = np.sqrt(1 - 3.79 * ((wire + 0.5) % 1 - 0.5) ** 2)
    grain = np.random.default_rng(304).normal(0, 1, (h, w)).astype(np.float32)
    # Fine drawing marks change direction with the individual wires. Their
    # lower contrast keeps the lettering distinct even on a small screen.
    stria = 4.5 * wire + 24 * v + 0.11 * np.sin(TAU * (13 * u + 5 * v))
    stria = np.cos(TAU * stria)
    height = (0.075 * crown + 0.023 * fine + 0.00148 * stria + 0.00042 * grain) * 0.001
    du = (np.roll(height, 1, 1) - np.roll(height, -1, 1)) * w / (TAU * DIAMETER)
    dv = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * h / (2 * LAY)
    norm = np.sqrt(1 + du * du + dv * dv)
    ao = 0.20 + 0.39 * crown + 0.33 * fine + 0.043 * stria + 0.035 * grain
    return _image("SS | twisted bundles and filaments", np.dstack(
        (0.5 + 0.5 * du / norm, 0.5 + 0.5 * dv / norm, 0.5 + 0.5 / norm, ao.clip(0, 1))))


def _rope_material(strands, ink=None):
    m = _material("Printed | " + LEGEND if ink else "Cable | jacketed steel",
                  (0.38, 0.425, 0.46), 0.39, 0.37)
    t = m.node_tree
    p = t.nodes['Principled BSDF']
    p.location = (70, 300)
    p.inputs['Coat Weight'].default_value = 1
    p.inputs['Coat Roughness'].default_value = 0.117
    p.inputs['Coat IOR'].default_value = 1.48
    geom = _node(t, 'NewGeometry', -1240, -160, "Smooth outer jacket")
    t.links.new(geom.outputs['Normal'], p.inputs['Coat Normal'])
    # Approximate looking through more clear jacket near the silhouette.
    angle = _node(t, 'VectorMath', -1010, -180, "View cosine")
    angle.operation = 'DOT_PRODUCT'
    t.links.new(geom.outputs['Normal'], angle.inputs[0])
    t.links.new(geom.outputs['Incoming'], angle.inputs[1])
    visibility = _node(t, 'MapRange', -785, -130, "Strands through coating")
    visibility.interpolation_type = 'SMOOTHSTEP'
    visibility.inputs[1].default_value = 0.28
    visibility.inputs[2].default_value = 0.63
    visibility.inputs[3].default_value = 0.09
    visibility.inputs[4].default_value = 0.77
    t.links.new(angle.outputs['Value'], visibility.inputs[0])
    rim = _node(t, 'ValToRGB', -500, -330, "Sky reflection on the clear edge")
    rim.color_ramp.elements[0].position = 0.20
    rim.color_ramp.elements[1].position = 0.49
    rim.color_ramp.elements[1].color = (0, 0, 0, 1)
    rim.color_ramp.elements.new(0.37).color = (0.43, 0.49, 0.56, 1)
    rim.color_ramp.interpolation = 'EASE'
    t.links.new(angle.outputs['Value'], rim.inputs[0])
    t.links.new(rim.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 0.58
    uv = _node(t, 'UVMap', -1080, 350)
    uv.uv_map = 'Lay'
    tex = _node(t, 'TexImage', -865, 350)
    tex.image = strands
    t.links.new(uv.outputs[0], tex.inputs[0])
    normal = _node(t, 'NormalMap', -510, 40)
    normal.uv_map = 'Lay'
    t.links.new(visibility.outputs[0], normal.inputs['Strength'])
    t.links.new(tex.outputs[0], normal.inputs['Color'])
    t.links.new(normal.outputs[0], p.inputs['Normal'])
    steel = _node(t, 'MixRGB', -485, 345, "Light grey stainless")
    steel.inputs[1].default_value = (0.048, 0.056, 0.063, 1)
    steel.inputs[2].default_value = (0.355, 0.407, 0.442, 1)
    t.links.new(tex.outputs['Alpha'], steel.inputs[0])
    t.links.new(steel.outputs[0], p.inputs['Base Color'])
    out = t.nodes['Material Output']
    out.location = (820, 260)
    if ink:
        coords = _node(t, 'UVMap', -1280, 735)
        coords.uv_map = 'Stamp'
        repeat = _node(t, 'VectorMath', -1060, 735, "250 mm repeat")
        repeat.operation = 'FRACTION'
        t.links.new(coords.outputs[0], repeat.inputs[0])
        crop = _node(t, 'VectorMath', -860, 735, "Isolate inked area")
        crop.operation = 'MULTIPLY_ADD'
        sx = REPEAT / INK_WIDTH
        sy = math.pi * DIAMETER / INK_HEIGHT
        crop.inputs[1].default_value = (sx, sy, 1)
        crop.inputs[2].default_value = ((1-sx)/2, (1-sy)/2, 0)
        t.links.new(repeat.outputs[0], crop.inputs[0])
        stamp = _node(t, 'TexImage', -645, 735, "Dot matrix")
        stamp.image = ink
        stamp.extension = 'CLIP'
        t.links.new(crop.outputs[0], stamp.inputs[0])
        pigment = _node(t, 'BsdfPrincipled', 60, 740, "Graphite ink")
        pigment.hide = True
        pigment.inputs['Base Color'].default_value = (0.034, 0.041, 0.063, 1)
        pigment.inputs['Roughness'].default_value = 0.48
        pigment.inputs['Specular IOR Level'].default_value = 0.20
        mix = _node(t, 'MixShader', 560, 360)
        # Compensate for the contrast lost as individual ink dots fall below
        # one pixel. Preserve the actual dot coverage at macro distance.
        camera = _node(t, 'CameraData', -755, 1080)
        gain = _node(t, 'MapRange', -505, 1050)
        gain.inputs[1].default_value = 0.48
        gain.inputs[2].default_value = 1.60
        gain.inputs[3].default_value = 1.0
        gain.inputs[4].default_value = 3.8
        t.links.new(camera.outputs['View Distance'], gain.inputs[0])
        density = _node(t, 'Math', -245, 935)
        density.operation = 'MULTIPLY'
        density.use_clamp = True
        t.links.new(stamp.outputs[0], density.inputs[0])
        t.links.new(gain.outputs[0], density.inputs[1])
        t.links.new(density.outputs[0], mix.inputs[0])
        t.links.new(p.outputs[0], mix.inputs[1])
        t.links.new(pigment.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], out.inputs[0])
    return m


def _rope(length, mat, stamp_center=None):
    # The face at local -Y carries the legend. Its baseline runs upward.
    # Short faces keep the interpolated UVs stable at macro magnifications.
    # A single 2 m face would be over 30,000 times longer than it is wide.
    sides = 128 if stamp_center is not None else 64
    steps = math.ceil(length / (0.002 if stamp_center is not None else 0.032))
    r = DIAMETER / 2
    angles = [(i / sides - 0.5) * TAU for i in range(sides)]
    ring = [(r * math.sin(a), -r * math.cos(a)) for a in angles]
    verts = [(x, y, length*j/steps) for j in range(steps+1) for x, y in ring]
    faces = [(i, i+1, i+1+sides, i+sides) if (i+1) % sides else
             (i, i+1-sides, i+1, i+sides) for i in range(steps*sides)]
    data = _mesh("2.5 mm | " + mat.name, verts, faces, mat, True)
    lay = data.uv_layers.new(name="Lay")
    uv = np.empty((steps, sides, 4, 2), dtype=np.float32)
    uv[:, :, :, 0] = (np.arange(sides)[:, None] + (0, 1, 1, 0)) / sides
    uv[:, :, :, 1] = (np.arange(steps)[:, None, None] + (0, 0, 1, 1)) * (length / steps)
    lay_uv = uv.copy()
    lay_uv[..., 1] /= LAY
    # Vary the pitch over several turns without disturbing the ink repeat.
    lay_uv[..., 1] += (0.029 * np.sin(uv[..., 1] * 91)
                       + 0.018 * np.sin(uv[..., 1] * 147))
    lay.data.foreach_set('uv', lay_uv.ravel())
    if stamp_center is not None:
        stamp = data.uv_layers.new(name="Stamp")
        stamp_uv = np.empty_like(uv)
        stamp_uv[..., 0] = 0.5 + (uv[..., 1] - stamp_center) / REPEAT
        stamp_uv[..., 1] = 1 - uv[..., 0]
        stamp.data.foreach_set('uv', stamp_uv.ravel())
    return data


def _extrude(c, name, width, section, mat, z, sign):
    # Cross-section coordinates on the drawing are in mm, mirrored at the soffit.
    profile = [(y / 1000, sign * h / 1000) for y, h in section]
    n = len(profile)
    if sum(y * profile[(i+1) % n][1] - h * profile[(i+1) % n][0]
           for i, (y, h) in enumerate(profile)) < 0:
        profile.reverse()
    verts = [(x, y, h) for x in (-width/2, width/2) for y, h in profile]
    faces = [(i, (i+1) % n, (i+1) % n + n, i+n) for i in range(n)]
    faces += [tuple(reversed(range(n))), tuple(range(n, n*2))]
    return _round_edges(_object(c, name, _mesh(name, verts, faces, mat), (0, 0, z)), 0.00045)


def _tracks(parent, width, heights, xs, finish, silver, rubber):
    washer = _pin("Black washer", 0.0074, 0.0024, rubber)
    head = _pin("Stainless hex", 0.0048, 0.004, silver, 6)
    screw = _pin("Cover screw", 0.0032, 0.0015, silver)
    tracks = []
    for side, z, s in (("Sill", heights[0], 1), ("Soffit", heights[1], -1)):
        c = _collection(side + " | covered angle", parent)
        base = _extrude(c, "L section", width,
                 [(-14, 0), (10, 0), (10, 21), (8, 21), (8, 2), (-14, 2)], finish, z, s)
        cover = _extrude(c, "Flat cover | folded lip", width,
                 [(-14, 2), (-14, 19), (-10, 23), (-2.7, 23), (-2.7, 21.6),
                  (-9.4, 21.6), (-12.6, 18.4), (-12.6, 2)], finish, z, s)
        lip = _extrude(c, "Rear lip", width, [(2.7, 19.6), (8.1, 19.6), (8.1, 21), (2.7, 21)], finish, z, s)
        bolts = []
        for x in xs:
            for data, y in ((washer, 0.0068), (head, 0.0036)):
                part = _object(c, data.name, data, (x, y, z + s * 0.011))
                part.rotation_euler.x = math.pi / 2
                bolts.append(part)
        count = max(2, math.ceil(width / 0.38))
        strip = [cover]
        for i in range(count):
            x = width * ((i + 0.5) / count - 0.5)
            part = _object(c, "Cover fixing", screw, (x, -0.01455, z + s * 0.010))
            part.rotation_euler.x = math.pi / 2
            strip.append(part)
            for dx, dz in ((0.0035, 0.00068), (0.00068, 0.0035)):
                strip.append(_box(c, "Phillips recess", (x, -0.01530, z + s * 0.010),
                     (dx, 0.00005, dz), rubber))
        rail = [base, lip]
        for sign in (-1, 1):
            rail.append(_box(c, "End cap", (sign * (width/2 - 0.0007), -0.002, z+s*0.0105),
                 (0.0014, 0.0238, 0.0208), finish, 0.00045))
        tracks.append(SimpleNamespace(rail=rail, cover=strip, bolts=bolts))
    return tracks


def _loop(c, pts, mat):
    curve = bpy.data.curves.new("Turnback", "CURVE")
    curve.dimensions = '3D'
    curve.bevel_depth = DIAMETER / 2
    curve.bevel_resolution = 3
    curve.resolution_u = 8
    curve.use_fill_caps = True
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(pts) - 1)
    for bp, pos in zip(spline.bezier_points, pts):
        bp.co = pos
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    curve.materials.append(mat)
    return _object(c, "Returned eye", curve)


def _support(parent, width, heights, xs, z, cable, silver, rubber):
    c = _collection("Lateral support | crimped eyes", parent)
    arm = _pin("T-clip | cross sleeve", 0.00194, 0.023, silver)
    stem = _lathe("T-clip | pressed neck",
                  [(a/1000, b/1000) for a, b in (
                      (-11, 1.68), (-10.8, 1.89), (-4.4, 1.89), (-3, 2.02),
                      (-2, 2.47), (-1, 3.4), (1, 3.4), (2, 2.47),
                      (3, 2.02), (4.4, 1.89), (10.8, 1.89), (11, 1.68))], silver)
    y = -DIAMETER
    clips = []
    for x in xs:
        sleeve = _object(c, arm.name, arm, (x, y, z))
        sleeve.rotation_euler.y = math.pi/2
        clips.append((sleeve, _object(c, stem.name, stem, (x, 0, z))))
    run = width/2 - 0.023
    line = _object(c, "Support | 2.5 mm", _rope(2 * run, cable), (-run, y, z))
    line.rotation_euler.y = math.pi/2
    pin = _pin("Shoulder bolt", 0.0042, 0.011, silver)
    washer = _pin("Anchor washer", 0.008, 0.002, rubber)
    nut = _pin("Anchor | hex", 0.006, 0.0045, silver, 6)
    ends = []
    for s in (-1, 1):
        start = len(c.objects)
        x = s * (width/2 - 0.011)
        for data, dy in ((washer, 0.005), (pin, 0), (nut, -0.006)):
            _object(c, data.name, data, (x, y+dy, z+0.0057)).rotation_euler.x = math.pi/2
        _box(c, "End bracket", (s*(width/2-0.010), y+0.0075, z+0.0057),
             (0.020, 0.003, 0.021), silver, 0.0007)
        pts = [(-12, 0), (0, 0), (5.7, 5.7), (0, 11.4), (-12, 3), (-29, 2.65)]
        _loop(c, [(x+s*a/1000, y, z+b/1000) for a, b in pts], silver)
        _box(c, "Swaged ferrule", (x - s*0.017, y, z+0.00142),
             (0.009, 0.004, 0.0066), silver, 0.00135)
        ends.append(list(c.objects)[start:])
    crossbar = list(c.objects)
    tails = []
    # Folded back vertical tails under the end covers, as in the sill detail.
    for x, base, sign in ((xs[0], heights[0], 1), (xs[-1], heights[1], -1)):
        start = len(c.objects)
        _loop(c, [(x+sign*a/1000, 0, base+sign*b/1000)
                  for a, b in ((0, 15), (-3, 9), (-8, 12), (-7, 23), (-3, 34), (-2.8, 53))], silver)
        _box(c, "End crimp", (x-sign*0.0015, 0, base+sign*0.039),
             (0.0063, 0.004, 0.010), silver, 0.0012)
        tails.append(list(c.objects)[start:])
    return SimpleNamespace(parts=crossbar, line=line, clips=clips, ends=ends, tails=tails)


def _marble():
    m = _material("Honed pearl marble", (0.81, 0.79, 0.75), rough=0.32)
    t = m.node_tree
    uv = _node(t, "TexCoord", -940, 120)
    stone = _node(t, "TexNoise", -730, 120)
    stone.inputs['Scale'].default_value = 2.6
    stone.inputs['Detail'].default_value = 6
    stone.inputs['Distortion'].default_value = 0.36
    t.links.new(uv.outputs['Object'], stone.inputs['Vector'])
    ramp = _node(t, 'ValToRGB', -450, 120)
    ramp.color_ramp.elements[0].position = 0.30
    ramp.color_ramp.elements[0].color = (0.52, 0.54, 0.56, 1)
    ramp.color_ramp.elements[1].position = 0.445
    ramp.color_ramp.elements[1].color = (0.85, 0.82, 0.76, 1)
    t.links.new(stone.outputs[0], ramp.inputs[0])
    t.links.new(ramp.outputs[0], t.nodes['Principled BSDF'].inputs[0])
    return m


def _balcony(parent, width, height, sill):
    c = _collection("Balcony | architecture", parent)
    cream = _material("Ivory stucco", (0.76, 0.675, 0.54), rough=0.79)
    marble = _marble()
    _box(c, "Polished floor", (0, -0.968, -0.085), (width+0.32, 2.1, 0.17), marble, 0.004)
    _box(c, "Parapet", (0, -0.025, (sill-0.025)/2), (width, 0.17, sill-0.025), cream, 0.003)
    _box(c, "Coping", (0, -0.025, sill-0.0125), (width, 0.196, 0.025), marble, 0.0025)
    _box(c, "Ceiling slab", (0, -0.968, height+0.105), (width+0.32, 2.1, 0.21), cream, 0.004)
    for s in (-1, 1):
        _box(c, "Pier", (s * (width/2+0.08), -0.25, height/2),
             (0.16, 0.61, height), cream, 0.002)


def _skyline(parent):
    """Batch the skyline into one mesh so EEVEE doesn't draw thousands of objects."""
    c = _collection("City | high-rise district", parent)
    materials = [
        _material("Limestone", (0.56, 0.44, 0.33), glow=0.24),
        _material("Slate glass", (0.061, 0.116, 0.161), 0.21, 0.39, 0.35),
        _material("Blue concrete", (0.19, 0.245, 0.28), glow=0.28),
        _material("Sandstone", (0.72, 0.57, 0.43), glow=0.22),
        _material("Distant haze", (0.51, 0.51, 0.53), glow=0.61),
        _material("Roof gardens", (0.075, 0.155, 0.115), glow=0.35),
        _material("Window | amber", (1, 0.41, 0.10), glow=3.1),
        _material("Window | sun glint", (1, 0.55, 0.21), glow=11),
        _material("Window | cool", (0.75, 0.84, 1), glow=1.6),
    ]
    vertices, faces, indices = [], [], []

    def block(x, y, z, dx, dy, dz, index):
        start = len(vertices)
        vertices.extend((x+a, y+b, z+d) for a, b, d in _corners((dx, dy, dz)))
        faces.extend(tuple(start+i for i in face) for face in _FACES)
        indices.extend([index] * 6)

    rng = random.Random(508)
    ground = -62
    block(0, 0, ground-2, 1900, 1900, 4, 5)
    # Stepped roofs across the main vista, with more distant blocks behind.
    angle = math.radians(13.5)
    d = Vector((math.cos(angle), math.sin(angle)))
    right = Vector((d.y, -d.x))
    towers = [
        (395, -0.096, -7, 16, 0), (455, -0.051, 15, 13, 2),
        (535, -0.018, 2, 14, 3), (400, 0.014, -11, 15, 0),
        (485, 0.051, 8, 17, 1), (355, 0.092, 26, 15, 0),
        (292, -0.045, -18, 13, 1), (265, 0.043, -22, 17, 2),
    ]
    for depth, offset, roof, size, style in towers:
        x, y = (d + offset * right) * depth
        front = x - size/2
        block(x, y, (roof+ground)/2, size, size, roof-ground, style)
        block(x, y, roof+1.45, size*0.67, size*0.63, 2.9, style)
        block(x, y, roof+3.3, size*0.28, size*0.28, 1.2, 2)
        for level in range(int((roof-ground)/3.3)):
            h = roof - level * 3.3
            block(x, y, h, size+1, size+1.1, 0.43, 3 if style == 0 else 0)
            for j in range(5):
                wy = y + (j-2) * size * 0.183
                window = rng.choice((1, 1, 1, 2, style))
                if rng.random() < 0.069:
                    window = rng.choice((6, 6, 7, 8))
                block(front-0.12, wy, h-1.55, 0.28, size*0.115, 1.73, window)
        for j in (-1, 1):
            block(front-0.3, y+j*size*0.46, (roof+ground)/2, 0.84, 0.52, roof-ground, style)
    for i in range(101):
        alpha = math.pi * i/100
        distance = rng.uniform(610, 810)
        roof = rng.uniform(-8, 21)
        block(distance*math.cos(alpha), distance*math.sin(alpha), (roof+ground)/2,
              rng.uniform(15, 31), rng.uniform(14, 24), roof-ground, 4)
    for i in range(44):
        alpha = math.pi * i/43
        dist = rng.uniform(148, 354)
        roof = rng.uniform(-18, 26) if abs(alpha-angle) > 0.15 else -30
        x, y = dist * math.cos(alpha), dist * math.sin(alpha)
        block(x, y, (roof+ground)/2, 19, 18, roof-ground, rng.randrange(4))
        for j in range(4):
            block(x+rng.uniform(-7, 7), y+rng.uniform(-6, 6), roof, 6, 7, rng.uniform(2, 7), 5)
    data = _mesh("Residential skyline", vertices, faces, materials[0])
    for mat in materials[1:]:
        data.materials.append(mat)
    data.polygons.foreach_set("material_index", np.array(indices, dtype=np.int32))
    _object(c, "Towers, terraces and windows", data)


def _world(scene):
    world = bpy.data.worlds.new("Hazy sunset")
    scene.world = world
    t = world.node_tree
    bg = t.nodes['Background']
    coord = _node(t, 'TexCoord', -1170, 110)
    split = _node(t, 'SeparateXYZ', -930, 110)
    t.links.new(coord.outputs['Generated'], split.inputs[0])
    altitude = _node(t, 'MapRange', -730, 110)
    altitude.inputs[1].default_value = -0.065
    altitude.inputs[2].default_value = 0.129
    t.links.new(split.outputs['Z'], altitude.inputs[0])
    sky = _node(t, 'ValToRGB', -500, 130, "Warm horizon to blue zenith")
    ramp = sky.color_ramp
    ramp.elements.remove(ramp.elements[1])
    for i, (pos, color) in enumerate([
            (0, (0.26, 0.26, 0.27)), (0.23, (1.42, 0.83, 0.46)),
            (0.40, (2.75, 1.46, 0.6)), (0.57, (1.60, 1.29, 1.10)),
            (0.84, (0.46, 0.77, 1.30)), (1, (0.32, 0.56, 0.98))]):
        element = ramp.elements.new(pos) if i else ramp.elements[0]
        element.color = (*color, 1)
    ramp.interpolation = 'EASE'
    t.links.new(altitude.outputs[0], sky.inputs[0])
    cloud = _node(t, 'TexNoise', -700, -210, "Soft high clouds")
    cloud.inputs['Scale'].default_value = 27
    cloud.inputs['Detail'].default_value = 4
    t.links.new(coord.outputs['Generated'], cloud.inputs[0])
    mist = _node(t, 'MapRange', -470, -225)
    mist.inputs[1].default_value = 0.445
    mist.inputs[2].default_value = 0.69
    mist.inputs[4].default_value = 0.48
    t.links.new(cloud.outputs[0], mist.inputs[0])
    blend = _node(t, "MixRGB", -195, 120)
    blend.inputs[2].default_value = (1.79, 1.57, 1.44, 1)
    t.links.new(mist.outputs[0], blend.inputs[0])
    t.links.new(sky.outputs[0], blend.inputs[1])
    t.links.new(blend.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.82


def build_kit(width=3.2, height=2.95, track_colour="dark", *, print_yaw=0.0,
              sill=1.0, exterior=True, scene=None):
    """Build a complete kit without clearing existing objects. Distances are metres.

    Height is the ceiling above the finished floor. The stamp faces the room
    (-Y) at zero yaw. Positive angles rotate about Z, in radians. The returned
    coordinates are suitable for framing a shot or attaching a focus target.
    Set exterior=False for a freestanding studio sample.
    """
    if width < 0.16 or sill < 0 or height - sill < 0.30:
        raise ValueError("Allow a 0.16 m rail and a 0.30 m clear span above the sill")
    if track_colour not in ("dark", "white"):
        raise ValueError("track_colour must be 'dark' or 'white'")
    scene = scene or bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    root = _collection("Top Grills", scene.collection)
    span = height - sill
    # Leave room for eyes and ferrules on each side, distributing the rest equally.
    count = 1 + math.floor((width - 0.108) / SPACING)
    xs = [(i - (count-1)/2) * SPACING for i in range(count)]
    hero = count // 2
    support_z = sill + 0.46 * span
    stamp_z = support_z + max(1, round(0.18 * span / REPEAT)) * REPEAT - 0.078
    heights = (sill, height)
    silver = _material("Pressed silver | SS", (0.65, 0.66, 0.67), 0.92, 0.17)
    rubber = _material("Black washer", (0.012, 0.014, 0.017), 0.04, 0.62)
    finish = (_material("Graphite | coated steel", (0.069, 0.080, 0.097), 0.47, 0.35)
              if track_colour == "dark" else
              _material("White | coated steel", (0.85, 0.855, 0.86), 0.17, 0.31))
    strands = _strand_map()
    plain = _rope_material(strands)
    printed = _rope_material(strands, _ink())
    bottom = sill + 0.010
    length = span - 0.020
    blank = _rope(length, plain)
    marked = _rope(length, printed, stamp_z - bottom)
    cables = _collection("Vertical cables | 50.8 mm pitch", root)
    verticals = []
    for i, x in enumerate(xs):
        obj = _object(cables, "Print | SS 316" if i == hero else f"Cable {i+1:02d}",
                      marked if i == hero else blank, (x, 0, bottom))
        obj.rotation_euler.z = print_yaw
        verticals.append(obj)
    tracks = _tracks(root, width, heights, xs, finish, silver, rubber)
    support = _support(root, width, heights, xs, support_z, plain, silver, rubber)
    if exterior:
        _balcony(root, width, height, sill)
        _skyline(root)
        _world(scene)
    return SimpleNamespace(root=root, cables=verticals, printed=verticals[hero],
                           stamp=Vector((xs[hero], 0, stamp_z)), support_z=support_z,
                           sill=sill, height=height, width=width, support=support,
                           lower=tracks[0], upper=tracks[1])


