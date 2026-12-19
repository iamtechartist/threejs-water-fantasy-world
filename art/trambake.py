# Writes the car for the page: public/models/car.glb, and with `bake` the saloon's light as a map
# (car_lm.png -> car_lm.webp, stored as the cube root of light / lightScale) and car.json.
# The saloon's light is still: its own lamps and a little dusk through the windows.
import bpy, os, json, time, math, shutil, subprocess
import numpy as np


def only(ob):
    for o in bpy.context.scene.objects:
        try: o.select_set(False)
        except Exception: pass
    ob.select_set(True); bpy.context.view_layer.objects.active = ob


def face_the_room(ob, others, rig):
    """Turn every surface to the side the lamps light. The light is baked on the side a face looks to, so a ceiling
    looking up at the roof, or a curtain looking out of the window, would come out black. Each joined piece is first
    made to agree with itself, then turned as a whole to the side that sees more of the lamps; a piece no lamp reaches
    is turned to face the middle of the room."""
    import bmesh
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.faces.ensure_lookup_table()
    col = bm.loops.layers.float_color.get('Col')
    def shade(f):                                                 # lamp shades and crystal let the light through
        k = f.loops[0][col][3] if col else 0.0
        return abs(k - 0.3) < 0.04 or abs(k - 0.7) < 0.04
    verts = [v.co.copy() for v in bm.verts]; polys = [[v.index for v in f.verts] for f in bm.faces if not shade(f)]
    for o in others:
        n0 = len(verts); verts += [v.co.copy() for v in o.data.vertices]; polys += [[n0 + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    lamps = [(o.location.copy(), o.data.energy, o.data.shadow_soft_size) for o in rig]
    seen = set(); flipped = 0; islands = 0; dark = 0
    for f0 in bm.faces:
        if f0.index in seen: continue
        isl = [f0]; seen.add(f0.index); k = 0
        while k < len(isl):
            for e in isl[k].edges:
                for g in e.link_faces:
                    if g.index not in seen: seen.add(g.index); isl.append(g)
            k += 1
        islands += 1; lit = 0.0; room = 0.0; step = max(1, len(isl) // 240)
        for f in isl[::step]:
            c = f.calc_center_median(); n = f.normal
            if n.length < 0.5: continue
            ar = f.calc_area()
            for (L, e, r) in lamps:
                d = L - c; dist = d.length
                if dist > 4.5 or dist < r + 0.02: continue
                d /= dist; cs = n.dot(d)
                if abs(cs) < 0.05: continue
                if tree.ray_cast(c + d * 4e-3 + n * (2e-3 if cs > 0 else -2e-3), d, dist - r - 0.02)[0] is None: lit += ar * e * cs / (dist * dist)
            room += ar * n.dot(Vector((0.0, c.y, 2.3)) - c)        # toward the middle of the room
        if lit == 0.0: dark += 1
        if lit < 0.0 or (lit == 0.0 and room < 0.0):
            for f in isl: f.normal_flip()
            flipped += len(isl)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()
    print('%s: %d pieces (%d that no lamp reaches), %d faces turned to the light' % (ob.name, islands, dark, flipped))


def dilate(rgb, valid, steps):
    rgb = rgb.copy(); valid = valid.copy()
    for _ in range(steps):
        if valid.all(): break
        acc = np.zeros_like(rgb); cnt = np.zeros(valid.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            v = np.roll(valid, (dy, dx), (0, 1)); c = np.roll(rgb, (dy, dx), (0, 1)); acc += c * v[..., None]; cnt += v
        new = (~valid) & (cnt > 0); rgb[new] = acc[new] / cnt[new][:, None]; valid = valid | new
    return rgb, valid


def run(sc, obs, rig, bg, ROOT, cycles, bake=False, size=2048, samples=256):
    out = os.path.join(ROOT, 'public', 'models'); os.makedirs(out, exist_ok=True)
    body, cabin, glass, wheels = obs['body'], obs['cabin'], obs['glass'], obs['wheels']
    info = {'model': 'car.glb'}
    t0 = time.time()
    if bake:
        face_the_room(cabin, [body], rig)
        me = cabin.data; lm = me.uv_layers.new(name='lm'); me.uv_layers.active = lm; lm.active_render = True; only(cabin)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=2.0 / size, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        print('unwrapped in %.1f s' % (time.time() - t0)); t0 = time.time()
        glass.hide_render = True; bg.inputs['Strength'].default_value = 0.55
        for n, o in obs.items():
            if n.startswith('w'): o.hide_render = True
        mat = cabin.data.materials[0]; nt = mat.node_tree; nt.nodes['emit'].inputs[1].default_value = 0.0; nt.nodes['ghost'].inputs[1].default_value = 1.0
        body.data.materials[0].node_tree.nodes['emit'].inputs[1].default_value = 0.0
        cycles(sc, samples); sc.cycles.use_denoising = False; sc.cycles.sample_clamp_direct = 30.0; sc.cycles.sample_clamp_indirect = 6.0
        img = bpy.data.images.new('lm', size, size, alpha=True, float_buffer=True)
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
        for n in nt.nodes: n.select = False
        tex.select = True; nt.nodes.active = tex
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=4, margin_type='EXTEND', use_clear=True, target='IMAGE_TEXTURES')
        print('light map baked in %.1f s' % (time.time() - t0)); t0 = time.time()
        px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(size, size, 4)
        valid = px[..., 3] > 0.5; rgb = px[..., :3]
        scale = float(np.percentile(rgb[valid].max(axis=1), 99.0)); used = float(valid.mean())
        rgb, v2 = dilate(rgb, valid, 24); rgb[~v2] = rgb[valid].mean(axis=0)
        for _ in range(2):
            for ax in (0, 1): rgb = 0.25 * np.roll(rgb, 1, ax) + 0.5 * rgb + 0.25 * np.roll(rgb, -1, ax)
        enc = np.cbrt(np.clip(rgb / scale, 0, 1))
        o8 = bpy.data.images.new('lm8', size, size, alpha=False); o8.colorspace_settings.name = 'Non-Color'
        o8.pixels.foreach_set(np.concatenate([enc, np.ones((size, size, 1), np.float32)], axis=2).ravel())
        png = os.path.join(out, 'car_lm.png'); o8.filepath_raw = png; o8.file_format = 'PNG'; o8.save()
        ff = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
        subprocess.run([ff, '-loglevel', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '92', os.path.join(out, 'car_lm.webp')], check=True); os.remove(png)
        print('light map: scale %.3f, %.0f%% of the sheet used, mean %.3f' % (scale, used * 100, float(rgb[valid].mean())))
        info.update({'lightmap': 'car_lm.webp', 'lightScale': scale})
    # ---- write ----
    keep = (body, cabin, glass, wheels); wheels.hide_render = False
    for o in sc.objects:
        try: o.select_set(o in keep)
        except Exception: pass
    for o in keep: o.data.materials.clear(); o.data.color_attributes.active_color = o.data.color_attributes['Col']
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    raw = os.path.join(ROOT, 'art', 'raw', 'car_raw.glb'); os.makedirs(os.path.dirname(raw), exist_ok=True)
    kw = dict(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_materials='NONE',
              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_normals=True, export_texcoords=True,
              export_animations=False, export_cameras=False, export_lights=False)
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props or k == 'filepath'})
    old = {}
    try: old = json.load(open(os.path.join(out, 'car.json')))
    except Exception: pass
    if not bake: info = {**old, **info}
    json.dump(info, open(os.path.join(out, 'car.json'), 'w'))
    # pack it for the page: meshopt, 14-bit places, 15-bit light-map coordinates
    node = shutil.which('node') or os.path.expanduser('~/.local/node/bin/node'); pack = os.path.join(ROOT, 'art', 'pack.mjs')
    subprocess.run([node, pack, raw, os.path.join(out, 'car.glb'), '--color', '12', '--uv', '15'], check=True)
    print('exported %.2f MB raw, %.2f MB packed' % (os.path.getsize(raw) / 1e6, os.path.getsize(os.path.join(out, 'car.glb')) / 1e6))
