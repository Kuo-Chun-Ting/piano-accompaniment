"""The 88 keys, their red felt and the rail behind them, as layers for one fixed view.

Blender -b --factory-startup -P tools/roll/keys.py
Units are centimetres. x = 0 is the left edge of A0 and every white key is PITCH wide.
"""
import sys
from math import asin, cos, radians, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import kit

DRAFT = kit.is_draft()
# Height of the eye above the key tops. Keep in step with shared/roll/keyArt.ts.
EYE = 220.0
PITCH = 2.35
WHITES = 52
WIDTH = PITCH * WHITES
LENGTH = 15.0
BLACK_LENGTH = 9.6
PIVOT = 23.0
ELEVATION = radians(43)
# Bottom of the front faces to the top of the rail, measured in the picture.
LOW, HIGH = -1.72, 11.55
# Where a black key sits between its neighbours, in white keys. Keep in step with shared/roll/rollNotes.ts.
SHIFT = {1: -0.09, 3: 0.09, 6: -0.13, 8: 0.0, 10: 0.13}
BLACK_HALF = 0.56

scene = kit.reset(24 if DRAFT else 200)
random = Random(7)


def ivory():
    m = kit.Nodes('Ivory')
    each = m.add('ObjectInfo').outputs['Random']
    world = m.add('NewGeometry').outputs['Position']
    along = m.add('Mapping')
    m.tree.links.new(world, along.inputs['Vector'])
    along.inputs['Scale'].default_value = (1, 0.12, 1)
    grain = m.noise(along.outputs['Vector'], 5.5, 6, 0.62, 0.4)
    age = m.noise(world, 0.32, 4, 0.55)
    warm = m.mix(m.math('MULTIPLY', each, 0.55), (0.86, 0.80, 0.67), (0.80, 0.71, 0.54))
    colour = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', grain, 0.42), 0.5, True), warm, (0.72, 0.60, 0.42))
    colour = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', age, 0.54), 0.9, True), colour, (0.72, 0.59, 0.41))
    # Fingers polish the middle of the playing surface and leave the far end dull.
    touch = m.noise(world, 0.75, 5, 0.7)
    scratches = m.noise(m.coordinates((9, 0.35, 9)), 5, 3, 0.7)
    m.surface_set(Base_Color=colour, Roughness=m.math('ADD', 0.13, m.math('MULTIPLY', touch, 0.3)),
                  Normal=m.bump(m.math('ADD', scratches, m.math('MULTIPLY', grain, 0.5)), 0.045, 0.02))
    m.surface.inputs['Subsurface Weight'].default_value = 0.22
    m.surface.inputs['Subsurface Radius'].default_value = (0.35, 0.22, 0.12)
    m.surface.inputs['Subsurface Scale'].default_value = 0.4
    m.surface.inputs['Coat Weight'].default_value = 0.35
    m.surface.inputs['Coat Roughness'].default_value = 0.08
    return m.material


def ebony():
    m = kit.Nodes('Ebony')
    world = m.add('NewGeometry').outputs['Position']
    along = m.add('Mapping')
    m.tree.links.new(world, along.inputs['Vector'])
    along.inputs['Scale'].default_value = (1, 0.06, 1)
    grain = m.noise(along.outputs['Vector'], 9, 6, 0.7, 0.3)
    edge = m.ramp(m.add('NewGeometry').outputs['Pointiness'], [(0.49, (0, 0, 0)), (0.56, (1, 1, 1))])
    colour = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', grain, 0.45), 1.6, True), (0.0055, 0.0045, 0.0045), (0.026, 0.014, 0.009))
    colour = m.mix(m.math('MULTIPLY', edge, 0.35), colour, (0.06, 0.04, 0.028))
    rough = m.math('ADD', 0.3, m.math('MULTIPLY', grain, 0.2))
    m.surface_set(Base_Color=colour, Roughness=m.math('SUBTRACT', rough, m.math('MULTIPLY', edge, 0.16)), Normal=m.bump(grain, 0.09, 0.02))
    m.surface.inputs['Specular IOR Level'].default_value = 0.27
    return m.material


