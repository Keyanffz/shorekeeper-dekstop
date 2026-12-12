# PMX (MMD) -> GLB untuk three.js, plus render cek wajah.
# Jalankan dari root proyek:
#   BLENDER_USER_RESOURCES=$PWD/.blender blender -b --factory-startup \
#     --python tools/blender/convert_pmx.py -- <in.pmx> <out.glb> [cek.png]
# Profil .blender/ berisi addon MMD Tools (pasang: blender -b --online-mode
#   --factory-startup -c extension install -s -e mmd_tools, dengan env yang sama).
import sys, os, json, addon_utils, bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
png = args[2] if len(args) > 2 else None
addon_utils.enable('bl_ext.blender_org.mmd_tools', default_set=True)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.mmd_tools.import_model(filepath=src, scale=0.08, types={'MESH', 'ARMATURE', 'MORPHS'})

# Data shading MMD (ramp toon, sphere map, outline) untuk shader di web/rendering/materials.js, ke <folder GLB>/shading/.
# Dibaca sebelum node MMD diganti di bawah.
import bl_ext.blender_org.mmd_tools as mmd_tools_pkg
shade_dir = os.path.join(os.path.dirname(dst), 'shading')
os.makedirs(shade_dir, exist_ok=True)
shared_toons = os.path.join(os.path.dirname(mmd_tools_pkg.__file__), 'externals', 'MikuMikuDance')
saved = {}


def save_ramp(img):
    # Kolom tengah tekstur toon (atas = terang) jadi ramp horizontal: kiri = bayangan, kanan = terang.
    if img.filepath not in saved:
        w, h = img.size
        px = img.pixels[:]
        ramp = bpy.data.images.new('ramp', width=h, height=1, alpha=True)
        ramp.pixels[:] = [px[(y * w + w // 2) * 4 + c] for y in range(h) for c in range(4)]
        saved[img.filepath] = f'toon{len(saved)}.png'
        ramp.filepath_raw = os.path.join(shade_dir, saved[img.filepath])
        ramp.file_format = 'PNG'
        ramp.save()
    return saved[img.filepath]


def save_sphere(img):
    if img.filepath not in saved:
        copy = img.copy()
        if max(copy.size) > 256:
            copy.scale(256, 256)
        saved[img.filepath] = f'sphere{len(saved)}.png'
        copy.filepath_raw = os.path.join(shade_dir, saved[img.filepath])
        copy.file_format = 'PNG'
        copy.save()
    return saved[img.filepath]


shading = {}
for mat in bpy.data.materials:
    mm = getattr(mat, 'mmd_material', None)
    if not mat.use_nodes or mm is None:
        continue
    nt, e = mat.node_tree, {}
    toon, sph = nt.nodes.get('mmd_toon_tex'), nt.nodes.get('mmd_sphere_tex')
    if mm.is_shared_toon_texture:
        e['toon'] = save_ramp(bpy.data.images.load(
            os.path.join(shared_toons, f'toon{mm.shared_toon_texture + 1:02d}.bmp'), check_existing=True))
    elif toon and toon.image:
        e['toon'] = save_ramp(toon.image)
    if sph and sph.image and mm.sphere_texture_type in ('1', '2'):
        e['sphere'], e['sphereMode'] = save_sphere(sph.image), 'mul' if mm.sphere_texture_type == '1' else 'add'
    if mm.enabled_toon_edge:
        e['edge'], e['edgeWeight'] = [round(c, 3) for c in mm.edge_color], round(mm.edge_weight, 3)
    shading[mat.name] = e
with open(os.path.join(shade_dir, 'shading.json'), 'w') as f:
    json.dump(shading, f, ensure_ascii=False, indent=1)
print('CONVERT shading', len(shading), 'material,', len(saved), 'tekstur')

# Shader MMD tidak dikenal exporter glTF: ganti jadi Principled + tekstur dasar.
for mat in bpy.data.materials:
    mm = getattr(mat, 'mmd_material', None)
    if not mat.use_nodes or mm is None:
        continue
    nt = mat.node_tree
    tex = nt.nodes.get('mmd_base_tex')
    img = tex.image if tex else None
    alpha, double = mm.alpha, mm.is_double_sided
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Roughness'].default_value = 1.0
    bsdf.inputs['Base Color'].default_value = (*mm.diffuse_color, 1)
    if alpha == 0:  # material yang memang disembunyikan di MMD
        bsdf.inputs['Alpha'].default_value = 0
    elif img:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        # ponytail: alpha MMD parsial (0<a<1) diabaikan; atur transparansi per material di three.js
        nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    mat.use_backface_culling = not double

# Di wallpaper badan atas cuma ~1000 px tinggi; tekstur 2048 hanya memboroskan memori GPU.
MAX_TEX = 1024
for img in bpy.data.images:
    w, h = img.size
    if max(w, h) > MAX_TEX:
        s = MAX_TEX / max(w, h)
        img.scale(round(w * s), round(h * s))

arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
keys = sum(len(m.data.shape_keys.key_blocks) - 1 for m in meshes if m.data.shape_keys)
print(f'CONVERT meshes={len(meshes)} shape_keys={keys} bones={len(arm.data.bones)} '
      f'tinggi={max(m.dimensions.z for m in meshes):.2f}m')

if png:  # render cek wajah dari depan (workbench, warna tekstur)
    sc = bpy.context.scene
    head = arm.matrix_world @ arm.pose.bones['頭'].head
    target = head + Vector((0, 0, 0.06))
    cam = bpy.data.objects.new('cek', bpy.data.cameras.new('cek'))
    sc.collection.objects.link(cam)
    cam.location = target + Vector((0, -1.0, 0))
    cam.rotation_euler = (1.5708, 0, 0)
    cam.data.lens = 70
    sc.camera = cam
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x, sc.render.resolution_y = 600, 700
    sc.render.filepath = png
    bpy.ops.render.render(write_still=True)

bpy.ops.export_scene.gltf(
    filepath=dst, export_format='GLB', export_animations=False,
    export_skins=True, export_morph=True, export_morph_normal=False,
    export_apply=False, export_image_format='WEBP')
print('CONVERT ok', dst, f'{os.path.getsize(dst) / 1e6:.1f} MB')
