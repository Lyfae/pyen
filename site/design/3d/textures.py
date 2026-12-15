# Surfaces for pyen.app, cut from the same materials as the night desk.
#
#   blender -b -P design/3d/textures.py -- --out <dir> [--samples 256]
#
# desk-edge: the front of the walnut desk, seen from just above, on a clear
#   background; the page's demo screens stand on it.
# walnut-top: the desk from above under the lamp, for the closing section.
# felt: the dark felt of the wall and the desk mat, for panels.

import bpy, math, sys, os, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from materials import walnut, felt

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--only', default='')
args = ap.parse_args(argv)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices: d.use = d.type == kind
            s.cycles.device = 'GPU'
            break
        except Exception:
            pass
    s.cycles.samples = args.samples
    s.cycles.use_denoising = True
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.005, 0.009, 1)
    return s


def area(name, loc, rot, energy, size, color):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = size; d.color = color
    o = bpy.data.objects.new(name, d); o.location = loc; o.rotation_euler = rot
    bpy.context.collection.objects.link(o)
    return o


def slab(w, d, h, material, z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, z - h / 2))
    o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True)
    mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = 0.004; mod.segments = 5
    o.data.materials.append(material)
    for p in o.data.polygons: p.use_smooth = True
    return o


def camera(s, loc, rot, ortho=None, lens=50):
    c = bpy.data.cameras.new('cam')
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    else: c.lens = lens
    o = bpy.data.objects.new('cam', c); o.location = loc; o.rotation_euler = rot
    bpy.context.collection.objects.link(o); s.camera = o


def render(s, name, w, h, clear=False):
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.film_transparent = clear
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    s.render.filepath = os.path.join(args.out, name + '.png')
    bpy.ops.render.render(write_still=True)


def want(name):
    return not args.only or name in args.only.split(',')


if want('desk-edge'):
    # A long desk; the camera sits level with the top, a little in front, so the top
    # recedes in a thin band above a lit front edge.
    s = fresh()
    slab(6.0, 0.8, 0.04, walnut('walnut'))
    area('lamp', (1.2, -1.2, 1.2), (math.radians(55), 0, math.radians(35)), 140, 1.2, (1, 0.72, 0.45))
    area('glow', (0, 0.7, 0.6), (math.radians(-60), 0, 0), 8, 4.0, (0.55, 0.8, 1.0))
    bpy.context.scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    camera(s, (0, -3.2, 0.95), (math.radians(73), 0, 0), ortho=3.0)
    render(s, 'desk-edge', 3000, 360, clear=True)

if want('walnut-top'):
    s = fresh()
    slab(4.0, 2.4, 0.04, walnut('walnut', 2.6))
    area('lamp', (1.1, 0.6, 1.6), (0, 0, 0), 30, 2.2, (1, 0.72, 0.45))
    area('glow', (-1.2, 0.9, 1.6), (0, 0, 0), 30, 1.5, (0.55, 0.8, 1.0))
    camera(s, (0, 0, 3), (0, 0, 0), ortho=3.2)
    render(s, 'walnut-top', 2400, 1350)

if want('felt'):
    s = fresh()
    slab(3.0, 3.0, 0.01, felt('felt', (0.03, 0.032, 0.038), fibre=420))
    area('soft', (1.2, 0.4, 0.5), (0, math.radians(68), math.radians(20)), 30, 2.5, (1, 0.9, 0.82))
    # The denoiser would wipe out the fibres, so this one is sampled clean instead.
    s.cycles.use_denoising = False
    s.cycles.samples = max(args.samples, 512)
    camera(s, (0, 0, 2), (0, 0, 0), ortho=0.9)
    render(s, 'felt', 1200, 1200)
