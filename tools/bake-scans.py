"""blender -b --factory-startup -P tools/bake-scans.py -- /path/to/polyhaven

Use the 1K glTF download of each CC0 asset in its own subdirectory.
Also include the dry diffuse for grass and the separate alpha masks.
"""
import json
from pathlib import Path
import sys

import bpy
import numpy as np

root = Path(sys.argv[sys.argv.index('--') + 1])
out = Path(__file__).resolve().parents[1] / 'public' / 'scans'
out.mkdir(exist_ok=True, parents=True)
# Source node indices from the Poly Haven glTF, then target triangles per mesh.
assets = {
    'boulder': ('namaqualand_boulder_04', [0], 2440),
    'stone': ('namaqualand_boulder_06', [0], 980),
    'log': ('dead_tree_trunk_02', [0], 3400),
    'grass': ('grass_medium_01', [3, 4, 5], None),
    'flower': ('flower_ursinia', [3], 2267),
    'shrub': ('wild_rooibos_bush', [2], 4204),
    'sumac': ('searsia_lucida', [5], 4471),
    'fern': ('fern_02', [0], 2384),
    'sorrel': ('shrub_sorrel_01', [5], None),
    'bark': ('bark_debris_01', [0, 1], 240),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.view_settings.view_transform = 'Standard'
settings = scene.render.image_settings
settings.file_format = 'WEBP'
settings.quality = 89
settings.color_mode = 'RGBA'


def bake_texture(key, source):
    def read(suffix):
        path = root / source / 'textures' / f'{source}_{suffix}_1k.jpg'
        image = bpy.data.images.load(str(path))
        if not suffix.endswith('diff'):
            image.colorspace_settings.name = 'Non-Color'
        values = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(values)
        bpy.data.images.remove(image)
        return values.reshape((-1, 4))

    # Preserve fine pores and cracks from the tangent-space normal map even
    # when the low-poly mesh receives no dynamic lighting.
    pixels = read('dry_diff' if key == 'grass' else 'diff')
    ao = read('arm')[:, 0]
    normal = read('nor_gl')[:, :3] * 2 - 1
    relief = np.clip(normal @ np.array([-.52, .85, 1.]), .32, 1.4)
    cutout = (root / source / 'textures' / f'{source}_alpha_1k.jpg').exists()
    light = (.18 + .82 * ao) * (1 + (.38 if cutout else .8) * (relief - 1))
    # Blender exposes bytes in their original sRGB encoding. Float buffers
    # are linear, and save_render converts them back to sRGB.
    rgb = pixels[:, :3]
    rgb[:] = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
    rgb *= light[:, None]
    if cutout:
        pixels[:, 3] = np.clip(read('alpha')[:, 0] * 1.18, 0, 1)
        rgb *= pixels[:, 3:4]  # Float image storage is premultiplied.
    target = bpy.data.images.new(key, 1024, 1024, alpha=True, float_buffer=True)
    target.alpha_mode = 'PREMUL'
    target.pixels.foreach_set(pixels.ravel())
    target.save_render(str(out / f'{key}.webp'), scene=scene)
    bpy.data.images.remove(target)


for key, (source, indices, budget) in assets.items():
    bake_texture(key, source)
    path = root / source / f'{source}_1k.gltf'

    nodes = json.loads(path.read_text())['nodes']
    names = [nodes[index]['name'] for index in indices]
    bpy.ops.import_scene.gltf(filepath=str(path), merge_vertices=True)
    for obj in list(bpy.context.selected_objects):
        if obj.name not in names:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        obj.name = key + (str(names.index(obj.name)) if len(names) > 1 else '')
        obj.location = (0, 0, 0)
        obj.data.materials.clear()
        if budget:
            distant = obj.copy()
            distant.name = obj.name + 'Far'
            distant.data = obj.data.copy()
            scene.collection.objects.link(distant)
            for model, target in [(obj, budget), (distant, budget // 4)]:
                if len(model.data.loop_triangles) <= target:
                    continue
                decimate = model.modifiers.new('Reduce', 'DECIMATE')
                decimate.ratio = min(1, target / len(model.data.loop_triangles))
                decimate.use_collapse_triangulate = True
                bpy.context.view_layer.objects.active = model
                bpy.ops.object.modifier_apply(modifier=decimate.name)
        print(key, obj.name, len(obj.data.loop_triangles), tuple(obj.dimensions))
        obj.select_set(False)

bpy.ops.export_scene.gltf(filepath=str(out / 'field.glb'), export_format='GLB',
                          export_materials='NONE', export_animations=False)
