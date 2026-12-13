"""blender -b --factory-startup --disable-autoexec -P tools/bake-wildlife.py -- <source-dir>

Supply these four GLBs from https://huggingface.co/datasets/allenai/objaverse
in the source directory, retaining their original filenames. See
public/wildlife/credits.txt for the authors and CC BY 4.0 terms.
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

root = Path(sys.argv[sys.argv.index("--") + 1])
assets = {
    "gnu": root / "f01175538f7b4ffe8e2648d772e94c5c.glb",  # glbs/000-107
    "giraffe": root / "7c91bd719e594fcc930f3646db843265.glb",  # glbs/000-070
    "gazelle": root / "4afbf4bd95764e32b8a29168cb2549da.glb",  # glbs/000-050
    "elephant": root / "93c389f9be37411c9ae4e97ef08bbeee.glb",  # glbs/000-126
}

out = Path(__file__).resolve().parents[1] / "public" / "wildlife"
out.mkdir(exist_ok=True)
directions = [
    Vector((math.sqrt(1 - z * z) * math.cos(i * 2.4), math.sqrt(1 - z * z) * math.sin(i * 2.4), z))
    for i in range(24)
    for z in [(i + 0.5) / 12 - 1]
]


def apply(obj, mod):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def weld(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.00005)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def shade(mesh):
    """Bake a cosine-weighted estimate of ambient occlusion into vertex colours."""
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])
    shade = []
    for v in mesh.vertices:
        n = v.normal
        root = v.co + n * 0.004
        blocked = 0
        for ray in directions:
            d = ray.dot(n)
            if d > 0.08 and tree.ray_cast(root, ray, 0.48)[0] is not None:
                blocked += d
        shade.append(max(0.27, 1.0 - 0.126 * blocked))
    c = mesh.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="POINT")
    for i, f in enumerate(shade):
        c.data[i].color = (f, f, f, 1)
    mesh.color_attributes.active_color = c


heights = {"gnu": 1.88, "giraffe": 5.2, "gazelle": 2.34, "elephant": 3.4}
for name, file in assets.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(file))
    bpy.context.view_layer.update()
    objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    body = objects[0]

    def world(o):
        return np.array([list(o.matrix_world @ v.co) for v in o.data.vertices])

    p = world(body)
    mat = (
        np.array([[-1, 0, 0], [0, -1, 0], [0, 0, 1]])
        if name == "giraffe"
        else np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1]])
    )
    p = p @ mat.T
    mn, mx = p.min(0), p.max(0)
    scale = heights[name] / (mx[2] - mn[2])
    center = mn.copy()
    # Centre the body between the near and far feet.
    hooves = p[p[:, 2] < mn[2] + 0.055 * (mx[2] - mn[2])]
    center[:2] = (hooves.min(0) + hooves.max(0))[:2] * 0.5
    if name == "elephant":
        center[0] = 0
    for obj in objects:
        m = obj.data
        xyz = (world(obj) @ mat.T - center) * scale
        # Correct the original three-quarter poses into the forward gait.
        x, y, z = xyz.T
        if name == "gnu":
            y -= 0.13 * (z / 1.5) + 0.29 * np.clip((x - 0.37) / 1.15, 0, 1)
            # Straighten the grazing head while blending back into the withers.
            t = np.clip((x + 0.53 * y - 0.56) / 0.81, 0, 1) * np.clip(
                (z - 0.67 + np.maximum(0, x - 1.0) * 1.35) / 0.47, 0, 1
            )
            theta = -1.13 * t * t * (3 - 2 * t)
            a, b = x - 1.235, y - 0.05
            xyz[:, 0] = 1.235 + a * np.cos(theta) - b * np.sin(theta)
            xyz[:, 1] = 0.05 + a * np.sin(theta) + b * np.cos(theta) + 0.044 * t
        if name == "giraffe":
            # Unwind the neck while retaining a slight natural turn.
            t = np.clip((z - 3.3) / 1.35, 0, 1)
            theta = -1.13 * t * t * (3 - 2 * t)
            a, b = x - 1.35, y - 0.5
            xyz[:, 0] = 1.35 + a * np.cos(theta) - b * np.sin(theta)
            xyz[:, 1] = 0.5 + a * np.sin(theta) + b * np.cos(theta) - 0.38 * t * t * (3 - 2 * t)
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        m.vertices.foreach_set("co", xyz.astype(np.float32).ravel())
        while len(m.uv_layers) > 1:
            m.uv_layers.remove(m.uv_layers[-1])
        # The elephant uses two additional materials. Tag them outside the
        # atlas so both renderers can shade the whole animal in one draw.
        if obj != body:
            for uv in m.uv_layers[0].data:
                uv.uv = (2.0, 0.0) if "Tusk" in obj.name else (3.0, 0.0)
        if m.has_custom_normals:
            bpy.context.view_layer.objects.active = obj
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        weld(m)
        for face in m.polygons:
            face.use_smooth = True
        m.materials.clear()
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 94
    for img in bpy.data.images:
        if img.name == "Image_0":
            img.save_render(str(out / (name + ".jpg")), scene=scene)
        elif name in ("gnu", "gazelle"):
            img.save_render(str(out / (name + "-normal.jpg")), scene=scene)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    if len(objects) > 1:
        bpy.ops.object.join()
    body.name = name
    shade(body.data)
    if name != "elephant":
        low = body.copy()
        low.data = body.data.copy()
        scene.collection.objects.link(low)
        low.name = name + "Far"
        dec = low.modifiers.new("Distance", "DECIMATE")
        dec.ratio = 3400 / len(low.data.polygons)
        apply(low, dec)
        low.select_set(True)
    if name in ("gnu", "gazelle"):
        sub = body.modifiers.new("Coat", "SUBSURF")
        sub.levels = 1
        sub.uv_smooth = "PRESERVE_BOUNDARIES"
        apply(body, sub)
        dec = body.modifiers.new("Optimize", "DECIMATE")
        dec.ratio = 0.49
        apply(body, dec)
    bpy.ops.export_scene.gltf(
        filepath=str(out / (name + ".glb")),
        export_format="GLB",
        use_selection=True,
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=True,
        export_yup=True,
    )
