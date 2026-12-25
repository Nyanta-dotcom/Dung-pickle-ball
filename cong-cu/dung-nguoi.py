"""Dựng nhân vật và đôi tay từ dữ liệu CC0 của MakeHuman. Chỉ cần chạy lại khi muốn đổi nhân vật.

python3 cong-cu/dung-nguoi.py <thư mục data của repo makehuman> <thư mục data của gói makehuman-data> <thư mục ra>
Cần numpy và pillow.
"""
import json, re, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO, DATA, OUT = map(Path, sys.argv[1:4])
OUT.mkdir(parents=True, exist_ok=True)
norm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# --- Khung xương rút gọn: tên -> (cha, khớp gốc của MakeHuman) ---
BONES = {
    'hips': (None, 'root'), 'spine': ('hips', 'spine04'), 'chest': ('spine', 'spine02'), 'neck': ('chest', 'neck01'), 'head': ('neck', 'head'),
}
for S in 'LR':
    BONES |= {
        f'clavicle{S}': ('chest', f'clavicle.{S}'), f'upperarm{S}': (f'clavicle{S}', f'upperarm01.{S}'),
        f'lowerarm{S}': (f'upperarm{S}', f'lowerarm01.{S}'), f'hand{S}': (f'lowerarm{S}', f'wrist.{S}'),
        f'thigh{S}': ('hips', f'upperleg01.{S}'), f'calf{S}': (f'thigh{S}', f'lowerleg01.{S}'),
        f'foot{S}': (f'calf{S}', f'foot.{S}'),
    }
NAMES = list(BONES)
FAT = 8 + len(NAMES)  # cột đầu của độ lệch dáng đầy đặn, đứng sau vị trí, pháp tuyến, uv và trọng số xương
SKEL = json.loads((REPO / 'rigs/default.mhskel').read_text())
SOURCE = {src: NAMES.index(n) for n, (_, src) in BONES.items()}
FINGER = re.compile(r'(finger\d-\d)\.([LR])$')


def ours(bone):
    while bone not in SOURCE:
        bone = SKEL['bones'][bone]['parent']
    return SOURCE[bone]


base = np.load(DATA / '3dobjs/base.npz')
RAW = base['coord'].astype(float)
N = len(RAW)
weights = np.zeros((N, len(NAMES)))
finger_w = {}
for bone, pairs in json.loads((REPO / 'rigs/default_weights.mhw').read_text())['weights'].items():
    ids, w = np.array([p[0] for p in pairs], int), np.array([p[1] for p in pairs])
    weights[ids, ours(bone)] += w
    if FINGER.match(bone):
        finger_w[bone] = (ids, w)
weights[weights.sum(1) == 0, 0] = 1
weights /= weights.sum(1, keepdims=True)


def target(name):
    d = np.zeros((N, 3))
    for line in (REPO / 'targets' / f'{name}.target').read_text().splitlines():
        if line and line[0] != '#':
            i, *xyz = line.split()
            d[int(i)] = [float(v) for v in xyz]
    return d


def ranges(text):
    out, t, i = [], text.split(), 0
    while i < len(t):
        if i + 2 < len(t) and t[i + 1] == '-':
            out += range(int(t[i]), int(t[i + 2]) + 1); i += 3
        else:
            out.append(int(t[i])); i += 1
    return out


def fit(folder, body):
    """Đọc một món mặc lên người (.mhclo): trả về đỉnh đã khớp cơ thể, trọng số, mặt, uv, đỉnh da cần giấu."""
    path = next((DATA / folder).glob('*.mhclo'))
    scale, rows, hide, mode = np.ones(3), [], [], ''
    for line in path.read_text().splitlines():
        t = line.split()
        if not t or t[0] == '#':
            continue
        if t[0] in ('x_scale', 'y_scale', 'z_scale'):
            k = 'xyz'.index(t[0][0])
            scale[k] = abs(body[int(t[1]), k] - body[int(t[2]), k]) / float(t[3])
        elif t[0] in ('verts', 'delete_verts'):
            mode = t[0]
        elif t[0][0].isalpha():
            continue
        elif mode == 'verts':
            rows.append([float(v) for v in t] if len(t) > 1 else [float(t[0])] * 3 + [1, 0, 0, 0, 0, 0])
        elif mode == 'delete_verts':
            hide += ranges(line)
    rows = np.array(rows)
    ids, w = rows[:, :3].astype(int), rows[:, 3:6]
    z = np.load(next((DATA / folder).glob('*.npz')))
    return dict(pos=(body[ids] * w[..., None]).sum(1) + rows[:, 6:9] * scale, skin=(weights[ids] * w[..., None]).sum(1),
                faces=z['fvert'].astype(int), uvs=z['fuvs'].astype(int), uv=z['texco'], hide=hide)


def rot(axis, angle):
    x, y, z = norm(axis)
    c, s = np.cos(angle), np.sin(angle)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def hand_axes(joint, S):
    """Trục bàn tay: F dọc ngón, R về phía ngón cái, P hướng ra khỏi lòng bàn tay."""
    wrist = joint(f'wrist.{S}')
    bases = [joint(f'finger{i}-1.{S}') for i in range(2, 6)]
    F = norm(bases[1] - wrist)
    R = bases[0] - bases[3]
    R = norm(R - F * (R @ F))
    P = np.cross(F, R)
    return wrist, bases, F, R, P if P[1] < 0 else -P  # lòng bàn tay úp xuống ở tư thế gốc


def bend(body, joint, S, finger, turns):
    """Xoay lần lượt từng đốt của một ngón (turns: ma trận theo trục gốc của ngón) rồi nướng vào lưới."""
    moved, total = np.zeros_like(body), np.zeros(N)
    M, T = np.eye(3), np.zeros(3)
    for k, r in enumerate(turns, 1):
        j = joint(f'{finger}-{k}.{S}')
        M, T = M @ r, M @ (j - r @ j) + T
        ids, w = finger_w[f'{finger}-{k}.{S}']
        moved[ids] += (body[ids] @ M.T + T) * w[:, None]
        total[ids] += w
    body[:] = body * (1 - total[:, None]) + moved


def chain(joint, S, finger):
    """Ba khớp và đầu ngón."""
    tail = SKEL['bones'][f'{finger}-3.{S}']['tail']
    return [joint(f'{finger}-{k}.{S}') for k in (1, 2, 3)] + [joint.point(tail)]


def solve(points, choices, cost):
    """Chọn góc gập từng đốt sao cho cost nhỏ nhất, dò lưới rồi thu hẹp. choices: (trục, thấp, cao) theo độ."""
    def place(angles):
        M, out, turns = np.eye(3), [points[0]], [np.eye(3)] * 3
        for (k, axis, _, _), a in zip(choices, angles):
            turns[k] = turns[k] @ rot(axis, np.radians(a))
        for k in range(3):
            M = M @ turns[k]
            out.append(out[-1] + M @ (points[k + 1] - points[k]))
        return out, turns
    best = np.array([(lo + hi) / 2 for _, _, lo, hi in choices], float)
    span = np.array([(hi - lo) / 2 for _, _, lo, hi in choices], float)
    value = cost(place(best)[0], best)
    rng = np.random.default_rng(1)
    for _ in range(3000):
        trial = np.clip(best + rng.normal(size=len(best)) * span, [c[2] for c in choices], [c[3] for c in choices])
        v = cost(place(trial)[0], trial)
        if v < value:
            value, best = v, trial
        else:
            span = np.maximum(span * .9985, .4)
    return place(best)[1], value


