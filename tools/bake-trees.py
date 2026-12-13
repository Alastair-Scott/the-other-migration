"""blender -b --factory-startup --disable-autoexec -P tools/bake-trees.py -- <source-dir>

Use the 1K leaves_diff, leaves_alpha and leaves_ao JPEGs from Poly Haven's
Jacaranda Tree, named diff.jpg, alpha.jpg and ao.jpg respectively. Arrange
individual compound leaves on forked sprays, then render a two-column atlas.
"""

import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

root = Path(sys.argv[sys.argv.index("--") + 1])
out = Path(__file__).resolve().parents[1] / "public" / "trees"
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 6
scene.cycles.transparent_max_bounces = 18
scene.cycles.max_bounces = 1
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_x = 2048
scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.quality = 94
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(out / "sprays.webp")
bpy.ops.object.camera_add(location=(1024, 384, 2000))
camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 2048
camera.data.clip_end = 5000
scene.camera = camera


# Bake neutral, gently modulated luminance. Each zone provides the final colour.
def material():
    m = bpy.data.materials.new("Sprays")
    tree = m.node_tree
    tree.nodes.clear()
    add = tree.nodes.new
    link = tree.links.new

    def image(name):
        tex = add("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(root / (name + ".jpg")))
        tex.image.colorspace_settings.name = "Non-Color"
        return tex.outputs[0]

    grey = add("ShaderNodeRGBToBW")
    link(image("diff"), grey.inputs[0])
    occlusion = add("ShaderNodeMath")
    occlusion.operation = "MULTIPLY"
    link(grey.outputs[0], occlusion.inputs[0])
    link(image("ao"), occlusion.inputs[1])
    shade = add("ShaderNodeMath")
    shade.operation = "MULTIPLY"
    link(occlusion.outputs[0], shade.inputs[0])
    link(add("ShaderNodeVertexColor").outputs[0], shade.inputs[1])
    emit = add("ShaderNodeEmission")
    link(shade.outputs[0], emit.inputs[0])
    emit.inputs[1].default_value = 2.15
    mix = add("ShaderNodeMixShader")
    link(image("alpha"), mix.inputs[0])
    link(add("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
    link(emit.outputs[0], mix.inputs[2])
    link(mix.outputs[0], add("ShaderNodeOutputMaterial").inputs[0])
    return m


r = random.Random(125).uniform
verts, faces, uv, tones = [], [], [], []
stems = bpy.data.curves.new("Fine twigs", "CURVE")
stems.dimensions = "3D"
stems.bevel_depth = 1
stems.bevel_resolution = 1


# Leave a transparent guard band around each spray for the mip chain.
def project(p):
    return (x0 + (p.x - x0) * 0.78, p.y * 0.88, p.z)


def twig(points, radius):
    spline = stems.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, p in enumerate(points):
        spline.points[i].co = (*project(p), 1)
        spline.points[i].radius = radius * (1 - 0.88 * i / (len(points) - 1))


def axis(angle):
    return Vector((math.sin(angle), math.cos(angle), 0))


def leaf(base, angle, length):
    # Isolate the lower fern and taper its outline past the adjacent leaf.
    forward = axis(angle)
    lateral = axis(angle + math.pi / 2)
    scale = r(0.24, 0.38)
    tone = r(0.32, 0.99)
    tilt = r(-0.12, 0.12)
    for t in [0, 0.43, 0.73, 1]:
        for sign in [-1, 1]:
            offset = sign * (0.57 if t < 0.01 else 1 if t < 0.7 else 0.76)
            p = base + forward * length * t + lateral * length * scale * offset
            p.z += length * (0.11 * math.sin(t * math.pi) + tilt * offset)
            verts.append(project(p))
            uv.append((1 - 0.77 * t, 0.219 + 0.213 * offset))
            tones.append(tone * (0.61 + 0.39 * t))
        if t:
            k = len(verts) - 2
            faces.append((k - 2, k - 1, k + 1, k))


for column in range(2):
    x0 = 512 + column * 1024
    rootpoint = Vector((x0, 0, 0))
    for sign in [-1, 1]:
        for i in range(4):
            a = sign * (0.13 + i * 0.31 + r(-0.1, 0.1))
            length = r(530, 620) - i * 64
            pts = [rootpoint]
            for j in range(1, 7):
                pts.append(pts[-1] + axis(a + r(-0.33, 0.33)) * length / 6)
            twig(pts, r(4, 8))
            for j in range(2, 7):
                for side in [-1, 1]:
                    angle = a + side * r(0.35, 1.12)
                    fork = [pts[j]]
                    for k in range(2):
                        origin = fork[-1] + axis(angle + r(-0.35, 0.35)) * r(22, 52)
                        origin.z += r(-7, 7)
                        fork.append(origin)
                        for d in [-1, 1]:
                            heading = angle + d * r(0.19, 1.62)
                            if abs(origin.x - x0) > 340:
                                heading -= sign * 0.7
                            leaf(origin, heading, r(55, 106))
                    twig(fork, 1.8)
                    leaf(fork[-1], angle, r(61, 116))

mesh = bpy.data.meshes.new("Leaflets")
mesh.from_pydata(verts, [], faces)
layer = mesh.uv_layers.new()
for loop in mesh.loops:
    layer.data[loop.index].uv = uv[loop.vertex_index]
color = mesh.color_attributes.new(name="Tone", type="FLOAT_COLOR", domain="POINT")
mesh.color_attributes.active_color = color
for i, value in enumerate(tones):
    color.data[i].color = (value, value, value, 1)
mesh.materials.append(material())
wood = bpy.data.materials.new("Bark")
wood.node_tree.nodes.clear()
emit = wood.node_tree.nodes.new("ShaderNodeEmission")
emit.inputs[0].default_value = (0.084, 0.063, 0.047, 1)
output = wood.node_tree.nodes.new("ShaderNodeOutputMaterial")
wood.node_tree.links.new(emit.outputs[0], output.inputs[0])
stems.materials.append(wood)
for data in [mesh, stems]:
    scene.collection.objects.link(bpy.data.objects.new(data.name, data))
bpy.ops.render.render(write_still=True)
