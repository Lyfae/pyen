# Shared Blender materials for the pyen.app desk: walnut, aluminium and felt.
import bpy

def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']

def plain(name, color, rough=0.5, metal=0.0, coat=0.0):
    m, n, l, b = mat(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    return m

def walnut(name, scale=1.0, along='X', tone=1.0):
    """Walnut: long grain from a distorted wave, pores from fine noise, a satin oil finish."""
    m, n, l, b = mat(name)
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.35 * scale, 3.5 * scale, 3.5 * scale) if along == 'X' else (3.5 * scale, 3.5 * scale, 0.35 * scale)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    wave = n.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Y' if along == 'X' else 'X'
    wave.inputs['Scale'].default_value = 1.3; wave.inputs['Distortion'].default_value = 14; wave.inputs['Detail'].default_value = 6
    wave.inputs['Detail Roughness'].default_value = 0.62
    l.new(mp.outputs['Vector'], wave.inputs['Vector'])
    fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 900; fine.inputs['Detail'].default_value = 2
    l.new(mp.outputs['Vector'], fine.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.1, (0.06 * tone, 0.03 * tone, 0.016 * tone, 1)
    e[1].position, e[1].color = 0.95, (0.15 * tone, 0.08 * tone, 0.042 * tone, 1)
    mid = e.new(0.55); mid.color = (0.1 * tone, 0.052 * tone, 0.027 * tone, 1)
    l.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 0.35
    l.new(ramp.outputs['Color'], mix.inputs['A']); l.new(fine.outputs['Color'], mix.inputs['B'])
    l.new(mix.outputs['Result'], b.inputs['Base Color'])
    rr = n.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.32; rr.inputs['To Max'].default_value = 0.5
    l.new(wave.outputs['Fac'], rr.inputs['Value']); l.new(rr.outputs['Result'], b.inputs['Roughness'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08; bump.inputs['Distance'].default_value = 0.0004
    l.new(fine.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Coat Weight'].default_value = 0.25; b.inputs['Coat Roughness'].default_value = 0.25
    return m

def brushed(name, tint=(0.62, 0.63, 0.66)):
    """Bead-blasted aluminium with a faint horizontal brush."""
    m, n, l, b = mat(name)
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2, 400, 2)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3; l.new(mp.outputs['Vector'], nz.inputs['Vector'])
    rr = n.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.22; rr.inputs['To Max'].default_value = 0.34
    l.new(nz.outputs['Fac'], rr.inputs['Value']); l.new(rr.outputs['Result'], b.inputs['Roughness'])
    b.inputs['Base Color'].default_value = (*tint, 1); b.inputs['Metallic'].default_value = 1
    return m

def felt(name, color, fibre=1400):
    m, n, l, b = mat(name)
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = fibre; nz.inputs['Detail'].default_value = 8
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25 if fibre >= 1400 else 0.6
    l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    # Fibres vary a little in shade, which is what makes felt read as cloth.
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    e[0].color = (*[c * 0.6 for c in color], 1); e[1].color = (*[c * 1.5 for c in color], 1)
    l.new(nz.outputs['Fac'], ramp.inputs['Fac']); l.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.95
    b.inputs['Sheen Weight'].default_value = 0.4 if color[0] > 0.015 else 0.08
    return m

