# =====================================================================
# "O MNIE": the LOST MEDIA clinic, built and baked for the web (Blender 5.x, Cycles).
#
#   blender -b --factory-startup --python scripts/clinic/build-clinic.py -- [samples]
#
# Head space (like the studio): the head at the origin, the floor at z = -0.68 (the back of
# the DVD box, S7), the camera on -Y. glTF turns Blender (x, y, z) into three (x, z, -y), so
# the export lands in the studio's coordinates as it is.
#
# Inputs (not in git, see art/): art/polyhaven/<model>/<model>_1k.gltf, the concrete texture,
# public/tv/models/Television_01. Outputs (art/clinic/out, then scripts/clinic/pack.mjs):
#   clinic.glb             ClinicRoom (props, lightmap UVs), Capsule (its metal), Screen_*, Tube
#   clinic-room.png        the props' baked colour + light (2048)
#   clinic-capsule.png     the capsule's baked colour + light (1024)
#   clinic-floor.png       light on the floor (no colour; the concrete is tiled at runtime)
#   pad-dots.bin           dots on the Poly Haven gamepad, coloured by its texture
# =====================================================================
import bpy, bmesh, sys, os, math, random, struct
import numpy as np
from mathutils import Vector, Euler, Matrix

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = os.path.join(ROOT, "art", "clinic", "out")
os.makedirs(OUT, exist_ok=True)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(argv[0]) if argv else 256

FLOOR_Z = -0.68
S = 0.8  # the props' scale: the room sits round a real-size head on a 0.68 m floor
# the floor = the DVD box: x +-2.36, three z in [-5.75, 0.92] -> Blender y in [-0.92, 5.75]
FX, FY0, FY1 = 2.36, -0.92, 5.75

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
PROPS, CAPSULE, WIRES = [], [], []  # (wires: long and black, no texture: they'd hog the atlas)


def gl(aid):
    if aid == "Television_01":
        return os.path.join(ROOT, "public/tv/models/Television_01/Television_01_1k.gltf")
    return os.path.join(ROOT, f"art/polyhaven/{aid}/{aid}_1k.gltf")


def bbox(objs):
    bpy.context.view_layer.update()
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in objs:
        if o.type != 'MESH':
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
    return mn, mx


def prop(aid, x, y, z=None, rot=0.0, scale=1.0, decimate=None):
    """a Poly Haven model, centred on (x, y), its base at z (default: the floor), turned rot deg"""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gl(aid))
    new = [o for o in bpy.data.objects if o not in before]
    # flatten: apply every transform, drop empties / armatures (the lamp is rigged)
    for o in new:
        if o.type == 'MESH':
            mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
            for m in list(o.modifiers):
                o.modifiers.remove(m)
    for o in [o for o in new if o.type != 'MESH']:
        bpy.data.objects.remove(o)
    meshes = [o for o in new if o.name in bpy.data.objects and bpy.data.objects[o.name].type == 'MESH']
    mn, mx = bbox(meshes)
    c = (mn + mx) / 2
    sc = S * scale
    rz = Euler((0, 0, math.radians(rot))).to_matrix().to_4x4()
    base = FLOOR_Z if z is None else z
    for o in meshes:
        o.matrix_world = (
            Matrix.Translation(Vector((x, y, base)))
            @ rz
            @ Matrix.Scale(sc, 4)
            @ Matrix.Translation(Vector((-c.x, -c.y, -mn.z)))
            @ o.matrix_world
        )
    bpy.context.view_layer.update()
    total = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in meshes)
    for o in meshes:
        o.data = o.data.copy()  # (shared meshes: decimating one must not hit the other)
        if decimate and total > decimate:
            d = o.modifiers.new("dec", 'DECIMATE'); d.ratio = decimate / total
    PROPS.extend(meshes)
    top = max(bbox(meshes)[1].z, base)
    return meshes, top