IVORY, EBONY = ivory(), ebony()
SPRUCE = kit.wood('Spruce', (0.36, 0.21, 0.09), (0.66, 0.46, 0.25), 1.6, 'Y', 0.62, 0)
LACQUER = kit.lacquer()
FELT = kit.felt('Red felt', (0.27, 0.012, 0.016), 1.4)
BRASS = kit.metal('Brass line', (0.72, 0.47, 0.19), 0.28)


def shift_of(note):
    return SHIFT[note % 12] * PITCH


def is_black(midi):
    return midi % 12 in SHIFT


def extrude(name, outline, low, high, material, bevel, parent, segments=4):
    n = len(outline)
    vertices = [(x, y, low) for x, y in outline] + [(x, y, high) for x, y in outline]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    item = kit.mesh(name, vertices, faces, material, parent)
    kit.round_edges(item, bevel, segments, 0.5)
    return item


def hinge(name):
    """Keys turn about a rail behind the felt."""
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    empty.location = (0, PIVOT, -1.1)
    return empty


def press(empty, depth):
    empty.rotation_euler[0] = asin(depth / PIVOT)


whites, blacks = [], []
position = 0
for midi in range(21, 109):
    empty = hinge('Key %d' % midi)
    offset = (-0, -PIVOT, 1.1)
    if is_black(midi):
        centre = position * PITCH + shift_of(midi)
        tilt = random.uniform(-0.004, 0.004)
        bottom, top, height = BLACK_HALF, BLACK_HALF - 0.085, 1.16 + random.uniform(-0.012, 0.012)
        front = LENGTH - BLACK_LENGTH
        # The front leans back, then rolls into a top that falls a little towards the far end.
        profile = [(front - 0.02, -0.4), (front, 0.1), (front + 0.3, height * 0.62), (front + 0.56, height * 0.9), (front + 0.95, height),
                   (LENGTH + 0.6, height - 0.05), (LENGTH + 0.6, -0.4)]
        vertices = []
        for side in (-1, 1):
            for y, z in profile:
                half = bottom + (top - bottom) * max(0, min(1, z / height))
                vertices.append((side * half, y, z))
        n = len(profile)
        faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        key = kit.mesh('Black %d' % midi, vertices, faces, EBONY, empty)
        bpy.context.view_layer.objects.active = key
        kit.round_edges(key, 0.13, 6, 0.3)
        key.location = (centre, offset[1], offset[2])
        key.rotation_euler[2] = tilt
        blacks.append((midi, empty, [key]))
        continue
    left, right = position * PITCH, (position + 1) * PITCH
    gap = 0.045
    note = midi % 12
    low_cut = None if midi == 21 else (left + shift_of(midi - 1) + BLACK_HALF + 0.09 if is_black(midi - 1) else None)
    high_cut = None if midi == 108 else (right + shift_of(midi + 1) - BLACK_HALF - 0.09 if is_black(midi + 1) else None)
    cut = LENGTH - BLACK_LENGTH - 0.12
    far = LENGTH + 0.6
    outline = [(left + gap, 0), (right - gap, 0)]
    outline += [(right - gap, cut), (high_cut, cut), (high_cut, far)] if high_cut else [(right - gap, far)]
    outline += [(low_cut, far), (low_cut, cut), (left + gap, cut)] if low_cut else [(left + gap, far)]
    lift = random.uniform(-0.016, 0.016)
    top = extrude('White %d' % midi, outline, -0.27, 0, IVORY, 0.06, empty)
    inner = [(x + (0.03 if x < (left + right) / 2 else -0.03), y + (0.16 if y == 0 else 0)) for x, y in outline]
    body = extrude('Body %d' % midi, inner, -2.3, -0.26, SPRUCE, 0.02, empty, 2)
    front = kit.box('Front %d' % midi, ((left + right) / 2, 0.13, -1.26), (PITCH - 2 * gap - 0.05, 0.12, 2.0), IVORY, 0.025, 2, empty)
    for part in (top, body):
        part.location = (offset[0], offset[1], offset[2] + lift)
    front.location = (front.location[0], front.location[1] + offset[1], front.location[2] + offset[2] + lift)
    whites.append((midi, empty, [top, body, front]))
    position += 1

