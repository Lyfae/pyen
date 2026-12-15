# The night desk for pyen.app, built from scratch so it can be re-rendered.
#
#   blender -b -P design/3d/desk.py -- --shot hero --out <dir> [--frames 1-240] [--samples 128] [--res 1920x1080]
#
# Shots: hero (a slow, looping drift over the whole desk), studio (close on the left
# monitor showing Pyen Studio), rain (from the left, along the arc to the portrait monitor).
# Wallpaper footage comes from promo/out/demo, rendered by the promo project.

import bpy, math, sys, os, argparse
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--shot', default='hero')
ap.add_argument('--out', required=True)
ap.add_argument('--frames', default='1')
ap.add_argument('--samples', type=int, default=128)
ap.add_argument('--res', default='1920x1080')
args = ap.parse_args(argv)

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.normpath(os.path.join(HERE, '..', '..'))
DEMO = os.path.join(SITE, 'promo', 'out', 'demo')
STUDIO = os.path.join(SITE, 'promo', 'public', 'studio')
LOOP = 240  # the wallpaper clips are 8 s at 30 fps

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from materials import mat, plain, walnut, brushed, felt

def screen(name, path, crop=None, strength=1.5, movie=True):
    """A lit panel playing `path`. `crop` = (x0, y0, w, h) of the picture to show, in 0..1."""
    m, n, l, b = mat(name)
    img = bpy.data.images.load(path)
    tex = n.new('ShaderNodeTexImage'); tex.image = img; tex.extension = 'EXTEND'
    if movie:
        img.source = 'MOVIE'
        u = tex.image_user; u.frame_duration = LOOP; u.frame_start = 1; u.use_cyclic = True; u.use_auto_refresh = True
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping')
    if crop:
        x0, y0, w, h = crop
        mp.inputs['Location'].default_value = (x0, y0, 0); mp.inputs['Scale'].default_value = (w, h, 1)
    l.new(tc.outputs['UV'], mp.inputs['Vector']); l.new(mp.outputs['Vector'], tex.inputs['Vector'])
    out = n['Material Output']
    em = n.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = strength
    l.new(tex.outputs['Color'], em.inputs['Color'])
    # A glass front: a little reflection over the picture.
    gl = n.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.08
    gl.inputs['Color'].default_value = (0.04, 0.04, 0.045, 1)
    add = n.new('ShaderNodeAddShader'); l.new(em.outputs[0], add.inputs[0]); l.new(gl.outputs[0], add.inputs[1])
    l.new(add.outputs[0], out.inputs['Surface'])
    return m

# ---------------------------------------------------------------- geometry