def mat_basic(name, color, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def mat_emit(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (*color, 1); e.inputs[1].default_value = strength
    o = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(e.outputs[0], o.inputs[0])
    return m


def add_obj(o, mat, bucket):
    o.data.materials.clear(); o.data.materials.append(mat)
    bucket.append(o)
    return o


# ---------------------------------------------------------------- floor (for the light bake)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, (FY0 + FY1) / 2, FLOOR_Z))
floor = bpy.context.active_object; floor.name = "Floor"
floor.scale = (FX * 2, FY1 - FY0, 1)
bpy.ops.object.transform_apply(scale=True)
fm = bpy.data.materials.new("concrete"); fm.use_nodes = True
nt = fm.node_tree; b = nt.nodes["Principled BSDF"]
tex = os.path.join(ROOT, "art/polyhaven/concrete_floor_worn_001/textures/concrete_floor_worn_001_")
img_diff = bpy.data.images.load(tex + "diff_1k.jpg")
tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (FX * 2 / 1.0, (FY1 - FY0) / 1.0, 1)
nt.links.new(tc.outputs["UV"], mp.inputs[0])
dn = nt.nodes.new("ShaderNodeTexImage"); dn.image = img_diff; nt.links.new(mp.outputs[0], dn.inputs[0]); nt.links.new(dn.outputs[0], b.inputs["Base Color"])
b.inputs["Roughness"].default_value = 0.55
floor.data.materials.append(fm)

# ---------------------------------------------------------------- the props (cover layout)
CONSOLE = Vector((-0.9, 1.75))
_, cart_top = prop("industrial_storage_cart", CONSOLE.x, CONSOLE.y, decimate=5000)
SCREENS = []
for x, rot in [(CONSOLE.x - 0.18, 8), (CONSOLE.x + 0.18, -4)]:
    tv, _ = prop("television_02", x, CONSOLE.y - 0.02, z=cart_top, rot=rot, decimate=2300)
    SCREENS.append((x, CONSOLE.y - 0.02, cart_top, rot, 0.4 * S, 0.35 * S, 0.411 * S))
_, tc_top = prop("tool_cart", 1.2, 1.0, rot=-18, decimate=6000)
prop("chemistry_set", 1.15, 1.04, z=tc_top - 0.01, rot=-18, scale=0.85, decimate=4500)
prop("retro_multimeter", 1.55, 0.9, z=tc_top - 0.01, rot=-40, decimate=2000)
prop("desk_lamp_arm_01", 0.82, 1.12, z=tc_top - 0.01, rot=160, decimate=3500)
BED = Vector((-1.2, 0.25))
bed, _ = prop("old_bed_frame", BED.x, BED.y, rot=8, decimate=8000)
bpy.context.view_layer.update()
bo = bed[0]
zs = [(bo.matrix_world @ v.co).z for v in bo.data.vertices
      if abs((bo.matrix_world @ v.co).y - BED.y) < 0.4 and abs((bo.matrix_world @ v.co).x - BED.x) < 0.2]
base_z = max([z for z in zs if z < FLOOR_Z + 0.6] or [FLOOR_Z + 0.4])
sheet_m = mat_basic("sheet", (0.78, 0.82, 0.82), rough=0.85)
# the mattress sits inside the frame: the bed is centred on BED (prop() centres its bounding
# box), the frame is 0.905 x 2.0 m before the 0.8 scale; inside the rails and the head / foot
# boards that leaves ~0.62 x 1.46 (checked in a workbench render: no part pokes through)
mw, ml = 0.905 * S - 0.1, 2.0 * S - 0.14
print("MATTRESS", round(mw, 3), round(ml, 3), "base", round(base_z, 3))
# (made at the origin, then placed: transform_apply bakes the location in too, and the 8 degrees
# would then turn it round the scene's origin instead of the bed: 16 cm off, through the rails)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
sheet = bpy.context.active_object; sheet.name = "sheet"; sheet.scale = (mw, ml, 0.08)
bpy.ops.object.transform_apply(scale=True)
sheet.location = (BED.x, BED.y, base_z + 0.045); sheet.rotation_euler = (0, 0, math.radians(8))
bv = sheet.modifiers.new("b", 'BEVEL'); bv.width = 0.03; bv.segments = 2
sd = sheet.modifiers.new("s", 'SUBSURF'); sd.levels = 2; sd.render_levels = 2
txw = bpy.data.textures.new("wr", 'CLOUDS'); txw.noise_scale = 0.16
ds = sheet.modifiers.new("d", 'DISPLACE'); ds.texture = txw; ds.strength = 0.012
add_obj(sheet, sheet_m, PROPS)
prop("metal_office_desk", -1.98, -0.15, rot=90, decimate=3000)
desk_top = FLOOR_Z + 0.788 * S
prop("classic_laptop", -1.95, -0.3, z=desk_top, rot=-70, decimate=2500)
prop("industrial_pipe_lamp", -2.02, 0.28, z=desk_top, rot=-30, decimate=1800)
prop("SchoolChair_01", 0.82, -0.38, rot=-30, decimate=2500)
prop("metal_stool_02", 1.72, -0.3, decimate=2200)
SMALL = (-0.62, -0.5, 14, 0.75)
prop("Television_01", SMALL[0], SMALL[1], rot=SMALL[2], scale=SMALL[3], decimate=2500)
TUBE_Z = 1.42
fl, _ = prop("mounted_fluorescent_lights", 0.0, 0.0, z=TUBE_Z, decimate=2500)

chain_m = mat_basic("chain", (0.05, 0.05, 0.05), rough=0.4, metal=1.0)
cab_m = mat_basic("cable", (0.015, 0.015, 0.015), rough=0.35)
for dx in (-0.3, 0.3):
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.0035, depth=3.0, location=(dx, 0.0, TUBE_Z + 1.5))
    add_obj(bpy.context.active_object, chain_m, WIRES)
# cables on the floor: random walks between the props (kept on the floor slab)
rnd = random.Random(7)
def cable(points, r, name):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1
    cu.resolution_u = 6
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(points) - 1)
    for bp, co in zip(sp.bezier_points, points):
        bp.co = co; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new(name, cu); scene.collection.objects.link(ob); cu.materials.append(cab_m)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.convert(target='MESH'); ob.select_set(False)
    WIRES.append(ob)
