# The Sea Line's saloon car: body, roof, bogies and the saloon inside, built from numbers.
#   Blender -b --factory-startup --python art/tram.py -- [--preview out.png] [--bake] [--size 2048] [--samples 256]
# Writes public/models/car.glb (+ car_lm.webp and car.json when baked).
import bpy, os, sys, json, time, random, importlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); ROOT = os.path.dirname(HERE)
import tramkit; importlib.reload(tramkit)
from tramkit import *
from math import sin, cos, pi, sqrt, radians, atan2
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d=None): return ARGS[ARGS.index(k) + 1] if k in ARGS else d

# ---------- sizes (m) ----------
HW, RC, YR, YS, NB = 1.40, 0.22, -5.80, 4.90, 0.90     # half width, back corners, back face, where the nose starts, nose depth
WI = 0.10                                             # wall
F, ZB, ZW, ZC = 1.02, 0.92, 1.86, 3.36                 # floor, body's lower edge, waist, cantrail
WS, WH, WR, ZT = 1.92, 3.06, 0.14, 2.86                # saloon windows: sill, head, corner; the bar under the coloured lights
ZCL0, ZCL1, CW = 3.62, 3.86, 0.70                      # the raised roof: foot, eave, half width
CEIL0, CEILH, XI = 3.26, 0.36, HW - WI                 # ceiling: spring, rise; inside half width
YP0, YP1 = -4.55, 3.95                                 # the saloon's end walls
BAY = (YP1 - YP0) / 4; BAYC = [YP0 + BAY * (i + 0.5) for i in range(4)]; PILLAR = [YP0 + BAY * k for k in (1, 2, 3)]
BOGIE, AXLE, WHEEL_R, GAUGE = 3.55, 0.90, 0.36, 0.72

# ---------- colours (linear) ----------
TEAL = C((0.007, 0.070, 0.066), K_GLOSS); TEAL_D = C((0.004, 0.036, 0.034), K_GLOSS); CREAM = C((0.76, 0.61, 0.38), K_GLOSS)
GOLD = C((0.86, 0.58, 0.20), K_BRASS); GOLD_D = C((0.55, 0.34, 0.10), K_BRASS); GOLD_X = C((0.52, 0.35, 0.13), K_BRASS); PEWTER = C((0.060, 0.068, 0.084), K_GLOSS); PEWTER_L = C((0.10, 0.11, 0.13), K_GLOSS)
IRON = C((0.020, 0.020, 0.024)); IRON_L = C((0.045, 0.045, 0.052)); STEEL = C((0.26, 0.27, 0.29), K_GLOSS); RUBBER = C((0.012, 0.012, 0.014))
MAHOG = C((0.082, 0.019, 0.010), K_WOOD); MAHOG_L = C((0.118, 0.029, 0.013), K_WOOD); MAHOG_D = C((0.050, 0.012, 0.007), K_WOOD)
VELV_G = (0.011, 0.047, 0.039); VELV_R = (0.080, 0.006, 0.014)
CARPET = C((0.105, 0.006, 0.014), K_CARPET); CARPET_D = C((0.052, 0.004, 0.008), K_CARPET); CARPET_G = C((0.30, 0.18, 0.055), K_CARPET)
CEIL = C((0.52, 0.37, 0.19)); AMBER = (1.0, 0.50, 0.10); SHADE = (1.0, 0.62, 0.24); GLASS = (0.5, 0.6, 0.6, 0.0)
STAIN = [C((1.0, 0.40, 0.06), K_LAMP, 0.30), C((0.92, 0.17, 0.04), K_LAMP, 0.27), C((1.0, 0.56, 0.13), K_LAMP, 0.34), C((0.05, 0.44, 0.37), K_LAMP, 0.36), C((1.0, 0.66, 0.22), K_LAMP, 0.38)]
STAIN_ROW = (1, 0, 2, 0, 1, 4, 3, 3, 4, 1, 0, 2, 0, 1)       # a row of leaded lights, the same from either end, a sea-green pair in the middle


def make_plan():
    pts = [(0.0, YR), (HW - RC, YR)]; nr = [(0, -1), (0, -1)]
    for k in range(1, 9): a = -pi / 2 + pi / 2 * k / 8; pts.append((HW - RC + RC * cos(a), YR + RC + RC * sin(a))); nr.append((cos(a), sin(a)))
    pts.append((HW, YS)); nr.append((1, 0))
    for k in range(1, 25): a = pi / 2 * k / 24; pts.append((HW * cos(a), YS + NB * sin(a))); nr.append((cos(a) / HW, sin(a) / NB))
    return Plan(pts, nr)

PL = make_plan(); W = Wall(PL)
T_S0, T_E0, TN, TG = PL.t[9], PL.t[10], PL.T, 0.40
def ty(y): return T_S0 + (y - (YR + RC))
def tumble(z):                                         # the side leans in below the waist
    if z >= ZW: return 0.0
    u = (ZW - z) / (ZW - ZB); return -0.075 * u ** 1.7 if u <= 1 else -0.075 - 0.10 * (u - 1)
def zceil(x): return CEIL0 + CEILH * sqrt(max(0.0, 1 - (x / XI) ** 2))

WIN = [(ty(c - 0.75), ty(c + 0.75), WS, WH, WR) for c in BAYC]
DOOR_R = (ty(-5.40), ty(-4.66), 0.98, 3.06, 0.0); DOOR_F = (ty(4.06), ty(4.80), 0.98, 3.06, 0.0)
PANE_B = (T_E0 + 0.24, T_E0 + 0.90, 1.96, 3.02, 0.10); PANE_A = (T_E0 + 1.00, TN - 0.05, 1.96, 3.02, 0.10)
HOLES = [DOOR_R] + WIN + [DOOR_F, PANE_B, PANE_A]
RUNS = [(TG, DOOR_R[0]), (DOOR_R[1], DOOR_F[0]), (DOOR_F[1], TN)]          # the wall between the doors


# =====================================================================================================================
#  one side of the car (drawn for the right, then mirrored)
# =====================================================================================================================
def door(body, cab, gl, a0, a1):
    rec = -0.035; dh = (a0 + 0.15, a1 - 0.15, 2.00, 2.92, 0.07); lp = W.loop(*dh)
    W.trim(body, W.loop(a0, a1, 0.98, 3.06, sub=False), [(0.0, 0.0), (0.0, rec)], TEAL_D)
    W.holes(body, a0, a1, 0.98, ZW, [dh], lambda z: tumble(z) + rec, TEAL, nz=4)
    W.holes(body, a0, a1, ZW, 3.06, [dh], rec, CREAM)
    W.line(body, a0 + 0.09, a1 - 0.09, 1.12, ZW - 0.10, 0.018, lambda z: tumble(z) + rec + 0.003, GOLD, nz=4)
    W.rect(body, a0, a1, ZW - 0.012, ZW + 0.012, rec + 0.004, GOLD)
    W.trim(body, lp, [(0.0, -0.06), (0.0, rec + 0.010), (0.012, rec + 0.016), (0.030, rec + 0.016), (0.034, rec)], GOLD)
    W.fill(gl, lp, -0.06, GLASS)
    cab.part(); W.holes(cab, a0, a1, F, 3.06, [dh], -WI, MAHOG, g='z', inn=True)
    W.trim(cab, lp, [(0.034, -WI), (0.034, -WI - 0.012), (0.0, -WI - 0.012), (0.0, -0.06)], GOLD)
    W.line(cab, a0 + 0.10, a1 - 0.10, F + 0.14, 1.84, 0.012, -WI - 0.002, MAHOG_D)
    W.line(body, a0 - 0.012, a1 + 0.012, 0.98, 3.072, 0.012, 0.002, TEAL_D)                # the dark joint round the door
    for t in (a0 - 0.085, a1 + 0.085):                                                     # grab rails
        tube(body, [W.P(t, 1.50, tumble(1.50)), W.P(t, 1.54, 0.05), W.P(t, 2.34, 0.05), W.P(t, 2.38, 0.0)], 0.014, GOLD, 8)
    tube(body, [W.P(a1 - 0.07, 1.93, rec), W.P(a1 - 0.07, 1.93, rec + 0.035), W.P(a1 - 0.16, 1.93, rec + 0.035)], 0.010, GOLD, 6, caps=True)
    # two brass steps under it
    for (z, out) in ((0.72, 0.10), (0.46, 0.16)):
        p0 = W.P(a0 + 0.02, z, 0)[:2]; x0 = HW + tumble(z) - 0.10
        box(body, (x0, PL.at(a0 + 0.02)[0].y, z - 0.03), (HW + out - 0.04, PL.at(a1 - 0.02)[0].y, z), GOLD_D)
    for t in (a0 + 0.03, a1 - 0.03):
        y = PL.at(t)[0].y; box(body, (HW - 0.10, y - 0.012, 0.43), (HW - 0.07, y + 0.012, 0.95), IRON)


