"""Linen woven thread by thread, and paper laid fibre by fibre, as tiles that repeat without a seam.

Blender -b --factory-startup -P tools/roll/weave.py
Each tile is written twice: its colour, and its relief (x and y slope in red and green, thickness in blue).
"""
import sys
from math import cos, pi, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import kit

DRAFT = kit.is_draft()
SIZE = 512 if DRAFT else 1024


def loop_noise(random, count, octaves=5):
    """A smooth random line that ends where it starts."""
    waves = [(k, random.gauss(0, 1) / k ** 0.8, random.uniform(0, 2 * pi)) for k in range(1, octaves + 1)]
    values = [sum(a * sin(2 * pi * k * i / count + p) for k, a, p in waves) for i in range(count)]
    peak = max(abs(v) for v in values) or 1
    return [v / peak for v in values]


def thread(name, points, radii, material):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth, data.bevel_resolution, data.resolution_u = 1, 3, 2
    spline = data.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, place, radius in zip(spline.points, points, radii):
        point.co = (*place, 1)
        point.radius = radius
    item = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(item)
    data.materials.append(material)
    return item


def yarn(name, colour, spread):
    """Spun flax. Fine fibres wind around each thread and every thread is dyed a little differently."""
    m = kit.Nodes(name)
    each = m.add('ObjectInfo').outputs['Random']
    world = m.add('NewGeometry').outputs['Position']
    fibre = m.noise(world, 7.5, 6, 0.75, 1.2)
    tone = m.mix(each, tuple(c * (1 - spread) for c in colour), tuple(min(1, c * (1 + spread * 0.6)) for c in colour))
    tone = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', fibre, 0.4), 1.1, True), tone, tuple(c * 0.62 for c in colour))
    m.surface_set(Base_Color=tone, Roughness=0.92, Normal=m.bump(fibre, 0.55, 0.12))
    m.surface.inputs['Sheen Weight'].default_value = 0.35
    m.surface.inputs['Sheen Roughness'].default_value = 0.5
    return m.material


def camera_over(tile):
    scene = bpy.context.scene
    kit.ortho('Above', (tile / 2, tile / 2, 60), (tile / 2, tile / 2, 0), tile, (SIZE, SIZE))
    scene.camera.rotation_euler = (0, 0, 0)
    scene.render.film_transparent = False


def colour_and_relief(name, tile, deepest, highest, quality):
    """The relief comes from the render's own normals and depth, so it matches the colour pixel for pixel."""
    scene = bpy.context.scene
    kit.ambient((1, 1, 1), 0.62)
    # Even light from every side. Direction is added in the browser from the relief.
    for angle in range(0, 360, 60):
        kit.area('Around %d' % angle, (tile / 2 + 60 * cos(angle * pi / 180), tile / 2 + 60 * sin(angle * pi / 180), 55), (tile / 2, tile / 2, 0), 40, 9000)
    kit.render(name, quality, alpha=False)
    override = kit.Nodes(name + ' relief')
    tree = override.tree
    geometry = override.add('NewGeometry')
    split = override.add('SeparateXYZ')
    tree.links.new(geometry.outputs['Normal'], split.inputs[0])
    place = override.add('SeparateXYZ')
    tree.links.new(geometry.outputs['Position'], place.inputs[0])
    height = override.math('DIVIDE', override.math('SUBTRACT', place.outputs['Z'], deepest), highest - deepest, True)
    join = override.add('CombineColor')
    tree.links.new(override.math('ADD', override.math('MULTIPLY', split.outputs['X'], 0.5), 0.5), join.inputs[0])
    tree.links.new(override.math('ADD', override.math('MULTIPLY', split.outputs['Y'], 0.5), 0.5), join.inputs[1])
    tree.links.new(height, join.inputs[2])
    glow = override.add('Emission')
    tree.links.new(join.outputs[0], glow.inputs['Color'])
    tree.links.new(glow.outputs[0], tree.nodes['Material Output'].inputs['Surface'])
    scene.view_layers[0].material_override = override.material
    scene.view_settings.view_transform = 'Raw'
    scene.cycles.use_denoising = False
    kit.render(name + '-relief', 90, alpha=False)