HANDLE_R, SKIN = 0.0165, 0.0065  # bán kính cán vợt, nửa bề dày ngón tay


def grip_hand(body, joint):
    """Cầm vợt pickleball kiểu bắt tay: bốn ngón quấn trọn quanh cán, ngón cái vắt ngang mặt trước, ngay trên ngón trỏ."""
    S = 'R'
    wrist, bases, F, R, P = hand_axes(joint, S)
    depth = 0.012 + HANDLE_R * .8  # từ mặt phẳng các khớp tới trục cán
    neck = bases[0] * .66 + joint('finger1-2.R') * .34 + F * .010 + P * (depth - .002)
    heel = wrist + (bases[3] - wrist) * .66 + P * depth
    Y = norm(neck - heel)
    Z = -norm(P - Y * (P @ Y))
    X = np.cross(Y, Z)
    around = lambda q: np.linalg.norm((q - neck) - Y * ((q - neck) @ Y))
    curl = np.cross(F, P)
    mids = lambda pts: [(a + b) / 2 for a, b in zip(pts, pts[1:])]
    for i in (2, 3, 4, 5):
        pts = chain(joint, S, f'finger{i}')

        def cost(q, a):
            touch = [around(m) - HANDLE_R - SKIN for m in mids(q)]
            return sum(t * t * (8 if t < 0 else 1) for t in touch) * 1e4 + ((a[1:3] - [70, 45]) ** 2).sum() * 2e-5
        turns, v = solve(pts, [(0, curl, 10, 95), (1, curl, 15, 115), (2, curl, 5, 85), (0, P, -12, 12)], cost)
        bend(body, joint, S, f'finger{i}', turns)
    # Ngón cái: vắt ngang mặt trước của cán.
    pts = chain(joint, S, 'finger1')
    goal = neck + Y * .002 + P * (SKIN + HANDLE_R) + np.cross(Y, P) * 0
    axis1, axis2 = norm(np.cross(norm(pts[3] - pts[0]), P)), P

    def cost(q, a):
        clear = min(0, (mids(q)[2] - neck) @ P - SKIN - .005)
        return ((q[3] - goal) ** 2).sum() * 1e4 + clear * clear * 3e4 + (a ** 2).sum() * 2e-5
    turns, v = solve(pts, [(0, axis1, -40, 60), (0, axis2, -50, 50), (0, F, -40, 40), (1, axis1, -10, 45), (1, axis2, -25, 25), (2, axis1, -10, 50), (2, axis2, -15, 15)], cost)
    bend(body, joint, S, 'finger1', turns)
    return neck, np.stack([X, Y, Z], 1)


def relax_hand(body, joint, S):
    wrist, bases, F, R, P = hand_axes(joint, S)
    curl = np.cross(F, P)
    for i, angles in zip(range(2, 6), LOOSE_CURLS):
        bend(body, joint, S, f'finger{i}', [rot(curl, a) for a in np.radians(angles)])
    return wrist + (np.mean(bases, 0) - wrist) * .8, F, P


def cut(part, axis, value, keep_below):
    """Cắt lưới tam giác bằng mặt phẳng, giữ một phía, đường cắt thẳng."""
    P, tri = part['v'], part['tri']
    d = (P[:, axis] - value) * (1 if keep_below else -1)
    out, verts, cache = [], [P], {}
    n = len(P)

    def mid(a, b):
        nonlocal n
        key = (min(a, b), max(a, b))
        if key not in cache:
            t = d[a] / (d[a] - d[b])
            verts.append((P[a] + (P[b] - P[a]) * t)[None])
            cache[key] = n
            n += 1
        return cache[key]

    for t in tri:
        inside = [d[i] <= 0 for i in t]
        if all(inside):
            out.append(t)
        elif any(inside):
            poly = []
            for k in range(3):
                a, b = t[k], t[(k + 1) % 3]
                if inside[k]:
                    poly.append(a)
                if inside[k] != inside[(k + 1) % 3]:
                    poly.append(mid(a, b))
            out += [[poly[0], poly[i], poly[i + 1]] for i in range(1, len(poly) - 1)]
    return dict(v=np.concatenate(verts), tri=np.array(out))


def part(pos, skin, faces, uvs, uv, normals=None):
    """Đỉnh gộp: [vị trí 3, pháp tuyến 3, uv 2, trọng số xương]."""
    tri = lambda q: np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    fv, ft = tri(faces), tri(uvs)
    ok = (fv[:, 0] != fv[:, 1]) & (fv[:, 1] != fv[:, 2]) & (fv[:, 0] != fv[:, 2])
    fv, ft = fv[ok], ft[ok]
    if normals is None:
        normals = normals_of(pos, fv)
    pair, inv = np.unique(np.stack([fv.ravel(), ft.ravel()], 1), axis=0, return_inverse=True)
    a, b = pair.T
    t = uv[b].astype(float)
    return dict(v=np.concatenate([pos[a], normals[a], np.stack([t[:, 0], 1 - t[:, 1]], 1), skin[a]], 1), tri=inv.reshape(-1, 3))


def normals_of(pos, tri):
    n = np.zeros_like(pos)
    face = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    for k in range(3):
        np.add.at(n, tri[:, k], face)
    return norm(n)


def quaternion(M):
    K = np.array([[M[0, 0] - M[1, 1] - M[2, 2], 0, 0, 0], [M[0, 1] + M[1, 0], M[1, 1] - M[0, 0] - M[2, 2], 0, 0],
                  [M[0, 2] + M[2, 0], M[1, 2] + M[2, 1], M[2, 2] - M[0, 0] - M[1, 1], 0],
                  [M[2, 1] - M[1, 2], M[0, 2] - M[2, 0], M[1, 0] - M[0, 1], M.trace()]]) / 3
    x, y, z, w = np.linalg.eigh(K)[1][:, 3]
    return float(w), float(x), float(y), float(z)