for k in range(12):
    p = Vector((rnd.uniform(-1.6, 1.6), rnd.uniform(-0.5, 1.9), 0.0))
    pts = []
    ang = rnd.uniform(0, 6.28)
    for i in range(7):
        ang += rnd.uniform(-1.2, 1.2)
        p = p + Vector((math.cos(ang), math.sin(ang), 0)) * rnd.uniform(0.2, 0.42)
        p.x = max(-FX + 0.1, min(FX - 0.1, p.x)); p.y = max(FY0 + 0.15, min(FY1 - 0.2, p.y))
        pts.append((p.x, p.y, FLOOR_Z + 0.005))
    cable(pts, 0.004 + rnd.random() * 0.003, f"cab{k}")
# three cables from the capsule's base to the console
for i in range(3):
    a = math.radians(110 + i * 14)
    cable([(math.cos(a) * 0.3, math.sin(a) * 0.3, FLOOR_Z + 0.006), (-0.35 - i * 0.08, 0.9 + i * 0.05, FLOOR_Z + 0.006),
           (CONSOLE.x + 0.1 * i, CONSOLE.y - 0.35, FLOOR_Z + 0.006)], 0.006, f"capcab{i}")
for x, y in ((-1.1, 1.4), (0.75, 1.5)):  # wires hanging from the dark, like on the cover
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.003, depth=3.5, location=(x, y, 1.1))
    add_obj(bpy.context.active_object, cab_m, WIRES)

