"""Shared EEVEE setup, animation helpers and PNG entry point for product shots."""

import argparse
import math
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector

from grill_kit import _box, _material, _node, _object


def new_scene(samples, frames=240):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r = sc.render
    r.engine = 'BLENDER_EEVEE'
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1080, 1920, 100
    r.pixel_aspect_x = r.pixel_aspect_y = 1
    r.fps, r.fps_base = 30, 1
    sc.frame_start, sc.frame_end = 1, frames
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGB'
    r.image_settings.color_depth = '8'
    r.image_settings.compression = 15
    sc.eevee.taa_render_samples = samples
    sc.eevee.use_raytracing = False
    sc.eevee.use_bokeh_jittered = False
    sc.eevee.bokeh_max_size = 28
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    return sc


def run(name, build, preview):
    parser = argparse.ArgumentParser(description=name)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--preview', action='store_true')
    mode.add_argument('--final', action='store_true')
    parser.add_argument('--samples', type=int, default=8)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.samples < 1:
        parser.error('--samples must be positive')
    scene, kit = build(args.samples)
    folder = Path(__file__).resolve().parent / 'out' / name
    if args.final:
        folder /= 'frames'
    folder.mkdir(parents=True, exist_ok=True)
    frames = preview if args.preview else range(scene.frame_start, scene.frame_end + 1)
    prefix = 'preview_' if args.preview else ''
    print(f"EEVEE | {name} | {args.samples} samples", flush=True)
    for frame in frames:
        scene.frame_set(frame)
        path = folder / f"{prefix}{frame:04d}.png"
        scene.render.filepath = str(path)
        start = time.perf_counter()
        result = bpy.ops.render.render(write_still=True)
        if 'FINISHED' not in result or not path.is_file():
            raise RuntimeError(f"Render failed for {path}")
        print(f"{path.name} | {time.perf_counter()-start:.2f} s", flush=True)


def ease(f, a, b):
    t = max(0, min(1, (f-a)/(b-a)))
    return t*t*(3-2*t)


def key(obj, frame, *props):
    for prop in props or ('location',):
        obj.keyframe_insert(data_path=prop, frame=frame)


def parent(c, name, objects, pos=(0, 0, 0)):
    pivot = _object(c, name, None, pos)
    for obj in objects:
        obj.parent = pivot
        obj.location -= Vector(pos)
    return pivot


def camera(sc, lens, fstop=None):
    data = bpy.data.cameras.new(f"{lens} mm")
    cam = _object(sc.collection, "Dolly", data)
    sc.camera = cam
    data.sensor_fit = 'VERTICAL'
    data.sensor_width = data.sensor_height = 36
    data.lens = lens
    data.clip_start, data.clip_end = 0.016, 1400
    if fstop:
        data.dof.use_dof = True
        data.dof.aperture_fstop = fstop
        data.dof.aperture_blades = 9
    return cam


def aim(obj, location, target):
    obj.location = location
    direction = Vector(target) - Vector(location)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return direction.length


def shoot(cam, f, pos, target, focus=None):
    distance = aim(cam, pos, target)
    key(cam, f, 'location', 'rotation_euler')
    if cam.data.dof.use_dof:
        cam.data.dof.focus_distance = distance if focus is None else focus
        key(cam.data.dof, f, 'focus_distance')


def light(sc, name, pos, target, energy, color, size=None, shadow=False):
    data = bpy.data.lights.new(name, 'AREA' if size else 'SUN')
    obj = _object(sc.collection, name, data)
    aim(obj, pos, target)
    data.energy, data.color, data.use_shadow = energy, color, shadow
    if size:
        data.shape = 'RECTANGLE'
        data.size, data.size_y = size
    else:
        data.angle = math.radians(3)
    return obj


def gradient(tree, source, stops, x, y):
    n = _node(tree, 'ValToRGB', x, y)
    r = n.color_ramp
    r.elements.remove(r.elements[1])
    for i, (t, color) in enumerate(stops):
        e = r.elements.new(t) if i else r.elements[0]
        e.color = (*color, 1)
    r.interpolation = 'EASE'
    tree.links.new(source, n.inputs[0])
    return n.outputs[0]


def studio(sc, center, warm=True):
    """Broad reflection cards, two vertical strips and a seamless graded sweep."""
    sc.world = bpy.data.worlds.new("Studio reflection cards")
    t = sc.world.node_tree
    co = _node(t, 'TexCoord', -950, 0)
    dot = _node(t, 'VectorMath', -740, 0)
    dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (0.38, 0.16, 0.32)
    t.links.new(co.outputs['Generated'], dot.inputs[0])
    add = _node(t, 'Math', -530, 0)
    add.operation = 'ADD'
    add.inputs[1].default_value = 0.5
    t.links.new(dot.outputs['Value'], add.inputs[0])
    env = gradient(t, add.outputs[0], [
        (0, (0.32, 0.35, 0.4)), (0.23, (0.06, 0.06, 0.07)),
        (0.31, (1.9, 2.0, 2.15)), (0.38, (0.2, 0.22, 0.24)),
        (0.55, (0.08, 0.085, 0.09)), (0.67, (1.4, 1.32, 1.22)),
        (0.78, (0.12, 0.115, 0.11)), (1, (0.6, 0.62, 0.65))], -300, 0)
    t.links.new(env, t.nodes['Background'].inputs[0])
    t.nodes['Background'].inputs[1].default_value = 0.34 if warm else 0.55
    m = _material("Seamless paper", (0.5, 0.5, 0.5))
    t = m.node_tree
    co = _node(t, 'TexCoord', -1050, 0)
    dist = _node(t, 'VectorMath', -780, 0)
    dist.operation = 'DISTANCE'
    dist.inputs[1].default_value = (0.10, 0, 0.15) if warm else (-0.38, 0, 0.54)
    t.links.new(co.outputs['Object'], dist.inputs[0])
    scale = _node(t, 'Math', -550, 0)
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = 0.67 if warm else 0.49
    t.links.new(dist.outputs['Value'], scale.inputs[0])
    paper = gradient(t, scale.outputs[0], [
        (0, (1.55, 1.44, 1.29)), (0.57, (0.93, 0.84, 0.74)),
        (1, (0.255, 0.217, 0.18))] if warm else [
        (0, (0.465, 0.535, 0.62)), (0.56, (0.17, 0.205, 0.245)),
        (1, (0.048, 0.06, 0.082))], -305, 0)
    emit = _node(t, 'Emission', 5, 0)
    t.links.new(paper, emit.inputs[0])
    t.links.new(emit.outputs[0], t.nodes['Material Output'].inputs[0])
    _box(sc.collection, "Infinity sweep", (0, 1.05, center), (8, 0.01, 8), m)
    target = (0, 0, center)
    light(sc, "Overhead softbox", (-0.42, -0.42, center+0.57), target,
          7 if warm else 10, (1, 0.934, 0.83), (0.47, 0.74), True)
    light(sc, "Sky strip", (0.38, 0.14, center+0.09), target,
          6, (0.76, 0.87, 1), (0.085, 0.95))
    light(sc, "Warm strip", (-0.48, 0.21, center), target,
          4, (1, 0.84, 0.67), (0.073, 0.84))