# The bed under the keys, the felt they pass under and the rail that closes the top of the picture.
fixed = [
    kit.box('Bed', (WIDTH / 2, 9, -2.75), (WIDTH + 30, 26, 0.5), kit.felt('Bed felt', (0.02, 0.028, 0.022))),
    kit.box('Felt', (WIDTH / 2, LENGTH + 0.12, 0.36), (WIDTH + 30, 0.42, 0.62), FELT, 0.16, 4),
    kit.box('Rail', (WIDTH / 2, LENGTH + 0.78, 1.05), (WIDTH + 30, 1.0, 1.35), LACQUER, 0.2, 5),
    kit.box('Line', (WIDTH / 2, LENGTH + 0.265, 1.16), (WIDTH + 30, 0.06, 0.075), BRASS, 0.02, 2),
]
# The lacquered blocks that hold the keys together at both ends.
CHEEK = 8.0
SATIN = kit.lacquer('Satin lacquer')
SATIN.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 0.6
SATIN.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value = 0.2
for side in (-1, 1):
    edge = 0 if side < 0 else WIDTH
    fixed.append(kit.box('Cheek %d' % side, (edge + side * (CHEEK / 2 + 0.05), LENGTH / 2 - 0.28, -0.85), (CHEEK - 0.02, LENGTH + 0.4, 3.0), SATIN, 0.42, 8))
aspect = (HIGH - LOW) / WIDTH
pixels = 1560 if DRAFT else 3744
up = (0, sin(ELEVATION), cos(ELEVATION))
middle = (LOW + HIGH) / 2
target = (WIDTH / 2, up[1] * middle, up[2] * middle)
camera = kit.ortho('View', (target[0], target[1] - 200 * cos(ELEVATION), target[2] + 200 * sin(ELEVATION)), target, WIDTH, (pixels, round(pixels * aspect)))

LOOKS = {
    # Window light from the right, with the pale room all around.
    'day': dict(ambient=((1.0, 0.97, 0.93), 0.33), exposure=0, lights=[
        # The window. Black keys throw their shadow to the left and towards the player.
        ((WIDTH + 150, 95, 190), (110, 80), 610000, (1, 0.95, 0.86)),
        # Its reflection in the polished tops, seen from the bench.
        ((WIDTH * 0.62, 118, 88), (WIDTH * 1.5, 26), 7500, (1, 0.98, 0.95)),
        # The pale room behind the player lights the fronts.
        ((WIDTH * 0.45, -120, 60), (240, 90), 170000, (1, 0.96, 0.9))]),
    # The reading lamp on the right of the piano, late in the evening.
    'lamp': dict(ambient=((0.42, 0.36, 0.36), 0.12), exposure=0, lights=[
        ((WIDTH * 0.86, 84, 128), (40, 40), 158000, (1, 0.72, 0.43)),
        ((WIDTH * 0.45, 104, 80), (WIDTH * 1.3, 18), 4200, (1, 0.74, 0.46)),
        ((WIDTH * 0.4, -120, 70), (200, 90), 70000, (1, 0.78, 0.56))]),
}


def light(look):
    for item in [item for item in bpy.data.objects if item.type == 'LIGHT']:
        bpy.data.objects.remove(item)
    kit.ambient(*look['ambient'])
    for index, (place, size, power, colour) in enumerate(look['lights']):
        kit.area('Light %d' % index, place, (WIDTH / 2, 6, 0), size, power, colour)


EBONIES = [part for _, _, parts in blacks for part in parts]
SOURCES = fixed + [part for _, _, parts in whites for part in parts] + EBONIES
copies = []


def pose(white=lambda index: False, black=lambda index: False):
    for index, (_, empty, _) in enumerate(whites):
        press(empty, 1.02 if white(index) else 0)
    for index, (_, empty, _) in enumerate(blacks):
        press(empty, 1.0 if black(index) else 0)
    bpy.context.view_layer.update()
    freeze()