# ---------------------------------------------------------------- the capsule (its metal is baked)
CAP_R = 0.22  # (the glass: a specimen tube round a real-size head, its edges inside the hold's frame)
steel = mat_basic("cap_steel", (0.17, 0.19, 0.19), rough=0.45, metal=0.85)
dark = mat_basic("cap_dark", (0.03, 0.035, 0.04), rough=0.5, metal=0.6)
def cyl(name, r, z0, z1, mat, verts=64, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=z1 - z0, location=(0, 0, (z0 + z1) / 2))
    o = bpy.context.active_object; o.name = name
    if bevel:
        m = o.modifiers.new("b", 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'
    bpy.ops.object.shade_smooth_by_angle()
    return add_obj(o, mat, CAPSULE)
G0, G1 = -0.34, 0.32  # the glass (runtime)
cyl("cap_foot", CAP_R + 0.08, FLOOR_Z, FLOOR_Z + 0.04, dark, bevel=0.01)
cyl("cap_base", CAP_R + 0.03, FLOOR_Z + 0.04, G0 - 0.03, steel, bevel=0.012)
cyl("cap_band", CAP_R + 0.045, G0 - 0.045, G0, dark, bevel=0.006)
cyl("cap_grille", CAP_R - 0.02, G0 - 0.005, G0 + 0.004, dark)
cyl("cap_lid_ring", CAP_R + 0.03, G1, G1 + 0.035, dark, bevel=0.006)
cyl("cap_lid", CAP_R + 0.012, G1 + 0.03, G1 + 0.14, steel, bevel=0.02)
cyl("cap_lid_top", 0.11, G1 + 0.14, G1 + 0.19, dark, bevel=0.01)
for i, a in enumerate((math.pi / 2, math.radians(205), math.radians(335))):
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.008, depth=G1 - G0 + 0.03,
                                        location=(math.cos(a) * (CAP_R + 0.022), math.sin(a) * (CAP_R + 0.022), (G0 + G1) / 2))
    add_obj(bpy.context.active_object, dark, CAPSULE)
bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.05, -CAP_R - 0.032, -0.52))
o = bpy.context.active_object; o.scale = (0.14, 0.012, 0.06); bpy.ops.object.transform_apply(scale=True); add_obj(o, dark, CAPSULE)
for i in range(3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.07 + i * 0.028, -CAP_R - 0.04, -0.52))
    o = bpy.context.active_object; o.scale = (0.013, 0.028, 0.02); bpy.ops.object.transform_apply(scale=True); add_obj(o, steel, CAPSULE)
for i, (dx, dy) in enumerate([(-0.045, 0.02), (0.05, -0.01), (0.0, 0.06)]):  # cables up into the dark
    cable([(dx, dy, G1 + 0.17), (dx * 4 - 0.08, dy * 3 + 0.18, G1 + 0.8), (dx * 8 - 0.25 * i, 0.5, 3.6)], 0.006, f"lidcab{i}")
# the glass: only an occluder-free stand-in for the bake (it is drawn at runtime)

# ---------------------------------------------------------------- emitters (drawn at runtime too)
screen_m = mat_emit("screen", (0.55, 0.95, 1.0), 2.0)
EMIT = []
def screen_plane(name, x, y, z0, rot, w, d, h, sx, sh, off_x=-0.035):
    ang = math.radians(rot)
    bpy.ops.mesh.primitive_plane_add(size=1)
    p = bpy.context.active_object; p.name = name
    p.scale = (sx, sh, 1); bpy.ops.object.transform_apply(scale=True)
    p.rotation_euler = (math.pi / 2, 0, ang)
    off = Vector((off_x * S, -d / 2 - 0.004, 0)); off.rotate(Euler((0, 0, ang)))
    p.location = (x + off.x, y + off.y, z0 + h * 0.52)
    EMIT.append(add_obj(p, screen_m, []))
for i, (x, y, z0, rot, w, d, h) in enumerate(SCREENS):
    screen_plane(f"Screen_{i}", x, y, z0, rot, w, d, h, 0.24 * S, 0.19 * S)
sc = S * SMALL[3]
screen_plane("Screen_2", SMALL[0], SMALL[1], FLOOR_Z, SMALL[2], 0.6 * sc, 0.47 * sc, 0.457 * sc, 0.34 * sc, 0.26 * sc, off_x=-0.03 * SMALL[3])
tube_m = mat_emit("tube", (0.86, 1.0, 1.0), 6.0)
bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.011, depth=0.66, location=(0, 0, TUBE_Z - 0.012), rotation=(0, math.pi / 2, 0))
tube = bpy.context.active_object; tube.name = "Tube"; EMIT.append(add_obj(tube, tube_m, []))

