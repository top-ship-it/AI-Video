"""Blender 5.3 EEVEE | Top Grills, eight-second ascending macro.

blender -b --factory-startup -P shot_cable_macro.py -- --preview
blender -b --factory-startup -P shot_cable_macro.py -- --final --samples 8
"""

import argparse
import math
from pathlib import Path
import sys
import time

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from grill_kit import DIAMETER, build_kit


OUT = HERE / "out" / "cable-macro"
PREVIEW = (1, 120, 240)
AZIMUTH = math.radians(13.5)
ROLL = math.radians(26.5)
DISTANCE = 0.365
UP = Vector((0, 0, 1))
FORWARD = Vector((math.cos(AZIMUTH), math.sin(AZIMUTH), 0))
RIGHT = FORWARD.cross(UP)


def _light(scene, name, kind, source, energy, tint, center):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = tint
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = center + source
    obj.rotation_euler = (-source).to_track_quat('-Z', 'Y').to_euler()
    return data


def _lighting(scene, center):
    sun = _light(scene, "Late sun", 'SUN', FORWARD*0.62 - RIGHT*0.78 + UP*0.17,
                 2.25, (1.0, 0.69, 0.41), center)
    sun.angle = math.radians(4.0)
    # Vertical sources give the jacket two slender, unbroken reflections.
    for name, source, energy, color, width, length in (
        ("Warm edge", FORWARD*0.23 - RIGHT*0.37, 2.1, (1, 0.81, 0.61), 0.070, 1.1),
        ("Sky edge", FORWARD*0.28 + RIGHT*0.31, 3.4, (0.76, 0.86, 1), 0.082, 1.3),
        ("Window fill", -FORWARD*0.36 - RIGHT*0.245, 1.2, (1.0, 0.965, 0.93), 0.42, 0.87),
    ):
        light = _light(scene, name, 'AREA', source, energy, color, center)
        light.shape = 'RECTANGLE'
        light.size = width
        light.size_y = length
        light.use_shadow = False


def _camera(scene, center):
    data = bpy.data.cameras.new("69.5 mm | macro")
    cam = bpy.data.objects.new("Ascending dolly", data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    data.sensor_fit = 'VERTICAL'
    data.sensor_width = data.sensor_height = 8
    data.lens = 69.5
    data.clip_start = 0.018
    data.clip_end = 1500
    data.dof.use_dof = True
    data.dof.focus_distance = DISTANCE - DIAMETER/2
    data.dof.aperture_fstop = 13
    data.dof.aperture_blades = 9
    x = RIGHT*math.cos(ROLL) + UP*math.sin(ROLL)
    y = UP*math.cos(ROLL) - RIGHT*math.sin(ROLL)
    cam.rotation_euler = Matrix((x, y, -FORWARD)).transposed().to_euler()

    # Translate parallel to the wire, keeping the ink at constant optical depth.
    # A gentle ease at both ends preserves a long interval with the full line in view.
    for frame in range(scene.frame_start, scene.frame_end+1):
        t = (frame - scene.frame_start) / (scene.frame_end - scene.frame_start)
        t = 0.90*t + 0.10*t*t*(3-2*t)
        # Land the frame edges in spaces after SS and before 2.5.
        cam.location = (center - FORWARD*DISTANCE + UP*(-0.01857 + t*0.03829)
                        + RIGHT*((t-0.5)*0.0010))
        cam.keyframe_insert(data_path='location', frame=frame)


def build_scene(samples=8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1080
    scene.render.resolution_y = 1920
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1.0
    scene.render.fps = 30
    scene.render.fps_base = 1
    scene.frame_start, scene.frame_end = 1, 240
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.render.image_settings.compression = 15
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_raytracing = False
    scene.eevee.use_bokeh_jittered = False
    scene.eevee.bokeh_max_size = 47
    scene.eevee.bokeh_threshold = 1.6
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    kit = build_kit(print_yaw=AZIMUTH - math.pi/2)
    _lighting(scene, kit.stamp)
    _camera(scene, kit.stamp)
    scene.frame_set(1)
    return scene, kit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--preview', action='store_true')
    mode.add_argument('--final', action='store_true')
    parser.add_argument('--samples', type=int, default=8)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.samples < 1:
        parser.error('--samples must be positive')
    scene, kit = build_scene(args.samples)
    folder = OUT if args.preview else OUT / 'frames'
    folder.mkdir(parents=True, exist_ok=True)
    frames = PREVIEW if args.preview else range(scene.frame_start, scene.frame_end+1)
    prefix = 'preview_' if args.preview else ''
    print(f"EEVEE | {len(kit.cables)} cables | {args.samples} samples", flush=True)
    for frame in frames:
        scene.frame_set(frame)
        path = folder / f"{prefix}{frame:04d}.png"
        scene.render.filepath = str(path)
        start = time.perf_counter()
        result = bpy.ops.render.render(write_still=True)
        if 'FINISHED' not in result or not path.is_file():
            raise RuntimeError(f"Render failed for {path}")
        print(f"{path.name} | {time.perf_counter()-start:.2f} s", flush=True)


if __name__ == "__main__":
    main()