def freeze():
    """Copies every part as posed, with whatever stands above or below the key tops pushed outwards.

    That is what an eye above the middle of the keyboard sees. The tops themselves stay in place,
    so each key still owns the same slice of the picture.
    """
    clear()
    graph = bpy.context.evaluated_depsgraph_get()
    for source in SOURCES:
        data = bpy.data.meshes.new_from_object(source.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
        points = np.empty(len(data.vertices) * 3, 'f')
        data.vertices.foreach_get('co', points)
        turn, move = np.array(source.matrix_world.to_3x3()), np.array(source.matrix_world.translation)
        points = points.reshape(-1, 3) @ turn.T + move
        if source not in fixed:
            points[:, 0] += points[:, 2] * (points[:, 0] - WIDTH / 2) / EYE
        data.vertices.foreach_set('co', points.ravel().astype('f'))
        data.update()
        item = bpy.data.objects.new('Seen ' + source.name, data)
        bpy.context.collection.objects.link(item)
        copies.append(item)
        source.hide_render = True


def clear():
    for item in copies:
        data = item.data
        bpy.data.objects.remove(item)
        bpy.data.meshes.remove(data)
    copies.clear()


def show(layer):
    """The part that is left out still throws its shadow and shows in reflections."""
    for source, item in zip(SOURCES, copies):
        ebony = source in EBONIES
        item.visible_camera = layer != 'white' or not ebony
        item.is_holdout = layer == 'black' and not ebony


def cheeks(name, exposure):
    """The same view, moved past the last key on either side."""
    render = scene.render
    keep = camera.location.x, camera.data.ortho_scale, render.resolution_x, render.resolution_y
    # A flat polished top would mirror every lamp as a grey sheet, so only one soft band is left to see.
    lamps = [item for item in bpy.data.objects if item.type == 'LIGHT']
    for lamp in lamps:
        lamp.visible_glossy = False
    warm = (1, 0.97, 0.92) if name == 'day' else (1, 0.72, 0.44)
    bands = [kit.area('Band', (edge, 128, 96), (edge, 8, 0.6), (30, 26), 1500 if name == 'day' else 800, warm) for edge in (-CHEEK / 2, WIDTH + CHEEK / 2)]
    for band in bands:
        band.visible_diffuse = False
    render.resolution_x = round(CHEEK / WIDTH * pixels)
    camera.data.ortho_scale = CHEEK * max(1, render.resolution_y / render.resolution_x)
    for side, centre in (('left', -CHEEK / 2), ('right', WIDTH + CHEEK / 2)):
        camera.location.x = centre
        kit.render('keys-%s-cheek-%s' % (name, side), 88, alpha=False, exposure=exposure)
    camera.location.x, camera.data.ortho_scale, render.resolution_x, render.resolution_y = keep
    for band in bands:
        bpy.data.objects.remove(band)
    for lamp in lamps:
        lamp.visible_glossy = True


for name, look in LOOKS.items():
    light(look)
    # A chord as it will look once the layers are put together.
    pose(lambda index: index in (24, 26, 46), lambda index: index in (17, 32))
    kit.check('keys-' + name, (0.4, 0, 0.62, 1), 200)
    kit.check('keys-edge-' + name, (0.8, 0, 1, 1), 200)
    if DRAFT:
        continue
    for layer, test in {'up': lambda index: False, 'even': lambda index: index % 2 == 0, 'odd': lambda index: index % 2 == 1}.items():
        pose(test)
        show('white')
        kit.render('keys-%s-white-%s' % (name, layer), 86, alpha=False, exposure=look['exposure'])
        if layer == 'up':
            cheeks(name, look['exposure'])
    for layer, down in {'up': False, 'down': True}.items():
        pose(black=lambda index: down)
        show('black')
        kit.render('keys-%s-black-%s' % (name, layer), 88, exposure=look['exposure'])
clear()
for source in SOURCES:
    source.hide_render = False
for _, empty, _ in whites + blacks:
    press(empty, 0)
kit.save('Keys')
print('ASPECT', aspect)
