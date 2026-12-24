"""The projector of version B, and the hanging sheet as one picture for browsers without WebGL.

Blender -b --factory-startup -P tools/roll/stage.py
Run weave.py, cloth.py and rods.py first.
"""
import json
import sys
from math import cos, pi, radians, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import kit

DRAFT = kit.is_draft()


def enamel():
    """Wrinkle paint, worn to the metal along the edges."""
    m = kit.Nodes('Wrinkle enamel')
    vector = m.coordinates()
    wrinkle = m.noise(vector, 5.5, 5, 0.6, 2.4)
    edge = m.ramp(m.add('NewGeometry').outputs['Pointiness'], [(0.52, (0, 0, 0)), (0.60, (1, 1, 1))])
    worn = m.math('MULTIPLY', edge, m.noise(vector, 1.3, 5, 0.7))
    m.surface_set(Base_Color=m.mix(worn, (0.020, 0.019, 0.018), (0.30, 0.27, 0.22)), Roughness=0.42, Metallic=m.math('MULTIPLY', worn, 0.8), Normal=m.bump(wrinkle, 0.55, 0.06))
    return m.material


def plate(name, outline, thick, material, bevel=0.12, cuts=()):
    """A flat casting standing on edge. The outline is (y, z)."""
    n = len(outline)
    vertices = [(x, y, z) for x in (-thick / 2, thick / 2) for y, z in outline]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    item = kit.mesh(name, vertices, faces, material)
    for cut in cuts:
        cut.hide_render = True
        hole = item.modifiers.new('Cut', 'BOOLEAN')
        hole.object, hole.operation, hole.solver = cut, 'DIFFERENCE', 'EXACT'
    kit.round_edges(item, bevel, 4, 0.6)
    return item


def circle(radius, count=96, centre=(0, 0)):
    return [(centre[0] + radius * cos(2 * pi * i / count), centre[1] + radius * sin(2 * pi * i / count)) for i in range(count)]


def reel(name, centre, radius, metal, film, wound):
    cuts = []
    for arm in range(3):
        angle = arm / 3 * 2 * pi + 0.35
        cut = kit.mesh('Window', [(x, radius * 0.56 * cos(angle) + y, radius * 0.56 * sin(angle) + z) for x in (-2, 2) for y, z in circle(radius * 0.235, 48)],
                       [tuple(range(48))[::-1], tuple(range(48, 96))] + [(i, (i + 1) % 48, (i + 1) % 48 + 48, i + 48) for i in range(48)])
        cut.hide_render = True
        cuts.append(cut)
    for side in (-0.62, 0.62):
        disc = plate(name, circle(radius), 0.09, metal, 0.03, cuts)
        disc.location = (centre[0] + side, centre[1], centre[2])
    for cut in cuts:
        cut.location = centre
    pack = kit.lathe(name + ' film', [(-0.5, radius * 0.2), (-0.5, radius * wound), (0.5, radius * wound), (0.5, radius * 0.2)], film, 'X', 128)
    pack.location = centre
    hub = kit.lathe(name + ' hub', [(-1.0, 0.001), (-1.0, radius * 0.13), (1.05, radius * 0.13), (1.12, radius * 0.09), (1.12, 0.001)], metal, 'X', 48)
    hub.location = centre


