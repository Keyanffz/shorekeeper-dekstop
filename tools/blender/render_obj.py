# Render tiap OBJ dari tools/render-pose.mjs tampak depan dan samping (ortografik, warna acak per mesh).
#   blender -b --factory-startup --python tools/blender/render_obj.py -- <folder>
import glob
import math
import os
import sys

import bpy

folder = sys.argv[sys.argv.index('--') + 1]
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'RANDOM'
sc.render.resolution_x, sc.render.resolution_y = 300, 480
cams = {}
for name, loc, rot in [('depan', (0, -6, 0.85), (math.pi / 2, 0, 0)), ('samping', (6, 0, 0.85), (math.pi / 2, 0, math.pi / 2))]:
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1.9
    cam.location, cam.rotation_euler = loc, rot
    sc.collection.objects.link(cam)
    cams[name] = cam

for path in sorted(glob.glob(os.path.join(folder, '*.obj'))):
    for o in [o for o in sc.objects if o.type == 'MESH']:
        bpy.data.objects.remove(o)
    bpy.ops.wm.obj_import(filepath=path, forward_axis='NEGATIVE_Z', up_axis='Y')
    # Bingkai yang sama sepanjang transisi, dengan garis tipis setinggi atap.
    duduk = os.path.basename(path).split()[0] in ('1', '10', '11', '12', '13', '14')
    if duduk:
        bpy.ops.mesh.primitive_cube_add(size=1)
        garis = bpy.context.object
    for name, cam in cams.items():
        cam.location.z = 0.40 if duduk else 0.85
        cam.data.ortho_scale = 2.65 if duduk else 1.9
        if name == 'samping':
            cam.location.y = 0.32 if duduk else 0
        if duduk:
            depan = name == 'depan'
            garis.dimensions = (2, 0.02, 0.01) if depan else (0.02, 2, 0.01)
            garis.location = (0, 1.4, -0.005) if depan else (-1.4, 0.32, -0.005)
        sc.camera = cam
        sc.render.filepath = path[:-4] + f' - {name}.png'
        bpy.ops.render.render(write_still=True)
print('RENDER selesai', folder)