# ---------------------------------------------------------------- lights (for the bake)
bpy.ops.object.light_add(type='AREA', location=(0, 0, TUBE_Z - 0.05))
L = bpy.context.active_object; L.data.shape = 'RECTANGLE'; L.data.size = 0.7; L.data.size_y = 0.25
L.data.energy = 150; L.data.color = (0.82, 1.0, 1.0); L.data.spread = math.radians(80)
bpy.ops.object.light_add(type='POINT', location=(0, 0, G0 + 0.2))
L = bpy.context.active_object; L.data.energy = 7; L.data.color = (0.55, 0.95, 1.0); L.data.shadow_soft_size = 0.2
for loc, e in [((0.86, 1.05, tc_top + 0.55), 16), ((-2.02, 0.28, desk_top + 0.3), 12)]:
    bpy.ops.object.light_add(type='POINT', location=loc)
    L = bpy.context.active_object; L.data.energy = e; L.data.shadow_soft_size = 0.05; L.data.color = (0.9, 1.0, 1.0)
for (x, y, z0, rot, w, d, h) in SCREENS:
    bpy.ops.object.light_add(type='AREA', location=(x, y - d / 2 - 0.05, z0 + h * 0.5))
    L = bpy.context.active_object; L.data.size = 0.2; L.data.energy = 6; L.data.color = (0.55, 0.95, 1.0)
    L.rotation_euler = (math.radians(90), 0, math.radians(rot))
bpy.ops.object.light_add(type='AREA', location=(-2.2, -2.4, 1.9))
L = bpy.context.active_object; L.data.size = 3; L.data.energy = 14; L.data.color = (0.6, 0.9, 1.0)
L.rotation_euler = (math.radians(55), 0, math.radians(-45))
bpy.ops.object.light_add(type='AREA', location=(0.4, 4.0, 1.6))
L = bpy.context.active_object; L.data.size = 2; L.data.energy = 14; L.data.color = (0.6, 0.95, 1.0)
L.rotation_euler = (math.radians(-55), 0, 0)
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)

# ---------------------------------------------------------------- render settings
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = t; break
    except Exception:
        pass
prefs.get_devices()
for dv in prefs.devices: dv.use = True
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'Standard'

# ---------------------------------------------------------------- join + unwrap
def apply_and_join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')  # applies modifiers
    bpy.ops.object.join()
    j = bpy.context.active_object; j.name = name
    return j

def lightmap_uv(obj, margin):
    me = obj.data
    lm = me.uv_layers.new(name="Lightmap")
    me.uv_layers.active = lm
    for uv in me.uv_layers:
        uv.active_render = uv.name != "Lightmap"
    if not any(uv.active_render for uv in me.uv_layers):
        lm.active_render = True
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    # (smart_project + pack left 97% of the atlas empty on these meshes; lightmap_pack fills it)
    bpy.ops.uv.lightmap_pack(PREF_CONTEXT='ALL_FACES', PREF_PACK_IN_ONE=True, PREF_NEW_UVLAYER=False,
                             PREF_BOX_DIV=12, PREF_MARGIN_DIV=margin)
    bpy.ops.object.mode_set(mode='OBJECT')

room = apply_and_join(PROPS, "ClinicRoom")
cap = apply_and_join(CAPSULE, "Capsule")
wires = apply_and_join(WIRES, "ClinicWires")
for o in (room, cap):
    o.data.materials  # (keep their own materials for the bake)
print("TRIS room", sum(len(p.vertices) - 2 for p in room.data.polygons), "capsule", sum(len(p.vertices) - 2 for p in cap.data.polygons))
lightmap_uv(room, 0.25)
lightmap_uv(cap, 0.35)
# the floor's own UV (0..1 over the slab) is its lightmap UV already

# ---------------------------------------------------------------- bake
def bake(obj, size, path, with_color=True):
    img = bpy.data.images.new(os.path.basename(path), size, size, float_buffer=True)
    for m in obj.data.materials:
        if not m.use_nodes:
            m.use_nodes = True
        n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img
        for x in m.node_tree.nodes: x.select = False
        n.select = True; m.node_tree.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    scene.render.bake.margin = 6
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = with_color
    bpy.ops.object.bake(type='DIFFUSE')
    # the floor's light runs past 1 under the tube: stored at half (the shader doubles it)
    scene.view_settings.exposure = 0.0 if with_color else -1.0
    img.filepath_raw = path
    img.save_render(path, scene=scene)  # through the view transform: display values, like the renders
    scene.view_settings.exposure = 0.0
    print("BAKED", path)