def emblem(body, tc, zc):
    off = lambda z: tumble(z) + 0.004
    def disc(r0, r1, col, o, n=28):
        for k in range(n):
            a, b = 2 * pi * k / n, 2 * pi * (k + 1) / n
            W.poly(body, [(tc + r0 * cos(a), zc + r0 * sin(a)), (tc + r1 * cos(a), zc + r1 * sin(a)), (tc + r1 * cos(b), zc + r1 * sin(b)), (tc + r0 * cos(b), zc + r0 * sin(b))], lambda z: tumble(z) + o, col)
    disc(0.150, 0.180, GOLD, 0.010); disc(0.135, 0.150, GOLD_D, 0.008); disc(0.0, 0.135, TEAL_D, 0.005)
    bell = [(tc + 0.075 * cos(pi * k / 12), zc + 0.025 + 0.062 * sin(pi * k / 12)) for k in range(13)]            # the jellyfish
    for k in range(12): W.poly(body, [(tc, zc + 0.022), bell[k], bell[k + 1]], lambda z: tumble(z) + 0.012, GOLD)
    for i in range(5):
        x = (i - 2) * 0.030
        pts = [(tc + x + 0.008 * sin(j * 1.5 + i), zc + 0.018 - 0.022 * j) for j in range(6)]
        for (a, b) in zip(pts, pts[1:]): W.poly(body, [(a[0] - 0.005, a[1]), (a[0] + 0.005, a[1]), (b[0] + 0.004, b[1]), (b[0] - 0.004, b[1])], lambda z: tumble(z) + 0.012, GOLD)
    for s in (-1, 1):                                                                                             # a gold bar each side of it
        W.rect(body, tc + s * 0.26 - 0.0 if s > 0 else tc - 0.62, tc + 0.62 if s > 0 else tc - 0.26, zc - 0.008, zc + 0.008, off, GOLD)


def curtain(cab, y_anchor, d):
    """One half of a window's curtains: hung under the pelmet, gathered to the pillar by a gold cord."""
    ZT0, ZB0, HT = 3.056, 1.915, 0.60; NP = 5
    def width(h): return lerp(0.27, 0.075, sm(0.0, HT, h) ** 0.8) if h < HT else lerp(0.075, 0.17, sm(HT, 1.0, h))
    def fn(a, h):
        w = width(h); amp = 0.016 + 0.020 * (1 - w / 0.27)
        return (1.236 - amp * cos(2 * pi * NP * a) - 0.006 * (1 - h), y_anchor + d * a * w, lerp(ZT0, ZB0, h))
    def col(a, h): return C(VELV_R, K_VELVET, 0.62 + 0.38 * (0.5 - 0.5 * cos(2 * pi * NP * a)) * (0.8 + 0.2 * h))
    grid(cab, fn, 30, 14, col)
    zt = lerp(ZT0, ZB0, HT); yc = y_anchor + d * 0.036                                       # the cord and its tassel
    tube(cab, [(1.292, y_anchor - d * 0.02, zt + 0.05)] + [(1.236 - 0.052 * sin(pi * k / 8), yc + d * 0.058 * cos(pi * k / 8) * -1, zt + 0.012 - 0.03 * sin(pi * k / 8)) for k in range(9)] + [(1.292, y_anchor + d * 0.11, zt + 0.05)], 0.007, GOLD, 5)
    cab.push(place(1.183, yc, zt - 0.02))
    lathe(cab, [(0.0, 0.0), (0.011, -0.008), (0.015, -0.028), (0.009, -0.045), (0.017, -0.055), (0.021, -0.13), (0.0, -0.132)], 8, GOLD)
    cab.pop()


def wall_lamp(cab, y, z=2.70):
    cab.push(place(XI, y, z, rz=pi / 2))                                                     # local: -y... into the room is local +x after the turn
    cab.pop()
    lathe_at = lambda p, d, prof, n, col: (cab.push(aim(p, d)), lathe(cab, prof, n, col), cab.pop())
    lathe_at((XI, y, z), (-1, 0, 0), [(0.0, 0.0), (0.055, 0.0), (0.05, 0.012), (0.02, 0.018), (0.0, 0.02)], 14, GOLD)
    tube(cab, [(XI - 0.01, y, z), (XI - 0.06, y, z - 0.025), (XI - 0.10, y, z - 0.02), (XI - 0.105, y, z + 0.03)], 0.008, GOLD, 6)
    cab.push(place(XI - 0.105, y, z + 0.03))
    lathe(cab, [(0.0, 0.0), (0.03, 0.004), (0.012, 0.02), (0.012, 0.05)], 10, GOLD)
    sh = [(0.066, 0.035), (0.058, 0.07), (0.046, 0.105), (0.034, 0.135)]
    lathe(cab, sh, 16, lambda i: [C(SHADE, K_LAMP, k) for k in ((0.40, 0.40, 0.62, 0.62), (0.62, 0.62, 0.56, 0.56), (0.56, 0.56, 0.36, 0.36))[i]])
    lathe(cab, [(0.068, 0.031), (0.066, 0.037)], 16, GOLD); lathe(cab, [(0.035, 0.133), (0.033, 0.139)], 16, GOLD)
    ball(cab, (0, 0, 0.075), 0.02, C((1.0, 0.9, 0.7), K_LAMP, 1.4), 8)
    cab.pop()


def rack(cab, c):
    """A brass luggage rack over a window."""
    y0, y1 = c - 0.70, c + 0.70; XA, XF = XI - 0.14, 0.84
    for y in (y0, c, y1): tube(cab, [(XA + 0.01, y, 3.10), (1.06, y, 3.058), (0.90, y, 3.062), (XF, y, 3.105), (XF + 0.006, y, 3.17)], 0.009, GOLD, 6)
    tube(cab, [(XF + 0.006, y0, 3.17), (XF + 0.006, y1, 3.17)], 0.011, GOLD, 8, caps=True)
    for x in (0.90, 0.985, 1.07): tube(cab, [(x, y0, 3.060), (x, y1, 3.060)], 0.006, GOLD, 5)
    n = 14
    for k in range(n):
        ya, yb = lerp(y0, y1, k / n), lerp(y0, y1, (k + 1) / n)
        tube(cab, [(XA, ya, 3.066), (0.90, yb, 3.066)], 0.0035, GOLD_D, 4); tube(cab, [(XA, yb, 3.066), (0.90, ya, 3.066)], 0.0035, GOLD_D, 4)