def linen():
    kit.reset(32 if DRAFT else 160)
    random = Random(31)
    warp, weft = yarn('Warp', (0.80, 0.70, 0.545), 0.16), yarn('Weft', (0.74, 0.63, 0.47), 0.2)
    count, steps = 44, 176
    tile = float(count)
    camera_over(tile)
    kit.box('Behind', (tile / 2, tile / 2, -3), (tile * 3, tile * 3, 0.2), kit.felt('Shade', (0.62, 0.5, 0.35)))
    for direction in (0, 1):
        for index in range(count):
            wander, swell = loop_noise(random, steps, 4), loop_noise(random, steps, 7)
            # Now and then flax comes out thick for a while. That is what makes linen look like linen.
            slub = random.random() < 0.2
            centre, long = random.uniform(0, 1), random.uniform(0.04, 0.13)
            base = random.uniform(0.40, 0.475)
            points, radii = [], []
            for step in range(-8, steps + 9):
                along = step / steps * tile
                at = step % steps
                near = abs((at / steps - centre + 0.5) % 1 - 0.5)
                thick = 0.17 * max(0, 1 - near / long) ** 2 if slub else 0
                # Over one, under one. The two directions are always on opposite sides of each other.
                z = 0.30 * cos(pi * (along - 0.5 + index)) * (1 if direction else -1)
                side = index + 0.5 + wander[at] * 0.10
                points.append((along, side, z) if direction else (side, along, z))
                radii.append(base * (1 + 0.09 * swell[at]) + thick)
            item = thread('%s %d' % ('Weft' if direction else 'Warp', index), points, radii, weft if direction else warp)
            # The same thread again on the far side, so the edges of the tile meet.
            for shift in ((-tile, tile) if index in (0, count - 1) else ()):
                twin = item.copy()
                twin.location = (0, shift, 0) if direction else (shift, 0, 0)
                bpy.context.collection.objects.link(twin)
    colour_and_relief('linen', tile, -1.0, 1.0, 84)
    kit.save('Linen')


def paper():
    kit.reset(32 if DRAFT else 160)
    random = Random(8)
    tile = 60.0
    camera_over(tile)
    sheet = kit.Nodes('Pulp')
    # Four-dimensional loops would be exact. A tile this quiet only needs its edges blended by the fibres.
    sheet.surface_set(Base_Color=(0.86, 0.79, 0.655, 1), Roughness=0.95)
    kit.box('Sheet', (tile / 2, tile / 2, -0.5), (tile * 3, tile * 3, 1), sheet.material)
    shades = [kit.Nodes('Fibre %d' % i) for i in range(5)]
    for m, colour in zip(shades, [(0.93, 0.87, 0.75), (0.80, 0.71, 0.55), (0.72, 0.60, 0.43), (0.90, 0.82, 0.68), (0.55, 0.41, 0.27)]):
        m.surface_set(Base_Color=(*colour, 1), Roughness=0.95)
    for index in range(700 if DRAFT else 3600):
        x, y, angle = random.uniform(0, tile), random.uniform(0, tile), random.gauss(pi / 2, 0.75)
        length, bend = random.lognormvariate(1.35, 0.55), random.gauss(0, 0.22)
        dark = random.random() < 0.035
        radius = random.uniform(0.028, 0.075)
        points = []
        for step in range(9):
            points.append((x, y, random.uniform(-0.02, 0.03)))
            x, y, angle = x + cos(angle) * length / 8, y + sin(angle) * length / 8, angle + bend / 3 + random.gauss(0, 0.07)
        material = shades[4 if dark else random.randrange(4)].material
        item = thread('Fibre %d' % index, points, [radius * (0.5 + 0.5 * sin(pi * (i + 0.6) / 9.2)) for i in range(9)], material)
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        for dx in (-tile, 0, tile):
            for dy in (-tile, 0, tile):
                if (dx or dy) and max(xs) + dx > 0 and min(xs) + dx < tile and max(ys) + dy > 0 and min(ys) + dy < tile:
                    twin = item.copy()
                    twin.location = (dx, dy, 0)
                    bpy.context.collection.objects.link(twin)
    colour_and_relief('paper', tile, -0.05, 0.1, 86)
    kit.save('Paper')


linen()
paper()