def projector():
    scene = kit.reset(32 if DRAFT else 220)
    paint = enamel()
    steel = kit.metal('Brushed steel', (0.52, 0.50, 0.47), 0.3, 0.06)
    brass = kit.metal('Lens brass', (0.62, 0.43, 0.19), 0.27)
    film = kit.Nodes('Film')
    ring = film.add('TexWave', wave_type='RINGS', rings_direction='X', wave_profile='SIN')
    ring.inputs['Scale'].default_value = 6
    film.tree.links.new(film.coordinates(), ring.inputs['Vector'])
    film.surface_set(Base_Color=(0.030, 0.020, 0.016, 1), Roughness=0.3, Normal=film.bump(ring.outputs['Fac'], 0.3, 0.05))
    glow = kit.Nodes('Lamp')
    glow.surface_set(Base_Color=(1, 0.6, 0.25, 1))
    glow.surface.inputs['Emission Color'].default_value = (1, 0.56, 0.2, 1)
    glow.surface.inputs['Emission Strength'].default_value = 9

    # The body stands on a round foot. The lens looks along +y, towards the sheet.
    plate('Body', [(-4.6, 1.5), (-5.2, 2.2), (-5.4, 7.4), (-4.4, 9.2), (-2.2, 9.9), (2.4, 9.9), (3.9, 9.2), (4.4, 7.6), (4.2, 3.0), (3.6, 1.6)], 5.2, paint, 0.5)
    plate('Door', [(-3.6, 3.2), (-3.9, 7.2), (-3.0, 8.4), (2.0, 8.5), (3.0, 7.5), (2.9, 3.6), (2.2, 2.8), (-2.8, 2.7)], 0.5, paint, 0.16).location.x = 2.75
    kit.lathe('Foot', [(0, 0.001), (0, 5.2), (0.5, 5.4), (0.9, 5.1), (1.2, 3.2), (1.7, 2.6), (1.7, 0.001)], paint, 'Z', 128)
    kit.lathe('Lens', [(3.4, 1.7), (4.4, 1.75), (4.6, 1.55), (5.4, 1.5), (5.5, 1.7), (6.9, 1.72), (7.0, 1.5), (8.0, 1.42), (8.2, 1.55), (8.8, 1.5), (8.8, 1.25), (8.5, 1.2)], brass, 'Y', 96).location = (0.2, 0, 6.2)
    # The lamp house at the back, with slots that let the light out.
    house = kit.lathe('Lamp house', [(1.6, 0.001), (1.6, 2.5), (2.0, 2.7), (8.6, 2.7), (9.2, 2.4), (9.5, 1.6), (9.55, 0.001)], paint, 'Z', 128)
    house.location = (0, -6.4, 0)
    for level in range(5):
        for step in range(12):
            angle = pi + (step - 5.5) * 0.21
            slot = kit.box('Slot', (2.69 * sin(angle) * 1.0, -6.4 + 2.69 * cos(angle), 4.0 + level * 0.8), (0.42, 0.16, 0.28), glow.material, 0.07)
            slot.rotation_euler[2] = -angle
    for name, start, end in (('Front arm', (0, 3.0, 9.0), (0, 7.4, 14.6)), ('Rear arm', (0, -2.6, 9.0), (0, -7.8, 14.2))):
        dy, dz = end[1] - start[1], end[2] - start[2]
        far, angle = (dy * dy + dz * dz) ** 0.5, np.arctan2(dz, dy)
        arm = plate(name, [(-0.5, -0.62), (far + 0.3, -0.42), (far + 0.6, 0), (far + 0.3, 0.42), (-0.5, 0.62)], 0.7, paint, 0.16)
        arm.location, arm.rotation_euler[0] = (1.5, start[1], start[2]), angle
    reel('Supply reel', (3.0, 7.4, 14.6), 6.3, steel, film.material, 0.72)
    reel('Take-up reel', (3.0, -7.8, 14.2), 6.3, steel, film.material, 0.44)
    for y, z in ((0.9, 7.2), (0.9, 4.6), (-1.9, 5.9)):
        kit.lathe('Sprocket', [(2.9, 0.001), (2.9, 0.62), (3.7, 0.62), (3.75, 0.8), (3.9, 0.8), (3.95, 0.3), (3.96, 0.001)], steel, 'X', 48).location = (0, y, z)
    kit.lathe('Knob', [(2.9, 0.4), (3.5, 0.4), (3.55, 0.95), (4.2, 0.9), (4.25, 0.001)], brass, 'X', 48).location = (0, -3.4, 3.6)

    kit.ambient((0.5, 0.42, 0.36), 0.05)
    # Light comes back from the bright sheet in front, and a little from the room behind.
    kit.area('Sheet', (-6, 46, 26), (0, 0, 8), 44, 11000, (1, 0.86, 0.66))
    kit.area('Room', (34, -30, 34), (0, 0, 8), 16, 1700, (1, 0.72, 0.46))
    kit.area('Rim', (26, 20, 30), (0, 0, 10), 8, 1900, (1, 0.84, 0.62))
    camera = kit.ortho('Audience', (40, -48, 27), (0, -0.2, 9.6), 30, (720, 660))
    camera.data.ortho_scale = 31
    kit.render('projector', 90)
    kit.save('Projector')