def side(body, cab, gl):
    # ---- the skin ----
    W.holes(body, TG, TN, ZB, ZW, HOLES, tumble, TEAL, nz=5)
    W.holes(body, TG, TN, ZW, ZC, HOLES, 0.0, CREAM)
    W.rect(body, 0.0, TG, 3.06, ZC, 0.0, CREAM); W.rect(body, 0.0, TG, ZB, 0.98, tumble, TEAL)
    W.rect(body, ty(4.84), TN, 0.46, ZB, tumble, TEAL, nz=3)                                   # the apron round the nose
    W.sweep(body, ty(4.84), TN, [(0.46, tumble(0.46)), (0.452, tumble(0.46) + 0.014), (0.476, tumble(0.476) + 0.014), (0.484, tumble(0.484))], GOLD)
    W.rect(body, ty(4.84), TN, 0.46, ZB, lambda z: tumble(z) - 0.02, TEAL_D, inn=True, nz=3)
    o = tumble(0.46) - 0.03; n = 15                                                           # the lifeguard: iron slats under the apron
    for k in range(n):
        t = lerp(T_E0 + 0.35, TN, (k + 0.5) / n); W.sweep(body, t - 0.022, t + 0.022, [(0.17, o - 0.012), (0.17, o + 0.012), (0.455, o + 0.012), (0.455, o - 0.012)], IRON_L, closed=True)
    for z in (0.17, 0.31): W.sweep(body, T_E0 + 0.33, TN, [(z - 0.016, o - 0.02), (z - 0.016, o + 0.02), (z + 0.016, o + 0.02), (z + 0.016, o - 0.02)], IRON, closed=True, caps=False)
    for (a, b) in RUNS:
        W.sweep(body, a, b, [(ZW - 0.022, tumble(ZW - 0.022)), (ZW - 0.012, 0.016), (ZW + 0.012, 0.016), (ZW + 0.022, 0.0)], GOLD)
        W.rect(body, a, b, ZB, ZB + 0.02, lambda z: tumble(z) + 0.004, GOLD)
    W.sweep(body, 0.0, TN, [(ZC - 0.040, 0.0), (ZC - 0.032, 0.034), (ZC - 0.006, 0.052), (ZC + 0.012, 0.050)], GOLD)
    lo = lambda z: tumble(z) + 0.003
    for (a0, a1, b0, b1, r) in WIN:                                                            # coach lines under each window
        W.line(body, a0 + 0.03, a1 - 0.03, ZB + 0.13, ZW - 0.12, 0.020, lo, GOLD, nz=5)
        W.line(body, a0 + 0.085, a1 - 0.085, ZB + 0.185, ZW - 0.175, 0.010, lo, GOLD_D, nz=5)
    for (a, b) in ((DOOR_F[1] + 0.05, TN), (TG + 0.05, DOOR_R[0] - 0.05)):                     # and round both ends
        for (z, w) in ((1.72, 0.020), (1.675, 0.010), (1.07, 0.020), (1.125, 0.010)): W.rect(body, a, b, z, z + w, lo, GOLD)
    for k in (0, 2): tc = ty(PILLAR[k]); W.line(body, tc - 0.20, tc + 0.20, ZB + 0.13, ZW - 0.12, 0.018, lo, GOLD, nz=5)
    emblem(body, ty(PILLAR[1]), 1.40)

    # ---- windows: brass frames, clear glass, a row of coloured lights at the top ----
    for (a0, a1, b0, b1, r) in WIN:
        lp = W.loop(a0, a1, b0, b1, r, sub=False)
        W.trim(cab, lp, [(0.05, -WI), (0.05, -WI - 0.018), (0.012, -WI - 0.018), (0.0, -WI - 0.008), (0.0, -0.05)], GOLD)
        W.trim(body, lp, [(0.0, -0.05), (0.0, 0.012), (0.014, 0.020), (0.045, 0.020), (0.05, 0.0)], GOLD_X)
        W.fill(gl, clipz(lp, ZT), -0.05, GLASS)
        W.sweep(body, a0, a1, [(ZT, -0.068), (ZT, -0.032), (ZT + 0.022, -0.032), (ZT + 0.022, -0.068)], GOLD, closed=True, caps=False)
        ns = 14
        def ztop(t):
            d = min(t - a0, a1 - t); return b1 - (r - sqrt(max(0.0, r * r - (r - d) ** 2))) if d < r else b1
        for k in range(ns):
            ta, tb = lerp(a0, a1, k / ns), lerp(a0, a1, (k + 1) / ns)
            col = STAIN[STAIN_ROW[k]]
            W.poly(body, [(ta, ZT + 0.022), (tb, ZT + 0.022), (tb, ztop(tb)), (ta, ztop(ta))], -0.05, col)
        for k in range(1, ns): t = lerp(a0, a1, k / ns); W.rect(body, t - 0.007, t + 0.007, ZT + 0.022, ztop(t), -0.044, GOLD_D); W.rect(body, t - 0.007, t + 0.007, ZT + 0.022, ztop(t), -0.056, GOLD_D, inn=True)
    for (a0, a1, b0, b1, r) in (PANE_B, PANE_A):
        lp = W.loop(a0, a1, b0, b1, r)
        W.trim(cab, lp, [(0.04, -WI), (0.04, -WI - 0.014), (0.0, -WI - 0.014), (0.0, -0.05)], GOLD)
        W.trim(body, lp, [(0.0, -0.05), (0.0, 0.010), (0.012, 0.018), (0.036, 0.018), (0.04, 0.0)], GOLD)
        W.fill(gl, lp, -0.05, GLASS)
    door(body, cab, gl, DOOR_R[0], DOOR_R[1]); door(body, cab, gl, DOOR_F[0], DOOR_F[1])

    # ---- the wall inside: mahogany, panelled below the windows ----
    cab.part(); W.holes(cab, TG, TN, F, 1.84, HOLES, -WI, MAHOG, g='t', inn=True)
    cab.part(); W.holes(cab, TG, TN, 1.84, 3.30, HOLES, -WI, MAHOG, g='z', inn=True)
    W.rect(cab, 0.0, TG, 3.06, 3.30, -WI, MAHOG, g='z', inn=True)
    panels = [(a0 + 0.06, a1 - 0.06) for (a0, a1, *_) in WIN] + [(ty(p) - 0.24, ty(p) + 0.24) for p in PILLAR]
    for (a, b) in panels:
        cab.part(); lp = W.loop(a, b, 1.17, 1.76, sub=False)
        W.trim(cab, lp, [(0.0, -WI), (-0.008, -WI - 0.014), (-0.030, -WI - 0.014), (-0.045, -WI - 0.003), (-0.085, -WI - 0.011)], MAHOG_D, g=(0, 1, 0))
        W.rect(cab, a + 0.085, b - 0.085, 1.255, 1.675, -WI - 0.011, MAHOG_L, g='t', inn=True)
    for (a, b) in RUNS:
        cab.part(); W.sweep(cab, a, b, [(F, -WI), (F, -WI - 0.018), (F + 0.09, -WI - 0.018), (F + 0.10, -WI - 0.008), (F + 0.10, -WI)], MAHOG_D, g=(0, 1, 0))
        W.sweep(cab, a, b, [(1.84, -WI), (1.84, -WI - 0.055), (1.848, -WI - 0.063), (1.872, -WI - 0.063), (1.88, -WI - 0.055), (1.88, -WI)], lambda k: GOLD if k in (1, 2, 3) else MAHOG, g=(0, 1, 0))
    # the pelmet, its gilding and the velvet that hangs from it
    a, b = ty(YP0 + 0.03), ty(YP1 - 0.03); cab.part()
    W.sweep(cab, a, b, [(3.06, -WI), (3.06, -WI - 0.14), (3.30, -WI - 0.14), (3.30, -WI)], MAHOG, g=(0, 1, 0))
    for z in (3.076, 3.284): W.sweep(cab, a, b, [(z - 0.011, -WI - 0.14), (z - 0.006, -WI - 0.149), (z + 0.006, -WI - 0.149), (z + 0.011, -WI - 0.14)], GOLD)
    n = int((b - a) / 0.106)
    for k in range(n):
        t = a + (b - a) * (k + 0.5) / n
        W.poly(cab, [(t - 0.032, 3.18), (t, 3.142), (t + 0.032, 3.18), (t, 3.218)], -WI - 0.1425, GOLD, inn=True)
        W.poly(cab, [(t + 0.053 - 0.006, 3.18), (t + 0.053, 3.172), (t + 0.053 + 0.006, 3.18), (t + 0.053, 3.188)], -WI - 0.1425, GOLD, inn=True)
    n = int((b - a) / 0.03); zb = lambda t: 2.995 - 0.062 * abs(sin(pi * (t - a) / 0.3036))
    for k in range(n):
        ta, tb = lerp(a, b, k / n), lerp(a, b, (k + 1) / n)
        W.poly(cab, [(ta, zb(ta)), (tb, zb(tb)), (tb, 3.06), (ta, 3.06)], -WI - 0.128, C(VELV_R, K_VELVET, 0.85), inn=True)
        W.poly(cab, [(ta, zb(ta) - 0.02), (tb, zb(tb) - 0.02), (tb, zb(tb)), (ta, zb(ta))], -WI - 0.129, GOLD, inn=True)
    for c in BAYC:
        curtain(cab, c - 0.75 - 0.035, 1); curtain(cab, c + 0.75 + 0.035, -1); rack(cab, c)
    for p in PILLAR: wall_lamp(cab, p)


# =====================================================================================================================
#  the roof (right half, then mirrored)
# =====================================================================================================================
def hull_hit(S, d):
    """Where a line from S along d (plan view, right half) leaves the car's outline, a little beyond it."""
    best = None
    for A, B in zip(PL.p, PL.p[1:]):
        e = B - A; den = d.x * e.y - d.y * e.x
        if abs(den) < 1e-9: continue
        w = A - S; u = (w.x * e.y - w.y * e.x) / den; v = (w.x * d.y - w.y * d.x) / den
        if u > 0 and -1e-6 <= v <= 1 + 1e-6 and (best is None or u < best): best = u
    return S + d * (best + 0.05)


def roof_low(x, y):
    """Height of the lower roof's skin over a spot (a large number under the raised roof)."""
    r = CW; cy = min(max(y, -5.25 + r), 4.25 - r); v = Vector((abs(x), y - cy)); dist = v.length
    if dist <= r: return 99.0
    d = v / dist; S = Vector((0.0, cy)) + d * r; O = hull_hit(S, d); u = min(1.0, (dist - r) / max(1e-6, (O - S).length))
    return ZC + 0.012 + (ZCL0 - ZC - 0.012) * cos(u * pi / 2)


def under_roof(p):
    """Keep a point of the ceiling a clear 6 cm under the roof's skin."""
    return (p[0], p[1], min(p[2], roof_low(p[0], p[1]) - 0.06))