def write_glb(path, parts, joints, grips):
    blob, views, acc = bytearray(), [], []

    def add(a, kind, target_, normalized=False, bounds=False):
        while len(blob) % 4:
            blob.append(0)
        ctype = {'f4': 5126, 'i1': 5120, 'i2': 5122, 'u1': 5121, 'u2': 5123}[a.dtype.str[1:]]
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, **({'target': target_} if target_ else {})))
        blob.extend(a.tobytes())
        e = dict(bufferView=len(views) - 1, componentType=ctype, count=len(a) if kind != 'SCALAR' else a.size, type=kind)
        if normalized:
            e['normalized'] = True
        if bounds:
            e |= dict(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(e)
        return len(acc) - 1

    used = [i for i, n in enumerate(NAMES) if n in joints]
    index = {NAMES[i]: k for k, i in enumerate(used)}
    nodes = []
    for n in index:
        p = BONES[n][0]
        while p and p not in index:
            p = BONES[p][0]
        origin = joints[p] if p else np.zeros(3)
        nodes.append(dict(name=n, translation=(joints[n] - origin).round(5).tolist(), parent=p))
    for i, nd in enumerate(nodes):
        kids = [j for j, m in enumerate(nodes) if m['parent'] == nd['name']]
        if kids:
            nd['children'] = kids
    roots = [i for i, nd in enumerate(nodes) if nd['parent'] is None]
    for nd in nodes:
        del nd['parent']
    for label, hand, pos, M in grips:  # cột của M là ba trục x, y, z
        w, x, y, z = quaternion(M)
        nodes[index[hand]]['children'] = [len(nodes)]
        nodes.append(dict(name=label, translation=(pos - joints[hand]).tolist(), rotation=[x, y, z, w]))
    ibm = np.stack([np.eye(4, dtype='f4')] * len(used))
    for k, n in enumerate(index):
        ibm[k, 3, :3] = -joints[n]
    meshes = []
    for name, p in parts.items():
        v = p['v']
        keep, inv = np.unique(p['tri'].ravel(), return_inverse=True)
        v, tri = v[keep], inv.astype('u2')
        W = v[:, 8:][:, used] + 1e-9
        top = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, top, 1)
        w = np.round(w / w.sum(1, keepdims=True) * 255)
        w[:, 0] += 255 - w.sum(1)
        n8 = np.zeros((len(v), 4), 'i1')
        n8[:, :3] = np.round(norm(v[:, 3:6]) * 127)
        attr = dict(POSITION=add(v[:, :3].astype('f4'), 'VEC3', 34962, bounds=True))
        attr['NORMAL'] = add(n8, 'VEC3', 34962, True)
        views[-1]['byteStride'] = 4
        attr['TEXCOORD_0'] = add(np.round(np.clip(v[:, 6:8], 0, 1) * 65535).astype('u2'), 'VEC2', 34962, True)
        extra = v[:, 8 + len(NAMES):]
        for key, morph in zip(('_FAT', '_CHIN'), np.split(extra, extra.shape[1] // 3, 1) if extra.size else ()):
            # Người đầy đặn, cằm nhọn: độ lệch vị trí và pháp tuyến, game nhân với một hệ số rồi cộng vào.
            if name in ('shoes', 'hair', 'short', 'messy', 'fluffy', 'nape', 'bangs', 'suit', 'jacket') or np.abs(morph).max() < 2e-3:
                continue
            _, one, same = np.unique(np.round(v[:, :3], 5), axis=0, return_index=True, return_inverse=True)
            faces = same.ravel()[inv].reshape(-1, 3)
            bulge = (normals_of((v[:, :3] + morph)[one], faces) - normals_of(v[one, :3], faces))[same.ravel()]
            for key, d in ((key, np.round(morph * 32767).astype('i2')), (key + 'N', np.clip(np.round(norm(norm(v[:, 3:6]) + bulge) * 127) - n8[:, :3], -127, 127).astype('i1'))):
                attr[key] = add(np.pad(d, ((0, 0), (0, 1))), 'VEC3', 34962, True)
                views[-1]['byteStride'] = 4 * d.itemsize
        attr['JOINTS_0'] = add(top.astype('u1'), 'VEC4', 34962)
        attr['WEIGHTS_0'] = add(w.astype('u1'), 'VEC4', 34962, True)
        meshes.append(dict(name=name, primitives=[dict(attributes=attr, indices=add(tri, 'SCALAR', 34963))]))
        nodes.append(dict(name=name, mesh=len(meshes) - 1, skin=0))
        roots.append(len(nodes) - 1)
    skin = dict(joints=list(range(len(used))), inverseBindMatrices=add(ibm, 'MAT4', None))
    while len(blob) % 4:
        blob.append(0)
    doc = dict(asset=dict(version='2.0'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'],
               scene=0, scenes=[dict(nodes=roots)], nodes=nodes, meshes=meshes, skins=[skin], accessors=acc, bufferViews=views,
               buffers=[dict(byteLength=len(blob))])
    j = json.dumps(doc, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j
                     + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
    print(path.name, path.stat().st_size // 1024, 'KB', sum(len(p['tri']) for p in parts.values()), 'tam giác')


def shape(targets):
    body = RAW.copy()
    for name, w in targets.items():
        body += target(name) * w
    body[:, 1] -= body[:13378, 1].min()
    return body * 0.1  # đơn vị gốc là đề-xi-mét


def morph(thin, fat):
    """Độ lệch từng đỉnh từ dáng gốc sang dáng khác. Bỏ phần khớp xương xê dịch, vì hai dáng dùng chung một bộ xương; bàn tay, bàn chân giữ nguyên để cầm vợt và đi giày."""
    a, b = joint_of(thin), joint_of(fat)
    moved = weights @ np.array([b(src) - a(src) for _, src in BONES.values()])
    ends = weights[:, [NAMES.index(f'{n}{S}') for n in ('hand', 'foot') for S in 'LR']].sum(1)
    # Đũng quần cũng giữ nguyên, không thì vải dồn thành túi giữa hai đùi.
    crotch = np.clip((a('upperleg01.L')[1] + .03 - thin[:, 1]) / .06, 0, 1) * np.clip(1.4 - np.abs(thin[:, 0]) / .05, 0, 1)
    return (fat - thin - moved) * ((1 - ends) * (1 - crotch))[:, None]


def joint_of(body):
    fixed = {k: body[v].mean(0) for k, v in SKEL['joints'].items()}
    joint = lambda bone: fixed[SKEL['bones'][bone]['head']]
    joint.point = fixed.get
    return joint


LOOSE_CURLS = [(10, 14, 8), (16, 20, 12), (20, 24, 14), (24, 26, 16)]


def hands(body):
    joint = joint_of(body)
    neck, frame = grip_hand(body, joint)
    palm, F, P = relax_hand(body, joint, 'L')
    # 'grip': cổ vợt trong tay phải, y dọc cán về phía mặt vợt, z ra mu bàn tay.
    # 'palm': giữa lòng bàn tay trái, y dọc ngón tay, z ra mu bàn tay.
    grips = [('grip', 'handR', neck, frame), ('palm', 'handL', palm, np.stack([np.cross(F, -P), F, -P], 1))]
    return {n: joint(src) for n, (_, src) in BONES.items()}, grips


def body_part(body, faces_ok):
    ok = (base['group'] == 0) & faces_ok
    tri_all = np.concatenate([base['fvert'][base['group'] == 0][:, [0, 1, 2]], base['fvert'][base['group'] == 0][:, [0, 2, 3]]]).astype(int)
    return part(body, weights, base['fvert'][ok].astype(int), base['fuvs'][ok].astype(int), base['texco'], normals_of(body, tri_all))


def wristband(body, joints, S):
    """Băng cổ tay: lấy đúng dải da ở cổ tay rồi phồng ra vài mi-li-mét."""
    a, b = joints[f'lowerarm{S}'], joints[f'hand{S}']
    t = (body - a) @ (b - a) / ((b - a) @ (b - a))
    near = np.linalg.norm(body - (a + np.clip(t, 0, 1)[:, None] * (b - a)), axis=1) < 0.07
    ok = ((t > 0.74) & (t < 0.95) & near)[base['fvert'].astype(int)].all(1)
    p = body_part(body, ok)
    v = p['v']
    u = (v[:, :3] - a) @ (b - a) / ((b - a) @ (b - a))
    lo, hi = u.min(), u.max()
    edge = np.clip(np.minimum(u - lo, hi - u) / (hi - lo) * 5, 0, 1)
    v[:, :3] += norm(v[:, 3:6]) * (0.001 + 0.006 * edge)[:, None]
    v[:, 6:8] = np.stack([(u - lo) / (hi - lo), np.full(len(v), .5)], 1)
    return p


def join(*parts):
    n, v, tri = 0, [], []
    for p in parts:
        v.append(p['v']); tri.append(p['tri'] + n); n += len(p['v'])
    return dict(v=np.concatenate(v), tri=np.concatenate(tri))


def direction(side, a, e):
    """Hướng từ tâm đầu. a: góc quanh đầu từ giữa trán ra sau gáy, e: góc ngẩng, side: 1 là bên trái người đó."""
    return np.array([side * np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])


def hair_kit(body, joints, seed, scalp, pad=.009):
    """Dựng lớp lót ôm hộp sọ, rồi trả về bộ đồ nghề để đặt từng lọn lên trên. scalp(a): góc ngẩng thấp nhất mà tóc phủ tới; None: không lót, để làm mảng tóc đắp thêm lên kiểu khác. pad: lớp lót dày bao nhiêu mét."""
    is_head = weights[:, NAMES.index('head')] > .5
    centre = joints['head'] + [0, .055, .0]
    skull = body[is_head] - centre
    far = np.linalg.norm(skull, axis=1)
    skull_dir = skull / far[:, None]
    rng = np.random.default_rng(seed)

    def radius(d):
        """Khoảng cách từ tâm tới da đầu theo hướng d; chặn trên để không tính cả tai và mũi."""
        near = np.argsort(-(skull_dir @ d))[:10]
        return min(np.median(far[near]), .128)

    pos, uv, tri, soft = [], [], [], []

    # Lớp lót.
    rows, cols = 10, 28
    for side in (-1, 1) if scalp else ():
        start = len(pos)
        for c in range(cols + 1):
            a = np.pi * c / cols
            for r in range(rows + 1):
                d = direction(side, a, np.pi / 2 + (scalp(a) - np.pi / 2) * r / rows)
                pos.append(centre + d * (radius(d) + .004 + pad * np.sin(np.pi * min(1, r / rows + .1))))
                uv.append((a / np.pi, .75))
                soft.append(d)
        for c in range(cols):
            for r in range(rows):
                q = start + c * (rows + 1) + r
                w = q + rows + 1
                tri += [(q, q + 1, w), (w, q + 1, w + 1)]

    noise = lambda size: rng.normal() * size
    out_flat = lambda d: d * [1, 0, 1]

    def lock(p0, p1, width, body_lift, flick, root=0.0, dark=0.0, drop=0.0, steps=10):
        """Một lọn: đi vòng theo hộp sọ từ hướng p0 tới p1. root > 0: mọc từ giữa chừng, thành lớp tóc ngắn bên trên. drop: đuôi rủ thẳng xuống gáy thêm bao nhiêu mét."""
        turn = np.arccos(np.clip(p0 @ p1, -1, 1))
        line = []
        for k in range(steps + 1):
            t = root + (1 - root) * k / steps
            d = norm((np.sin((1 - t) * turn) * p0 + np.sin(t * turn) * p1) / np.sin(turn))
            u = k / steps
            lift = .006 + body_lift * np.sin(np.pi * min(1, t * 1.05 + .08)) ** .7 + flick * np.clip((u - .68) / .32, 0, 1) ** 1.7
            tail = np.clip((u - .6) / .4, 0, 1)
            line.append(centre + d * (radius(d) + lift) + [0, flick * .5 * np.clip((u - .8) / .2, 0, 1) ** 2 - drop * tail ** 1.3, 0] - out_flat(d) * drop * .75 * np.sin(np.pi * .62 * tail))
        line = np.array(line)
        out = norm(line - centre)
        across = norm(np.cross(np.gradient(line, axis=0), out))
        lean = rng.normal() * .3  # nghiêng mỗi lọn một chút để bắt sáng khác nhau
        start, shade = len(pos), rng.random()
        for k in range(steps + 1):
            u = k / steps
            w = width * (np.interp(u, [0, .15, .55, .85, 1], [.55, .85, 1, .72, .06]))
            for j, bulge in ((-1, 0), (0, 1), (1, 0)):
                pos.append(line[k] + across[k] * w * j + out[k] * (bulge * w * .5 + lean * w * j))
                uv.append((shade + j * width * 5, dark + (1 - dark) * u))
                soft.append(out[k])
        for k in range(steps):
            for j in range(2):
                q = start + k * 3 + j
                tri.extend([(q, q + 3, q + 1), (q + 1, q + 3, q + 4)])

    def done():
        P, T, out = np.array(pos), np.array(tri), np.array(soft)
        face = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        flip = (face * out[T[:, 0]]).sum(1) < 0
        T[flip] = T[flip][:, [0, 2, 1]]
        skin = np.zeros((len(P), weights.shape[1]))
        skin[:, NAMES.index('head')] = 1
        # Pha pháp tuyến với hướng ra khỏi đầu: ánh sáng chạy êm trên cả mái tóc, không vụn theo từng lọn.
        n = norm(normals_of(P, T) + out * .35)
        return dict(v=np.concatenate([P, n, np.array(uv), skin], 1), tri=T)

    return lock, noise, done


def curtain_hair(body, joints):
    """Tóc rẽ ngôi giữa, dài và dày: các lọn rủ từ đường ngôi, đuôi hất ra ở mang tai và gáy."""
    scalp = lambda a: np.radians(np.interp(np.degrees(a), [0, 12, 26, 42, 60, 80, 100, 120, 145, 180], [46, 42, 32, 16, 8, 6, -4, -24, -36, -38]))
    tips = lambda a: np.radians(np.interp(np.degrees(a), [0, 14, 28, 44, 62, 80, 100, 120, 145, 180], [28, 16, 0, -17, -18, -16, -24, -38, -42, -43]))
    strand, noise, done = hair_kit(body, joints, 12, scalp)

    def lock(side, a, end, *shape):
        top = np.radians(np.interp(np.degrees(a), [0, 60, 120, 180], [50, 74, 104, 128]))  # chỗ mọc trên đường ngôi, 90 là đỉnh đầu
        strand(norm(np.array([side * .05 + noise(.05), np.sin(top), np.cos(top) + noise(.06)])), direction(side, a, end), *shape)

    for side in (-1, 1):
        # Lớp dài dưới cùng, rồi hai lớp ngắn dần phủ lên trên cho tóc có tầng.
        for count, shorter, lift, width, root, dark in ((30, 0, .012, .014, 0, .5), (24, 14, .019, .014, 0, .2), (17, 30, .026, .014, 0, 0)):
            for i in range(count):
                a = np.radians(9 + 170 * (i + .5 + noise(.3)) / count)
                deg = np.degrees(a)
                flick = np.interp(deg, [0, 30, 60, 85, 115, 150, 180], [.002, .008, .026, .038, .032, .016, .013])
                # Mái trước giữ dài, chỉ phần sau mới tỉa tầng.
                short = shorter * np.interp(deg, [0, 40, 80, 180], [.25, .45, .8, 1])
                lock(side, a, tips(a) + np.radians(short + noise(4)), width * (1 + noise(.25)), lift + noise(.002), flick * (1 + noise(.3)), root, dark,
                     np.interp(deg, [0, 100, 140, 180], [0, 0, .03, .042]) * (1 - shorter / 40) * (1 + noise(.25)))
        # Vài sợi lẻ rơi trước trán.
        for a, end in ((16, -4), (24, -16)):
            lock(side, np.radians(a + noise(2)), np.radians(end + noise(4)), .0028, .02, .004)

    return done()


def short_sides(body, joints, seed):
    """Nền của mọi kiểu tóc ngắn: hai bên và gáy cắt gọn, ba tầng lọn chải xuống ôm sát đầu. Trả về đồ nghề để dựng tiếp phần trên."""
    rad = np.radians
    scalp = lambda a: rad(np.interp(np.degrees(a), [0, 14, 28, 42, 58, 72, 84, 100, 120, 145, 180], [47, 46, 41, 30, 15, -2, -4, 6, -12, -28, -31]))
    lock, noise, done = hair_kit(body, joints, seed, scalp, .003)
    for side in (-1, 1):
        for high, low, lift, dark in ((40, 0, .001, .35), (56, 12, .003, .2), (72, 26, .006, .05)):
            for i in range(30):
                a = rad(34 + 146 * (i + .5 + noise(.3)) / 30)
                end = scalp(a) + rad(low + noise(4))
                lock(direction(side, a - rad(7), max(rad(high + noise(5)), end + rad(16))), direction(side, a, end), .0085 * (1 + noise(.25)), lift + noise(.001), .001, 0, dark, 0, 6)
    return lock, noise, done, rad


def swept_hair(body, joints):
    """Tóc ngắn rẽ lệch: phần trên dài hơn, chải từ ngôi bên phải vuốt sang trái và hơi dựng ở trước trán."""
    lock, noise, done, rad = short_sides(body, joints, 5)
    # Phần trên: mọc dọc đường ngôi bên phải, vòng qua đỉnh đầu rồi đổ sang trái. Càng gần trán càng phồng.
    for lift, reach, dark in ((.008, 34, .4), (.014, 43, .15), (.019, 53, 0)):
        for i in range(36):
            t = (i + .5 + noise(.3)) / 36
            front = np.clip(1 - t / .5, 0, 1)
            lock(direction(-1, rad(22 + 132 * t), rad(58 + noise(3))), direction(1, rad(26 + 122 * t + noise(5)), rad(reach + noise(5))),
                 .0095 * (1 + noise(.3)), lift * (1 + .8 * front) + noise(.002), .007 * (1 + noise(.5)), 0, dark)
    # Mái trước: chân ở mép trán, hất lên rồi ngả ra sau sang trái, ngọn tách thành từng lọn nhọn.
    for i in range(30):
        x = -32 + 66 * (i + .5 + noise(.3)) / 30
        lock(direction(np.sign(x), rad(abs(x)), rad(47 + noise(1.5))), direction(1, rad(56 + x * .7 + noise(8)), rad(50 + noise(8))),
             .0085 * (1 + noise(.3)), .034 + noise(.005), .014 * (1 + noise(.6)), 0, 0)
    return done()


def crop_hair(body, joints):
    """Tóc ngắn có mái: mọc từ xoáy sau đỉnh đầu, chải thẳng ra trước thành mái thưa che nửa trên của trán, ngọn tách nhọn."""
    lock, noise, done, rad = short_sides(body, joints, 9)
    # Từ dưới lên: mái dài nhất, rồi hai tầng ngắn dần, tầng trên cùng ngọn hơi dựng.
    for count, end, lift, flick, dark in ((38, 30, .010, .003, .3), (34, 47, .016, .006, .12), (30, 62, .019, .007, 0)):
        for i in range(count):
            x = -88 + 176 * (i + .5 + noise(.3)) / count
            lock(norm(np.array([noise(.10) + x / 700, 1, -.42 + noise(.10)])), direction(1 if x > 0 else -1, rad(abs(x + 4)), rad(end - abs(x) * .06 + noise(4))),
                 .0088 * (1 + noise(.3)), lift + noise(.002), flick * (1 + noise(.5)), 0, dark)
    # Phía sau xoáy: đổ xuống gáy.
    for i in range(26):
        x = 100 + 160 * (i + .5 + noise(.3)) / 26
        lock(norm(np.array([noise(.10), 1, -.30 + noise(.08)])), direction(1 if x < 180 else -1, rad(min(x, 360 - x)), rad(30 + noise(6))), .0095 * (1 + noise(.25)), .012 + noise(.002), .004, 0, .1)
    return done()


def messy_hair(body, joints):
    """Tóc dài vừa, bồng và rối: rẽ lệch bên trái, phần trên dày hẳn lên, ngọn chỉa ra nhiều hướng, vài lọn rơi xuống trán."""
    lock, noise, done, rad = short_sides(body, joints, 21)
    for lift, reach, dark in ((.012, 14, .4), (.021, 27, .15), (.028, 42, 0)):
        for i in range(34):
            t = (i + .5 + noise(.3)) / 34
            front = np.clip(1 - t / .5, 0, 1)
            lock(direction(1, rad(20 + 134 * t), rad(62 + noise(4))), direction(-1, rad(30 + 124 * t + noise(9)), rad(reach + noise(8))),
                 .0105 * (1 + noise(.3)), lift * (1 + .45 * front) + noise(.003), .005 * (1 + noise(.6)), 0, dark, 0, 8)
    # Bên ngôi ngắn hơn, đổ xuống che nửa trên của tai.
    for i in range(24):
        a = rad(26 + 130 * (i + .5 + noise(.3)) / 24)
        lock(direction(1, a - rad(5), rad(66 + noise(4))), direction(1, a, rad(17 + noise(7))), .0105 * (1 + noise(.3)), .015 + noise(.003), .005 * (1 + noise(.6)), 0, .1, 0, 7)
    # Mái: chân ở mép trán, vồng lên rồi đổ chéo xuống.
    for i in range(20):
        x = 26 - 62 * (i + .5 + noise(.3)) / 20
        lock(direction(np.sign(x), rad(abs(x)), rad(52 + noise(2))), direction(-1, rad(30 - x * .8 + noise(8)), rad(29 + noise(8))), .0085 * (1 + noise(.3)), .030 + noise(.005), .012 * (1 + noise(.6)), 0, 0, 0, 8)
    return done()


def fluffy_hair(body, joints):
    """Tóc bồng rẽ ngôi giữa, hai bên cắt gọn: phần trên rủ hai bên tới ngang thái dương, vài lọn mái chạm lông mày."""
    lock, noise, done, rad = short_sides(body, joints, 33)
    for side in (-1, 1):
        for count, low, lift, dark in ((26, 0, .013, .4), (22, 13, .021, .15), (18, 28, .028, 0)):
            for i in range(count):
                deg = 10 + 166 * (i + .5 + noise(.3)) / count
                top = rad(np.interp(deg, [0, 60, 120, 180], [54, 76, 104, 126]))
                end = np.interp(deg, [0, 20, 45, 80, 120, 180], [22, 15, 9, 16, 12, 2]) + low + noise(5)
                lock(norm(np.array([side * .05 + noise(.05), np.sin(top), np.cos(top) + noise(.06)])), direction(side, rad(deg), rad(end)),
                     .0115 * (1 + noise(.3)), lift + noise(.003), np.interp(deg, [0, 40, 90, 180], [.004, .012, .015, .009]) * (1 + noise(.6)), 0, dark, 0, 8)
        for a, end in ((8, 13), (15, 6), (24, 3)):
            lock(norm(np.array([side * .04, .82, .57])), direction(side, rad(a + noise(2)), rad(end + noise(3))), .0055, .021, .003)
    return done()


def nape_hair(body, joints):
    """Mảng đắp thêm: đuôi tóc dài sau gáy và lọn dài sau tai, cho kiểu mullet."""
    lock, noise, done = hair_kit(body, joints, 41, None)
    rad = np.radians
    for side in (-1, 1):
        for count, first, last, high, drop, lift in ((20, 112, 180, 8, .062, .010), (16, 116, 180, 26, .045, .016)):
            for i in range(count):
                deg = first + (last - first) * (i + .5 + noise(.3)) / count
                lock(direction(side, rad(deg - 4), rad(high + 22 + noise(5))), direction(side, rad(deg), rad(-33 + noise(5))), .0095 * (1 + noise(.3)), lift + noise(.002), .010 * (1 + noise(.6)), 0, .15,
                     drop * np.interp(deg, [110, 130, 180], [.3, .9, 1]) * (1 + noise(.2)), 8)
    return done()


def bangs_hair(body, joints):
    """Mảng đắp thêm: mái thẳng, dày, rủ xuống ngang lông mày."""
    lock, noise, done = hair_kit(body, joints, 47, None)
    rad = np.radians
    for count, low, lift, dark in ((30, 13, .012, .3), (24, 22, .017, .1)):
        for i in range(count):
            x = -56 + 112 * (i + .5 + noise(.3)) / count
            lock(norm(np.array([x / 130, .95, .25 + noise(.05)])), direction(1 if x > 0 else -1, rad(abs(x)), rad(low - abs(x) * .05 + noise(2.5))), .0078 * (1 + noise(.25)), lift + noise(.0015), .001, 0, dark, 0, 8)
    return done()


def paint_hair(name):
    """Ảnh sợi tóc đen chạy dọc từ chân tới ngọn."""
    rng = np.random.default_rng(4)
    x = rng.normal(size=512)
    fine = sum(np.interp(np.arange(512), np.arange(0, 513, k), np.append(v := rng.normal(size=512 // k), v[0])) * w for k, w in ((2, .5), (8, .6), (32, .5)))
    y = np.linspace(0, 1, 256)[:, None]
    shine = np.exp(-((y - .42) / .16) ** 2) * .9 + .2
    grey = np.clip(14 + (fine[None] * 9 + 8) * shine + x[None] * 2, 6, 80)
    save(Image.fromarray(np.stack([grey * 1.06, grey * .98, grey], 2).astype('u1')), name, 256, 85)


def necktie(cloth, joints):
    """Cà vạt: dải vải ôm sát mặt trước áo, phía trên là nút thắt."""
    v = cloth['v']
    chest = v[(np.abs(v[:, 0]) < .035) & (v[:, 2] > joints['chest'][2])]
    high, low = joints['neck'][1] - .035, joints['hips'][1] + .09
    shape = np.array([(0, .021, .012), (.02, .023, .017), (.085, .015, .014), (.09, .016, .007), (.3, .024, .006), (.6, .031, .006), (.93, .036, .006), (1, .003, .005)])  # (chỗ dọc thân, nửa bề ngang, độ dày)
    rows = [(high + (low - high) * t, np.interp(t, *shape[:, :2].T), np.interp(t, *shape[:, ::2].T)) for t in sorted({*shape[:, 0], *np.linspace(.2, .86, 9)})]
    pos, fat = [], []
    for y, half, thick in rows:
        near = chest[np.argsort(np.abs(chest[:, 1] - y))[:14]]
        z = near[:, 2].max() + .009
        pos += [(-half, y, z), (0, y, z + thick), (half, y, z)]
        fat += [(0, near[:, FAT + 1].mean(), (near[:, 2] + near[:, FAT + 2]).max() + .012 - z)] * 3  # bụng tròn ra thì cà vạt cũng nằm trên áo
    pos = np.array(pos)
    tri = [q for r in range(len(rows) - 1) for c in range(2) for a in [r * 3 + c] for q in ((a, a + 3, a + 1), (a + 1, a + 3, a + 4))]
    owner = [np.argmin(np.linalg.norm(chest[:, :3] - p, axis=1)) for p in pos]
    out = chest[owner].copy()
    out[:, :3], out[:, 3:6], out[:, 6:8], out[:, FAT:FAT + 3] = pos, normals_of(pos, np.array(tri)), 0, fat
    if out[:, 5].sum() < 0:
        out[:, 3:6] *= -1
        tri = [(a, c, b) for a, b, c in tri]
    return dict(v=out, tri=np.array(tri))


def person(name, targets, suit, shoes, hair, brow, hem, sleeve=None, student=False):
    """student: thêm cà vạt, tóc rẽ ngôi, cùng các bộ quần áo và kiểu tóc khác để game thay cho nhau."""
    body = shape(targets)
    joints, grips = hands(body)
    knee, hip = joints['calfL'][1], joints['thighL'][1]
    hem_y = knee + (hip - knee) * hem

    def dress(suit, sleeve):
        """Mặc một bộ: lưới quần áo và những đỉnh da bị che."""
        wear = fit(f'clothes/{suit}', body)
        hidden = np.zeros(N, bool)
        hidden[wear['hide']] = True
        hidden[(body[:, 1] < hem_y + 0.05) & (weights[:, [NAMES.index(f'{b}{S}') for b in ('thigh', 'calf', 'foot') for S in 'LR']].sum(1) > .9)] = False
        if sleeve:  # tay áo cắt ở phần này của cánh tay trên, nên phải hiện lại da phía dưới
            cuff = abs(joints['upperarmL'][0]) + (abs(joints['lowerarmL'][0]) - abs(joints['upperarmL'][0])) * sleeve
            hidden[np.abs(body[:, 0]) > cuff - .04] = False
        # Quần rộng dần về phía gấu, như quần thể thao.
        P = wear['pos']
        for S in 'LR':
            a, b = joints[f'thigh{S}'], joints[f'calf{S}']
            side = (P[:, 0] > 0) == (a[0] > 0)
            axis = a + (b - a) * np.clip((P[:, 1] - a[1]) / (b[1] - a[1]), 0, 1)[:, None]
            away = (P - axis) * [1, 0, 1]
            k = np.clip((hip - 0.03 - P[:, 1]) / (hip - hem_y), 0, 1) * side
            P += norm(away) * (k * 0.022)[:, None]
        cloth = cut(part(P, wear['skin'], wear['faces'], wear['uvs'], wear['uv']), 1, hem_y, False)
        if sleeve:
            cloth = cut(cut(cloth, 0, cuff, True), 0, -cuff, False)
        return cloth, hidden

    cloth, hidden = dress(suit, sleeve)
    foot = fit(f'clothes/{shoes}', body)
    eyes, brows = fit('eyes/low-poly', body), fit(f'eyebrows/{brow}', body)
    simple = lambda f: part(f['pos'], f['skin'], f['faces'], f['uvs'], f['uv'])
    extra, tee = {}, None
    if student:
        tee, under = dress('male_casualsuit06', None)
        (vest, under2), (jacket, under3) = dress('male_elegantsuit01', None), dress('male_casualsuit05', None)
        hidden &= under & under2 & under3  # da dùng chung cho mọi bộ
        extra = {'tie': necktie(cloth, joints), 'tee': tee, 'suit': vest, 'jacket': jacket, 'short': swept_hair(body, joints), 'crop': crop_hair(body, joints),
                 'messy': messy_hair(body, joints), 'fluffy': fluffy_hair(body, joints), 'nape': nape_hair(body, joints), 'bangs': bangs_hair(body, joints)}
    hidden[foot['hide']] = True
    seen, bare = ~hidden[base['fvert'].astype(int)].all(1), np.zeros(len(base['fvert']), bool)
    if student:
        # Cánh tay trần để riêng, mặc áo dài tay thì ẩn đi cho da khỏi lòi qua vải. Mối nối nằm dưới băng cổ tay.
        arm = np.zeros(N, bool)
        for S in 'LR':
            a, b = joints[f'lowerarm{S}'], joints[f'hand{S}']
            arm |= (weights[:, [NAMES.index(f'upperarm{S}'), NAMES.index(f'lowerarm{S}')]].sum(1) > .5) & ((body - a) @ (b - a) / ((b - a) @ (b - a)) < .85)
        bare = arm[base['fvert'].astype(int)].all(1)
        extra['arms'] = body_part(body, seen & bare)
    write_glb(OUT / f'{name}.glb', {
        'skin': body_part(body, seen & ~bare), 'cloth': cloth, 'shoes': simple(foot), 'hair': curtain_hair(body, joints) if student else simple(fit(f'hair/{hair}', body)),
        'eyes': simple(eyes), 'brows': simple(brows), 'band': join(wristband(body, joints, 'L'), wristband(body, joints, 'R')), **extra,
    }, joints, grips)
    return cloth, joints, tee


def arms(name, targets):
    body = shape(targets)
    joints, grips = hands(body)
    arm = weights[:, [NAMES.index(f'{b}{S}') for b in ('upperarm', 'lowerarm', 'hand') for S in 'LR']].sum(1) > 0.5
    keep = ['upperarmL', 'lowerarmL', 'handL', 'upperarmR', 'lowerarmR', 'handR']
    write_glb(OUT / f'{name}.glb', {
        'skin': body_part(body, arm[base['fvert'].astype(int)].all(1)), 'band': join(wristband(body, joints, 'L'), wristband(body, joints, 'R')),
    }, {k: joints[k] for k in keep}, grips)


# --- Ảnh bề mặt ---
def save(image, name, size, quality=82):
    image.resize((size, size), Image.LANCZOS).save(OUT / f'{name}.webp', quality=quality, method=6)


def rims(cloth):
    """Các điểm dọc mép hở của quần áo: cổ, tay, gấu."""
    _, same = np.unique(np.round(cloth['v'][:, :3], 5), axis=0, return_inverse=True)
    edge = np.concatenate([cloth['tri'][:, [0, 1]], cloth['tri'][:, [1, 2]], cloth['tri'][:, [2, 0]]])
    _, first, count = np.unique(np.sort(same.ravel()[edge], 1), axis=0, return_index=True, return_counts=True)
    a, b = np.moveaxis(cloth['v'][edge[first[count == 1]], :3], 1, 0)
    return np.concatenate([a + (b - a) * t for t in np.linspace(0, 1, 5)])


def paint_suit(name, suit, cloth, joints, main, accent, shorts, plain=False, trim=0):
    """Tô áo thi đấu: giữ nếp vải của ảnh gốc, thay màu, thêm vân sét theo vị trí trên người. trim: bề rộng viền màu ở cổ và tay áo, mét."""
    size = 1024
    fold = np.asarray(Image.open(DATA / f'clothes/{suit}/{suit}_diffuse.png').convert('L').resize((size, size), Image.LANCZOS), float) / 255
    v, where = cloth['v'], np.full((size, size, 3), np.nan)
    for t in cloth['tri']:
        uv, p = v[t, 6:8] * size, v[t, :3]
        lo, hi = np.floor(uv.min(0)).astype(int) - 1, np.ceil(uv.max(0)).astype(int) + 2
        lo, hi = np.maximum(lo, 0), np.minimum(hi, size)
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
        (ax, ay), (bx, by), (cx, cy) = uv
        D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(D) < 1e-9:
            continue
        l0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D
        l1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D
        l2 = 1 - l0 - l1
        ok = (np.minimum(np.minimum(l0, l1), l2) > -0.12)
        block = where[lo[1]:hi[1], lo[0]:hi[0]]
        new = l0[..., None] * p[0] + l1[..., None] * p[1] + l2[..., None] * p[2]
        block[ok] = new[ok]
    x, y, z = np.moveaxis(np.nan_to_num(where), 2, 0)
    waist = joints['hips'][1] + (0.085 if plain else 0.03)  # quần âu có thắt lưng, nên tô tối từ thắt lưng xuống
    is_short = np.arange(size)[:, None] > size * .4 if trim else y < waist  # áo phông buông ngoài quần nên tách theo chỗ trên ảnh, quần nằm nửa dưới
    is_short = np.broadcast_to(is_short, y.shape)
    # Nếp vải: bỏ phần sáng tối chung, chỉ giữ chi tiết.
    img = Image.fromarray((fold * 255).astype('u1'))
    if trim:
        img = img.filter(ImageFilter.MedianFilter(25))  # xóa hình in trên ngực và lưng áo gốc
    soft = np.asarray(img.filter(ImageFilter.GaussianBlur(60)), float) / 255
    detail = np.clip(np.asarray(img.filter(ImageFilter.GaussianBlur(1.5)), float) / 255 / np.maximum(soft, .08), .45, 1.3)
    detail = np.where(is_short, 1 + (detail - 1) * .45, detail)
    zig = lambda t, f, s: np.abs(((t * f + s) % 1) - .5) * 2
    angle = np.arctan2(x, z + .02)
    bolt = np.zeros_like(x)
    for k, (offset, lean) in enumerate([(-.55, 1.7), (.25, -1.4), (1.0, 1.5), (2.2, -1.6), (-1.9, 1.3)]):
        centre = offset + (y - waist - .25) * lean + (zig(y, 7 + k, k * .37) - .5) * .42 + (zig(y, 23 + k * 3, k * .21) - .5) * .16
        d = np.abs(angle - centre)
        bolt = np.maximum(bolt, np.clip(1.25 - d / (.045 + .05 * zig(y, 5, k * .3)), 0, 1) + .45 * np.exp(-(d / .22) ** 2))
    if plain:
        bolt[:] = 0
        for p in rims(cloth) if trim else ():
            if p[1] > waist + .15:
                bolt[((np.stack([x, y, z]) - p[:, None, None]) ** 2).sum(0) < trim ** 2] = 1
        detail = 1 + (detail - 1) * .55
    top = np.asarray(main, float)[None, None] * (1 if plain else .75 + .5 * np.clip((y - waist) / .55, 0, 1)[..., None])
    mix = np.clip(bolt, 0, 1)[..., None]
    shirt = top * (1 - mix) + np.asarray(accent, float) * mix
    side = np.exp(-((np.abs(angle) - np.pi / 2) / .13) ** 2)[..., None]
    side = side * (not plain)
    pants = np.asarray(shorts, float) * (1 - side) + np.asarray(accent, float) * side * .8
    colour = np.where(is_short[..., None], pants, shirt) * detail[..., None]
    save(Image.fromarray(np.clip(colour, 0, 255).astype('u1')), name, 512, 86)


def dye(name, suit, main, areas):
    """Nhuộm lại ảnh vải gốc, giữ đường may và nếp gấp. areas: (trái, trên, phải, dưới, màu, giữ hoa văn), tọa độ 0-1 trên ảnh."""
    size = 1024
    image = Image.open(DATA / f'clothes/{suit}/{suit}_diffuse.png').convert('L').resize((size, size), Image.LANCZOS)
    grey, cloth = np.asarray(image, float) + 1, np.asarray(image, float) > 24
    blur = lambda a: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype('u1')).filter(ImageFilter.BoxBlur(18)), float)
    detail = np.where(cloth, np.clip(grey * blur(cloth * 255.) / np.maximum(blur(grey * cloth), 1) / 255, .5, 1.35), 1)
    colour = np.broadcast_to(np.asarray(main, float), (size, size, 3)).copy()
    for x0, y0, x1, y1, c, keep in areas:
        box = np.s_[int(y0 * size):int(y1 * size), int(x0 * size):int(x1 * size)]
        colour[box] = c
        detail[box] = 1 + (detail[box] - 1) * keep
    save(Image.fromarray(np.clip(colour * (1 + (detail - 1) * .8)[..., None], 0, 255).astype('u1')), name, 512, 86)


male, female = 'macrodetails/universal-male-young', 'macrodetails/universal-female-young'
MEN = {
    'buata': dict(targets={'macrodetails/african-male-young': 1, f'{male}-maxmuscle-averageweight': 1}, hair='afro01', shoes='shoes05', brow='eyebrow006'),
    'samset': dict(targets={'macrodetails/caucasian-male-young': 1, f'{male}-maxmuscle-averageweight': .7, f'{male}-averagemuscle-averageweight': .3}, hair='short04', shoes='shoes06', brow='eyebrow009'),
}
KIT = {
    'conloc': ((96, 32, 150), (255, 130, 225), (30, 16, 52)),
    'buata': ((176, 52, 16), (255, 196, 70), (34, 20, 18)),
    'samset': ((20, 20, 30), (255, 226, 70), (14, 14, 20)),
}
for name, m in MEN.items():
    cloth, joints, tee = person(name, m['targets'], 'male_casualsuit06', m['shoes'], m['hair'], m['brow'], .22)
    paint_suit(f'{name}-ao', 'male_casualsuit06', cloth, joints, *KIT[name])
# Học sinh: sơ mi trắng ngắn tay, cà vạt đen, quần âu.
STUDENT = {'macrodetails/asian-male-young': 1, f'{male}-averagemuscle-averageweight': 1}
PLUMP = {'macrodetails/asian-male-young': 1, f'{male}-averagemuscle-averageweight': -1, f'{male}-averagemuscle-maxweight': 2, 'head/head-fat-incr': 1, 'cheek/l-cheek-volume-incr': .5, 'cheek/r-cheek-volume-incr': .5, 'neck/neck-double-incr': .5,
         'stomach/stomach-tone-decr': .6, 'stomach/stomach-pregnant-incr': .35, 'buttocks/buttocks-volume-incr': .4} | {f'measure/measure-{part}-circ-incr': w for part, w in dict(neck=.8, bust=.5, underbust=1, waist=1, hips=.9, thigh=1, calf=.7, upperarm=1).items()}
SHARP = STUDENT | {'chin/chin-triangle': 1, 'chin/chin-width-decr': .9, 'chin/chin-height-incr': .8, 'chin/chin-prominent-incr': .5, 'head/head-invertedtriangular': .5}
weights = np.hstack([weights, morph(shape(STUDENT), shape(PLUMP)), morph(shape(STUDENT), shape(SHARP))])
cloth, joints, tee = person('tanbinh', STUDENT,
                       'male_casualsuit01', 'shoes05', None, 'eyebrow001', -.95, sleeve=.8, student=True)
paint_suit('tanbinh-ao', 'male_casualsuit01', cloth, joints, (236, 237, 246), (0, 0, 0), (30, 33, 48), plain=True)
paint_suit('ao-phong', 'male_casualsuit06', tee, joints, (240, 239, 236), (196, 30, 62), (34, 42, 66), plain=True, trim=.02)
paint_suit('ao-phong-tron', 'male_casualsuit06', tee, joints, (242, 242, 244), (0, 0, 0), (27, 27, 31), plain=True, trim=1e-6)
# Áo khoác đen mở cúc: cổ, thân áo trong, quần. Cổ áo trong của Tee nhuộm đen thành cổ đứng của áo khoác.
necks, fronts, legs = ((0, .1, .165, .175), (0, .178, .21, .23), (.6, .55, .81, .63)), ((.57, 0, .7, .31), (.83, .24, .97, .56)), (0, .55, .6, 1)
for name, main, neck, front, leg in (('ao-khoac-be', (27, 27, 30), (24, 24, 27), (214, 178, 132), (34, 36, 44)), ('ao-khoac-than', (24, 25, 29), (52, 54, 62), (52, 54, 62), (30, 32, 40))):
    dye(name, 'male_casualsuit05', main, [(*box, neck, 0) for box in necks] + [(*box, front, 0) for box in fronts] + [(*legs, leg, .7)])
# Âu phục đen có sẵn sơ mi trắng: cà vạt sọc tô thành đen, thêm khăn trắng ở túi ngực trái.
vest = Image.open(DATA / 'clothes/male_elegantsuit01/male_elegantsuit01_diffuse.png').convert('RGB').resize((1024, 1024), Image.LANCZOS)
draw = ImageDraw.Draw(vest)
draw.polygon([(395, 92), (415, 83), (421, 90), (421, 102), (416, 114), (400, 154), (369, 191), (376, 136), (389, 106)], (22, 22, 26))
draw.polygon([(644, 229), (655, 222), (664, 226), (674, 219), (687, 228), (687, 236), (644, 237)], (238, 238, 240))
save(vest, 'vest', 512, 86)
paint_hair('toc-hoc-sinh')
weights = weights[:, :len(NAMES)]
cloth, joints, tee = person('conloc', {'macrodetails/caucasian-female-young': .5, 'macrodetails/asian-female-young': .5, f'{female}-averagemuscle-averageweight': 1},
                       'female_casualsuit02', 'shoes05', 'ponytail01', 'eyebrow010', .62)
paint_suit('conloc-ao', 'female_casualsuit02', cloth, joints, *KIT['conloc'])
arms('tay', MEN['samset']['targets'])

tex = DATA / 'skins/textures'
for out, src in {'da-nam': 'young_lightskinned_male_diffuse3', 'da-nam-sang': 'young_lightskinned_male_diffuse2', 'da-nam-toi': 'young_darkskinned_male_diffuse', 'da-nu': 'young_lightskinned_female_diffuse'}.items():
    save(Image.open(tex / f'{src}.png').convert('RGB'), out, 1024, 80)
for h in ('short04', 'afro01', 'ponytail01'):
    save(Image.open(next((DATA / f'hair/{h}').glob('*_diffuse.png'))).convert('RGBA'), f'toc-{h}', 512, 80)
for b in ('eyebrow001', 'eyebrow006', 'eyebrow009', 'eyebrow010'):
    save(Image.open(next((DATA / f'eyebrows/{b}').glob('*.png'))).convert('RGBA'), f'may-{b[-3:]}', 256, 75)
for s in ('shoes05', 'shoes06'):
    save(Image.open(DATA / f'clothes/{s}/{s}_diffuse.png').convert('RGB'), f'giay-{s[-2:]}', 512, 78)
save(Image.open(DATA / 'eyes/materials/brown_eye.png').convert('RGB'), 'mat', 256, 85)
