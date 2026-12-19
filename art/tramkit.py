# Modelling kit for the Sea Line's saloon car (Blender 5.3, headless).
# Everything is built as plain faces with a colour per face (or per corner): rgb = the surface's own colour (linear),
# a = the kind of surface (see K_ below). A second pair of numbers per corner says how the grain of the wood, or the
# pattern of a carpet, runs across the face (metres).
# Axes: X to the car's right, Y the way it faces, Z up from the rail top; the car's middle is at the origin.
import bpy, bmesh, bisect, random
from math import sin, cos, pi, sqrt, radians
from mathutils import Vector, Matrix

K_MATTE, K_WOOD, K_VELVET, K_LAMP, K_CARPET, K_GLOSS, K_CRYSTAL, K_BRASS = 0.0, 0.1, 0.2, 0.3, 0.4, 0.55, 0.7, 1.0
MIR = Matrix.Diagonal((-1, 1, 1, 1))


def C(rgb, kind=0.0, k=1.0): return (rgb[0] * k, rgb[1] * k, rgb[2] * k, kind)
def sm(a, b, x): t = min(max((x - a) / (b - a), 0.0), 1.0); return t * t * (3 - 2 * t)
def lerp(a, b, k): return a + (b - a) * k
def place(x=0.0, y=0.0, z=0.0, rz=0.0, rx=0.0, ry=0.0):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
def aim(p, d):
    """A frame at p whose Z looks along d."""
    return Matrix.Translation(p) @ Vector(d).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()