def roof_half(body):
    r = CW; y0, y1 = -5.25 + r, 4.25 - r; st = []
    for k in range(11): a = -pi / 2 + pi / 2 * k / 10; st.append((Vector((r * cos(a), y0 + r * sin(a))), Vector((cos(a), sin(a)))))
    ny = 19
    for k in range(1, ny): st.append((Vector((r, lerp(y0, y1, k / ny))), Vector((1, 0))))
    for k in range(11): a = pi / 2 * k / 10; st.append((Vector((r * cos(a), y1 + r * sin(a))), Vector((cos(a), sin(a)))))
    hit = hull_hit
    NK = 7; rows = []
    for (S, d) in st:
        O = hit(S, d); row = []
        for k in range(NK + 1):
            u = k / NK; p = S.lerp(O, u); row.append((p.x, p.y, ZC + 0.012 + (ZCL0 - ZC - 0.012) * cos(u * pi / 2)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(NK): body.face([a[k], a[k + 1], b[k + 1], b[k]], PEWTER)
    for (Sa, da), (Sb, db) in zip(st, st[1:]):                                              # the raised roof's side
        body.face([(Sa.x, Sa.y, ZCL0), (Sb.x, Sb.y, ZCL0), (Sb.x, Sb.y, ZCL1), (Sa.x, Sa.y, ZCL1)], PEWTER_L)
    n = 16                                                                                  # its row of amber lights
    for k in range(n):
        ya, yb = lerp(-4.30, 3.30, k / n) + 0.03, lerp(-4.30, 3.30, (k + 1) / n) - 0.03; x = r + 0.004
        body.face([(x, ya, 3.675), (x, yb, 3.675), (x, yb, 3.805), (x, ya, 3.805)], [C(AMBER, K_LAMP, k_) for k_ in (0.55, 0.55, 0.95, 0.95)])
        for (z0, z1) in ((3.660, 3.675), (3.805, 3.820)): body.face([(x + 0.004, ya - 0.015, z0), (x + 0.004, yb + 0.015, z0), (x + 0.004, yb + 0.015, z1), (x + 0.004, ya - 0.015, z1)], GOLD)
        for (q0, q1) in ((ya - 0.015, ya), (yb, yb + 0.015)): body.face([(x + 0.004, q0, 3.675), (x + 0.004, q1, 3.675), (x + 0.004, q1, 3.805), (x + 0.004, q0, 3.805)], GOLD)
    NK2 = 5
    rows = []
    for (S, d) in st:
        Cn = Vector((0.0, min(max(S.y, y0), y1))); E = S + d * 0.035
        row = [(lerp(Cn.x, E.x, k / NK2), lerp(Cn.y, E.y, k / NK2), ZCL1 + 0.014 + 0.125 * cos(k / NK2 * pi / 2)) for k in range(NK2 + 1)] + [(S.x, S.y, ZCL1)]
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(NK2 + 1): body.face([a[k], a[k + 1], b[k + 1], b[k]], PEWTER)
    for x, ys in ((1.04, (-3.9, -1.3, 1.2, 3.6)),):                                           # brass torpedo vents along the lower roof
        for y in ys:
            body.push(place(x, y - 0.20, 3.642, rx=-pi / 2))
            lathe(body, [(0.0, 0.0), (0.035, 0.01), (0.055, 0.06), (0.06, 0.20), (0.055, 0.34), (0.035, 0.39), (0.0, 0.40)], 12, GOLD)
            body.pop(); box(body, (x - 0.02, y - 0.10, 3.52), (x + 0.02, y + 0.10, 3.60), GOLD_D)


# =====================================================================================================================
#  things on the middle line
# =====================================================================================================================
def mushroom(body, y, z, k=1.0):
    body.push(place(0, y, z))
    lathe(body, [(0.105 * k, 0.0), (0.095 * k, 0.018 * k), (0.06 * k, 0.03 * k), (0.055 * k, 0.085 * k), (0.11 * k, 0.095 * k), (0.12 * k, 0.11 * k), (0.105 * k, 0.15 * k), (0.05 * k, 0.175 * k), (0.03 * k, 0.20 * k), (0.035 * k, 0.215 * k), (0.0, 0.225 * k)], 18, GOLD)
    body.pop()


def pantograph(body, yc):
    z0 = ZCL1 + 0.139; ZH = 4.84
    for sx in (-1, 1):
        box(body, (sx * 0.36 - 0.03, yc - 0.55, z0 - 0.02), (sx * 0.36 + 0.03, yc + 0.55, z0 + 0.03), IRON_L)
        for y in (yc - 0.42, yc + 0.42):
            body.push(place(sx * 0.36, y, z0 + 0.03)); lathe(body, [(0.045, 0.0), (0.03, 0.02), (0.045, 0.04), (0.03, 0.06), (0.045, 0.08), (0.03, 0.10)], 10, C((0.45, 0.13, 0.06), K_GLOSS)); body.pop()
    zb = z0 + 0.14; zk = lerp(zb, ZH, 0.48)
    for sx in (-1, 1):
        x = sx * 0.36
        tube(body, [(x, yc - 0.42, zb), (x, yc + 0.42, zb)], 0.016, GOLD_D, 8, caps=True)
        tube(body, [(x, yc - 0.40, zb), (x * 0.9, yc + 0.46, zk)], 0.014, GOLD, 8); tube(body, [(x, yc + 0.40, zb), (x * 0.9, yc - 0.46, zk)], 0.014, GOLD, 8)
        tube(body, [(x * 0.9, yc + 0.46, zk), (x * 0.75, yc, ZH - 0.04)], 0.012, GOLD, 8); tube(body, [(x * 0.9, yc - 0.46, zk), (x * 0.75, yc, ZH - 0.04)], 0.012, GOLD, 8)
    for y in (yc - 0.46, yc + 0.46): tube(body, [(-0.325, y, zk), (0.325, y, zk)], 0.010, GOLD_D, 6)
    tube(body, [(-0.36, yc - 0.40, zb), (0.36, yc + 0.40, zb)], 0.008, GOLD_D, 6); tube(body, [(-0.36, yc + 0.40, zb), (0.36, yc - 0.40, zb)], 0.008, GOLD_D, 6)
    for y in (yc - 0.05, yc + 0.05):                                                          # the head: two strips with horns
        tube(body, [(-0.66, y, ZH - 0.10), (-0.56, y, ZH - 0.03), (-0.44, y, ZH), (0.44, y, ZH), (0.56, y, ZH - 0.03), (0.66, y, ZH - 0.10)], 0.012, C((0.42, 0.20, 0.07), K_BRASS), 8)
    tube(body, [(-0.27, yc - 0.05, ZH - 0.04), (-0.27, yc + 0.05, ZH - 0.04)], 0.009, GOLD_D, 6); tube(body, [(0.27, yc - 0.05, ZH - 0.04), (0.27, yc + 0.05, ZH - 0.04)], 0.009, GOLD_D, 6)


def lamp_on_nose(body, t, z, r, deep, mirror=True):
    """A brass lamp looking straight out of the skin at (t, z)."""
    for M in ((Matrix.Identity(4), MIR) if mirror else (Matrix.Identity(4),)):
        p, n = PL.at(t); body.push(M @ aim((p.x + n.x * tumble(z), p.y + n.y * tumble(z), z), (n.x, n.y, 0.0)))
        lathe(body, [(r * 1.22, -0.02), (r * 1.25, deep * 0.5), (r * 1.18, deep), (r * 1.02, deep + 0.012), (r * 0.94, deep - 0.006)], 24, GOLD)
        ring = [(r * 0.94, deep - 0.006), (r * 0.62, deep + 0.012), (0.0, deep + 0.02)]
        lathe(body, ring, 24, lambda i: [C((1.0, 0.86, 0.60), K_LAMP, k) for k in ((0.75, 0.75, 1.15, 1.15), (1.15, 1.15, 1.5, 1.5))[i]])
        body.pop()


def bogie(body, yc):
    for sx in (-1, 1):
        body.push(Matrix.Diagonal((sx, 1, 1, 1)))
        box(body, (0.955, yc - 1.32, 0.40), (1.005, yc + 1.32, 0.56), IRON)
        for (a, b) in ((-1.32, -1.08), (1.08, 1.32)): body.face([(0.955, yc + a, 0.40), (0.955, yc + b, 0.40), (0.955, yc + (a + b) / 2, 0.30)], IRON); body.face([(1.005, yc + a, 0.40), (1.005, yc + (a + b) / 2, 0.30), (1.005, yc + b, 0.40)], IRON)
        for ya in (yc - AXLE, yc + AXLE):
            box(body, (0.93, ya - 0.12, 0.24), (1.065, ya + 0.12, 0.50), IRON_L)
            box(body, (0.935, ya - 0.17, 0.50), (1.03, ya + 0.17, 0.60), IRON)
            body.push(aim((1.065, ya, WHEEL_R), (1, 0, 0))); lathe(body, [(0.085, 0.0), (0.085, 0.02), (0.065, 0.035), (0.03, 0.042), (0.0, 0.044)], 16, GOLD); body.pop()
            for q in (-0.085, 0.085): box(body, (1.066, ya + q - 0.012, 0.27), (1.074, ya + q + 0.012, 0.29), GOLD_D)
        for k in range(5):                                                                    # the long leaf spring
            hl = 0.66 - 0.10 * k; pts = [(yc + hl * (2 * j / 10 - 1), 0.275 - 0.022 * k + 0.085 * (2 * j / 10 - 1) ** 2 * (hl / 0.66) ** 2) for j in range(11)]
            ribbon(body, pts, 1.012, 1.062, 0.018, IRON_L if k % 2 else IRON)
        box(body, (1.005, yc - 0.045, 0.17), (1.07, yc + 0.045, 0.30), IRON_L)
        for q in (-0.67, 0.67): tube(body, [(1.037, yc + q, 0.37), (1.037, yc + q, 0.52)], 0.016, IRON_L, 6)
        for q in (-0.19, 0.19):                                                               # coil springs under the bolster
            body.push(place(0.98, yc + q, 0.56)); lathe(body, [(0.062, 0.0)] + [(0.062 if j % 2 else 0.05, 0.03 * (j + 1) / 2) for j in range(11)], 12, IRON_L); body.pop()
        body.pop()
    box(body, (-0.955, yc - 0.17, 0.44), (0.955, yc + 0.17, 0.74), IRON)
    box(body, (-0.50, yc - 0.60, 0.16), (0.50, yc + 0.60, 0.50), IRON)
    for ya in (yc - 1.30, yc + 1.30): box(body, (-0.98, ya - 0.04, 0.38), (0.98, ya + 0.04, 0.50), IRON)


def wheelset(wh):
    tube(wh, [(-0.93, 0, 0), (0.93, 0, 0)], 0.055, IRON_L, 12)
    for sx in (-1, 1):
        wh.push(Matrix.Diagonal((sx, 1, 1, 1)) @ aim((GAUGE, 0, 0), (1, 0, 0)))
        tyre = [(0.295, -0.055), (0.392, -0.055), (0.392, -0.035), (0.362, -0.026), (0.356, 0.055), (0.295, 0.055), (0.295, -0.055)]
        lathe(wh, tyre, 32, lambda i: STEEL if i in (1, 2, 3) else IRON_L)
        lathe(wh, [(0.0, 0.105), (0.035, 0.10), (0.05, 0.085), (0.07, 0.08)], 16, GOLD)
        lathe(wh, [(0.07, 0.08), (0.09, 0.07), (0.09, -0.05), (0.0, -0.05)], 16, IRON_L)
        for k in range(9):
            wh.push(Matrix.Rotation(2 * pi * k / 9, 4, 'Z'))
            x0, x1 = 0.08, 0.30
            p = [(x0, -0.022, -0.02), (x1, -0.016, -0.02), (x1, 0.016, -0.02), (x0, 0.022, -0.02), (x0, -0.022, 0.02), (x1, -0.016, 0.014), (x1, 0.016, 0.014), (x0, 0.022, 0.02)]
            for q in ([0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6]): wh.face([p[i] for i in q], IRON_L)
            wh.pop()
        wh.pop()


# ---------- the saloon's furniture ----------
def armchair(m):
    """A tub chair in green velvet, buttoned, with gold piping. Local: x across, +y the way it faces, z up from the floor."""
    W2, AF, BK, TH, RR = 0.315, 0.30, 0.30, 0.055, 0.062
    La = AF + 0.05; Lb = pi * (3 * (W2 + BK) - sqrt((3 * W2 + BK) * (W2 + 3 * BK))) / 2; LT = 2 * La + Lb
    def path(s):
        d = s * LT
        if d <= La: return Vector((W2, AF - d, 0)), Vector((1, 0, 0))
        if d >= La + Lb: return Vector((-W2, -0.05 + (d - La - Lb), 0)), Vector((-1, 0, 0))
        a = (d - La) / Lb * pi; return Vector((W2 * cos(a), -0.05 - BK * sin(a), 0)), Vector((cos(a) / W2, -sin(a) / BK, 0)).normalized()
    def top(s): return 0.64 + 0.34 * sm(0.16, 0.42, s) * (1 - sm(0.58, 0.84, s))
    DA, DB, W0 = 0.135, 0.115, 0.50
    def tuft(s, w, tp):
        if w < 0.44: return 0.0, 1.0
        u = s * LT / DA; v = (w - W0) / DB; f = abs(sin(pi * (u + v))) * abs(sin(pi * (u - v)))
        k = sm(0.44, 0.50, w) * (1 - sm(tp - 0.13, tp - 0.07, w)); return 0.024 * (f ** 0.7) * k, 1 - 0.72 * k * (1 - f) ** 2.2
    NS, NI = 72, 16; sect = []
    for i in range(NS + 1):
        s = i / NS; p, n = path(s); tp = top(s); row = []
        pr = [(TH, 0.16), (TH, 0.34), (TH * 1.05, tp - 0.12)] + [(RR * cos(pi * k / 6), tp - 0.056 + RR * sin(pi * k / 6)) for k in range(7)]
        cols = [1.0] * len(pr)
        for k in range(1, NI + 1):
            w = lerp(tp - 0.12, 0.40, k / NI); dd, sh = tuft(s, w, tp); pr.append((-TH * 1.05 - dd, w)); cols.append(sh)
        pr.append((-TH, 0.16)); cols.append(0.6)
        sect.append(([(p.x + n.x * a, p.y + n.y * a, w) for a, w in pr], cols))
    for i in range(NS):
        (a, ca), (b, cb) = sect[i], sect[i + 1]
        for k in range(len(a) - 1): m.face([a[k], b[k], b[k + 1], a[k + 1]], [C(VELV_G, K_VELVET, q) for q in (ca[k], cb[k], cb[k + 1], ca[k + 1])])
    m.face(list(reversed(sect[0][0])), C(VELV_G, K_VELVET)); m.face(sect[-1][0], C(VELV_G, K_VELVET))            # the arms' fronts
    pipe = []
    for i in range(NS + 1): s = i / NS; p, n = path(s); pipe.append((p.x + n.x * RR * 0.72, p.y + n.y * RR * 0.72, top(s) - 0.056 + RR * 0.72))
    tube(m, pipe, 0.0075, GOLD, 5)
    for sx in (1, -1):
        tp = top(0); fr = [(sx * (W2 + (TH + 0.004) * 1.0), AF + 0.004, 0.17), (sx * (W2 + TH + 0.004), AF + 0.004, tp - 0.10)] + [(sx * (W2 + (RR + 0.003) * cos(pi * k / 6)), AF + 0.004, tp - 0.056 + (RR + 0.003) * sin(pi * k / 6)) for k in range(7)] + [(sx * (W2 - TH - 0.004), AF + 0.004, tp - 0.10), (sx * (W2 - TH - 0.004), AF + 0.004, 0.42)]
        tube(m, fr, 0.0065, GOLD, 5)
    # the seat: a plump cushion on a velvet rail
    def cush(u, v):
        a, b = 2 * u - 1, 2 * v - 1; e = (1 - a ** 4) * (1 - b ** 4)
        return (0.252 * a * (1 - 0.03 * (1 - e)), 0.01 + 0.30 * b * (1 - 0.03 * (1 - e)), 0.40 + 0.065 * e ** 0.5)
    grid(m, cush, 12, 12, lambda u, v: C(VELV_G, K_VELVET, 0.8 + 0.2 * ((1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 4)) ** 0.5))
    box(m, (-0.252, -0.29, 0.30), (0.252, 0.31, 0.40), C(VELV_G, K_VELVET, 0.8), skip='tb')
    tube(m, [(-0.252, 0.312, 0.40), (0.252, 0.312, 0.40)], 0.0065, GOLD, 5)
    box(m, (-0.26, 0.262, 0.16), (0.26, 0.30, 0.31), C(VELV_G, K_VELVET, 0.75), skip='k')
    m.face([(-0.36, -0.40, 0.16), (0.36, -0.40, 0.16), (0.36, 0.30, 0.16), (-0.36, 0.30, 0.16)], C((0.01, 0.01, 0.01)))
    m.part()
    for (x, y) in ((0.30, 0.25), (-0.30, 0.25), (0.25, -0.30), (-0.25, -0.30)):
        m.push(place(x, y, 0)); lathe(m, [(0.012, 0.0), (0.020, 0.004), (0.020, 0.03), (0.014, 0.036), (0.022, 0.07), (0.016, 0.10), (0.030, 0.135), (0.032, 0.16)], 8, lambda i: GOLD if i < 2 else MAHOG_D); m.pop()


def table(m):
    m.part()
    lathe(m, [(0.0, 0.74), (0.248, 0.74), (0.258, 0.736)], 36, MAHOG_L, grain=(0, 1, 0))
    lathe(m, [(0.258, 0.736), (0.262, 0.728), (0.262, 0.714), (0.256, 0.708)], 36, GOLD)
    lathe(m, [(0.256, 0.708), (0.06, 0.695), (0.045, 0.66), (0.034, 0.58), (0.05, 0.46), (0.032, 0.34), (0.030, 0.20), (0.05, 0.13), (0.06, 0.10), (0.17, 0.045), (0.18, 0.02), (0.18, 0.0)], 20, lambda i: GOLD if i == 8 else MAHOG_D, grain=(0, 0, 1))


def table_lamp(m):
    """Brass foot, amber silk shade, a bulb inside. Stands on the table (local z = 0 is the table top)."""
    lathe(m, [(0.0, 0.0), (0.060, 0.0), (0.062, 0.008), (0.045, 0.02), (0.022, 0.032), (0.016, 0.06), (0.034, 0.10), (0.036, 0.13), (0.018, 0.17), (0.011, 0.20), (0.011, 0.30)], 16, GOLD)
    sh = [(0.128, 0.235), (0.118, 0.275), (0.100, 0.325), (0.078, 0.375), (0.060, 0.41)]
    br = ((0.30, 0.30, 0.52, 0.52), (0.52, 0.52, 0.64, 0.64), (0.64, 0.64, 0.50, 0.50), (0.50, 0.50, 0.30, 0.30))
    lathe(m, sh, 24, lambda i: [C(AMBER, K_LAMP, k) for k in br[i]])
    lathe(m, [(0.131, 0.229), (0.128, 0.238)], 24, GOLD); lathe(m, [(0.061, 0.408), (0.058, 0.416)], 24, GOLD)
    for k in range(3): a = 2 * pi * k / 3; tube(m, [(0.011 * cos(a), 0.011 * sin(a), 0.30), (0.060 * cos(a), 0.060 * sin(a), 0.41)], 0.003, GOLD_D, 4)
    ball(m, (0, 0, 0.315), 0.028, C((1.0, 0.85, 0.55), K_LAMP, 1.5), 8)


def chandelier(m):
    """Brass and crystal, hung from the ceiling (local z = 0 at the ceiling)."""
    lathe(m, [(0.0, 0.0), (0.075, 0.0), (0.07, -0.012), (0.03, -0.03), (0.014, -0.04), (0.014, -0.14), (0.03, -0.15), (0.03, -0.165), (0.012, -0.175)], 14, GOLD)
    R = 0.165; zc = -0.19
    tube(m, [(R * cos(2 * pi * k / 24), R * sin(2 * pi * k / 24), zc) for k in range(24)], 0.011, GOLD, 6, closed=True)
    tube(m, [(R * 0.62 * cos(2 * pi * k / 20), R * 0.62 * sin(2 * pi * k / 20), zc - 0.115) for k in range(20)], 0.007, GOLD, 5, closed=True)
    for k in range(6): a = 2 * pi * k / 6; tube(m, [(0.02 * cos(a), 0.02 * sin(a), -0.15), (R * cos(a), R * sin(a), zc)], 0.005, GOLD, 4)
    rnd = random.Random(5)
    def bead(p, r): octa(m, p, r, C((1.0, 0.74, 0.40), K_CRYSTAL, 0.40 + 0.65 * rnd.random()), 1.6)
    NM = 20
    for k in range(NM):
        a = 2 * pi * k / NM; ca, sa = cos(a), sin(a)
        for j in range(4): q = (j + 0.5) / 4; rr = lerp(0.03, R, q); bead((rr * ca, rr * sa, lerp(-0.085, zc + 0.012, q ** 1.5)), 0.0095)     # the swags above the ring
        for j in range(4): q = (j + 0.5) / 4; rr = lerp(R, R * 0.62, q); bead((rr * ca, rr * sa, lerp(zc - 0.02, zc - 0.115, q)), 0.011)       # the basket
        if k % 2 == 0:
            for j in range(3): q = (j + 0.5) / 3; rr = lerp(R * 0.62, 0.012, q ** 0.8); bead((rr * ca, rr * sa, lerp(zc - 0.13, zc - 0.215, q)), 0.010)
        m.push(place(R * ca, R * sa, zc - 0.012)); lathe(m, [(0.0, 0.0), (0.008, -0.012), (0.010, -0.03), (0.0, -0.048)], 5, C((1.0, 0.88, 0.62), K_CRYSTAL, 0.9)); m.pop()
    octa(m, (0, 0, zc - 0.245), 0.016, C((1.0, 0.86, 0.6), K_CRYSTAL, 1.2), 1.8)
    for k in range(6):                                                                         # six candle lamps
        a = 2 * pi * (k + 0.5) / 6; m.push(place(R * cos(a), R * sin(a), zc))
        lathe(m, [(0.012, 0.0), (0.016, 0.01), (0.008, 0.016), (0.008, 0.05)], 8, GOLD)
        lathe(m, [(0.008, 0.05), (0.013, 0.062), (0.011, 0.08), (0.0, 0.10)], 8, C((1.0, 0.90, 0.68), K_LAMP, 1.6)); m.pop()


def partition(cab, gl, yc, cabside):
    """An end wall of the saloon: panelled mahogany, a glazed door and a window each side."""
    th = 0.03; HO = [(-1.04, -0.56, 1.96, 2.92), (-0.36, 0.36, F, 2.98), (0.56, 1.04, 1.96, 2.92)]
    xs = sorted(set([round(-XI + 2 * XI * k / 26, 4) for k in range(27)] + [h[i] for h in HO for i in (0, 1)]))
    cab.part()
    for xa, xb in zip(xs, xs[1:]):
        xm = (xa + xb) / 2; cuts = sorted([(h[2], h[3]) for h in HO if h[0] - 1e-6 <= xm <= h[1] + 1e-6]); z = F; segs = []
        for (c0, c1) in cuts:
            if c0 > z: segs.append((z, c0, False))
            z = c1
        segs.append((z, None, True))
        for (za, zb, tp) in segs:
            for y, flip in ((yc - th, False), (yc + th, True)):
                q = [(xa, y, za), (xb, y, za), (xb, y, zceil(xb) if tp else zb), (xa, y, zceil(xa) if tp else zb)]
                cab.face(list(reversed(q)) if flip else q, MAHOG, uvs=[(p[2] + cab.go[0], p[0] + cab.go[1]) for p in (list(reversed(q)) if flip else q)])
    for (x0, x1, z0, z1) in HO:                                                               # the openings' linings, in brass for the windows
        col = MAHOG_D if z0 == F else GOLD; e = 0.0 if z0 == F else 0.012
        for (a, b) in (((x0, z0), (x0, z1)), ((x0, z1), (x1, z1)), ((x1, z1), (x1, z0)), ((x1, z0), (x0, z0))):
            if z0 == F and a[1] == F and b[1] == F: continue
            cab.face([(a[0], yc - th - e, a[1]), (b[0], yc - th - e, b[1]), (b[0], yc + th + e, b[1]), (a[0], yc + th + e, a[1])], col)
        if z0 != F:
            for y in (yc - th - e, yc + th + e):
                for (a0, a1, b0, b1) in ((x0 - 0.03, x1 + 0.03, z0 - 0.03, z0), (x0 - 0.03, x1 + 0.03, z1, z1 + 0.03), (x0 - 0.03, x0, z0, z1), (x1, x1 + 0.03, z0, z1)):
                    cab.face([(a0, y, b0), (a1, y, b0), (a1, y, b1), (a0, y, b1)], GOLD)
            gl.face([(x0, yc, z0), (x1, yc, z0), (x1, yc, z1), (x0, yc, z1)], GLASS)
    for sx in (-1, 1):                                                                         # raised panels under the side windows
        for y, s in ((yc - th, -1), (yc + th, 1)):
            cab.part(); x0, x1 = sx * 0.50, sx * 1.12; x0, x1 = min(x0, x1), max(x0, x1)
            box(cab, (x0, min(y, y + s * 0.012), 1.20), (x1, max(y, y + s * 0.012), 1.78), MAHOG_L, grain=(0, 0, 1), skip='k' if s < 0 else 'f')
    # the door: a frame, a panel below, glass above
    d = 0.022; cab.part()
    for (x0, x1, z0, z1) in ((-0.36, -0.27, F, 2.98), (0.27, 0.36, F, 2.98), (-0.27, 0.27, 2.86, 2.98), (-0.27, 0.27, 1.84, 1.98), (-0.27, 0.27, F, 1.16)):
        box(cab, (x0, yc - d, z0), (x1, yc + d, z1), MAHOG_D, grain=(0, 0, 1) if x1 - x0 < 0.2 else (1, 0, 0))
    box(cab, (-0.27, yc - 0.010, 1.16), (0.27, yc + 0.010, 1.84), MAHOG_L, grain=(0, 0, 1), skip='tblr')
    gl.face([(-0.27, yc, 1.98), (0.27, yc, 1.98), (0.27, yc, 2.86), (-0.27, yc, 2.86)], GLASS)
    for y in (yc - d - 0.004, yc + d + 0.004):
        for (a0, a1, b0, b1) in ((-0.27, 0.27, 1.98, 2.0), (-0.27, 0.27, 2.84, 2.86), (-0.27, -0.25, 2.0, 2.84), (0.25, 0.27, 2.0, 2.84), (-0.34, 0.34, F + 0.012, F + 0.12)):
            cab.face([(a0, y, b0), (a1, y, b0), (a1, y, b1), (a0, y, b1)], GOLD)
        ball(cab, (0.315, y + (0.035 if y > yc else -0.035), 1.93), 0.026, GOLD, 10)
    tube(cab, [(0.315, yc - d - 0.035, 1.93), (0.315, yc + d + 0.035, 1.93)], 0.009, GOLD, 6)


def floor_and_carpet(cab):
    # herringbone parquet in the saloon, boards in the lobbies
    BL, BW = 0.36, 0.09; rnd = random.Random(11)
    def clip(poly, x0, x1, y0, y1):
        for (ax, v, keep_lo) in ((0, x0, False), (0, x1, True), (1, y0, False), (1, y1, True)):
            out = []
            for i in range(len(poly)):
                a, b = poly[i - 1], poly[i]; ia = (a[ax] <= v) if keep_lo else (a[ax] >= v); ib = (b[ax] <= v) if keep_lo else (b[ax] >= v)
                if ia != ib: k = (v - a[ax]) / (b[ax] - a[ax]); out.append((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k))
                if ib: out.append(b)
            poly = out
            if len(poly) < 3: return []
        return poly
    s2 = sqrt(0.5); Y0, Y1 = YP0 + 0.03, YP1 - 0.03; NL = int(round(BL / BW))
    R = lambda p, q: Vector(((p + q) * BW * s2 + 0.013, (p - q) * BW * s2 - 0.3))            # the pattern's own squares, turned 45 degrees
    for a in range(-20, 21):
        for b in range(-13, 13):
            for kind in (0, 1):
                p0, q0 = a + NL * b, a - NL * b + kind; dp, dq = (NL, 1) if kind == 0 else (1, NL)
                c4 = [R(p0, q0), R(p0 + dp, q0), R(p0 + dp, q0 + dq), R(p0, q0 + dq)]
                poly = clip([tuple(v) for v in c4], -XI, XI, Y0, Y1)
                if not poly: continue
                g = ((c4[1] - c4[0]) if kind == 0 else (c4[3] - c4[0])).normalized(); h = Vector((-g.y, g.x)); k = 0.72 + 0.5 * rnd.random(); ou, ov = rnd.random() * 9, rnd.random() * 9
                cab.face([(v[0], v[1], F) for v in poly], C((0.085, 0.030, 0.012), K_WOOD, k), uvs=[(v[0] * g.x + v[1] * g.y + ou, v[0] * h.x + v[1] * h.y + ov) for v in poly])
    for (ya, yb) in ((YR + WI, Y0), (Y1, YS)):                                                 # the lobbies: boards across
        n = int(round((yb - ya) / 0.11))
        for k in range(n):
            cab.part(); a, b = lerp(ya, yb, k / n), lerp(ya, yb, (k + 1) / n)
            cab.face([(-XI, a, F), (XI, a, F), (XI, b, F), (-XI, b, F)], C((0.085, 0.030, 0.012), K_WOOD, 0.8 + 0.4 * rnd.random()), grain=(1, 0, 0))
    nose = [PL.P(t, F, -WI) for t in [T_E0 + (TN - T_E0) * k / 24 for k in range(25)]]
    cab.part()
    for a, b in zip(nose, nose[1:]):
        cab.face([(0, YS, F), a, b], C((0.085, 0.030, 0.012), K_WOOD), grain=(1, 0, 0)); cab.face([(0, YS, F), (-b[0], b[1], F), (-a[0], a[1], F)], C((0.085, 0.030, 0.012), K_WOOD), grain=(1, 0, 0))
    # the runner: a red field, gold lines and a border of gold lozenges
    z = F + 0.008; y0, y1 = Y0 + 0.07, Y1 - 0.07; uv = lambda q: [(p[0], p[1]) for p in q]
    def strip(x0, x1, col, ya=y0, yb=y1):
        q = [(x0, ya, z), (x1, ya, z), (x1, yb, z), (x0, yb, z)]; cab.face(q, col, uvs=uv(q))
    for sx in (-1, 1):
        e = lambda a, b: (min(sx * a, sx * b), max(sx * a, sx * b))
        strip(*e(0.345, 0.37), CARPET_D); strip(*e(0.333, 0.345), CARPET_G); strip(*e(0.238, 0.250), CARPET_G)
        n = int((y1 - y0) / 0.083); xa, xb = e(0.250, 0.333); xm = (xa + xb) / 2
        for k in range(n):
            ya, yb = lerp(y0, y1, k / n), lerp(y0, y1, (k + 1) / n); ym = (ya + yb) / 2; dx, dy = (xb - xa) / 2 - 0.006, (yb - ya) / 2 - 0.006
            L, R_, T_, B_ = (xm - dx, ym), (xm + dx, ym), (xm, ym + dy), (xm, ym - dy)
            q = [(L[0], L[1], z), (B_[0], B_[1], z), (R_[0], R_[1], z), (T_[0], T_[1], z)]; cab.face(q, CARPET_G, uvs=uv(q))
            for tri in ([(xa, ya), (xm, ya), B_, L, (xa, ym)], [(xm, ya), (xb, ya), (xb, ym), R_, B_], [(xb, ym), (xb, yb), (xm, yb), T_, R_], [(xm, yb), (xa, yb), (xa, ym), L, T_]):
                q = [(p[0], p[1], z) for p in tri]; cab.face(q, CARPET_D, uvs=uv(q))
        q = [(sx * 0.37, y0, F), (sx * 0.37, y1, F), (sx * 0.37, y1, z), (sx * 0.37, y0, z)]; cab.face(q, CARPET_D)
    strip(-0.238, 0.238, CARPET)
    for (ya, yb) in ((y0 - 0.025, y0), (y1, y1 + 0.025)): strip(-0.37, 0.37, CARPET_G, ya, yb)
    for y in (y0 - 0.025, y1 + 0.025): cab.face([(-0.37, y, F), (0.37, y, F), (0.37, y, z), (-0.37, y, z)], CARPET_D)


def ceiling(cab):
    NA = 28
    def bar(u, v): a = -pi / 2 + pi * u; return under_roof((XI * sin(a), lerp(YR + WI, YS, v), CEIL0 + CEILH * cos(a)))
    grid(cab, bar, NA, 54, CEIL)
    nose = [PL.P(t, 0, -WI) for t in [T_E0 + (TN - T_E0) * k / 24 for k in range(25)]]; nose = [(-p[0], p[1]) for p in nose][:-1] + [(p[0], p[1]) for p in reversed(nose)]
    NR = 10
    for a, b in zip(nose, nose[1:]):
        for k in range(NR):
            r0, r1 = sin(pi / 2 * k / NR), sin(pi / 2 * (k + 1) / NR); f = lambda p, r: under_roof((p[0] * r, YS + (p[1] - YS) * r, CEIL0 + CEILH * sqrt(max(0.0, 1 - r * r))))
            cab.face([f(a, r0), f(a, r1), f(b, r1), f(b, r0)], CEIL)
    ribs = [YP0 + BAY * k / 2 for k in range(1, 8)]                                            # gilded ribs, a wider one over each pillar
    for i, y in enumerate(ribs):
        w = 0.035 if i % 2 else 0.022
        for k in range(NA):
            a, b = -pi / 2 + pi * k / NA, -pi / 2 + pi * (k + 1) / NA; q = lambda an, yy, d: (XI * sin(an) * (1 - d / XI), yy, CEIL0 + (CEILH - d) * cos(an))
            cab.face([q(a, y - w, 0.008), q(b, y - w, 0.008), q(b, y + w, 0.008), q(a, y + w, 0.008)], GOLD)
            cab.face([q(a, y - w, 0.0), q(b, y - w, 0.0), q(b, y - w, 0.008), q(a, y - w, 0.008)], GOLD_D); cab.face([q(a, y + w, 0.008), q(b, y + w, 0.008), q(b, y + w, 0.0), q(a, y + w, 0.0)], GOLD_D)
    for p in PILLAR:
        cab.push(place(0, p, CEIL0 + CEILH - 0.008) @ Matrix.Scale(1.42, 4)); chandelier(cab); cab.pop()
    for y in (YP0 - 0.55, YP1 + 0.6):                                                          # a small lamp in each lobby
        cab.push(place(0, y, min(zceil(0), roof_low(0, y) - 0.06)))
        lathe(cab, [(0.0, 0.0), (0.09, 0.0), (0.085, -0.014), (0.07, -0.02)], 16, GOLD)
        lathe(cab, [(0.07, -0.02), (0.068, -0.05), (0.045, -0.085), (0.0, -0.10)], 16, lambda i: [C(SHADE, K_LAMP, k) for k in ((0.40, 0.40, 0.58, 0.58), (0.58, 0.58, 0.66, 0.66), (0.66, 0.66, 0.72, 0.72))[i]])
        cab.pop()


def centre(body, cab, gl):
    # ---- outside ----
    for y in (-0.5, 1.7, 3.5): mushroom(body, y, ZCL1 + 0.137)
    for y in (-4.75, 4.0): mushroom(body, y, ZCL1 + 0.09, 0.6)
    pantograph(body, -2.8)
    lamp_on_nose(body, TN, 1.46, 0.150, 0.10, mirror=False); lamp_on_nose(body, TN - 0.62, 1.46, 0.062, 0.05)
    lamp_on_nose(body, TN, 3.19, 0.045, 0.03, mirror=False)
    box(body, (-1.22, YR + 0.10, 0.74), (1.22, YS, 0.95), IRON)                               # underframe
    for sx in (-1, 1): box(body, (sx * 1.29 - 0.03, YR + 0.10, 0.80), (sx * 1.29 + 0.03, YS - 0.1, 0.93), IRON)
    box(body, (-0.55, YS, 0.56), (0.55, YS + 0.55, 0.95), IRON)
    box(body, (0.60, -1.55, 0.36), (1.17, -0.15, 0.74), IRON_L); box(body, (0.60, 0.25, 0.42), (1.17, 1.75, 0.74), IRON_L); box(body, (-1.17, -1.25, 0.36), (-0.60, 1.25, 0.74), IRON_L)
    for (x, y0, y1, z0) in ((1.172, -1.55, -0.15, 0.36), (1.172, 0.25, 1.75, 0.42), (-1.172, -1.25, 1.25, 0.36)):
        for y in (y0 + 0.25, y1 - 0.25): box(body, (x - 0.004, y - 0.03, 0.55), (x + 0.004, y + 0.03, 0.60), GOLD_D)
        box(body, (min(x, x * 0.999) - 0.002, y0 + 0.06, z0 + 0.05), (max(x, x * 0.999) + 0.002, y1 - 0.06, z0 + 0.06), IRON)
    bogie(body, -BOGIE); bogie(body, BOGIE)
    tube(body, [(0, YS + NB - 0.10, 0.70), (0, YS + NB + 0.06, 0.70)], 0.05, IRON_L, 10, caps=True)   # the drawbar's end at the nose
    # the way through to the other car: a door in the back wall and a bellows round it
    y = YR + 0.03
    for sx in (-1, 1):
        e = lambda a, b: (min(sx * a, sx * b), max(sx * a, sx * b))
        (x0, x1) = e(0.0, 0.40); box(body, (x0, YR + 0.02, 0.98), (x1, YR + 0.04, ZW), TEAL, skip='lr'); cab.part()
        for (a, b, z0, z1) in ((0.26, 0.40, ZW, 3.06), (0.0, 0.26, ZW, 2.0), (0.0, 0.26, 2.9, 3.06)):
            (x0, x1) = e(a, b); box(body, (x0, YR + 0.02, z0), (x1, YR + 0.04, z1), CREAM, skip='lr')
        for (a, b, z0, z1) in ((0.26, 0.40, F, 3.06), (0.0, 0.26, F, 2.0), (0.0, 0.26, 2.9, 3.06)):
            (x0, x1) = e(a, b); box(cab, (x0, YR + 0.06, z0), (x1, YR + WI, z1), MAHOG, grain=(0, 0, 1), skip='lr')
        (x0, x1) = e(0.0, 0.26); gl.face([(x0, YR + 0.05, 2.0), (x1, YR + 0.05, 2.0), (x1, YR + 0.05, 2.9), (x0, YR + 0.05, 2.9)], GLASS)
        box(body, (sx * 0.40 - 0.03, YR - 0.02, 0.95), (sx * 0.40 + 0.03, YR + 0.0, 3.12), TEAL_D)
    box(body, (-0.43, YR - 0.02, 3.06), (0.43, YR, 3.12), TEAL_D)
    def ring(yy, g):
        hx, z0, z1, r = 0.50 + g, 0.97 - g, 3.12 + g, 0.10
        pts = []
        for (cx, cz, a0) in ((hx - r, z0 + r, -90), (hx - r, z1 - r, 0), (-hx + r, z1 - r, 90), (-hx + r, z0 + r, 180)):
            for k in range(5): a = radians(a0 + 90 * k / 4); pts.append((cx + r * cos(a), yy, cz + r * sin(a)))
        return pts
    rows = [ring(YR - 0.245 * k / 8, 0.045 if k % 2 else 0.0) for k in range(9)]
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a)): body.face([a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]], RUBBER)
    # ---- inside ----
    floor_and_carpet(cab); ceiling(cab)
    partition(cab, gl, YP0, False); partition(cab, gl, YP1, True)
    for c in BAYC:
        for sx in (-1, 1):
            cab.push(place(sx * 0.86, c, F)); table(cab); cab.push(place(sx * 0.115, 0, 0.74)); table_lamp(cab); cab.pop(); cab.pop()
            cab.push(place(sx * 0.82, c - 0.62, F)); armchair(cab); cab.pop()
            cab.push(place(sx * 0.82, c + 0.62, F, rz=pi)); armchair(cab); cab.pop()
    # the driver's desk in the nose
    cab.part(); box(cab, (-0.58, 5.20, F), (0.58, 5.52, 1.90), MAHOG, grain=(0, 0, 1)); box(cab, (-0.62, 5.16, 1.90), (0.62, 5.56, 1.935), MAHOG_L, grain=(1, 0, 0))
    cab.push(place(-0.25, 5.34, 1.935)); lathe(cab, [(0.085, 0.0), (0.085, 0.07), (0.07, 0.085), (0.0, 0.09)], 16, GOLD); tube(cab, [(0, 0, 0.09), (0, 0, 0.12), (0.13, -0.02, 0.13)], 0.011, GOLD, 6); ball(cab, (0.14, -0.02, 0.13), 0.022, MAHOG_D, 8); cab.pop()
    cab.push(place(0.27, 5.36, 1.935)); lathe(cab, [(0.06, 0.0), (0.06, 0.05), (0.0, 0.055)], 14, GOLD); tube(cab, [(0, 0, 0.05), (0, 0, 0.11)], 0.009, GOLD, 6)
    tube(cab, [(0.10 * cos(2 * pi * k / 16), 0.10 * sin(2 * pi * k / 16), 0.11) for k in range(16)], 0.009, GOLD, 6, closed=True)
    for k in range(4): a = pi * k / 4; tube(cab, [(-0.10 * cos(a), -0.10 * sin(a), 0.11), (0.10 * cos(a), 0.10 * sin(a), 0.11)], 0.005, GOLD, 4)
    cab.pop()


