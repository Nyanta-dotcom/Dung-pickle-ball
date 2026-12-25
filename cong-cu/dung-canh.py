"""Dựng phong cảnh sân trường VNUK và tính ánh sáng bằng Blender Cycles. Chỉ chạy lại khi muốn đổi cảnh.

pip install bpy OpenEXR numpy pillow
python cong-cu/dung-canh.py <thư mục ra> <tỉ lệ 0-1> <số mẫu> [tên lớp ...]
Tọa độ trong tệp này giống trong game: x sang phải, y lên trên, z về phía người chơi, đơn vị mét.
"""
import json
import math
import sys
from pathlib import Path
import bpy
import numpy as np

OUT = Path(sys.argv[1])
SCALE = float(sys.argv[2])
SAMPLES = int(sys.argv[3])
ONLY = sys.argv[4:]
OUT.mkdir(parents=True, exist_ok=True)

EYE = (0, 4.2, 11)  # chỗ đặt máy khi dựng ảnh, trùng PANO trong src/arena.ts
LON, LAT = (-60, 60), (-76, 34)  # độ
WIDTH = 4096
SUN = np.array([-10.5, 9.5, 5.5]) / np.linalg.norm([-10.5, 9.5, 5.5])
FLOOR = 3.4
FONT = '/usr/share/fonts/opentype/inter/InterDisplay-{}.otf'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = np.random.default_rng(7)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
lin = lambda h: tuple(((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1,)
to_bl = lambda v: np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)
layers = {}  # tên lớp -> danh sách vật


# --- Vật liệu -----------------------------------------------------------------
class Nodes:
    """Viết gọn cây nút: n('TexNoise', {'Scale': 3}) trả về nút, truyền ổ ra của nút khác vào để nối."""

    def __init__(self, tree):
        self.tree = tree

    def __call__(self, kind, inputs=(), out=0, **props):
        node = self.tree.nodes.new('ShaderNode' + kind)
        for k, v in props.items():
            setattr(node, k, v)
        for k, v in dict(inputs).items():
            socket = node.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.tree.links.new(v, socket)
            else:
                socket.default_value = v
        return node.outputs[out]

    def ramp(self, fac, *stops):
        node = self.tree.nodes.new('ShaderNodeValToRGB')
        self.tree.links.new(fac, node.inputs[0])
        els = node.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (at, color) in zip(els, stops):
            e.position = at
            e.color = color if isinstance(color, tuple) else (color, color, color, 1)
        return node.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        node = self.tree.nodes.new('ShaderNodeMix')
        node.data_type, node.blend_type = 'RGBA', blend
        for i, v in ((0, fac), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.tree.links.new(v, node.inputs[i])
            else:
                node.inputs[i].default_value = v
        return node.outputs[2]

    def noise(self, vector, scale, detail=5, rough=0.55):
        return self('TexNoise', {'Vector': vector, 'Scale': scale, 'Detail': detail, 'Roughness': rough})

    def stretch(self, vector, x, y, z):
        return self('VectorMath', {0: vector, 1: (x, y, z)}, operation='MULTIPLY')


def material(name, paint, rough=0.7, metal=0.0, bump=None, translucent=0.0, **extra):
    """paint(n, pos) trả về màu; bump(n, pos) trả về (độ cao, độ mạnh)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = Nodes(m.node_tree)
    bsdf = m.node_tree.nodes['Principled BSDF']
    pos = n('NewGeometry')
    color = paint(n, pos) if callable(paint) else lin(paint) if isinstance(paint, str) else paint
    color = color if isinstance(color, bpy.types.NodeSocket) else n('RGB') if False else color
    link = m.node_tree.links.new

    def put(socket, v):
        link(v, socket) if isinstance(v, bpy.types.NodeSocket) else setattr(socket, 'default_value', v)

    put(bsdf.inputs['Base Color'], color)
    put(bsdf.inputs['Roughness'], rough(n, pos) if callable(rough) else rough)
    bsdf.inputs['Metallic'].default_value = metal
    for k, v in extra.items():
        put(bsdf.inputs[k.replace('_', ' ')], v)
    if bump:
        height, strength = bump(n, pos)
        link(n('Bump', {'Height': height, 'Strength': strength, 'Distance': 0.02}), bsdf.inputs['Normal'])
    if translucent:
        thin = n('BsdfTranslucent')
        put(thin.node.inputs['Color'], color)
        both = n('MixShader', {0: translucent, 1: bsdf.outputs[0], 2: thin})
        link(both, m.node_tree.nodes['Material Output'].inputs['Surface'])
    return m


def stained(base, dark, amount=0.35):
    """Vôi tường cũ: loang nhẹ và vệt nước chảy dọc."""

    def paint(n, pos):
        big = n.ramp(n.noise(pos, 0.35, 6), (0.35, 0.0), (0.7, 1.0))
        run = n.ramp(n.noise(n.stretch(pos, 1.7, 1.7, 0.12), 1.0, 6, 0.65), (0.48, 0.0), (0.72, 1.0))
        c = n.mix(n('Math', {0: big, 1: amount * 0.5}, operation='MULTIPLY'), lin(base), lin(dark))
        return n.mix(n('Math', {0: run, 1: amount}, operation='MULTIPLY'), c, lin(dark))

    return paint


plaster = lambda n, pos: (n.noise(pos, 9, 8, 0.7), 0.25)
grain = lambda k, s: (lambda n, pos: (n.noise(pos, k, 6, 0.7), s))
by_tint = lambda n, pos: n('Attribute', attribute_name='tint')

MINT = material('mint', stained('#b4d8c6', '#86aa9c'), 0.85, bump=plaster)
BAND = material('band', stained('#6b7d94', '#4c5a6e'), 0.8, bump=plaster)
CAP = material('cap', stained('#d3c3b0', '#9c8c7c', 0.5), 0.85, bump=plaster)
WHITE = material('white', '#e9ece6', 0.5)
CONCRETE = material('concrete', stained('#b9b2a6', '#7f786e', 0.6), 0.9, bump=grain(14, 0.3))
DARK = material('dark', '#39424f', 0.6)
METAL = material('metal', '#b9bec4', 0.35, 0.9)
INSIDE = material('inside', '#1a2427', 0.9)
DOOR = material('door', stained('#7d5236', '#5a3a26'), 0.55)
SHUTTER = material('shutter', '#8a5a44', 0.7)


def glass_paint(n, pos):
    # Mỗi ô kính nghiêng một chút khác nhau nên phản chiếu trời không đều, như kính thật.
    return n.mix(n('ObjectInfo', out=5) if False else n.noise(pos, 0.5, 2), lin('#3f8f8f'), lin('#6cc0b8'))


GLASS = material('glass', glass_paint, 0.06, 0.55, bump=lambda n, pos: (n.noise(pos, 0.45, 1), 0.5))
WINDOW = material('window', '#17353a', 0.05, 0.2, bump=lambda n, pos: (n.noise(pos, 0.6, 1), 0.4))


# --- Hình khối ----------------------------------------------------------------
def mesh(name, verts, faces, mat, layer='nen', tint=None, smooth=False, uv=None):
    """faces: mảng n x 4 (hoặc n x 3)."""
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', to_bl(verts).astype(np.float32).ravel())
    k = faces.shape[1]
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(faces), smooth))
    if tint is not None:
        c = np.ones((len(verts), 4), np.float32)
        c[:, :3] = tint
        me.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.ravel())
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, np.float32)[faces.ravel()].ravel())
    me.update(calc_edges=True)
    me.validate()
    me.materials.append(mat)
    return place(me, name, layer)


def place(me, name, layer, x=0.0, y=0.0, z=0.0, turn=0.0, scale=1.0):
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, -z, y)
    ob.rotation_euler = (0, 0, turn)
    ob.scale = (scale,) * 3
    scene.collection.objects.link(ob)
    layers.setdefault(layer, []).append(ob)
    return ob


CORNERS = np.array([[x, y, z] for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)])
SIDES = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])


def boxes(name, items, mat, layer='nen', bevel=0.0, tints=None):
    """items: danh sách (x, y, z tâm, rộng, cao, sâu)."""
    a = np.array(items, float).reshape(-1, 6)
    v = (CORNERS[None] * a[:, None, 3:] + a[:, None, :3]).reshape(-1, 3)
    f = (SIDES[None] + np.arange(len(a))[:, None, None] * 8).reshape(-1, 4)
    ob = mesh(name, v, f, mat, layer, None if tints is None else np.repeat(np.asarray(tints), 8, 0))
    if bevel:
        mod = ob.modifiers.new('b', 'BEVEL')
        mod.width, mod.segments, mod.limit_method = bevel, 2, 'NONE'
    return ob


def tubes(paths, sides=8):
    """paths: danh sách (điểm n x 3, bán kính n). Trả về đỉnh và mặt."""
    vs, fs, base = [], [], 0
    ring = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    for p, r in paths:
        p, r = np.asarray(p, float), np.asarray(r, float)
        t = unit(np.gradient(p, axis=0))
        ref = np.where(np.abs(t[:, :1]) < 0.8, [[1.0, 0, 0]], [[0, 0, 1.0]])
        ref = np.repeat(ref[:1], len(p), 0)
        u = unit(np.cross(t, ref))
        w = np.cross(t, u)
        v = p[:, None] + (u[:, None] * np.cos(ring)[None, :, None] + w[:, None] * np.sin(ring)[None, :, None]) * r[:, None, None]
        vs.append(v.reshape(-1, 3))
        i = np.arange(len(p) - 1)[:, None] * sides
        j = np.arange(sides)[None]
        k = (j + 1) % sides
        fs.append(np.stack([i + j, i + k, i + sides + k, i + sides + j], -1).reshape(-1, 4) + base)
        base += len(p) * sides
    return np.concatenate(vs), np.concatenate(fs)


def text(body, size, x, y, z, mat, layer='nen', depth=0.12, weight='Black', flat=False, spacing=1.0):
    cu = bpy.data.curves.new(body, 'FONT')
    cu.body, cu.size, cu.extrude = body, size, depth / 2
    cu.space_character = spacing
    cu.align_x = 'CENTER'
    cu.font = bpy.data.fonts.load(FONT.format(weight), check_existing=True)
    cu.materials.append(mat)
    ob = place(cu, body, layer, x, y, z)
    ob.rotation_euler = (0, 0, 0) if flat else (math.pi / 2, 0, 0)
    return ob


# --- Tòa nhà VNUK, theo ảnh chụp trên vnuk.udn.vn -----------------------------
def window(items, x, y, z, w, h, axis='z', cols=2):
    """Cửa sổ khung trắng, kính lùi vào tường. axis: hướng mặt nhìn ra."""
    put = (lambda dx, dy, dz, a, b, c: (x + dx, y + dy, z + dz, a, b, c)) if axis == 'z' else (lambda dx, dy, dz, a, b, c: (x + dz * axis_sign, y + dy, z + dx, c, b, a))
    axis_sign = -1 if axis == '-x' else 1
    items['glass'].append(put(0, 0, 0.02, w, h, 0.03))
    for s in (-1, 1):
        items['frame'].append(put(s * w / 2, 0, 0.05, 0.08, h + 0.08, 0.12))
        items['frame'].append(put(0, s * h / 2, 0.05, w + 0.08, 0.08, 0.12))
    for i in range(1, cols):
        items['frame'].append(put(-w / 2 + w * i / cols, 0, 0.05, 0.05, h, 0.09))
    items['frame'].append(put(0, h * 0.22, 0.05, w, 0.05, 0.09))
    items['sill'].append(put(0, -h / 2 - 0.1, 0.12, w + 0.3, 0.1, 0.3))


def shell_lists():
    mint, band, cap = [], [], []
    w = {'glass': [], 'frame': [], 'sill': []}

    def finish():
        boxes('tuong', mint, MINT)
        boxes('soc', band, BAND)
        boxes('mu tuong', cap, CAP, bevel=0.04)
        boxes('kinh cua so', w['glass'], WINDOW)
        boxes('khung cua so', w['frame'], WHITE)
        boxes('bau cua', w['sill'], CAP)

    return mint, band, cap, w, finish


def building():
    mint, band, cap, w, finish = shell_lists()

    def block(x0, x1, z0, z1, h, bands=(), notch=0.0, base=0.0):
        """Khối tường, mỗi dải xám ôm quanh ba mặt và dày hơn tường 2 cm. notch: dải hụt ở mép trái như ngoài thật."""
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        mint.append((cx, base + (h - base) / 2, cz, x1 - x0, h - base, z1 - z0))
        for i, (y, t) in enumerate(bands):
            cut = notch * (0.5 + 0.5 * (i % 2)) if notch else 0
            band.append((cx + cut / 2, y, cz, x1 - x0 + 0.04 - cut, t, z1 - z0 + 0.04))
            if cut:
                band.append((x0 + cut / 2, y - t * 0.5, cz, cut + 0.04, t * 0.8, z1 - z0 + 0.04))
        cap.append((cx, h + 0.12, cz, x1 - x0 + 0.5, 0.26, z1 - z0 + 0.5))

    # Tháp cầu thang bên trái, cao nhất, mang tên trường trên đỉnh
    floors = [i * FLOOR for i in range(1, 5)]
    block(-19, -9.5, -68, -58, 22.4, [(y, 0.62) for y in floors], notch=1.1)
    # Khối chính sau tháp
    block(-9.5, 9.5, -70, -62, 20.6, [])
    for y in range(1, 6):  # cột cửa sổ nhỏ sát tháp
        window(w, -8.2, y * FLOOR + 1.9, -62, 1.5, 1.5)
    # Mảng kính lớn: ô kính, nẹp ngang, cửa sổ khung trắng xen kẽ
    gx0, gx1, gz = -2.6, 9.1, -61.9
    panes, fins = [], []
    cols = 9
    step = (gx1 - gx0) / cols
    for f in range(1, 6):
        y0 = f * FLOOR + 0.2
        for c in range(cols):
            x = gx0 + (c + 0.5) * step
            for k, (dy, hh) in enumerate([(0.75, 1.4), (2.3, 1.55)]):
                panes.append((x, y0 + dy, gz + 0.1 + rng.random() * 0.02, step - 0.07, hh, 0.05))
            if c % 3 == 1:
                for s in (-1, 1):
                    w['frame'].append((x + s * (step / 2 - 0.09), y0 + 2.3, gz + 0.2, 0.1, 1.6, 0.14))
                    w['frame'].append((x, y0 + 2.3 + s * 0.78, gz + 0.2, step - 0.1, 0.1, 0.14))
        for dy in (0, 0.18, 0.36):
            fins.append(((gx0 + gx1) / 2, y0 - 0.12 + dy, gz + 0.32, gx1 - gx0 + 0.2, 0.05, 0.42))
        fins.append(((gx0 + gx1) / 2, y0 + 1.5, gz + 0.18, gx1 - gx0, 0.07, 0.12))
    for c in range(cols + 1):
        fins.append((gx0 + c * step, 1.0 * FLOOR + 8.8, gz + 0.16, 0.06, 5 * FLOOR, 0.14))
    boxes('kinh', panes, GLASS)
    boxes('nep', fins, WHITE)
    # Khung bê tông trên mái
    boxes('khung mai', [(3.2, 22.7, -61.9, 13, 0.5, 0.6), (9.5, 21.5, -61.9, 0.5, 2.6, 0.6), (3.2, 22.7, -67, 13, 0.5, 0.6)] + [(x, 22.7, -64.5, 0.4, 0.5, 5) for x in (-3, 1, 5, 9.4)], CONCRETE, bevel=0.03)
    # Khối đế bên phải có lối vào
    block(-9.5, 21, -62, -52, 7.6, [(6.7, 0.85), (3.55, 0.6)])
    for x in (-7.4, -4.3, 16.2, 19):
        window(w, x, 5.1, -52, 2.2, 1.5, cols=3)
        window(w, x, 1.9, -52, 2.2, 1.7, cols=3)
    window(w, -1.2, 1.9, -52, 2.2, 1.7, cols=3)
    # Cổng vào: khung đen dày nhô ra, bên trong là cửa kính
    portal = [(6, 4.35, -50.4, 13.4, 0.75, 4.2), (-0.35, 2.1, -50.4, 0.75, 4.2, 4.2), (12.35, 2.1, -50.4, 0.75, 4.2, 4.2)]
    boxes('khung cong', portal, DARK, bevel=0.04)
    boxes('trong cong', [(6, 2.1, -51.96, 12, 4.2, 0.02)], INSIDE)
    doors = [(0.6 + 1.2 * i, 1.75, -51.7, 1.12, 3.4, 0.04) for i in range(10)]
    boxes('cua kinh', doors, WINDOW)
    boxes('nep cua', [(1.2 * i, 1.9, -51.65, 0.07, 3.8, 0.1) for i in range(1, 11)] + [(6, 2.7, -51.65, 12, 0.07, 0.1), (6, 3.6, -51.65, 12, 0.1, 0.1)], METAL)
    boxes('bac', [(6, 0.08, -50, 15, 0.16, 5.4), (6, 0.22, -50.3, 14, 0.16, 4.6)], CONCRETE, bevel=0.02)
    # Khối thấp bên trái
    block(-28, -19, -66, -55, 7.6, [(6.4, 0.8), (3.1, 0.6)])
    boxes('chop', [(x, 4.7, -54.95, 1.5, 1.7, 0.06) for x in (-26, -23.4, -20.8)], INSIDE)
    boxes('chop la', [(x, 3.95 + k * 0.14, -54.9, 1.46, 0.09, 0.09) for x in (-26, -23.4, -20.8) for k in range(12)], SHUTTER)
    for x in (-26, -23.4, -20.8):
        window(w, x, 1.8, -55, 1.6, 1.5)

    # Chữ trên tường: chỉ ghi tên, không vẽ biểu trưng của trường
    blue, red, navy = (material(k, c, 0.35) for k, c in (('blue', '#1d55b8'), ('red', '#cf3a26'), ('navy', '#24467e')))
    text('ĐẠI HỌC', 1.7, -14.2, 19.95, -57.9, blue)
    text('ĐÀ NẴNG', 1.7, -14.2, 18.0, -57.9, blue)
    for k, z, size, at in ((0, -51.9, 1.35, (9.0, 5.0)), (1, -57.9, 1.85, (-14.2, 15.75))):
        text('VN', size, at[0] - size * 0.83, at[1], z, red)
        text('-', size, at[0], at[1], z, red)
        text('UK', size, at[0] + size * 0.81, at[1], z, navy)
    # Đèn pha trên cần ở mép tường
    arms, lamps = [], []
    for x in (-8, -3, 2, 7, 12, 17, 20.5):
        arms.append((x, 8.0, -51.5, 0.05, 0.05, 1.3))
        lamps.append((x, 8.0, -50.8, 0.5, 0.36, 0.22))
    for x in (-17.5, -14.2, -11):
        arms.append((x, 23.0, -57.5, 0.05, 0.05, 1.3))
        lamps.append((x, 23.0, -56.8, 0.5, 0.36, 0.22))
    boxes('can den', arms, METAL)
    boxes('den', lamps, DARK, bevel=0.03)
    # Máy lạnh, bồn nước trên mái
    boxes('may lanh', [(-6 + i * 1.6, 21.2, -66, 1.2, 1, 0.9) for i in range(4)], WHITE, bevel=0.04)
    finish()


def classrooms():
    """Dãy lớp học bên phải: hành lang bốn tầng nhìn ra sân, đón nắng."""
    mint, band, cap, w, finish = shell_lists()
    hall_x, z0, z1 = 31, -66, -14
    mint.append((hall_x + 6, 7.2, (z0 + z1) / 2, 6.6, 14.4, z1 - z0))
    slabs, posts, rail, panels, dark = [], [], [], [], []
    mid, long = (z0 + z1) / 2, z1 - z0
    for f in range(5):
        slabs.append((hall_x + 1.4, f * 3.5 + 0.1, mid, 3.2, 0.24, long + 0.4))
    cap.append((hall_x + 4, 14.4, mid, 9.6, 0.3, long + 1))
    band.append((hall_x - 0.1, 13.8, mid, 0.3, 1.0, long + 0.4))
    n = 13
    for i in range(n + 1):
        posts.append((hall_x, 7.1, z0 + long * i / n, 0.42, 14.2, 0.42))
    for f in range(1, 4):
        mint.append((hall_x, f * 3.5 + 0.55, mid, 0.14, 0.7, long))
        band.append((hall_x, f * 3.5 + 0.02, mid, 0.2, 0.42, long + 0.1))
        rail.append((hall_x, f * 3.5 + 1.08, mid, 0.07, 0.07, long))
        rail += [(hall_x, f * 3.5 + 0.98, z0 + long * i / 52, 0.04, 0.2, 0.04) for i in range(53)]
    for f in range(4):
        for i in range(n):
            z = z0 + long * (i + 0.5) / n
            if i % 2 == 0:
                panels.append((hall_x + 2.66, f * 3.5 + 1.35, z - 0.9, 0.1, 2.3, 1.1))
            window(w, hall_x + 2.7, f * 3.5 + 1.75, z + (0.8 if i % 2 == 0 else 0), 1.9, 1.3, '-x', 3)
    boxes('san hanh lang', slabs, CONCRETE)
    boxes('cot', posts, MINT, bevel=0.03)
    boxes('lan can', rail, METAL)
    boxes('cua lop', panels, DOOR)

    finish()


# --- Cây cối ------------------------------------------------------------------
LEAF = material('leaf', by_tint, 0.55, translucent=0.42)
PETAL = material('petal', by_tint, 0.6, translucent=0.35)
BARK = material('bark', stained('#8d7a68', '#584a3e', 0.8), 0.95, bump=grain(22, 0.9))
PALM_BARK = material('palm bark', stained('#c3bbab', '#8f877a', 0.7), 0.9, bump=lambda n, pos: (n.noise(n.stretch(pos, 1, 1, 14), 1.5, 3), 0.5))
SHAFT = material('shaft', '#6f9a3c', 0.4)


def quads(center, u, v):
    """Tấm bốn cạnh: tâm, nửa trục u, nửa trục v."""
    p = np.stack([center - u - v, center + u - v, center + u + v, center - u + v], 1).reshape(-1, 3)
    return p, np.arange(len(p)).reshape(-1, 4)


def fronds(base, direction, length, pairs, reach, width, droop, seed, lo=0.12):
    """Lá kép lông chim: base, direction n x 3. Mỗi lá chét là một tấm nhỏ."""
    r = np.random.default_rng(seed)
    n = len(base)
    d = unit(direction)
    side = unit(np.cross(d, np.array([0, 1.0, 0]) + r.normal(0, 0.25, (n, 3))))
    s = np.linspace(lo, 1, pairs)[None, :, None]
    L = length[:, None, None]
    spine = base[:, None] + d[:, None] * s * L + np.array([0, -1.0, 0]) * droop * s**2 * L
    tangent = unit(d[:, None] - np.array([0, 2.0, 0]) * droop * s)
    size = reach * L * np.sin(0.35 + s * 2.35)  # ngắn ở hai đầu
    out = []
    for sg in (-1, 1):
        a = unit(side[:, None] * sg + tangent * 0.45 + np.array([0, -0.35, 0]) + r.normal(0, 0.10, (n, pairs, 3)))
        c = spine + a * size / 2
        b = unit(tangent - a * (tangent * a).sum(-1, keepdims=True)) * width * L / 2
        out.append(quads(c.reshape(-1, 3), (a * size / 2).reshape(-1, 3), np.broadcast_to(b, a.shape).reshape(-1, 3))[0])
    # sống lá
    e = side[:, None] * width * L * 0.22
    ribs = np.stack([spine[:, :-1] - e, spine[:, :-1] + e, spine[:, 1:] + e, spine[:, 1:] - e], 2).reshape(-1, 3)
    p = np.concatenate(out + [ribs])
    owner = np.concatenate([np.repeat(np.arange(n), pairs * 4)] * 2 + [np.repeat(np.arange(n), (pairs - 1) * 4)])
    return p, np.arange(len(p)).reshape(-1, 4), owner


def phuong(seed, H, R, bloom, leaf=((0.13, 0.27, 0.03), (0.33, 0.47, 0.07))):
    """Cây phượng: thân ngắn, cành xòe ngang thành tán dù, hoa đỏ ở ngọn. Trả về ba mesh dùng lại được."""
    r = np.random.default_rng(seed)
    wood, tips = [], []

    def grow(p, d, length, rad, depth, sector):
        pts, k = [p], 6
        for _ in range(k):
            goal = 0.9 if depth == 0 else [0, 0.62, 0.34, 0.2, 0.25][depth]
            d = unit(d + r.normal(0, [0.09, 0.15, 0.18, 0.2, 0.2][depth], 3) + np.array([0, (goal - d[1]) * 0.3, 0]))
            p = p + d * length / k
            pts.append(p)
        end = rad * [0.75, 0.62, 0.55, 0.5, 0.3][depth]
        girth = np.linspace(rad, end, k + 1)
        if depth == 0:  # gốc loe ra như rễ bạnh
            girth = girth * (1 + 0.55 * np.exp(-np.arange(k + 1) * 1.6))
        wood.append((np.array(pts), girth))
        if depth >= 2:
            for q in pts[2:] if depth > 2 else pts[3:]:
                tips.append((q, d, sector))
        if depth == 4:
            return
        kids = [6, 3, 3, 3][depth]
        spin = r.random() * 7
        for i in range(kids):
            if depth == 0:
                a = spin + i * 2 * math.pi / kids + r.normal(0, 0.2)
                nd = np.array([math.cos(a), 0.75 + r.random() * 0.35, math.sin(a)])
                grow(p, unit(nd), R * (0.5 + r.random() * 0.12), end * 0.62, 1, i)
            else:
                a = (i - (kids - 1) / 2) * 0.72 + r.normal(0, 0.16)
                flat = np.array([d[0], 0, d[2]])
                flat = unit(flat) if np.linalg.norm(flat) > 0.05 else np.array([1.0, 0, 0])
                nd = np.array([flat[0] * math.cos(a) - flat[2] * math.sin(a), d[1] + r.normal(0.05, 0.16), flat[0] * math.sin(a) + flat[2] * math.cos(a)])
                src = pts[-1] if i else pts[-2]
                grow(src, unit(nd), R * [0, 0, 0.29, 0.21, 0.13][depth + 1] * (0.8 + r.random() * 0.4), end * 0.72, depth + 1, sector)

    grow(np.zeros(3), np.array([r.normal(0, 0.06), 1, r.normal(0, 0.06)]), H * 0.4, H * 0.035, 0, 0)
    v, f = tubes(wood, 8)
    trunk = mesh(f'than{seed}', v, f, BARK, 'mau', smooth=True).data

    P = np.array([t[0] for t in tips])
    D = np.array([t[1] for t in tips])
    S = np.array([t[2] for t in tips])
    each = 7
    base = np.repeat(P, each, 0) + r.normal(0, 0.05, (len(P) * each, 3))
    a = r.random(len(base)) * 2 * math.pi
    d = np.stack([np.cos(a), r.normal(0.22, 0.28, len(base)), np.sin(a)], -1) + np.repeat(D, each, 0) * 0.45
    q, faces, owner = fronds(base, d, r.uniform(0.46, 0.74, len(base)), 14, 0.27, 0.046, 0.34, seed + 1)
    shade = r.random(len(base)) ** 1.3
    tint = np.array(leaf[0]) * (1 - shade[:, None]) + np.array(leaf[1]) * shade[:, None]
    leaves = mesh(f'la{seed}', q, faces, LEAF, 'mau', tint[owner]).data

    # Hoa nở theo cành, dày ở phía trên tán
    level = (P[:, 1] - P[:, 1].min()) / max(np.ptp(P[:, 1]), 1e-6)
    chance = bloom * (0.35 + 1.1 * np.random.default_rng(seed + 5).random(6)[S]) * (0.35 + 0.9 * level)
    at = P[r.random(len(P)) < chance]
    k = 26
    c = np.repeat(at, k, 0) + np.array([0, 0.2, 0]) + r.normal(0, 1, (len(at) * k, 3)) * [0.15, 0.085, 0.15]
    u = unit(r.normal(0, 1, c.shape) * [1, 0.6, 1])
    w = unit(np.cross(u, r.normal(0, 1, c.shape)))
    size = r.uniform(0.028, 0.052, (len(c), 1))
    q, faces = quads(c, u * size, w * size)
    hue = r.random((len(c), 1))
    tint = np.array([0.78, 0.045, 0.012]) * (1 - hue) + np.array([0.95, 0.16, 0.02]) * hue
    flowers = mesh(f'hoa{seed}', q, faces, PETAL, 'mau', np.repeat(tint, 4, 0)).data
    return trunk, leaves, flowers


def branch(seed):
    """Một cành phượng chìa ngang từ ngoài khung hình vào, dài chừng 4 m theo +x."""
    r = np.random.default_rng(seed)
    wood, P, D = [], [], []

    def grow(p, d, length, rad, depth):
        pts = [p]
        for _ in range(6):
            d = unit(d + r.normal(0, 0.13, 3) + [0, -0.03 * (depth + 1), 0])
            p = p + d * length / 6
            pts.append(p)
        wood.append((np.array(pts), np.linspace(rad, rad * 0.5, 7)))
        if depth:
            P.extend(pts[1:])
            D.extend([d] * 6)
        if depth < 2:
            for i in range(5):
                q = pts[1 + i]
                a = (1 if i % 2 else -1) * r.uniform(0.5, 1.0)
                grow(q, unit(np.array([d[0] * math.cos(a) - d[2] * math.sin(a), d[1] + r.normal(-0.05, 0.12), d[0] * math.sin(a) + d[2] * math.cos(a)])), length * r.uniform(0.3, 0.46), rad * 0.45, depth + 1)

    grow(np.zeros(3), np.array([1.0, -0.05, 0]), 3.4, 0.05, 0)
    v, f = tubes(wood, 7)
    out = [mesh(f'canh{seed}', v, f, BARK, 'mau', smooth=True).data]
    P, D = np.array(P), np.array(D)
    n = 3
    base = np.repeat(P, n, 0)
    a = r.random(len(base)) * 2 * math.pi
    d = np.stack([np.cos(a), r.normal(0.0, 0.25, len(base)), np.sin(a)], -1) + np.repeat(D, n, 0) * 0.6
    q, f, owner = leaflets(base, d, r.uniform(0.36, 0.52, len(base)), seed)
    shade = r.random((len(base), 1))
    out.append(mesh(f'la canh{seed}', q, f, LEAF, 'mau', (np.array([0.13, 0.27, 0.03]) * (1 - shade) + np.array([0.33, 0.47, 0.07]) * shade)[owner]).data)
    at = P[r.random(len(P)) < 0.13]
    c = np.repeat(at, 60, 0) + r.normal(0, 1, (len(at) * 60, 3)) * [0.09, 0.06, 0.09]
    u = unit(r.normal(0, 1, c.shape))
    w = unit(np.cross(u, r.normal(0, 1, c.shape)))
    size = r.uniform(0.014, 0.026, (len(c), 1))
    q, f = quads(c, u * size, w * size)
    hue = r.random((len(c), 1))
    out.append(mesh(f'hoa canh{seed}', q, f, PETAL, 'mau', np.repeat(np.array([0.78, 0.045, 0.012]) * (1 - hue) + np.array([0.95, 0.16, 0.02]) * hue, 4, 0)).data)
    return out


def leaflets(base, d, length, seed):
    """Lá phượng nhìn gần: lá kép hai lần, mỗi nhánh nhỏ lại mang hai hàng lá chét li ti."""
    r = np.random.default_rng(seed + 9)
    n, pairs = len(base), 13
    d = unit(d)
    side = unit(np.cross(d, np.array([0, 1.0, 0]) + r.normal(0, 0.25, (n, 3))))
    s = np.linspace(0.14, 1, pairs)
    L = length[:, None]
    B, T, S, own = [], [], [], []
    for k in s:
        spine = base + d * k * L + np.array([0, -0.34, 0]) * k**2 * L
        tangent = unit(d - np.array([0, 0.68, 0]) * k)
        for sg in (-1, 1):
            B.append(spine)
            T.append(unit(side * sg + tangent * 0.45 + np.array([0, -0.3, 0]) + r.normal(0, 0.09, (n, 3))))
            S.append(0.27 * length * np.sin(0.35 + k * 2.35))
            own.append(np.arange(n))
    q, f, owner = fronds(np.concatenate(B), np.concatenate(T), np.concatenate(S), 15, 0.17, 0.05, 0.1, seed + 3, 0.05)
    return q, f, np.concatenate(own)[owner]


def palm(seed, H):
    """Cau vua: thân trắng nhẵn, bẹ xanh, tàu lá dài rủ."""
    r = np.random.default_rng(seed)
    y = np.linspace(0, H, 24)
    rad = 0.17 + 0.05 * np.exp(-((y / H - 0.35) / 0.22) ** 2) + 0.10 * np.exp(-y / 0.5)
    pts = np.stack([np.sin(y / H * 1.5) * 0.12, y, y * 0], -1)
    v, f = tubes([(pts, rad)], 14)
    trunk = mesh(f'than cau{seed}', v, f, PALM_BARK, 'mau', smooth=True).data
    top = pts[-1]
    v, f = tubes([(top + np.array([[0, k * 1.5, 0] for k in np.linspace(0, 1, 6)]), np.array([0.19, 0.2, 0.18, 0.14, 0.09, 0.04]))], 12)
    shaft = mesh(f'be{seed}', v, f, SHAFT, 'mau', smooth=True).data
    n = 17
    a = np.arange(n) * 2.4 + r.normal(0, 0.1, n)
    lift = np.linspace(1.5, -0.1, n)
    d = np.stack([np.cos(a), lift, np.sin(a)], -1)
    q, faces, owner = fronds(np.repeat((top + [0, 1.3, 0])[None], n, 0), d, r.uniform(2.6, 3.1, n), 70, 0.2, 0.014, 0.5, seed)
    # lá chét rủ xuống
    shade = r.random(n)
    tint = np.array([0.08, 0.19, 0.03]) * (1 - shade[:, None]) + np.array([0.2, 0.33, 0.06]) * shade[:, None]
    leaves = mesh(f'tau{seed}', q, faces, LEAF, 'mau', tint[owner]).data
    return trunk, shaft, leaves


def plant(parts, name, layer, x, z, turn=0.0, scale=1.0):
    for me in parts:
        place(me, name, layer, x, 0, z, turn, scale)


def shrub(name, x, z, w, h, d, layer='nen', color=((0.05, 0.13, 0.02), (0.18, 0.32, 0.05)), flower=None, density=900):
    """Hàng rào cây cắt phẳng: lá nhỏ rải trên mặt khối."""
    boxes(name + ' loi', [(x, h * 0.47, z, w * 0.94, h * 0.9, d * 0.8)], material(name + ' toi', '#1d2b12', 1), layer)
    faces = [(w, d, 1), (w, h, 2), (w, h, 3), (d, h, 0), (d, h, 4)]
    cs = []
    for a, b, k in faces:
        n = int(a * b * density)
        s, t = rng.random(n) - 0.5, rng.random(n) - 0.5
        cs.append({1: np.stack([s * w, t * 0 + h, t * d], -1), 2: np.stack([s * w, (t + 0.5) * h, t * 0 + d / 2], -1), 3: np.stack([s * w, (t + 0.5) * h, t * 0 - d / 2], -1),
                   0: np.stack([t * 0 - w / 2, (t + 0.5) * h, s * d], -1), 4: np.stack([t * 0 + w / 2, (t + 0.5) * h, s * d], -1)}[k])
    c = np.concatenate(cs) + rng.normal(0, 0.045, (sum(map(len, cs)), 3)) + [x, 0, z]
    u = unit(rng.normal(0, 1, c.shape))
    v = unit(np.cross(u, rng.normal(0, 1, c.shape) + [0, 1, 0]))
    q, f = quads(c, u * 0.045, v * 0.026)
    shade = rng.random((len(c), 1))
    tint = np.array(color[0]) * (1 - shade) + np.array(color[1]) * shade
    if flower is not None:
        pick = rng.random(len(c)) < 0.3 * (c[:, 1] / h)
        tint[pick] = np.array(flower) * (0.75 + 0.4 * rng.random((pick.sum(), 1)))
    mesh(name, q, f, LEAF, layer, np.repeat(tint, 4, 0))


# --- Học sinh đứng xa ----------------------------------------------------------
ASSETS = Path(__file__).resolve().parent.parent / 'src/assets'


def turn_to(a, b):
    """Ma trận quay ngắn nhất đưa hướng a về hướng b."""
    a, b = unit(np.asarray(a, float)), unit(np.asarray(b, float))
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


class Student:
    """Đọc nhân vật có xương trong game, tạo dáng bằng hướng của từng đốt tay chân (x trái, y lên, z trước mặt)."""

    def __init__(self):
        raw = (ASSETS / 'tanbinh.glb').read_bytes()
        size = int.from_bytes(raw[12:16], 'little')
        self.g = g = json.loads(raw[20:20 + size])
        self.bin = raw[28 + size:]
        self.nodes = g['nodes']
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get('children', [])}
        self.at = {}
        for i in range(len(self.nodes)):
            p, k = np.zeros(3), i
            while k is not None:
                p, k = p + self.nodes[k].get('translation', [0, 0, 0]), self.parent.get(k)
            self.at[i] = p
        self.id = {n.get('name'): i for i, n in enumerate(self.nodes)}
        tex = lambda f: (lambda n, pos: self.image(n, f))
        self.mats = {'skin': material('da', tex('da-nam.webp'), 0.6), 'shoes': material('giay', tex('giay-05.webp'), 0.6), 'tie': material('ca vat', '#16171c', 0.6),
                     'hair': material('toc', '#17120f', 0.7), 'eyes': material('mat', '#221a16', 0.2), 'brows': material('may', '#1c1512', 0.8), 'band': material('vong', '#333333', 0.8)}

    @staticmethod
    def image(n, file, tint=None):
        c = n('TexImage', image=bpy.data.images.load(str(ASSETS / file), check_existing=True))
        return n.mix(1.0, c, lin(tint), 'MULTIPLY') if tint else c

    def read(self, i):
        a = self.g['accessors'][i]
        view = self.g['bufferViews'][a['bufferView']]
        kind = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1', 5122: '<i2', 5120: 'i1'}[a['componentType']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        step = view.get('byteStride') or np.dtype(kind).itemsize * k
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(self.bin, 'u1', offset=start)[: step * (a['count'] - 1) + np.dtype(kind).itemsize * k], (a['count'], np.dtype(kind).itemsize * k), (step, 1))
        v = np.ascontiguousarray(rows).view(kind).reshape(a['count'], k)
        return v / {'<u2': 65535, 'u1': 255}[kind] if a.get('normalized') else v

    def pose(self, name, shirt, aims, layer='nen'):
        """aims: tên xương -> hướng của đốt đó. Trả về các mesh, cao 1,72 m, nhìn về +z."""
        ends = {f'{a}{s}': f'{b}{s}' for s in 'LR' for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf'), ('calf', 'foot'))}
        turn, spot = {}, {}
        for i in sorted(self.at, key=lambda k: self.depth(k)):
            up = self.parent.get(i)
            n = self.nodes[i].get('name')
            base = turn.get(up, np.eye(3))
            spot[i] = spot[up] + base @ (self.at[i] - self.at[up]) if up is not None else self.at[i]
            turn[i] = turn_to(self.at[self.id[ends[n]]] - self.at[i], aims[n]) if n in aims and n in ends else aims[n] if n in aims else np.eye(3) if n and n.startswith('foot') else base
        out = []
        skin = self.g['skins'][0]['joints']
        shirt_mat = material('ao ' + name, lambda n, pos: self.image(n, 'tanbinh-ao.webp', shirt), 0.75)
        low = 9
        parts = []
        for m in self.g['meshes']:
            if m['name'] in ('tee', 'short', 'crop'):
                continue  # áo và tóc của đối thủ, học sinh ở hậu cảnh không dùng
            p = m['primitives'][0]
            at = p['attributes']
            v, w, j = self.read(at['POSITION']).astype(float), self.read(at['WEIGHTS_0']).astype(float), self.read(at['JOINTS_0'])
            w = w / w.sum(1, keepdims=True)
            r = np.zeros_like(v)
            for k, node in enumerate(skin):
                ww = (w * (j == k)).sum(1)[:, None]
                r += ww * ((v - self.at[node]) @ turn[node].T + spot[node])
            uv = self.read(at['TEXCOORD_0']).astype(float) * [1, -1] + [0, 1] if 'TEXCOORD_0' in at else None
            parts.append((m['name'], r, self.read(p['indices']).reshape(-1, 3).astype(int), uv))
            low = min(low, r[:, 1].min())
        scale = 1.72 / np.ptp(self.read(self.g['meshes'][0]['primitives'][0]['attributes']['POSITION'])[:, 1])
        for part, r, f, uv in parts:
            r = (r - [0, low, 0]) * scale
            out.append(mesh(f'{name} {part}', r, f, shirt_mat if part == 'cloth' else self.mats[part], 'mau', smooth=True, uv=uv).data)
        return out

    def depth(self, k):
        d = 0
        while (k := self.parent.get(k)) is not None:
            d += 1
        return d


def students():
    s = Student()
    down = lambda out, fwd=0.05, bend=0.2: {'upperarmL': (out, -1, fwd), 'lowerarmL': (out * 0.4, -1, bend), 'upperarmR': (-out, -1, fwd), 'lowerarmR': (-out * 0.4, -1, bend)}
    legs = {'thighL': (0.08, -1, 0.02), 'calfL': (0.03, -1, 0), 'thighR': (-0.08, -1, 0.02), 'calfR': (-0.03, -1, 0)}
    stand = {**down(0.22), **legs}
    talk = {**stand, 'upperarmR': (-0.25, -0.9, 0.35), 'lowerarmR': (0.25, 0.45, 0.85)}
    phone = {**stand, 'upperarmL': (0.15, -0.95, 0.3), 'lowerarmL': (-0.35, 0.3, 0.9), 'upperarmR': (-0.15, -0.95, 0.3), 'lowerarmR': (0.35, 0.3, 0.9)}
    walk = {**down(0.18), 'upperarmL': (0.2, -1, -0.35), 'lowerarmL': (0.1, -1, 0.05), 'upperarmR': (-0.2, -1, 0.4), 'lowerarmR': (-0.05, -0.8, 0.7),
            'thighL': (0.05, -1, 0.42), 'calfL': (0.03, -1, 0.05), 'thighR': (-0.05, -1, -0.22), 'calfR': (-0.03, -1, -0.6)}
    kinds = {}
    for i, shirt in enumerate(('#ffffff', '#f4f6fb', '#8fc0ec')):
        for key, aims in (('stand', stand), ('talk', talk), ('phone', phone), ('walk', walk)):
            kinds[key, i] = s.pose(f'{key}{i}', shirt, aims)
    # Người đứng gần thì tách lớp riêng như cây, để không méo khi máy quay dời.
    crowd = [('walk', 0, -3.4, -29.5, 0.15, 'nguoi-1'), ('walk', 2, -4.3, -30.0, 0.05, 'nguoi-1'), ('talk', 1, 23.4, -26, -1.3, 'nguoi-2'), ('stand', 2, 24.4, -25.6, -1.9, 'nguoi-2'),
             ('phone', 0, -21.5, -35.2, 1.0, 'nguoi-3'), ('talk', 1, -20.6, -34.6, -1.6, 'nguoi-3'), ('talk', 0, 3.6, -46, 1.2, 'nen'), ('stand', 1, 4.8, -45.6, -1.4, 'nen'),
             ('phone', 2, 4.4, -47, 0.2, 'nen'), ('stand', 0, -5.6, -48, 0.6, 'nen'), ('talk', 2, -4.6, -47.4, -2.0, 'nen'), ('walk', 2, 10, -56, 0.3, 'nen')]
    for key, i, x, z, t, layer in crowd:
        plant(kinds[key, i], 'hoc sinh', layer, x, z, t, float(rng.uniform(0.94, 1.03)))


# --- Vật gần sân: nướng ánh sáng vào ảnh, trong game là khối 3D thật ------------
def props():
    stone = material('granito', lambda n, pos: n.mix(n.ramp(n.noise(pos, 90, 2), (0.42, 0.0), (0.6, 1.0)), lin('#d9d3c8'), lin('#9d968b')), 0.5)
    trim = material('granito do', lambda n, pos: n.mix(n.ramp(n.noise(pos, 90, 2), (0.42, 0.0), (0.6, 1.0)), lin('#a4543f'), lin('#6f3427')), 0.5)
    green = material('son tinh dien', '#23564a', 0.45)
    orange, blue, bag, lid = (material(k, c, 0.55) for k, c in (('cam', '#e2632a'), ('xanh duong', '#2c6fb5'), ('tui', '#23272f'), ('nap', '#e9eef0')))
    a, b = [], []
    for s in (-1, 1):
        for z in (-3.6, -8.2):  # ghế đá
            a += [(s * 5.72, 0.45, z, 0.46, 0.07, 1.6), (s * 5.98, 0.76, z, 0.07, 0.4, 1.6)]
            b += [(s * 5.98, 0.98, z, 0.09, 0.06, 1.64)]
            for k in (-0.58, 0.58):
                a += [(s * 5.74, 0.22, z + k, 0.36, 0.42, 0.11), (s * 5.97, 0.5, z + k, 0.09, 0.9, 0.11)]
                b += [(s * 5.76, 0.03, z + k, 0.46, 0.06, 0.17)]
    a += [(9.6, 0.15, -35, 3.2, 0.3, 3.2), (9.6, 0.4, -35, 2.4, 0.26, 2.4)]  # bệ cột cờ
    b += [(9.6, 0.62, -35, 1.5, 0.22, 1.5)]
    boxes('ghe', a, stone, 'vat', bevel=0.018)
    boxes('ghe vien', b, trim, 'vat', bevel=0.015)
    pole = [(np.array([[9.6, 0.7, -35], [9.6, 5, -35], [9.6, 11.6, -35]]), [0.075, 0.06, 0.04]), (np.array([[9.6, 11.55, -35], [9.6, 11.62, -35], [9.6, 11.7, -35], [9.6, 11.76, -35]]), [0.03, 0.1, 0.1, 0.02])]
    v, f = tubes(pole, 10)
    mesh('cot co', v, f, METAL, 'vat', smooth=True)
    lampposts = []
    for x, z in ((-6.9, -18.6), (6.9, -18.6), (-6.9, -35), (6.9, -46.5)):
        lampposts += [(np.array([[x, 0, z], [x, 0.5, z], [x, 0.55, z], [x, 4.3, z]]), [0.1, 0.1, 0.05, 0.045]), (np.array([[x, 4.3, z], [x, 4.4, z], [x, 4.42, z], [x, 4.5, z]]), [0.05, 0.24, 0.24, 0.05])]
    v, f = tubes(lampposts, 10)
    mesh('cot den', v, f, green, 'vat', smooth=False)
    # Trụ lưới, chân đế
    v, f = tubes([(np.array([[s * 3.38, 0, 0], [s * 3.38, 0.94, 0], [s * 3.38, 0.965, 0]]), [0.038, 0.038, 0.02]) for s in (-1, 1)], 14)
    mesh('tru luoi', v, f, green, 'vat', smooth=False)
    boxes('de luoi', [(s * 3.38, 0.025, 0, 0.1, 0.05, 0.9) for s in (-1, 1)] + [(s * 3.44, 0.7, 0.0, 0.05, 0.14, 0.1) for s in (-1, 1)], green, 'vat', bevel=0.008)
    # Túi vợt, bình nước, giỏ bóng cạnh ghế
    boxes('tui', [(5.62, 0.62, -3.9, 0.26, 0.26, 0.52), (-5.55, 0.15, -7.1, 0.3, 0.3, 0.6)], bag, 'vat', bevel=0.05)
    boxes('tui soc', [(5.62, 0.62, -3.9, 0.275, 0.05, 0.535), (-5.55, 0.16, -7.1, 0.315, 0.05, 0.615)], orange, 'vat', bevel=0.01)
    bottles = [(np.array([[x, y, z], [x, y + 0.2, z], [x, y + 0.23, z]]), [0.036, 0.036, 0.02]) for x, y, z in ((5.66, 0.485, -3.2), (5.7, 0.485, -3.05), (-5.68, 0.485, -3.7))]
    v, f = tubes(bottles, 10)
    mesh('binh', v, f, blue, 'vat', smooth=True)
    boxes('gio', [(-5.7, 0.5 + 0.07 * k, -8.5, 0.36, 0.012, 0.36) for k in range(5)] + [(-5.7 + sx * 0.18, 0.64, -8.5 + sz * 0.18, 0.016, 0.32, 0.016) for sx in (-1, 1) for sz in (-1, 1)], lid, 'vat')
    balls = rng.uniform(-0.12, 0.12, (26, 3)) * [1, 0.7, 1] + [-5.7, 0.6, -8.5]
    v, f = tubes([(np.array([[x, y - 0.037, z], [x, y - 0.026, z], [x, y, z], [x, y + 0.026, z], [x, y + 0.037, z]]), [0.004, 0.026, 0.037, 0.026, 0.004]) for x, y, z in balls], 8)
    mesh('bong', v, f, material('bong', '#d7ea2a', 0.5), 'vat', smooth=True)


def bake_props(size=1024):
    """Gộp mọi vật gần sân thành một mesh, trải UV, nướng ánh sáng, ghi vat.glb và vat.exr."""
    graph = bpy.context.evaluated_depsgraph_get()
    done = []
    for ob in layers['vat']:
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(graph))
        ob.hide_render = True
        done.append(bpy.data.objects.new('nuong', me))
        scene.collection.objects.link(done[-1])
    bpy.ops.object.select_all(action='DESELECT')
    for ob in done:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = done[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
    bpy.ops.object.mode_set(mode='OBJECT')
    image = bpy.data.images.new('nuong', size, size, float_buffer=True)
    for slot in ob.material_slots:
        node = slot.material.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        slot.material.node_tree.nodes.active = node
    scene.render.use_border = False
    bpy.ops.object.bake(type='COMBINED', margin=6)
    image.filepath_raw, image.file_format = str(OUT / 'vat.exr'), 'OPEN_EXR'
    image.save()
    me = ob.data
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', tri)
    corner = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', corner)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    p = co.reshape(-1, 3)[corner[tri]]
    np.savez(OUT / 'vat.npz', p=np.stack([p[:, 0], p[:, 2], -p[:, 1]], -1), uv=uv.reshape(-1, 2)[tri])
    ob.hide_render = True


# --- Mặt đất ------------------------------------------------------------------
LAWNS = []  # (x0, x1, z0, z1)


def ground():
    def tiles(n, pos):
        # Gạch đá mài 50 cm, viên sáng viên sẫm, ngả hồng rải rác
        brick = n('TexBrick', {'Vector': pos, 'Scale': 1.0, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1), 'Mortar': (0.5, 0.5, 0.5, 1), 'Mortar Size': 0.0, 'Brick Width': 0.5, 'Row Height': 0.5, 'Bias': 0.0}, offset=0.0, squash=1.0)
        c = n.ramp(brick, (0.0, lin('#b3a798')), (0.45, lin('#c4b9aa')), (0.8, lin('#cbbfae')), (0.93, lin('#b98f7c')))
        joint = n('TexBrick', {'Vector': pos, 'Scale': 1.0, 'Mortar Size': 0.006, 'Mortar Smooth': 0.3, 'Brick Width': 0.5, 'Row Height': 0.5}, out=1, offset=0.0)
        c = n.mix(n.ramp(n.noise(pos, 160, 2), (0.4, 0.0), (0.7, 0.5)), c, lin('#8f8579'))  # hạt đá mài
        c = n.mix(n.ramp(n.noise(pos, 0.22, 7, 0.62), (0.38, 0.0), (0.72, 0.55)), c, lin('#857a6d'))  # vết bẩn loang
        return n.mix(joint, c, lin('#6d6458'))

    paver = material('gach', tiles, lambda n, pos: n.ramp(n.noise(pos, 0.6, 5), (0.35, 0.42), (0.7, 0.85)),
                     bump=lambda n, pos: (n('TexBrick', {'Vector': pos, 'Scale': 1.0, 'Mortar Size': 0.008, 'Mortar Smooth': 0.6, 'Brick Width': 0.5, 'Row Height': 0.5}, out=1, offset=0.0, squash=1.0), -0.5))
    boxes('san gach', [(0, -0.05, -14, 62, 0.1, 80)], paver)
    asphalt = material('duong', stained('#6f6c69', '#55524f'), 0.95, bump=grain(40, 0.4))
    boxes('dat', [(0, -0.12, -60, 600, 0.1, 500)], asphalt)

    # Đường viền gạch đỏ dẫn vào cổng
    brick = material('gach do', lambda n, pos: n('TexBrick', {'Vector': pos, 'Scale': 1.0, 'Color1': lin('#a5533f'), 'Color2': lin('#8a4536'), 'Mortar': lin('#8d8378'), 'Mortar Size': 0.006, 'Brick Width': 0.22, 'Row Height': 0.11}), 0.85, bump=grain(30, 0.3))
    strip = [(s * 6.35, 0.004, -3.0, 0.5, 0.02, 30) for s in (-1, 1)]
    strip += [(s * 6.35, 0.004, -34, 0.5, 0.02, 32) for s in (-1, 1)] + [(0, 0.005, -18.4, 13.2, 0.02, 0.5), (0, 0.005, 12.2, 13.2, 0.02, 0.5)]
    boxes('vien do', strip, brick)

    # Bồn cỏ hai bên, bó vỉa đá
    curbs = []

    def bed(x0, x1, z0, z1):
        LAWNS.append((x0, x1, z0, z1))
        cx, cz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
        curbs.extend([(cx, 0.1, z0, w + 0.18, 0.24, 0.18), (cx, 0.1, z1, w + 0.18, 0.24, 0.18), (x0, 0.1, cz, 0.18, 0.24, d), (x1, 0.1, cz, 0.18, 0.24, d)])

    for s in (-1, 1):
        a, b = sorted((s * 7.4, s * 19.4))
        bed(a, b, -16.5, 11.5)
        bed(a, b, -33, -21)
        bed(a, b, -46, -37)
    boxes('bo via', curbs, material('da via', stained('#d8d3c9', '#a49c90', 0.5), 0.8, bump=grain(18, 0.25)), bevel=0.02)
    soil = material('dat co', lambda n, pos: n.mix(n.ramp(n.noise(pos, 1.2, 6), (0.35, 0.0), (0.7, 1.0)), lin('#3f5a22'), lin('#577a2c')), 1)
    boxes('nen co', [((a + b) / 2, 0.04, (c + d) / 2, b - a, 0.16, d - c) for a, b, c, d in LAWNS], soil)

    # Thảm cỏ: vài mảnh 1 m dựng sẵn, đặt lại nhiều lần
    blade = material('co', by_tint, 0.6, translucent=0.3)
    patches = []
    for k in range(4):
        n = 7000
        c = np.stack([rng.random(n) - 0.5, np.zeros(n), rng.random(n) - 0.5], -1)
        lean = rng.normal(0, 0.35, (n, 3)) * [1, 0, 1] + [0, 1, 0]
        h = rng.uniform(0.03, 0.075, (n, 1))
        a = rng.random(n) * math.pi
        side = np.stack([np.cos(a), a * 0, np.sin(a)], -1) * 0.0045
        tip = c + unit(lean) * h
        v = np.stack([c - side, c + side, tip + side * 0.3, tip - side * 0.3], 1).reshape(-1, 3)
        shade = rng.random((n, 1)) ** 1.5
        tint = np.array([0.11, 0.2, 0.025]) * (1 - shade) + np.array([0.3, 0.42, 0.07]) * shade
        dry = rng.random(n) < 0.04
        tint[dry] = [0.42, 0.36, 0.14]
        patches.append(mesh(f'co{k}', v, np.arange(len(v)).reshape(-1, 4), blade, 'mau', np.repeat(tint, 4, 0)).data)
    for a, b, c, d in LAWNS:
        for x in np.arange(a + 0.5, b, 1.0):
            for z in np.arange(c + 0.5, d, 1.0):
                place(patches[rng.integers(4)], 'co', 'nen', x, 0.12, z, rng.integers(4) * math.pi / 2)

    # Cánh phượng rụng dưới gốc
    spots = [(-10.8, -13), (11.2, -11), (-9, -24), (10, -25), (12, 1)]
    c = np.concatenate([np.stack([rng.normal(x, 3.4, 2600), np.zeros(2600), rng.normal(z, 3.2, 2600)], -1) for x, z in spots])
    on_grass = np.any([(c[:, 0] > a) & (c[:, 0] < b) & (c[:, 2] > e) & (c[:, 2] < f) for a, b, e, f in LAWNS], 0)
    keep = (np.abs(c[:, 0]) > 3.4) | (np.abs(c[:, 2]) > 7.3)
    c[:, 1] = np.where(on_grass, 0.18, 0.022)
    c = c[keep]
    a = rng.random(len(c)) * 7
    u = np.stack([np.cos(a), rng.normal(0, 0.2, len(c)), np.sin(a)], -1)
    v = np.stack([-np.sin(a), rng.normal(0, 0.2, len(c)), np.cos(a)], -1)
    q, f = quads(c, u * 0.026, v * 0.017)
    hue = rng.random((len(c), 1))
    mesh('canh rung', q, f, PETAL, 'nen', np.repeat(np.array([0.7, 0.05, 0.015]) * (1 - hue) + np.array([0.55, 0.11, 0.03]) * hue, 4, 0))


def court():
    """Sân pickleball: sơn acrylic ba màu trên nền bê tông, kích thước theo COURT trong constants.ts."""
    W, L, K = 3.05, 6.705, 2.13

    def acrylic(a, b):
        def paint(n, pos):
            c = n.mix(n.ramp(n.noise(pos, 0.7, 7, 0.6), (0.35, 0.0), (0.72, 1.0)), lin(a), lin(b))
            c = n.mix(n.ramp(n.noise(pos, 220, 2), (0.45, 0.0), (0.75, 0.35)), c, lin(b))  # cát trong sơn
            worn = n.ramp(n.noise(n.stretch(pos, 2.2, 1, 1), 2.6, 9, 0.72), (0.5, 0.0), (0.9, 0.12))  # chỗ sơn mòn, bám bụi
            return n.mix(worn, c, lin('#b9b8a8'))
        return material('son ' + a, paint, lambda n, pos: n.ramp(n.noise(pos, 1.5, 4), (0.3, 0.42), (0.7, 0.62)), bump=grain(180, 0.12))

    boxes('nen san', [(0, 0.002, 0, 2 * W + 3.6, 0.02, 2 * L + 4.6)], acrylic('#3b7d69', '#2f6a5b'), bevel=0.004)
    boxes('long san', [(0, 0.0035, 0, 2 * W, 0.02, 2 * L)], acrylic('#28558f', '#21487b'))
    boxes('kitchen', [(0, 0.005, 0, 2 * W, 0.02, 2 * K)], acrylic('#6ea3c9', '#5c90b7'))
    line = material('vach', lambda n, pos: n.mix(n.ramp(n.noise(pos, 25, 6, 0.7), (0.5, 0.0), (0.75, 0.35)), lin('#f3f4ee'), lin('#b9c3cc')), 0.6)
    marks = []
    for s in (-1, 1):  # các vạch chỉ chạm nhau, không chồng lên nhau, kẻo chỗ chồng bị đen
        marks += [(0, 0.0062, s * (L - 0.025), 2 * W, 0.02, 0.05), (0, 0.0062, s * (K - 0.025), 2 * W - 0.1, 0.02, 0.05), (0, 0.0062, s * (L + K - 0.05) / 2, 0.05, 0.02, L - K - 0.05)]
        marks.append((s * (W - 0.025), 0.0062, 0, 0.05, 0.02, 2 * L - 0.1))
    boxes('vach', marks, line)
    for z in (-7.55, 8.35):
        text('VNUK', 1.15, 0, 0.0135, z, line, depth=0.001, flat=True, spacing=1.12)
    # Lưới chỉ để đổ bóng, trong game lưới vẽ riêng
    net = [(0, 0.88, 0, 6.7, 0.055, 0.014)] + [(x, 0.44, 0, 0.004, 0.88, 0.004) for x in np.arange(-3.33, 3.34, 0.045)]
    net += [(0, y, 0, 6.7, 0.004, 0.004) for y in np.arange(0.04, 0.86, 0.045)] + [(s * 3.38, 0.47, 0, 0.08, 0.94, 0.08) for s in (-1, 1)]
    boxes('bong luoi', net, DARK, 'an')


# --- Phố xá và núi phía xa ----------------------------------------------------
def city():
    paint = material('nha pho', by_tint, 0.85)
    walls, colors, w = [], [], {'glass': [], 'frame': [], 'sill': []}
    pastel = np.array([lin(c)[:3] for c in ('#e6d3b0', '#d9b79a', '#cfd6cf', '#a9c1cc', '#e3c98d', '#d8a58c', '#e8e2d5', '#b7c4a4')])
    tanks = []

    def house(x, z, ww, floors, depth, axis='z'):
        h = floors * 3.3
        walls.append((x, h / 2, z, ww, h, depth) if axis == 'z' else (x, h / 2, z, depth, h, ww))
        col = pastel[rng.integers(len(pastel))] * rng.uniform(0.75, 1)
        colors.append(col)
        for f in range(floors):
            for k in (-1, 1):
                off, y = k * ww * 0.23, f * 3.3 + 1.9
                if axis == 'z':
                    window(w, x + off, y, z + depth / 2, ww * 0.3, 1.4)
                else:
                    axis_x = x + depth / 2
                    window(w, axis_x, y, z + off, ww * 0.3, 1.4, 'x')
            slab = (x, f * 3.3 + 3.2, z + depth / 2 + 0.4, ww, 0.15, 0.9) if axis == 'z' else (x + depth / 2 + 0.4, f * 3.3 + 3.2, z, 0.9, 0.15, ww)
            walls.append(slab)
            colors.append(col * 0.9)
        if rng.random() < 0.6:
            tanks.append((x + rng.normal(0, 0.8), h + 1.0, z))

    x = -95.0
    while x < 95:
        ww = rng.uniform(4.5, 7)
        for row, zz in ((0, -92), (1, -118)):
            house(x + ww / 2 + row * 3, zz - rng.random() * 5, ww, int(rng.integers(2, 6)) + row, 12)
        x += ww + 0.1
    z = -86.0
    while z < 20:
        ww = rng.uniform(4.5, 7)
        house(-44 - rng.random() * 2, z + ww / 2, ww, int(rng.integers(2, 5)), 12, 'x')
        z += ww + 0.1
    boxes('nha', walls, paint, tints=colors)
    boxes('kinh nha', w['glass'], WINDOW)
    boxes('khung nha', w['frame'], WHITE)
    v, f = tubes([(np.array([[a - 0.9, b, c], [a + 0.9, b, c]]), [0.6, 0.6]) for a, b, c in tanks], 14)
    mesh('bon nuoc', v, f, METAL, smooth=True)

    # Vài tòa cao tầng ven sông Hàn
    tall = material('cao oc', lambda n, pos: n.mix(n.ramp(n('Math', {0: n('SeparateXYZ', {0: pos}, out=2), 1: 3.6}, operation='PINGPONG'), (0.35, 0.0), (0.4, 1.0)), lin('#dfe3e4'), lin('#6f8ea6')), 0.4)
    boxes('cao oc', [(-300, 45, -520, 26, 90, 26), (-245, 33, -560, 30, 66, 24), (-120, 38, -600, 24, 76, 24), (150, 52, -640, 28, 104, 28), (215, 36, -560, 36, 72, 24), (330, 42, -540, 26, 84, 30), (420, 30, -560, 40, 60, 26), (-420, 34, -500, 34, 68, 24)], tall)
    # Bán đảo Sơn Trà
    xs = np.linspace(-6500, 6500, 260)
    base = 520 * np.exp(-((xs - 2300) / 1500) ** 2) + 300 * np.exp(-((xs - 700) / 900) ** 2) + 260 * np.exp(-((xs + 3400) / 1700) ** 2)
    rough = sum(np.sin(xs / s + p) * s * 0.035 for s, p in ((610, 1), (270, 2), (130, 4), (60, 0.5)))
    top = np.maximum(base + rough * np.minimum(1, base / 150), 0)
    v = np.concatenate([np.stack([xs, xs * 0 - 5, xs * 0 - 5200], -1), np.stack([xs, top, xs * 0 - 5900], -1)])
    i = np.arange(259)
    mesh('nui', v, np.stack([i, i + 1, i + 261, i + 260], -1), material('nui', '#4f6b42', 1), smooth=True)


# --- Ánh sáng, máy quay, dựng hình --------------------------------------------
def light():
    world = bpy.data.worlds.new('troi')
    scene.world = world
    world.use_nodes = True
    n = Nodes(world.node_tree)
    elevation = math.asin(SUN[1])
    sky = n('TexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False, sun_elevation=elevation, sun_rotation=math.atan2(SUN[0], -SUN[2]), aerosol_density=0.55)
    back = world.node_tree.nodes['Background']
    world.node_tree.links.new(sky, back.inputs[0])
    back.inputs[1].default_value = SKY
    lamp = bpy.data.lights.new('nang', 'SUN')
    lamp.energy, lamp.angle, lamp.color = 5.6, math.radians(0.7), (1.0, 0.76, 0.49)
    ob = bpy.data.objects.new('nang', lamp)
    from mathutils import Vector
    ob.rotation_euler = Vector(to_bl(SUN)).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(ob)


SKY = 0.075


def camera():
    cam = bpy.data.cameras.new('pano')
    cam.type, cam.panorama_type = 'PANO', 'EQUIRECTANGULAR'
    cam.longitude_min, cam.longitude_max = map(math.radians, LON)
    cam.latitude_min, cam.latitude_max = map(math.radians, LAT)
    cam.clip_end = 20000
    ob = bpy.data.objects.new('pano', cam)
    ob.location = to_bl(np.array(EYE, float))
    ob.rotation_euler = (math.pi / 2, 0, 0)
    scene.collection.objects.link(ob)
    scene.camera = ob
    r = scene.render
    r.engine = 'CYCLES'
    r.resolution_x = round(WIDTH * SCALE)
    r.resolution_y = round(WIDTH * SCALE * (LAT[1] - LAT[0]) / (LON[1] - LON[0]))
    r.film_transparent = True
    c = scene.cycles
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = SAMPLES, True, 0.02
    c.use_denoising, c.denoiser, c.denoising_prefilter = True, 'OPENIMAGEDENOISE', 'ACCURATE'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 4, 3, 4, 8
    c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive = 6, False, False
    scene.view_layers[0].use_pass_z = True
    r.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    r.image_settings.color_depth = '16'


def extent(name):
    """Khoảng góc (ngang, dọc) mà lớp này chiếm trong ảnh, tính bằng độ."""
    p = []
    for ob in layers[name]:
        v = np.empty(len(ob.data.vertices) * 3, np.float32)
        ob.data.vertices.foreach_get('co', v)
        m = np.array(ob.matrix_world)
        p.append(v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
    p = np.concatenate(p) - to_bl(np.array(EYE, float))
    a, e = np.degrees(np.arctan2(p[:, 0], p[:, 1])), np.degrees(np.arctan2(p[:, 2], np.hypot(p[:, 0], p[:, 1])))
    fit = lambda v, lim: (max(lim[0], float(v.min()) - 0.4), min(lim[1], float(v.max()) + 0.4))
    return fit(a, LON), fit(e, LAT)


def render(name, border=None):
    """Chỉ lớp này hiện trước máy quay; các lớp khác vẫn đổ bóng và hắt sáng."""
    if name != 'nen' and border is None:
        bpy.context.view_layer.update()
        border = extent(name)
        (OUT / f'{name}.json').write_text(json.dumps(border))
    for key, obs in layers.items():
        for ob in obs:
            ob.visible_camera = key == name
            ob.hide_render = key == 'mau'
    r = scene.render
    r.use_border = r.use_crop_to_border = border is not None
    if border:
        (a0, a1), (e0, e1) = border
        r.border_min_x, r.border_max_x = ((a - LON[0]) / (LON[1] - LON[0]) for a in (a0, a1))
        r.border_min_y, r.border_max_y = ((e - LAT[0]) / (LAT[1] - LAT[0]) for e in (e0, e1))
    r.filepath = str(OUT / f'{name}.exr')
    bpy.ops.render.render(write_still=True)


# Mỗi cây gần là một lớp riêng để nó trượt đúng trước nền khi máy quay di chuyển.
BRANCHES = {'canh-1': (-11.0, 7.5, 1.2, 0.3), 'canh-2': (11.2, 7.6, 0.2, 2.8)}  # cành phượng rủ ở hai góc trên, gần máy quay: x, y, z, hướng
TREES = {
    'cay-1': ('a', -10.9, -13.0, 0.4, 1.0), 'cay-2': ('b', 11.4, -12.0, 2.1, 1.0),
    'cay-3': ('b', -13.5, -27.0, 4.0, 1.05), 'cay-4': ('a', 14.0, -27.0, 1.2, 1.1),
}


SIDES_NEAR = {'dat-trai': (-100, -58), 'dat-phai': (58, 100)}  # mặt đất hai bên sát máy quay, ngoài ảnh chính


def near_ground(name):
    """Dựng nửa độ nét vì chỉ thấy ở mép dưới màn hình."""
    for key, obs in layers.items():
        for ob in obs:
            ob.visible_camera, ob.hide_render = key == 'nen', key == 'mau'
    cam, r = scene.camera.data, scene.render
    old = [cam.longitude_min, cam.longitude_max, cam.latitude_min, cam.latitude_max, r.resolution_x, r.resolution_y]
    border = SIDES_NEAR[name], (-76, -18)
    (OUT / f'{name}.json').write_text(json.dumps(border))
    cam.longitude_min, cam.longitude_max, cam.latitude_min, cam.latitude_max = map(math.radians, (*border[0], *border[1]))
    r.resolution_x, r.resolution_y, r.use_border = round(42 * 17 * SCALE), round(58 * 17 * SCALE), False
    r.filepath = str(OUT / f'{name}.exr')
    bpy.ops.render.render(write_still=True)
    cam.longitude_min, cam.longitude_max, cam.latitude_min, cam.latitude_max, r.resolution_x, r.resolution_y = old


def surroundings():
    """Ảnh tròn quanh giữa sân, dùng làm ánh sáng môi trường cho nhân vật. Dời máy quay nên phải chạy sau cùng."""
    for key, obs in layers.items():
        for ob in obs:
            ob.visible_camera, ob.hide_render = key not in ('an', 'vat'), key in ('mau', 'vat')
    cam = scene.camera
    cam.location = (0, 0, 1.3)
    cam.data.longitude_min, cam.data.longitude_max, cam.data.latitude_min, cam.data.latitude_max = -math.pi, math.pi, -math.pi / 2, math.pi / 2
    r = scene.render
    r.use_border, r.film_transparent, r.resolution_x, r.resolution_y = False, False, 256, 128
    r.filepath = str(OUT / 'moi.exr')
    bpy.ops.render.render(write_still=True)


def main():
    building()
    for ob in layers['nen']:  # tòa nhà chính lùi ra sau cho đỉnh tháp lọt vào khung hình
        ob.location.y += 9
    classrooms()
    ground()
    court()
    city()
    props()
    students()
    kinds = {'a': phuong(21, 9.0, 6.0, 0.5), 'b': phuong(34, 8.6, 5.8, 0.62), 'xanh': phuong(55, 10, 6.5, 0.0, ((0.08, 0.17, 0.025), (0.2, 0.32, 0.05)))}
    for name, (kind, x, z, turn, scale) in TREES.items():
        plant(kinds[kind], name, name, x, z, turn, scale)
    for i, (name, (x, y, z, turn)) in enumerate(BRANCHES.items()):
        for me in branch(70 + i):
            place(me, name, name, x, y, z, turn).visible_shadow = False  # không để bóng cành che mất bóng trên sân
    # Cây che bóng nằm ngoài khung hình, và hàng cây xa
    plant(kinds['a'], 'cay an', 'an', -17.2, 1.0, 1.0, 0.85)
    for x, z, k, t, s in [(-26, -40, 'xanh', 0, 1), (-33, -28, 'xanh', 2, 1), (-31, -12, 'xanh', 4, 0.95), (-23, -50, 'b', 1, 1.1), (24.5, -44, 'b', 3, 1.1), (25.5, -30, 'a', 5, 1.05), (-36, -52, 'xanh', 1, 1.2), (-34, -68, 'xanh', 3, 1.2), (26, -76, 'xanh', 5, 1.2), (-60, -80, 'xanh', 5, 1.3), (60, -84, 'xanh', 2, 1.3)]:
        plant(kinds[k], 'cay xa', 'nen', x, z, t, s)
    tall = [palm(3, 7.5), palm(4, 8.2)]
    for i, (x, z) in enumerate([(-6.9, -46), (17.5, -52), (22.5, -53), (-10.5, -55), (-21.5, -57)]):
        plant(tall[i % 2], 'cau', 'nen', x, z, i * 1.3, 0.95 + 0.1 * (i % 3))
    shrub('hang rao trai', -13.2, -45, 11, 0.9, 1.0)
    shrub('hang rao phai', 16, -45, 6, 0.9, 1.0)
    for s in (-1, 1):
        shrub(f'hoa giay {s}', s * 13.2, -21.6, 10.6, 0.65, 0.9, flower=(0.75, 0.05, 0.22))
        shrub(f'vien {s}', s * 18.2, -2.5, 0.8, 0.45, 27)
    light()
    camera()
    for job in ONLY or ['nen', *TREES, *BRANCHES, 'nguoi-1', 'nguoi-2', 'nguoi-3', 'vat', *SIDES_NEAR, 'moi']:
        name, _, area = job.partition(':')  # 'nen:-40,-10,-30,-5' chỉ dựng một ô để xem thử
        a = [float(v) for v in area.split(',')] if area else None
        if name in SIDES_NEAR:
            near_ground(name)
            continue
        if name == 'moi':
            surroundings()
            continue
        bake_props() if name == 'vat' else render(name, a and (a[:2], a[2:]))


main()