def box(name, size, loc, material, bevel=0.0, parent=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = bevel; mod.segments = 4; mod.limit_method = 'ANGLE'
    o.data.materials.append(material)
    if parent: o.parent = parent
    for p in o.data.polygons: p.use_smooth = True
    return o

def plane(name, w, h, loc, material, parent=None, rot=(math.pi / 2, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = (w, h, 1)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(material)
    if parent: o.parent = parent
    return o

BLACK = plain('bezel', (0.012, 0.012, 0.014), rough=0.35, coat=0.3)
ALU = brushed('aluminium')
DARK_ALU = brushed('space grey', (0.16, 0.165, 0.18))

def monitor(name, w, h, x, y, z, turn, picture, foot_z=0.75):
    """A thin-bezel monitor on an aluminium stand. (x, y, z) is the screen's centre."""
    rig = bpy.data.objects.new(name, None); scene.collection.objects.link(rig)
    rig.location = (x, y, z); rig.rotation_euler = (0, 0, turn)
    bz = 0.007
    box(name + ' body', (w + 2 * bz, 0.012, h + 2 * bz + 0.012), (0, 0, -0.006), BLACK, 0.003, rig)
    box(name + ' back', (w * 0.92, 0.035, h * 0.86), (0, 0.022, -0.01), DARK_ALU, 0.012, rig)
    plane(name + ' screen', w, h, (0, -0.0062, 0), picture, rig)
    neck_h = (z - h / 2) - foot_z + 0.05
    box(name + ' neck', (0.055, 0.018, neck_h + 0.1), (0, 0.055, -h / 2 - neck_h / 2 + 0.04), ALU, 0.006, rig)
    box(name + ' foot', (0.24, 0.17, 0.008), (0, 0.04, foot_z + 0.004 - z), ALU, 0.004, rig)
    return rig

# Desk: one walnut slab with a soft edge.
box('desk', (4.6, 0.8, 0.04), (0, 0.02, 0.73), walnut('walnut'), 0.004)

# The wall: walnut slats on charcoal felt, catching the light from the screens.
box('felt', (9, 0.02, 3.2), (0, 0.62, 1.4), felt('felt', (0.018, 0.019, 0.022)))
slat = box('slat', (0.028, 0.022, 3.0), (-4.4, 0.6, 1.4), walnut('slat walnut', 1.4, along='Z', tone=0.45), 0.002)
arr = slat.modifiers.new('slats', 'ARRAY'); arr.count = 180; arr.relative_offset_displace = (1.75, 0, 0)

# Four displays in a tight arc, as on a real desk: three landscape, and one on its side.
WALL = {
    'dusk': os.path.join(DEMO, 'Dusk over water.mp4'),
    'aurora': os.path.join(DEMO, 'Northern lights.mp4'),
    'rain': os.path.join(DEMO, 'Night rain.mp4'),
    'tide': os.path.join(DEMO, 'Tide pool.mp4'),
}
if args.shot == 'studio':
    left_pic = screen('studio', os.path.join(HERE, 'studio-live.png'), strength=1.3, movie=False)
else:
    left_pic = screen('dusk', WALL['dusk'])
mid_pic = screen('aurora', WALL['aurora'])
side_pic = screen('tide', WALL['tide'])
# Portrait 9:16 from a 16:9 clip: keep a centred strip.
right_pic = screen('rain', WALL['rain'], crop=(0.342, 0, 0.316, 1))

# Each screen is placed edge to edge with its neighbour, a finger's width apart, and
# turned a little more towards the chair the further out it is.
GAP = 0.018
def beside(edge, w, turn, side):
    """Centre of a screen `w` wide, turned `turn`, whose near edge sits GAP from `edge`."""
    d = Vector((math.cos(turn), math.sin(turn), 0)) * side
    return edge + d * (GAP + w / 2)
def far_edge(centre, w, turn, side):
    return centre + Vector((math.cos(turn), math.sin(turn), 0)) * side * (w / 2)

MID_W, MID_H = 0.708, 0.398    # 32 inch
SIDE_W, SIDE_H = 0.597, 0.336  # 27 inch
mid = Vector((0, 0.26, 0))
turn_l, turn_r, turn_p = math.radians(22), math.radians(-22), math.radians(-40)
left = beside(mid + Vector((-MID_W / 2, 0, 0)), SIDE_W, turn_l, -1)
side = beside(mid + Vector((MID_W / 2, 0, 0)), SIDE_W, turn_r, 1)
port = beside(far_edge(side, SIDE_W, turn_r, 1), SIDE_H, turn_p, 1)

monitor('middle', MID_W, MID_H, mid.x, mid.y, 1.13, 0, mid_pic)
monitor('left', SIDE_W, SIDE_H, left.x, left.y, 1.1, turn_l, left_pic)
monitor('side', SIDE_W, SIDE_H, side.x, side.y, 1.1, turn_r, side_pic)
monitor('right', SIDE_H, SIDE_W, port.x, port.y, 1.23, turn_p, right_pic)
print('layout', [tuple(round(c, 3) for c in v[:2]) for v in (left, mid, side, port)])

# Keyboard: an aluminium tray of low keys, and a mouse.
box('keyboard', (0.36, 0.125, 0.012), (0, -0.16, 0.759), ALU, 0.004)
KEY = plain('keycap', (0.03, 0.03, 0.034), rough=0.55)
key = box('key', (0.0185, 0.0185, 0.007), (-0.1675, -0.2, 0.768), KEY, 0.0025)
a1 = key.modifiers.new('cols', 'ARRAY'); a1.count = 15; a1.relative_offset_displace = (1.22, 0, 0)
a2 = key.modifiers.new('rows', 'ARRAY'); a2.count = 5; a2.relative_offset_displace = (0, 1.22, 0)
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=(0.31, -0.15, 0.765))
mouse = bpy.context.object; mouse.scale = (0.032, 0.056, 0.016)
mouse.data.materials.append(plain('mouse', (0.85, 0.85, 0.86), rough=0.3, coat=0.5))
for p in mouse.data.polygons: p.use_smooth = True

# A ceramic mug with a little steam of light on its rim.
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.041, depth=0.095, location=(-0.42, -0.2, 0.798))
mug = bpy.context.object; mug.data.materials.append(plain('ceramic', (0.78, 0.74, 0.68), rough=0.22, coat=0.6))
sol = mug.modifiers.new('wall', 'SOLIDIFY'); sol.thickness = 0.004
bev = mug.modifiers.new('bevel', 'BEVEL'); bev.width = 0.002; bev.segments = 3
for p in mug.data.polygons: p.use_smooth = True
bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.006, location=(-0.468, -0.2, 0.8), rotation=(math.pi / 2, 0, 0))
handle = bpy.context.object; handle.data.materials.append(mug.data.materials[0])
for p in handle.data.polygons: p.use_smooth = True

# A felt desk mat under the keyboard and mouse.
box('mat', (0.9, 0.34, 0.003), (0.08, -0.16, 0.7515), felt('mat felt', (0.012, 0.013, 0.016)), 0.002)