# =====================================================================================================================
def build_all():
    random.seed(3)
    body, cab, gl, wh = Mesh('body'), Mesh('cabin'), Mesh('glass'), Mesh('wheels')
    for M in (Matrix.Identity(4), MIR):
        for m in (body, cab, gl): m.push(M)
        side(body, cab, gl); roof_half(body)
        for m in (body, cab, gl): m.pop()
    centre(body, cab, gl); wheelset(wh)
    obs = {m.name: m.build() for m in (body, cab, gl, wh)}
    for n, o in obs.items(): print('%-7s %7d verts %7d faces %7d tris' % (n, len(o.data.vertices), len(o.data.polygons), sum(len(p.vertices) - 2 for p in o.data.polygons)))
    return obs


def material(name, glass=False):
    """For looking at it in Blender and for baking: colour from the corners; lamps give off their colour; brass is metal."""
    mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(bs.outputs[0], out.inputs['Surface'])
    if glass:
        bs.inputs['Base Color'].default_value = (0.8, 0.9, 0.9, 1); bs.inputs['Roughness'].default_value = 0.02; bs.inputs['Alpha'].default_value = 0.12; bs.inputs['Metallic'].default_value = 0.0
        return mat
    att = nt.nodes.new('ShaderNodeAttribute'); att.attribute_name = 'Col'; att.attribute_type = 'GEOMETRY'
    nt.links.new(att.outputs['Color'], bs.inputs['Base Color']); nt.links.new(att.outputs['Color'], bs.inputs['Emission Color'])
    def near(v, w):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = 'COMPARE'; n.inputs[1].default_value = v; n.inputs[2].default_value = w; nt.links.new(att.outputs['Alpha'], n.inputs[0]); return n
    lamp, cry, brass = near(K_LAMP, 0.04), near(K_CRYSTAL, 0.04), near(K_BRASS, 0.05)
    add = nt.nodes.new('ShaderNodeMath'); add.operation = 'ADD'; nt.links.new(lamp.outputs[0], add.inputs[0]); nt.links.new(cry.outputs[0], add.inputs[1])
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1.0; mul.name = 'emit'; nt.links.new(add.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], bs.inputs['Emission Strength']); nt.links.new(brass.outputs[0], bs.inputs['Metallic'])
    gl = near(K_GLOSS, 0.04); rough = nt.nodes.new('ShaderNodeMapRange'); rough.inputs['To Min'].default_value = 0.55; rough.inputs['To Max'].default_value = 0.12
    g2 = nt.nodes.new('ShaderNodeMath'); g2.operation = 'ADD'; nt.links.new(gl.outputs[0], g2.inputs[0]); nt.links.new(brass.outputs[0], g2.inputs[1]); nt.links.new(g2.outputs[0], rough.inputs['Value'])
    nt.links.new(rough.outputs['Result'], bs.inputs['Roughness'])
    gh = nt.nodes.new('ShaderNodeMath'); gh.operation = 'MULTIPLY'; gh.inputs[1].default_value = 0.0; gh.name = 'ghost'; nt.links.new(add.outputs[0], gh.inputs[0])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(gh.outputs[0], mx.inputs[0]); nt.links.new(bs.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])
    return mat