bake(room, 2048, os.path.join(OUT, "clinic-room.png"))
bake(cap, 1024, os.path.join(OUT, "clinic-capsule.png"))
bake(floor, 1024, os.path.join(OUT, "clinic-floor.png"), with_color=False)

# ---------------------------------------------------------------- export (geometry + UV only)
for o in (room, cap):
    me = o.data
    for uv in [u for u in me.uv_layers if u.name != "Lightmap"]:
        me.uv_layers.remove(uv)
    o.data.materials.clear()
    o.data.materials.append(bpy.data.materials.new(o.name + "_baked"))
for o in EMIT + [wires]:
    for uv in list(o.data.uv_layers):
        o.data.uv_layers.remove(uv) if o is wires else None
    o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new(o.name + "_m"))
bpy.ops.object.select_all(action='DESELECT')
for o in [room, cap, wires] + EMIT:
    o.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "art", "clinic", "clinic-baked.blend"))
# unlit, baked: no normals; Draco (three ships the decoder: DRACO_GLTF_CONFIG)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "clinic.glb"), use_selection=True, export_format='GLB',
                          export_normals=False, export_texcoords=True, export_materials='PLACEHOLDER',
                          export_yup=True, export_apply=True,
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                          export_draco_position_quantization=14, export_draco_texcoord_quantization=12)
print("EXPORTED")

# ---------------------------------------------------------------- the pad's dots (from the real model)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=gl("gamepad"))
gp = [o for o in bpy.data.objects if o.type == 'MESH'][0]
me = gp.data; me.calc_loop_triangles()
tris = np.array([t.vertices[:] for t in me.loop_triangles]); loops = np.array([t.loops[:] for t in me.loop_triangles])
V = np.array([v.co[:] for v in me.vertices]); UV = np.array([d.uv[:] for d in me.uv_layers[0].data])
A, B, C = V[tris[:, 0]], V[tris[:, 1]], V[tris[:, 2]]
cen = (A + B + C) / 3
area = 0.5 * np.linalg.norm(np.cross(B - A, C - A), axis=1)
keep = cen[:, 1] < -0.155  # the body (NES-style); further +Y is the coiled cable
pr = area * keep; pr /= pr.sum()
rng = np.random.default_rng(5)
N = 16000
ti = rng.choice(len(tris), N, p=pr)
u = rng.random(N); v = rng.random(N); fl_ = u + v > 1; u[fl_] = 1 - u[fl_]; v[fl_] = 1 - v[fl_]; w = 1 - u - v
P = A[ti] * w[:, None] + B[ti] * u[:, None] + C[ti] * v[:, None]
UVs = UV[loops[ti, 0]] * w[:, None] + UV[loops[ti, 1]] * u[:, None] + UV[loops[ti, 2]] * v[:, None]
img = next(n.image for n in gp.active_material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'diff' in n.image.name.lower())
iw, ih = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(ih, iw, 4)
col = px[np.clip((UVs[:, 1] % 1) * ih, 0, ih - 1).astype(int), np.clip((UVs[:, 0] % 1) * iw, 0, iw - 1).astype(int), :3]
# model (x right, y up the pad, z out of the face) -> shape space (x right, y up, +z to the camera),
# centred, ~0.30 m across, tipped back 18 degrees
c0 = (P.min(0) + P.max(0)) / 2
P = (P - c0) * (0.30 / (P[:, 0].max() - P[:, 0].min()))
t = math.radians(-18)
y, z = P[:, 1].copy(), P[:, 2].copy()
P[:, 1] = y * math.cos(t) - z * math.sin(t); P[:, 2] = y * math.sin(t) + z * math.cos(t)
lo, hi = P.min(0), P.max(0)
q = np.round((P - lo) / (hi - lo) * 65535 - 32768).astype(np.int16)
rgb = np.clip(col * 255, 0, 255).astype(np.uint8)
with open(os.path.join(ROOT, "public/studio/pad-dots.bin"), "wb") as f:
    f.write(b"PAD1"); f.write(struct.pack("<I", N)); f.write(struct.pack("<6f", *lo, *hi))
    f.write(q.tobytes()); f.write(rgb.tobytes())
print("PAD dots", N, np.round(hi - lo, 3))
print("DONE")