# A closed notebook under the mug's neighbour.
box('notebook', (0.16, 0.22, 0.012), (0.62, -0.18, 0.756), plain('cloth', (0.12, 0.13, 0.11), rough=0.9), 0.003, rot=(0, 0, math.radians(-12)))

# ---------------------------------------------------------------- light

world = bpy.data.worlds.new('night'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.005, 0.009, 1)

def area(name, loc, target, energy, color, size):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.color = color; d.size = size
    o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc
    c = o.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    return o

aim = bpy.data.objects.new('aim', None); scene.collection.objects.link(aim); aim.location = (0, 0.15, 0.95)
# A warm desk lamp off to the right, and a cool rim from the window side.
area('lamp', (1.5, -0.5, 1.6), aim, 14, (1.0, 0.72, 0.45), 0.35)
area('rim', (-2.2, 0.3, 2.0), aim, 6, (0.55, 0.65, 1.0), 1.2)
# Bias light: a warm glow on the slats behind the ultrawide.
bias = bpy.data.lights.new('bias', 'AREA'); bias.energy = 6; bias.color = (1, 0.6, 0.35); bias.size = 0.8; bias.shape = 'RECTANGLE'; bias.size_y = 0.05
bo = bpy.data.objects.new('bias', bias); scene.collection.objects.link(bo); bo.location = (0, 0.36, 1.1); bo.rotation_euler = (math.radians(-90), 0, 0)

# ---------------------------------------------------------------- camera

cam_data = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cam_data); scene.collection.objects.link(cam)
scene.camera = cam
look = bpy.data.objects.new('look', None); scene.collection.objects.link(look)
tc = cam.constraints.new('TRACK_TO'); tc.target = look; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
cam_data.dof.use_dof = True

def path(fn, n):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    """Keys the camera and its target on every frame from fn(t), t in 0..1, so the loop closes."""
    for f in range(1, n + 1):
        t = (f - 1) / n
        pos, tgt = fn(t)
        cam.location = pos; cam.keyframe_insert('location', frame=f)
        look.location = tgt; look.keyframe_insert('location', frame=f)

def facing(centre, turn, z, back, sideways=0.0, rise=0.0):
    """A camera `back` metres out from a screen along its normal, and that screen's centre."""
    n = Vector((math.sin(turn), -math.cos(turn), 0))
    across = Vector((math.cos(turn), math.sin(turn), 0))
    target = Vector((centre.x, centre.y, z))
    return target + n * back + across * sideways + Vector((0, 0, rise)), target

HERO = {k: float(v) for k, v in (kv.split('=') for kv in os.environ.get('PYEN_HERO', '').split(',') if kv)}
if args.shot == 'hero':
    cam_data.lens = HERO.get('lens', 26); cam_data.dof.aperture_fstop = 2.8
    cam_data.dof.focus_object = bpy.data.objects['middle']
    cy0, cz0, lx = HERO.get('y', -1.75), HERO.get('z', 1.36), HERO.get('lx', 0.2)
    def hero(t):
        a = 2 * math.pi * t
        return (Vector((lx + 0.12 * math.sin(a), cy0 + 0.04 * math.cos(a), cz0 + 0.02 * math.sin(2 * a))),
                Vector((lx + 0.03 * math.sin(a), 0.2, HERO.get('lz', 1.06))))
    path(hero, LOOP)
elif args.shot == 'studio':
    cam_data.lens = 38; cam_data.dof.aperture_fstop = 2.0
    cam_data.dof.focus_object = bpy.data.objects['left']
    path(lambda t: facing(left, turn_l, 1.08, 0.95, sideways=0.25, rise=0.08), 1)
elif args.shot == 'rain':
    cam_data.lens = 26; cam_data.dof.aperture_fstop = 2.4
    cam_data.dof.focus_object = bpy.data.objects['right']
    # From the left, along the arc, to the portrait screen that turns to face you.
    path(lambda t: (Vector((-0.6, -1.3, 1.24)), Vector((0.55, 0.12, 1.12))), 1)

# ---------------------------------------------------------------- render

w, h = map(int, args.res.split('x'))
r = scene.render; r.resolution_x, r.resolution_y = w, h; r.fps = 30
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
scene.render.engine = 'CYCLES'
cy = scene.cycles; cy.samples = args.samples; cy.use_denoising = True; cy.device = 'GPU'
cy.use_adaptive_sampling = True; cy.max_bounces = 8
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind; prefs.get_devices()
        if any(d.type == kind for d in prefs.devices): break
    except TypeError:
        continue
for d in prefs.devices: d.use = d.type != 'CPU'
print('render devices:', [(d.name, d.type, d.use) for d in prefs.devices])

lo, _, hi = args.frames.partition('-')
scene.frame_start = int(lo); scene.frame_end = int(hi or lo)
r.filepath = os.path.join(args.out, args.shot + '_####')
bpy.ops.render.render(animation=True)
