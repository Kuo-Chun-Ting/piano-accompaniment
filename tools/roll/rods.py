"""Rollers, turned ends and brackets. They turn with the cloth and the paper, so they stay solid models.

Blender -b --factory-startup -P tools/roll/rods.py
Writes assets/roll/model/rods.glb. Every part has its colour, relief and gloss baked from the procedural wood and metal.
Units: the bare roller has a radius of 1. Parts point along x and start at x = 0.
"""
import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit

scene = kit.reset(48)
scene.render.film_transparent = False

WALNUT = kit.wood('Walnut', (0.045, 0.016, 0.006), (0.215, 0.092, 0.035), 1.1, 'X', 0.34, 0)
BRASS = kit.metal('Old brass', (0.60, 0.42, 0.20), 0.36, 0.05)
STEEL = kit.metal('Steel', (0.46, 0.44, 0.41), 0.38, 0.05)
BLACK = kit.lacquer()


def turned(name, sections, steps=96):
    """One lathe profile cut into materials: [(material, [(x, radius), ...]), ...]."""
    vertices, faces, slots, uvs, order = [], [], [], [], []
    length = max(x for _, profile in sections for x, _ in profile)
    distance = 0
    run = sum(abs(b[0] - a[0]) + abs(b[1] - a[1]) for _, profile in sections for a, b in zip(profile, profile[1:]))
    for slot, (_, profile) in enumerate(sections):
        for index, (x, radius) in enumerate(profile):
            if index:
                distance += abs(x - profile[index - 1][0]) + abs(radius - profile[index - 1][1])
            start = len(vertices)
            for step in range(steps + 1):
                angle = 2 * pi * step / steps
                vertices.append((x, radius * sin(angle), radius * cos(angle)))
                uvs.append((distance / run, step / steps))
            if index:
                for step in range(steps):
                    k, n = start + step, start + step + 1
                    faces.append((k - steps - 1, k, n, n - steps - 1))
                    slots.append(slot)
    item = kit.mesh(name, vertices, faces, smooth=True)
    for material, _ in sections:
        item.data.materials.append(material)
    layer = item.data.uv_layers.new(name='UV')
    for polygon, slot in zip(item.data.polygons, slots):
        polygon.material_index = slot
        for loop in polygon.loop_indices:
            layer.data[loop].uv = uvs[item.data.loops[loop].vertex_index]
    return item


def rounded(points, amount=0.05):
    """Breaks every hard corner of a profile, because turned work never has a knife edge."""
    out = [points[0]]
    for before, here, after in zip(points, points[1:], points[2:]):
        for other in (before, after):
            dx, dy = other[0] - here[0], other[1] - here[1]
            far = max(1e-6, (dx * dx + dy * dy) ** 0.5)
            step = min(amount, far * 0.4)
            out.append((here[0] + dx / far * step, here[1] + dy / far * step))
            if other is before:
                out.append((here[0] + (before[0] + after[0] - 2 * here[0]) * 0.0, here[1]))
    out.append(points[-1])
    return out


def flowing(points, per=7):
    """A smooth curve through the points, for the parts a turner shapes in one sweep."""
    padded = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(padded, padded[1:], padded[2:], padded[3:]):
        for step in range(per):
            t = step / per
            out.append(tuple(max(0.001, 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3))
                             for p, q, r, s in zip(a, b, c, d)))
    return [*out, points[-1]]


parts = [
    # Scaled along x to the width of the sheet. The grain runs along it, so stretching does not show.
    turned('Core', [(WALNUT, [(0, 1), (12, 1)])], 128),
    turned('Finial', [
        (BRASS, rounded([(0, 0.9), (0, 1.17), (0.16, 1.2), (0.2, 1.13), (0.62, 1.13), (0.66, 1.2), (0.82, 1.17), (0.82, 0.62)], 0.03)),
        (WALNUT, [(0.82, 0.62), *flowing([(1.05, 0.56), (1.2, 0.62), (1.27, 0.86), (1.36, 0.92), (1.45, 0.86), (1.5, 0.72)], 5),
                  *flowing([(1.52, 0.74), (1.72, 1.06), (2.05, 1.32), (2.45, 1.38), (2.9, 1.24), (3.35, 0.96), (3.75, 0.66), (4.02, 0.44)], 8)]),
        (BRASS, flowing([(4.02, 0.44), (4.05, 0.3), (4.14, 0.32), (4.24, 0.24), (4.32, 0.12), (4.35, 0.001)], 4)),
    ]),
    # The end of a piano roll: a lacquered disc with a metal rim and the slot that drives it.
    turned('Flange', [
        (BLACK, rounded([(0, 0.7), (0, 1.72), (0.03, 1.78)], 0.02)),
        (BRASS, rounded([(0.03, 1.78), (0.09, 1.81), (0.23, 1.81), (0.29, 1.78)], 0.015)),
        (BLACK, rounded([(0.29, 1.78), (0.32, 1.7), (0.3, 0.95), (0.38, 0.86)], 0.03)),
        (STEEL, rounded([(0.38, 0.86), (0.52, 0.82), (0.55, 0.5), (0.62, 0.42), (1.22, 0.4), (1.28, 0.34), (1.28, 0.001)], 0.02)),
    ]),
]