class Mesh:
    def __init__(s, name):
        s.name = name; s.v = []; s.f = []; s.c = []; s.uv = []; s.T = [Matrix.Identity(4)]; s.go = (0.0, 0.0); s.flip = [False]

    def push(s, M): s.T.append(s.T[-1] @ M); s.flip.append(s.T[-1].determinant() < 0); return s
    def pop(s): s.T.pop(); s.flip.pop()
    def part(s): s.go = (random.random() * 9.0, random.random() * 9.0)        # a new board: its own stretch of grain

    def face(s, pts, col, grain=None, uvs=None):
        n = len(pts)
        per = isinstance(col[0], (tuple, list))
        if uvs is None:
            if grain is not None:
                P = [Vector(p) for p in pts]; g = Vector(grain); nrm = (P[1] - P[0]).cross(P[2] - P[0])
                if nrm.length < 1e-12 and n > 3: nrm = (P[2] - P[0]).cross(P[3] - P[0])
                h = nrm.cross(g)
                if h.length < 1e-9: h = g.orthogonal()
                h.normalize(); uvs = [(p.dot(g) + s.go[0], p.dot(h) + s.go[1]) for p in P]
            else: uvs = [(0.0, 0.0)] * n
        M = s.T[-1]; P = [M @ Vector(p) for p in pts]
        keep = [i for i in range(n) if (P[i] - P[i - 1]).length > 1e-7]      # drop corners that sit on their neighbour
        if len(keep) < 3: return
        if s.flip[-1]: keep.reverse()
        i0 = len(s.v)
        for i in keep: s.v.append(tuple(P[i]))
        s.f.append(list(range(i0, i0 + len(keep)))); s.uv.append([uvs[i] for i in keep]); s.c.append([tuple(col[i]) for i in keep] if per else tuple(col))

    def build(s, sharp=42.0, merge=2e-5):
        me = bpy.data.meshes.new(s.name); me.from_pydata(s.v, [], s.f)
        att = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); flat = []
        for f, c in zip(s.f, s.c):
            if isinstance(c, list):
                for q in c: flat.extend(q)
            else: flat.extend(c * len(f))
        att.data.foreach_set('color', flat)
        uvl = me.uv_layers.new(name='grain'); fl = []
        for u in s.uv:
            for q in u: fl.extend(q)
        uvl.data.foreach_set('uv', fl)
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
        bm.to_mesh(me); bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=radians(sharp)); me.update()
        ob = bpy.data.objects.new(s.name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


# ---------- shapes ----------
def box(m, lo, hi, col, grain=None, skip=''):
    x0, y0, z0 = lo; x1, y1, z1 = hi
    p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    faces = {'b': [0, 3, 2, 1], 't': [4, 5, 6, 7], 'f': [0, 1, 5, 4], 'k': [2, 3, 7, 6], 'l': [3, 0, 4, 7], 'r': [1, 2, 6, 5]}
    for name, q in faces.items():
        if name in skip: continue
        m.face([p[i] for i in q], col(name) if callable(col) else col, grain)


def grid(m, fn, nu, nv, col, grain=None, cu=False, uvf=None):
    """A sheet through fn(u, v), u and v from 0 to 1. col: one colour, or col(u, v) for a colour at each point."""
    pts = [[fn(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)]
    cc = [[col(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)] if callable(col) else None
    uu = [[uvf(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)] if uvf else None
    for i in range(nu):
        for j in range(nv):
            q = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            m.face([pts[a][b] for a, b in q], [cc[a][b] for a, b in q] if cc else col, grain, [uu[a][b] for a, b in q] if uu else None)


def lathe(m, prof, n, col, grain=None, a0=0.0, a1=2 * pi):
    """Turn the profile [(r, z), ...] about the local Z axis. col: one colour or col(i) for each band of the profile."""
    full = abs(a1 - a0 - 2 * pi) < 1e-6
    for i in range(len(prof) - 1):
        (r0, z0), (r1, z1) = prof[i], prof[i + 1]; c = col(i) if callable(col) else col
        for j in range(n):
            a, b = a0 + (a1 - a0) * j / n, a0 + (a1 - a0) * (j + 1) / n
            m.face([(r0 * cos(a), r0 * sin(a), z0), (r0 * cos(b), r0 * sin(b), z0), (r1 * cos(b), r1 * sin(b), z1), (r1 * cos(a), r1 * sin(a), z1)], c, grain)


def tube(m, path, r, col, n=8, closed=False, caps=False, grain=None):
    """A round bar along the points of path. r: one radius or r(i)."""
    P = [Vector(p) for p in path]; N = len(P)
    if N < 2: return
    tan = []
    for i in range(N):
        a = P[(i - 1) % N] if (closed or i > 0) else P[i]; b = P[(i + 1) % N] if (closed or i < N - 1) else P[i]
        tan.append((b - a).normalized())
    u = tan[0].orthogonal().normalized(); rings = []
    for i in range(N):
        if i > 0:                                                               # carry the frame along without twist
            ax = tan[i - 1].cross(tan[i])
            if ax.length > 1e-8: u = Matrix.Rotation(tan[i - 1].angle(tan[i]), 3, ax.normalized()) @ u
        u = (u - tan[i] * u.dot(tan[i])).normalized(); w = tan[i].cross(u); rr = r(i) if callable(r) else r
        rings.append([P[i] + (u * cos(2 * pi * k / n) + w * sin(2 * pi * k / n)) * rr for k in range(n)])
    for i in range(N if closed else N - 1):
        a, b = rings[i], rings[(i + 1) % N]
        for k in range(n): m.face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], col, grain)
    if caps and not closed:
        m.face(list(reversed(rings[0])), col, grain); m.face(rings[-1], col, grain)


def ball(m, c, r, col, n=10, sq=1.0):
    cx, cy, cz = c
    for i in range(n // 2):
        for j in range(n):
            def p(a, b):
                th, ph = pi * a / (n // 2), 2 * pi * b / n
                return (cx + r * sin(th) * cos(ph), cy + r * sin(th) * sin(ph), cz + r * cos(th) * sq)
            m.face([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], col)


def octa(m, c, r, col, tall=1.5):
    x, y, z = c; e = [(x + r, y, z), (x, y + r, z), (x - r, y, z), (x, y - r, z)]; t = (x, y, z + r * tall); b = (x, y, z - r * tall)
    for k in range(4):
        m.face([e[k], e[(k + 1) % 4], t], col); m.face([e[(k + 1) % 4], e[k], b], col)


# ---------- the body's outline seen from above, and things laid on the wall that follows it ----------
class Plan:
    """Half of the outline (the right side), from the middle of the back round to the nose, with the way out at
    each point. t = metres along it."""
    def __init__(s, pts, nrm):
        s.p = [Vector(p) for p in pts]; s.n = [Vector(q).normalized() for q in nrm]; s.t = [0.0]
        for a, b in zip(s.p, s.p[1:]): s.t.append(s.t[-1] + (b - a).length)
        s.T = s.t[-1]

    def at(s, t):
        t = min(max(t, 0.0), s.T); i = min(bisect.bisect_right(s.t, t) - 1, len(s.p) - 2)
        k = (t - s.t[i]) / (s.t[i + 1] - s.t[i]); return s.p[i].lerp(s.p[i + 1], k), s.n[i].lerp(s.n[i + 1], k).normalized()

    def P(s, t, z, off=0.0):
        p, n = s.at(t); return (p.x + n.x * off, p.y + n.y * off, z)

    def breaks(s, t0, t1): return [t for t in s.t if t0 + 1e-5 < t < t1 - 1e-5]


class Wall:
    """Draws on the wall: points are (t, z), off = how far out from the outline (a number, or off(z))."""
    def __init__(s, plan): s.pl = plan

    def P(s, t, z, off): return s.pl.P(t, z, off(z) if callable(off) else off)

    def poly(s, m, pts, off, col, g=None, inn=False):
        area = sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(len(pts)))
        P3 = [s.P(t, z, off) for t, z in pts]
        uv = [(t + m.go[0], z + m.go[1]) for t, z in pts] if g == 't' else [(z + m.go[0], t + m.go[1]) for t, z in pts] if g == 'z' else None
        if (area < 0) != inn:
            P3.reverse()
            if uv: uv.reverse()
        m.face(P3, col, None, uv)

    def rect(s, m, t0, t1, z0, z1, off, col, g=None, inn=False, nz=1):
        ts = [t0] + s.pl.breaks(t0, t1) + [t1]
        for a, b in zip(ts, ts[1:]):
            for k in range(nz):
                za, zb = lerp(z0, z1, k / nz), lerp(z0, z1, (k + 1) / nz)
                s.poly(m, [(a, za), (b, za), (b, zb), (a, zb)], off, col, g, inn)

    def holes(s, m, t0, t1, z0, z1, holes, off, col, g=None, inn=False, nz=1, nc=5):
        """The band t0..t1, z0..z1 with openings (a0, a1, b0, b1, r) left out of it."""
        cur = t0
        for (a0, a1, b0, b1, r) in sorted(holes):
            if a1 <= t0 or a0 >= t1 or b1 <= z0 or b0 >= z1: continue
            if a0 > cur + 1e-6: s.rect(m, cur, a0, z0, z1, off, col, g, inn, nz)
            if b0 > z0 + 1e-6: s.rect(m, a0, a1, z0, b0, off, col, g, inn, nz)
            if b1 < z1 - 1e-6: s.rect(m, a0, a1, b1, z1, off, col, g, inn, nz)
            if r > 0:
                for (ca, cb, sa, sb) in ((a0, b0, 1, 1), (a1, b0, -1, 1), (a1, b1, -1, -1), (a0, b1, 1, -1)):
                    if not (z0 - 1e-6 <= cb <= z1 + 1e-6): continue
                    arc = [(ca + sa * r * (1 - cos(pi / 2 * k / nc)), cb + sb * r * (1 - sin(pi / 2 * k / nc))) for k in range(nc + 1)]
                    for k in range(nc): s.poly(m, [(ca, cb), arc[k], arc[k + 1]], off, col, g, inn)
            cur = a1
        if cur < t1 - 1e-6: s.rect(m, cur, t1, z0, z1, off, col, g, inn, nz)

    def loop(s, a0, a1, b0, b1, r=0.0, nc=5, sub=True):
        """The edge of an opening, anticlockwise from its bottom left."""
        out = []
        def edge(p, q):
            if sub and abs(p[1] - q[1]) < 1e-9:
                br = s.pl.breaks(min(p[0], q[0]), max(p[0], q[0]))
                if p[0] > q[0]: br.reverse()
                return [p] + [(t, p[1]) for t in br]
            return [p]
        def arc(cx, cy, d0):
            return [(cx + r * cos(radians(d0 + 90 * k / nc)), cy + r * sin(radians(d0 + 90 * k / nc))) for k in range(1, nc)] if r > 0 else []
        out += edge((a0 + r, b0), (a1 - r, b0)); out += [(a1 - r, b0)] if r > 0 else []; out += arc(a1 - r, b0 + r, -90)
        out += edge((a1, b0 + r), (a1, b1 - r)); out += [(a1, b1 - r)] if r > 0 else []; out += arc(a1 - r, b1 - r, 0)
        out += edge((a1 - r, b1), (a0 + r, b1)); out += [(a0 + r, b1)] if r > 0 else []; out += arc(a0 + r, b1 - r, 90)
        out += edge((a0, b1 - r), (a0, b0 + r)); out += [(a0, b0 + r)] if r > 0 else []; out += arc(a0 + r, b0 + r, 180)
        return out

    def trim(s, m, loop, prof, col, g=None, closed=True):
        """A moulding round an opening: prof = [(d, off), ...], d = distance out from the opening's edge."""
        n = len(loop); rows = []
        for i in range(n):
            p = Vector(loop[i]); a = Vector(loop[i - 1]) if (closed or i > 0) else None; b = Vector(loop[(i + 1) % n]) if (closed or i < n - 1) else None
            e0 = (p - a).normalized() if a is not None else None; e1 = (b - p).normalized() if b is not None else None
            n0 = Vector((e0.y, -e0.x)) if e0 is not None else None; n1 = Vector((e1.y, -e1.x)) if e1 is not None else None
            nn = ((n0 or n1) + (n1 or n0)).normalized(); nn = nn / max(0.5, nn.dot(n0 or n1))
            rows.append([s.P(p.x + nn.x * d, p.y + nn.y * d, off) for d, off in prof])
        cc = col if callable(col) else (lambda k: col)
        for i in range(n if closed else n - 1):
            a, b = rows[i], rows[(i + 1) % n]
            for k in range(len(prof) - 1): m.face([a[k], b[k], b[k + 1], a[k + 1]], cc(k), g)

    def fill(s, m, loop, off, col, g=None, inn=False):
        ct = sum(p[0] for p in loop) / len(loop); cz = sum(p[1] for p in loop) / len(loop)
        for i in range(len(loop)): s.poly(m, [(ct, cz), loop[i - 1], loop[i]], off, col, g, inn)

    def sweep(s, m, t0, t1, prof, col, g=None, closed=False, caps=True):
        """A bar of section prof = [(z, off), ...] running along the wall from t0 to t1."""
        ts = [t0] + s.pl.breaks(t0, t1) + [t1]; rows = [[s.P(t, z, off) for z, off in prof] for t in ts]; n = len(prof)
        cc = col if callable(col) else (lambda k: col)
        for a, b in zip(rows, rows[1:]):
            for k in range(n if closed else n - 1): m.face([a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]], cc(k), g)
        if caps and closed: m.face(list(reversed(rows[0])), cc(0), g); m.face(rows[-1], cc(0), g)

    def line(s, m, t0, t1, z0, z1, w, off, col, nz=1):
        """A fine painted line as a rectangle's outline."""
        s.rect(m, t0, t1, z0, z0 + w, off, col); s.rect(m, t0, t1, z1 - w, z1, off, col)
        s.rect(m, t0, t0 + w, z0 + w, z1 - w, off, col, nz=nz); s.rect(m, t1 - w, t1, z0 + w, z1 - w, off, col, nz=nz)


def clipz(loop, z, below=True):
    """The part of a (t, z) outline below (or above) the height z."""
    out = []; n = len(loop); ins = (lambda p: p[1] <= z) if below else (lambda p: p[1] >= z)
    for i in range(n):
        a, b = loop[i - 1], loop[i]
        if ins(a) != ins(b): k = (z - a[1]) / (b[1] - a[1]); out.append((a[0] + (b[0] - a[0]) * k, z))
        if ins(b): out.append(b)
    return out


def ribbon(m, pts, x0, x1, th, col):
    """A flat bar bent along pts = [(y, z), ...], from x0 to x1 across, th thick (a leaf of a spring)."""
    for (ya, za), (yb, zb) in zip(pts, pts[1:]):
        m.face([(x0, ya, za + th), (x1, ya, za + th), (x1, yb, zb + th), (x0, yb, zb + th)], col)
        m.face([(x0, ya, za), (x0, yb, zb), (x1, yb, zb), (x1, ya, za)], col)
        m.face([(x1, ya, za), (x1, yb, zb), (x1, yb, zb + th), (x1, ya, za + th)], col)
        m.face([(x0, ya, za), (x0, ya, za + th), (x0, yb, zb + th), (x0, yb, zb)], col)
    (ya, za), (yb, zb) = pts[0], pts[-1]
    m.face([(x0, ya, za), (x1, ya, za), (x1, ya, za + th), (x0, ya, za + th)], col); m.face([(x0, yb, zb), (x0, yb, zb + th), (x1, yb, zb + th), (x1, yb, zb)], col)
