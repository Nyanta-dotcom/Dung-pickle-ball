"""Ghép các lớp Blender đã dựng thành ảnh webp và một tệp glb cho game.

python cong-cu/dong-goi-canh.py <thư mục dung-canh.py đã ghi> src/assets/canh
Ảnh lưu độ sáng thật chia cho PEAK rồi mã hóa sRGB; game nhân lại PEAK nên cảnh và nhân vật dùng chung một thang sáng.
"""
import json
import struct
import sys
from pathlib import Path
import numpy as np
import OpenEXR
from PIL import Image

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
EYE = np.array([0, 4.2, 11])  # các số này trùng với dung-canh.py
LON, LAT = (-60, 60), (-76, 34)
PEAK, PEAK_ENV = 2.0, 4.0  # trùng PEAK trong src/arena.ts
FAR = 160
TREES = {'nguoi-3': (-21, -34.9), 'nguoi-1': (-3.85, -29.75), 'nguoi-2': (23.9, -25.8), 'cay-3': (-13.5, -27), 'cay-4': (14, -27), 'cay-1': (-10.9, -13), 'cay-2': (11.4, -12), 'canh-1': (-8.6, 0.4), 'canh-2': (8.8, -0.6)}  # vẽ từ xa tới gần
GROUND = ('dat-trai', 'dat-phai')  # mặt đất hai bên sát máy quay


def exr(name, part='Combined'):
    f = OpenEXR.File(str(RAW / f'{name}.exr'))
    p = next((q for q in f.parts if part in q.name()), f.parts[0])
    return next(iter(p.channels.values())).pixels.astype(np.float32)