def bracket():
    """A forged arm that carries the neck of the roller."""
    outline = []
    for step in range(25):
        angle = pi * 1.02 + step / 24 * pi * 0.96
        outline.append((1.0 * cos(angle), 1.0 * sin(angle)))
    outer = [(1.34 * cos(pi * 1.98 - step / 24 * pi * 0.96), 1.34 * sin(pi * 1.98 - step / 24 * pi * 0.96)) for step in range(25)]
    arm = [(-1.36, 0.4), (-1.46, 1.3), (-1.3, 3.4), (-0.62, 3.4), (-0.74, 1.3), (-0.98, 0.35)]
    loop = outline + outer + arm
    n = len(loop)
    vertices = [(x, -y, z) for x in (0, 0.42) for y, z in loop]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    item = kit.mesh('Bracket', vertices, faces, BRASS)
    kit.round_edges(item, 0.05, 3, 0.7)
    return item


parts.append(bracket())


def bake(item, size):
    bpy.ops.object.select_all(action='DESELECT')
    item.select_set(True)
    bpy.context.view_layer.objects.active = item
    if not item.data.uv_layers:
        bpy.ops.object.modifier_apply(modifier='Round')
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(island_margin=0.02)
        bpy.ops.object.mode_set(mode='OBJECT')
    images = {}
    for kind, passes, plain in (('colour', 'DIFFUSE', False), ('relief', 'NORMAL', True), ('gloss', 'ROUGHNESS', True), ('metal', 'EMIT', True)):
        image = bpy.data.images.new('%s %s' % (item.name, kind), *size)
        image.colorspace_settings.name = 'Non-Color' if plain else 'sRGB'
        images[kind] = image
        restore = []
        for slot in item.material_slots:
            tree = slot.material.node_tree
            node = tree.nodes.new('ShaderNodeTexImage')
            node.image = image
            tree.nodes.active = node
            principled = tree.nodes['Principled BSDF']
            restore.append((tree, node, principled, principled.inputs['Metallic'].default_value, principled.inputs['Emission Strength'].default_value))
            if kind == 'metal':
                principled.inputs['Emission Color'].default_value = (restore[-1][3],) * 3 + (1,)
                principled.inputs['Emission Strength'].default_value = 1
            # A metal has no diffuse colour of its own to bake.
            principled.inputs['Metallic'].default_value = 0
        bpy.ops.object.bake(type=passes, pass_filter={'COLOR'} if passes == 'DIFFUSE' else set(), margin=8)
        for tree, node, principled, metallic, strength in restore:
            tree.nodes.remove(node)
            principled.inputs['Metallic'].default_value = metallic
            principled.inputs['Emission Strength'].default_value = strength
    return images


def finished(item, images):
    """One material that glTF understands: gloss in green and metal in blue of the same picture."""
    m = kit.Nodes(item.name + ' baked')
    packed = bpy.data.images.new(item.name + ' surface', *images['gloss'].size)
    packed.colorspace_settings.name = 'Non-Color'
    gloss, metal = list(images['gloss'].pixels), list(images['metal'].pixels)
    pixels = [0.0] * len(gloss)
    for i in range(0, len(gloss), 4):
        pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3] = 1, gloss[i], metal[i], 1
    packed.pixels = pixels
    packed.pack()
    for image in images.values():
        image.pack()
    colour = m.add('TexImage', image=images['colour'])
    surface = m.add('TexImage', image=packed)
    relief = m.add('TexImage', image=images['relief'])
    split = m.add('SeparateColor')
    m.tree.links.new(surface.outputs['Color'], split.inputs[0])
    slope = m.add('NormalMap')
    m.tree.links.new(relief.outputs['Color'], slope.inputs['Color'])
    m.surface_set(Base_Color=colour.outputs['Color'], Roughness=split.outputs[1], Metallic=split.outputs[2], Normal=slope.outputs['Normal'])
    item.data.materials.clear()
    item.data.materials.append(m.material)
    for polygon in item.data.polygons:
        polygon.material_index = 0


SIZES = {'Core': (1024, 512), 'Finial': (512, 512), 'Flange': (512, 512), 'Bracket': (512, 512)}
kit.save('Rods')
baked = [(item, bake(item, SIZES[item.name])) for item in parts]
for item, images in baked:
    finished(item, images)
bpy.ops.export_scene.gltf(filepath=str(kit.OUT / 'rods.glb'), export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_apply=True, export_tangents=True)

# A look at the parts under the light they were made for.
for item, place in zip(parts, [(-6, 0, 0), (6.1, 0, 0), (-8.5, 0, 5), (6.3, 0, 0)]):
    item.location = place
kit.ambient((1, 0.96, 0.9), 0.4)
kit.area('Window', (12, -14, 22), (0, 0, 0), 12, 2600, (1, 0.96, 0.9))
kit.ortho('View', (0, -40, 8), (0, 0, 1.6), 26, (1300, 620))
kit.check('rods', (0, 0, 1, 1), 100)