def still():
    """The sheet at rest. The page stretches the middle and keeps the corners."""
    scene = kit.reset(24 if DRAFT else 160)
    unit, wide, tall = 12.0, 560.0, 470.0
    with bpy.data.libraries.load(str(kit.HERE / 'Rods.blend')) as (source, target):
        target.objects = ['Core', 'Finial', 'Bracket']
    core, finial, bracket = target.objects
    top, bottom = tall / 2, -tall / 2

    def place(item, x, z, scale, flip=False, stretch=None):
        copy = item.copy()
        bpy.context.collection.objects.link(copy)
        copy.location = (x, unit * 1.35, z)
        copy.scale = (stretch or (-scale if flip else scale), scale, scale)
        return copy

    for z, size in ((top, unit), (bottom, unit * 0.92)):
        place(core, -wide / 2 - 14, z, size, stretch=(wide + 28) / 12)
        for flip in (False, True):
            place(finial, (-1 if flip else 1) * (wide / 2 + 14), z, size, flip)
    for flip in (False, True):
        place(bracket, (-1 if flip else 1) * (wide / 2 + 17), top, unit, flip)

    m = kit.Nodes('Hanging linen')
    folder = kit.OUT
    vector = m.coordinates((1 / 132, 1 / 132, 1 / 132), 'UV')
    colour = m.add('TexImage', image=bpy.data.images.load(str(folder / 'linen.webp')))
    slope_image = bpy.data.images.load(str(folder / 'linen-relief.webp'))
    slope_image.colorspace_settings.name = 'Non-Color'
    slope = m.add('TexImage', image=slope_image)
    for node in (colour, slope):
        m.tree.links.new(vector, node.inputs['Vector'])
    split = m.add('SeparateColor')
    m.tree.links.new(slope.outputs['Color'], split.inputs[0])
    m.surface_set(Base_Color=colour.outputs['Color'], Roughness=0.95, Normal=m.bump(split.outputs[2], 0.4, 1.4))
    m.surface.inputs['Transmission Weight'].default_value = 0

    parts = json.loads((folder / 'cloth.json').read_text())['parts']['rest']
    values = np.frombuffer((folder / 'cloth.bin').read_bytes(), '<f2')[parts['offset']:].reshape(parts['rows'], parts['columns'], 3)
    radius = unit * 1.35
    rows = [('roll', angle) for angle in np.linspace(pi / 2, 0.06, 9)] + [('hang', v) for v in np.linspace(0, 1, parts['rows'])] + [('roll', -angle) for angle in np.linspace(0.06, pi / 2, 9)]
    vertices, faces, uvs = [], [], []
    for row, (kind, at) in enumerate(rows):
        for column in range(parts['columns']):
            u = column / (parts['columns'] - 1) - 0.5
            if kind == 'hang':
                dx, dy, dz = values[min(parts['rows'] - 1, round(at * (parts['rows'] - 1))), column] * wide
                ease = min(1, at * 6, (1 - at) * 6)
                place_at = (u * wide + dx * ease, -dz * ease, top - at * tall + dy * ease)
                along = at * tall
            else:
                centre = top if at > 0 else bottom
                place_at = (u * wide, radius - radius * cos(at), centre + radius * sin(at))
                along = -radius * at if at > 0 else tall - radius * at
            vertices.append(place_at)
            uvs.append((u * wide + wide / 2, -along))
            if row and column:
                k = len(vertices) - 1
                faces.append((k - parts['columns'] - 1, k - 1, k, k - parts['columns']))
    sheet = kit.mesh('Hanging sheet', vertices, faces, m.material, smooth=True)
    layer = sheet.data.uv_layers.new(name='UV')
    for loop in sheet.data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    kit.ambient((1, 0.96, 0.9), 0.36)
    kit.area('Lamp', (420, -900, 760), (0, 0, 60), 300, 1.75e7, (1, 0.93, 0.82))
    kit.ortho('Front', (0, -1500, 0), (0, 0, 12), wide + 190, (round((wide + 190) * 1.5), round((tall + 110) * 1.5)))
    kit.render('still', 86)
    kit.save('Still')


projector()
still()