def save(name, rgb, quality, alpha=None, peak=PEAK):
    c = np.clip(rgb / peak, 0, 1)
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255
    c += np.random.default_rng(1).random(c.shape[:2])[..., None] - 0.5  # rung nhẹ cho nền trời khỏi thành bậc
    c = np.clip(np.round(c), 0, 255).astype(np.uint8)
    if alpha is not None:
        c = np.dstack([c, np.round(np.clip(alpha, 0, 1) * 255).astype(np.uint8)])
    Image.fromarray(c).save(OUT / f'{name}.webp', quality=quality, method=6, exact=True, alpha_quality=80)
    print(name, c.shape, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')


# --- Nền: ghép trời mây, thêm sương mỏng theo khoảng cách ---
base, depth = exr('nen'), exr('nen', 'Depth')
H, W = base.shape[:2]
clouds = exr('may')[..., :3]
rows = round(H * 35 / (LAT[1] - LAT[0]))
sky = np.stack([np.asarray(Image.fromarray(clouds[..., k]).resize((W, rows), Image.BICUBIC)) for k in range(3)], -1)
keep = int(rows * 34 / 35)
sky = np.concatenate([sky[:keep], np.repeat(sky[keep - 1:keep], H - keep, 0)])
fog = sky[keep - 4].mean(0) * 0.92
haze = (1 - np.exp(-np.clip(depth, 0, 2e4) / 1500))[..., None]
save('nen', base[..., :3] * (1 - haze) + fog * haze * base[..., 3:] + sky * (1 - base[..., 3:]), 94)
env = exr('moi')[..., :3]
save('moi', np.roll(env, -env.shape[1] // 4, 1)[::-1], 90, peak=PEAK_ENV)  # xoay và lật cho khớp quy ước ảnh tròn của three
lat = np.radians(90 - (np.arange(len(env)) + 0.5) * 180 / len(env))
for part, keep_ in (('trên', lat > 0), ('dưới', lat < 0)):
    w = (np.cos(lat) * np.abs(np.sin(lat)))[keep_]
    print('độ sáng nửa', part, np.round((env[keep_].mean(1) * w[:, None]).sum(0) / w.sum(), 3))

# --- Cây: mỗi lớp cắt sát, xếp chung một ảnh ---
crops, shelf, x, y, high = {}, 2048, 0, 0, 0
for name in sorted([*TREES, *GROUND], key=lambda n: -exr(n).shape[0]):
    a = exr(name)
    if x + a.shape[1] > shelf:
        x, y, high = 0, y + high + 8, 0
    crops[name] = (x, y, a)
    x, high = x + a.shape[1] + 8, max(high, a.shape[0])
size = (y + high, shelf)
rgb, alpha = np.zeros((*size, 3), np.float32), np.zeros(size, np.float32)
for x, y, a in crops.values():
    rgb[y:y + a.shape[0], x:x + a.shape[1]], alpha[y:y + a.shape[0], x:x + a.shape[1]] = a[..., :3], a[..., 3]


def box(v, r):
    """Làm mờ ô vuông bán kính r bằng tổng dồn."""
    for axis in (0, 1):
        pad = [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)]
        c = np.cumsum(np.pad(v.astype(np.float64), pad), axis)
        n = v.shape[axis]
        v = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis) - np.take(c, np.arange(n), axis)
    return (np.maximum(v, 0) / (2 * r + 1) ** 2).astype(np.float32)


def spread(rgb, alpha):
    """Loang màu lá ra chỗ trong suốt để mép lá không bị viền đen."""
    out, seen = rgb.copy(), alpha.copy()
    for r in (2, 6, 20, 80):
        blur = lambda v: box(v, r)
        s = blur(alpha)
        fill = np.stack([blur(rgb[..., k]) for k in range(3)], -1)
        out += fill * (1 - np.clip(seen, 0, 1))[..., None] / np.maximum(s, 1e-4)[..., None] * (s > 1e-3)[..., None]
        seen = np.maximum(seen, (s > 1e-3).astype(np.float32))
    return out


save('cay', spread(rgb, alpha), 91, alpha)
v = exr('vat')[..., :3]
save('vat', v, 90)

# --- Hình khối, ghi thành glb ---
meshes = {}
direction = lambda lon, lat: np.stack([np.sin(lon) * np.cos(lat), np.sin(lat), -np.cos(lon) * np.cos(lat)], -1)


def grid(lon, lat, place, uv):
    """Lưới theo góc nhìn từ EYE. place(hướng) trả về khoảng cách."""
    a, e = np.meshgrid(np.radians(lon), np.radians(lat))
    d = direction(a, e)
    p = EYE + d * place(d)[..., None]
    n, m = p.shape[:2]
    i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel()
    return p.reshape(-1, 3), uv(np.degrees(a), np.degrees(e)).reshape(-1, 2), np.stack([i, i + m, i + 1, i + 1, i + m, i + m + 1], -1).ravel()


lon = np.linspace(*LON, 201)
lat = np.concatenate([np.linspace(34, 14, 5)[:-1], np.linspace(14, -16, 61)[:-1], np.linspace(-16, -76, 41)])


def relief(d):
    """Khoảng cách tới cảnh ở từng hướng, lấy trung vị quanh đó để vật mảnh không kéo lệch nhà phía sau."""
    out = np.empty(d.shape[:2])
    cell = W / 200 * 0.7
    for i, e in enumerate(lat):
        for j, a in enumerate(lon):
            u, v = (a - LON[0]) / (LON[1] - LON[0]) * W, (LAT[1] - e) / (LAT[1] - LAT[0]) * H
            box = depth[max(0, int(v - cell)):int(v + cell) + 1, max(0, int(u - cell)):int(u + cell) + 1]
            out[i, j] = np.percentile(box, 40)
    # Trời không có khoảng cách: cho nằm liền với vật ngay bên dưới, kẻo mép mái bị răng cưa khi máy quay dời.
    open_sky = out > 1500
    for i in range(len(lat) - 2, -1, -1):
        out[i] = np.where(open_sky[i], out[i + 1], out[i])
    for _ in range(12):
        soft = np.pad(out, ((0, 0), (1, 1)), 'edge')
        out = np.where(open_sky, (soft[:, :-2] + soft[:, 1:-1] + soft[:, 2:]) / 3, out)
    out = np.minimum(out, FAR)
    floor = np.where(d[..., 1] < -1e-3, EYE[1] / np.maximum(-d[..., 1], 1e-3), np.inf)
    flat = (EYE[1] + d[..., 1] * out < 0.35) | (out > floor)
    return np.where(flat, np.minimum(floor, FAR), out)


meshes['nen'] = grid(lon, lat, relief, lambda a, e: np.stack([(a - LON[0]) / (LON[1] - LON[0]), (LAT[1] - e) / (LAT[1] - LAT[0])], -1))
for name, (tx, tz) in TREES.items():
    (a0, a1), (e0, e1) = json.loads((RAW / f'{name}.json').read_text())
    x, y, img = crops[name]
    h, w = img.shape[:2]
    to = np.array([tx, 0, tz]) - EYE * [1, 0, 1]
    far = np.linalg.norm(to)
    low = max(e0, np.degrees(np.arctan2(0.17 - EYE[1], far - 0.3))) if name.startswith('cay') else e0  # bỏ phần gốc nằm dưới mặt cỏ

    def stand(d):
        """Tấm đứng qua gốc cây, phần chạm đất uốn theo mặt đất."""
        r = far / np.maximum(d @ (to / far), 0.2)
        return np.minimum(r, np.where(d[..., 1] < -1e-3, (EYE[1] - 0.02) / np.maximum(-d[..., 1], 1e-3), np.inf))

    meshes[name] = grid(np.linspace(a0, a1, 9), np.linspace(e1, low, 9), stand,
                        lambda a, e: np.stack([(x + (a - a0) / (a1 - a0) * w) / size[1], (y + (e1 - e) / (e1 - e0) * h) / size[0]], -1))
for name in GROUND:
    (a0, a1), (e0, e1) = json.loads((RAW / f'{name}.json').read_text())
    x, y, img = crops[name]
    h, w = img.shape[:2]
    meshes[name] = grid(np.linspace(a0, a1, 22), np.linspace(e1, e0, 30), lambda d: EYE[1] / np.maximum(-d[..., 1], 1e-3),
                        lambda a, e: np.stack([(x + 0.5 + (a - a0) / (a1 - a0) * (w - 1)) / size[1], (y + 0.5 + (e1 - e) / (e1 - e0) * (h - 1)) / size[0]], -1))
props = np.load(RAW / 'vat.npz')
both, index = np.unique(np.round(np.hstack([props['p'], props['uv'] * [1, -1] + [0, 1]]), 4), axis=0, return_inverse=True)
meshes['vat'] = (both[:, :3], both[:, 3:], index.ravel())

blob, views, accessors, nodes = b'', [], [], []


def put(data, kind, component, target, **extra):
    global blob
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes, 'target': target})
    blob += data.tobytes() + b'\0' * (-data.nbytes % 4)
    accessors.append({'bufferView': len(views) - 1, 'componentType': component, 'count': len(data), 'type': kind, **extra})
    return len(accessors) - 1


entries = []
for name, (p, uv, i) in meshes.items():
    p = p.astype('<f4')
    at = {'POSITION': put(p, 'VEC3', 5126, 34962, min=p.min(0).tolist(), max=p.max(0).tolist()), 'TEXCOORD_0': put(np.round(np.clip(uv, 0, 1) * 65535).astype('<u2'), 'VEC2', 5123, 34962, normalized=True)}
    entries.append({'name': name, 'primitives': [{'attributes': at, 'indices': put(i.astype('<u2') if len(p) < 65536 else i.astype('<u4'), 'SCALAR', 5123 if len(p) < 65536 else 5125, 34963)}]})
    nodes.append({'name': name, 'mesh': len(entries) - 1})
    print(name, len(p), 'đỉnh', len(i) // 3, 'tam giác')
head = json.dumps({'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': entries, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}).encode()
head += b' ' * (-len(head) % 4)
(OUT / 'canh.glb').write_bytes(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(blob), len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
print('canh.glb', (OUT / 'canh.glb').stat().st_size // 1024, 'KB')