def cycles(sc, samples):
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for dv in prefs.devices: dv.use = dv.type == 'METAL'
        sc.cycles.device = 'GPU'
    except Exception as ex: print('cycles on CPU:', ex)
    sc.cycles.samples = samples; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4; sc.cycles.sample_clamp_indirect = 8.0; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False


def dusk_world(sc, strength=1.0):
    w = bpy.data.worlds.new('dusk'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground'); geo = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(geo.outputs['Generated'], sep.inputs[0]); mp.inputs['From Min'].default_value = -1; mp.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mp.inputs['Value']); nt.links.new(mp.outputs['Result'], ramp.inputs['Factor'])
    e = ramp.color_ramp.elements; e[0].position = 0.0; e[0].color = (0.02, 0.10, 0.13, 1); e[1].position = 1.0; e[1].color = (0.03, 0.03, 0.16, 1)
    for pos, colr in ((0.49, (0.03, 0.12, 0.16, 1)), (0.51, (0.55, 0.20, 0.16, 1)), (0.60, (0.22, 0.09, 0.24, 1))):
        el = ramp.color_ramp.elements.new(pos); el.color = colr
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = strength; nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    return bg


LAMPS = []          # (place, colour, watts, size): the lights the baking uses, where the lamps are
def lamp_rig(sc):
    def add(p, col, w, r):
        L = bpy.data.lights.new('l', 'POINT'); L.energy = w; L.color = col; L.shadow_soft_size = r; o = bpy.data.objects.new('l', L); o.location = p; sc.collection.objects.link(o); return o
    out = []
    for p in PILLAR: out.append(add((0, p, CEIL0 + CEILH - 0.31), (1.0, 0.70, 0.40), 20, 0.12))
    for c in BAYC:
        for sx in (-1, 1): out.append(add((sx * 0.975, c, F + 0.74 + 0.33), (1.0, 0.58, 0.22), 5.0, 0.03))
    for p in PILLAR:
        for sx in (-1, 1): out.append(add((sx * (XI - 0.105), p, 2.70 + 0.11), (1.0, 0.70, 0.40), 2.4, 0.02))
    for y in (YP0 - 0.55, YP1 + 0.6): out.append(add((0, y, zceil(0) - 0.16), (1.0, 0.72, 0.42), 7, 0.06))
    return out


def preview(sc, obs, path, cam_pos, cam_at, lens=28, res=(1280, 720), samples=48, exposure=0.0):
    cam = bpy.data.cameras.new('cam'); cam.lens = lens; cam.clip_start = 0.02; co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co)
    co.location = cam_pos; co.rotation_euler = (Vector(cam_at) - Vector(cam_pos)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    cycles(sc, samples); sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = path
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = exposure
    bpy.ops.render.render(write_still=True); bpy.data.objects.remove(co)


if __name__ == '__main__':
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.unit_settings.system = 'METRIC'
    obs = build_all(); print('built in %.1f s' % (time.time() - t0))
    for n, o in obs.items(): o.data.materials.append(material(n, glass=(n == 'glass')))
    obs['glass'].visible_shadow = False
    bg = dusk_world(sc, 1.0); rig = lamp_rig(sc)
    for i, y in enumerate((-BOGIE - AXLE, -BOGIE + AXLE, BOGIE - AXLE, BOGIE + AXLE)):          # wheels in place for the pictures only
        o = bpy.data.objects.new('w%d' % i, obs['wheels'].data); o.location = (0, y, WHEEL_R); sc.collection.objects.link(o); obs['w%d' % i] = o
    obs['wheels'].hide_render = True
    if opt('--preview'):
        p = opt('--preview'); base = p[:-4]
        sun = bpy.data.lights.new('key', 'SUN'); sun.energy = 2.2; sun.color = (1.0, 0.92, 0.85); so = bpy.data.objects.new('key', sun); sc.collection.objects.link(so)
        so.rotation_euler = Vector((0.5, 0.75, 0.6)).to_track_quat('Z', 'Y').to_euler(); bg.inputs['Strength'].default_value = 2.5
        me = bpy.data.meshes.new('ground'); me.from_pydata([(-60, -60, -0.15), (60, -60, -0.15), (60, 60, -0.15), (-60, 60, -0.15)], [], [[0, 1, 2, 3]]); go = bpy.data.objects.new('ground', me); sc.collection.objects.link(go)
        views = {'ext': ((7.5, 12.5, 3.0), (0.2, 1.0, 1.9), 35, 0.0), 'side': ((16, 0, 2.2), (0, 0, 2.0), 50, 0.0), 'rear': ((-6.5, -11.5, 3.6), (0, -2, 2.0), 35, 0.0),
                 'in': ((0.0, -3.9, 2.47), (0.0, 2.0, 2.25), 16, 0.6), 'seat': ((0.25, -2.2, 2.15), (1.3, 0.6, 2.0), 20, 0.6), 'bogie': ((3.2, 5.6, 0.9), (1.0, 3.6, 0.6), 40, 0.5)}
        for k in (opt('--views', 'ext,in')).split(','):
            cp, ca, lens, ex = views[k]; so.hide_render = k in ('in', 'seat'); go.hide_render = k in ('in', 'seat')
            preview(sc, obs, base + '-' + k + '.png', cp, ca, lens, samples=int(opt('--samples', 48)), exposure=ex)
        bpy.data.objects.remove(so); bpy.data.objects.remove(go)
    if '--export' in ARGS or '--bake' in ARGS:
        import trambake; importlib.reload(trambake); trambake.run(sc, obs, rig, bg, ROOT, cycles, bake='--bake' in ARGS, size=int(opt('--size', 2048)), samples=int(opt('--samples', 256)))
    print('done in %.1f s' % (time.time() - t0))
