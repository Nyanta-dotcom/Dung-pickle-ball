"""Dựng bầu trời có mây tích bằng Blender Cycles: python cong-cu/dung-may.py <tệp .exr ra> <bề ngang> <số mẫu>"""
import math
import sys
import bpy
import numpy as np
from mathutils import Vector

OUT, WIDTH, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
LON, LAT = (-60, 60), (-1, 34)
SUN = np.array([-10.5, 9.5, 5.5]) / np.linalg.norm([-10.5, 9.5, 5.5])

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene


def new(tree, kind, inputs=(), out=0, **props):
    node = tree.nodes.new('ShaderNode' + kind)
    for k, v in props.items():
        setattr(node, k, v)
    for k, v in dict(inputs).items():
        if isinstance(v, bpy.types.NodeSocket):
            tree.links.new(v, node.inputs[k])
        else:
            node.inputs[k].default_value = v
    return node.outputs[out]


world = s.world = bpy.data.worlds.new('troi')
world.use_nodes = True
sky = new(world.node_tree, 'TexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False, sun_elevation=math.asin(SUN[1]), sun_rotation=math.atan2(SUN[0], -SUN[2]), aerosol_density=0.55)
back = world.node_tree.nodes['Background']
world.node_tree.links.new(sky, back.inputs[0])
back.inputs[1].default_value = 0.075

lamp = bpy.data.lights.new('nang', 'SUN')
lamp.energy, lamp.angle, lamp.color = 7.5, 0.01, (1, 0.83, 0.6)
ob = bpy.data.objects.new('nang', lamp)
ob.rotation_euler = Vector((SUN[0], -SUN[2], SUN[1])).to_track_quat('Z', 'Y').to_euler()
s.collection.objects.link(ob)

# Khối mây: đáy phẳng, đỉnh bông
BASE, TOP = 750, 2600
me = bpy.data.meshes.new('may')
x, y0, y1 = 17000, 2600, 19000
me.from_pydata([(a, b, c) for c in (BASE, TOP) for a, b in ((-x, y0), (x, y0), (x, y1), (-x, y1))], [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
box = bpy.data.objects.new('may', me)
s.collection.objects.link(box)
m = bpy.data.materials.new('may')
m.use_nodes = True
t = m.node_tree
t.nodes.remove(t.nodes['Principled BSDF'])
pos = new(t, 'NewGeometry')
math_ = lambda op, a, b=0.0, c=0.0: new(t, 'Math', {0: a, 1: b, 2: c}, operation=op)
noise = lambda size, detail, seed=0.0: new(t, 'TexNoise', {'Vector': new(t, 'VectorMath', {0: pos, 1: (seed, seed, 0)}, operation='ADD'), 'Scale': 1 / size, 'Detail': detail, 'Roughness': 0.55})
h = math_('DIVIDE', math_('SUBTRACT', new(t, 'SeparateXYZ', {0: pos}, out=2), BASE), TOP - BASE)
cover = noise(2100, 1, 5200.0)
puff = noise(520, 9, 40.0)
f = math_('ADD', math_('MULTIPLY', cover, 1.5), math_('MULTIPLY', puff, 0.75))
f = math_('SUBTRACT', f, math_('MULTIPLY_ADD', math_('POWER', h, 1.3), 0.6, 1.24))
f = math_('MULTIPLY', math_('MINIMUM', math_('MAXIMUM', math_('MULTIPLY', f, 9.0), 0.0), 1.0), math_('MINIMUM', math_('MULTIPLY', h, 9.0), 1.0))
vol = new(t, 'VolumeScatter', {'Density': math_('MULTIPLY', f, 0.02), 'Anisotropy': 0.35, 'Color': (1, 1, 1, 1)})
t.links.new(vol, t.nodes['Material Output'].inputs['Volume'])
me.materials.append(m)

# Mặt đất hắt sáng lên đáy mây
ground = bpy.data.meshes.new('dat')
ground.from_pydata([(-4e4, -4e4, -5), (4e4, -4e4, -5), (4e4, 4e4, -5), (-4e4, 4e4, -5)], [], [(0, 1, 2, 3)])
gm = bpy.data.materials.new('dat')
gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.3, 0.29, 0.27, 1)
ground.materials.append(gm)
go = bpy.data.objects.new('dat', ground)
go.visible_camera = False
s.collection.objects.link(go)

cam = bpy.data.cameras.new('c')
cam.type, cam.panorama_type = 'PANO', 'EQUIRECTANGULAR'
cam.longitude_min, cam.longitude_max = map(math.radians, LON)
cam.latitude_min, cam.latitude_max = map(math.radians, LAT)
cam.clip_end = 1e5
c = bpy.data.objects.new('c', cam)
c.location, c.rotation_euler = (0, -11, 4.2), (math.pi / 2, 0, 0)
s.collection.objects.link(c)
s.camera = c
r = s.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y = WIDTH, round(WIDTH * (LAT[1] - LAT[0]) / (LON[1] - LON[0]))
cy = s.cycles
cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = SAMPLES, True, 0.03
cy.use_denoising, cy.denoiser = True, 'OPENIMAGEDENOISE'
cy.max_bounces, cy.volume_bounces, cy.sample_clamp_indirect = 16, 16, 8
print([p.identifier for p in cy.bl_rna.properties if 'volume' in p.identifier])
r.image_settings.file_format, r.image_settings.color_depth = 'OPEN_EXR', '16'
r.filepath = OUT
bpy.ops.render.render(write_still=True)
