"""The bookcase of the score shelf and the bodies of its books, seen from straight in front.

Blender -b --factory-startup -P tools/roll/shelf.py
One unit is one CSS pixel. Boards are stretched along their grain, so every length fits.
"""
import sys
from math import cos, pi, radians, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit

DRAFT = kit.is_draft()
SCALE = 2
random = Random(21)


def start(width, tall, alpha=True):
    kit.reset(24 if DRAFT else 180)
    kit.ambient((1, 0.93, 0.85), 0.34)
    reach = 2600
    # A wide lamp, so no shadow in the case has a hard edge.
    kit.area('Lamp', (reach * 0.26, -reach, reach * 0.62), (0, 0, 0), reach * 0.95, reach * reach * 9.6, (1, 0.90, 0.76))
    # From a little above, so the tops of the boards and of the books can be seen.
    camera = kit.ortho('Front', (0, -1400 * cos(TILT), 1400 * sin(TILT)), (0, 0, 0), width, (round(width * SCALE), round(tall * SCALE)))
    camera.data.ortho_scale = max(width, tall)


TILT = radians(9)


def walnut(along, dark=1.0):
    return kit.wood('Walnut %s %.2f' % (along, dark), tuple(c * dark for c in (0.050, 0.019, 0.008)), tuple(c * dark for c in (0.215, 0.094, 0.040)), 0.05, along, 0.38, 0.22)


def moulded(name, profile, length, material, along='X'):
    """A planed moulding. The profile is (out, up) and runs along x or z."""
    n = len(profile)
    ends = (-length / 2, length / 2)
    vertices = [(e, -out, up) if along == 'X' else (up, -out, e) for e in ends for out, up in profile]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    item = kit.mesh(name, vertices, faces, material)
    kit.round_edges(item, 0.7, 4, 0.5)
    return item


def back():
    """Upright boards behind the books, a little apart from each other."""
    start(720, 480)
    wood = walnut('Z', 0.62)
    board = 90
    for index in range(-6, 7):
        kit.box('Board', ((index + 0.5) * board, 6, 0), (board - 1.2, 10, 900), wood, 1.4, 3)
    kit.box('Behind', (0, 20, 0), (1600, 4, 1200), kit.Nodes('Dark').surface_set(Base_Color=(0.004, 0.002, 0.001, 1)).material)
    kit.render('shelf-back', 84, alpha=False)


# One row of the case. Keep in step with components/RollBook.vue.
ROW, STANDING = 300, 190


def plank():
    """One shelf board with the space above and below it, so whole rows repeat. It throws a shadow on the boards behind."""
    start(960, ROW)
    wood = walnut('X')
    profile = [(0, 0), (56, 0), (58, -2), (58, -7), (55, -10), (55, -15), (52, -18), (0, -18)]
    item = moulded('Plank', profile, 1400, wood)
    item.location = (0, 0, ROW / 2 - STANDING + 3)
    wall = kit.box('Wall', (0, 3, 0), (1600, 4, 600), kit.Nodes('Wall').material)
    wall.is_shadow_catcher = True
    kit.render('shelf-plank', 88)


def post():
    """The side of the case. The right one is its mirror image."""
    start(34, 480, alpha=False)
    wood = walnut('Z')
    profile = [(0, 60), (62, 60), (62, 14), (60, 12), (56, 10), (56, -12), (58, -14), (62, -16), (62, -17), (0, -17)]
    moulded('Post', [(out, -up) for out, up in profile], 1200, wood, 'Z')
    kit.render('shelf-post', 86, alpha=False)


def crown():
    """The top moulding, with one thin line of brass."""
    start(960, 46)
    wood = walnut('X')
    profile = [(0, 23), (84, 23), (86, 20), (86, 13), (82, 11), (76, 9), (70, 3), (66, -6), (65, -12), (62, -14), (62, -21), (0, -21)]
    moulded('Crown', profile, 1400, wood)
    kit.box('Line', (0, -65.6, -9), (1400, 0.9, 1.3), kit.metal('Brass line', (0.72, 0.48, 0.20), 0.3), 0.3, 2)
    kit.render('shelf-crown', 88)


def linen_cover(name, colour):
    m = kit.Nodes(name)
    vector = m.coordinates()
    weave = m.math('ADD', m.noise(m.coordinates((1.2, 1, 0.12)), 1.3, 4, 0.7), m.noise(m.coordinates((0.12, 1, 1.2)), 1.3, 4, 0.7))
    age = m.noise(vector, 0.03, 5, 0.6)
    m.surface_set(Base_Color=m.mix(m.math('MULTIPLY', age, 0.5), colour, tuple(c * 0.7 for c in colour)), Roughness=0.86, Normal=m.bump(weave, 0.35, 0.4))
    m.surface.inputs['Sheen Weight'].default_value = 0.3
    return m.material


def leaves():
    m = kit.Nodes('Leaves')
    lines = m.noise(m.coordinates((0.004, 1.4, 0.004)), 1.0, 3, 0.8)
    m.surface_set(Base_Color=m.ramp(lines, [(0.35, (0.52, 0.42, 0.28)), (0.55, (0.80, 0.70, 0.52)), (0.75, (0.88, 0.79, 0.62))]), Roughness=0.9)
    return m.material


# The front cover is 120 by 168. The page lays the printed cover over it.
BOOK, MARGIN = (120, 168), 16


def book():
    """A bound score standing with its front to the room. Only what lies around the printed cover is seen."""
    width, tall = BOOK[0] + 2 * MARGIN, BOOK[1] + 2 * MARGIN
    start(width, tall)
    cloth = linen_cover('Binding', (0.30, 0.27, 0.23))
    deep = 13
    x0, x1, z0, z1 = -BOOK[0] / 2, BOOK[0] / 2, -BOOK[1] / 2, BOOK[1] / 2
    for y in (0, deep):
        kit.box('Board', ((x0 + x1) / 2, y, 0), (BOOK[0], 1.7, BOOK[1]), cloth, 0.6, 4)
    kit.box('Leaves', ((x0 + x1) / 2 - 0.8, deep / 2, -0.6), (BOOK[0] - 5, deep - 2, BOOK[1] - 5), leaves(), 0.3, 2)
    spine = kit.mesh('Spine', [(x0 + 0.4 - 2.0 * sin(step / 12 * pi), deep / 2 - (deep / 2 + 0.8) * cos(step / 12 * pi), z) for z in (z0, z1) for step in range(13)],
                     [(i, i + 1, i + 14, i + 13) for i in range(12)], cloth, smooth=True)
    solid = spine.modifiers.new('Thick', 'SOLIDIFY')
    solid.thickness = 1.2
    for x, colour in ((x0 + 5, (0.45, 0.03, 0.03)), (x0 + 7.5, (0.72, 0.6, 0.36))):
        kit.box('Head band', (x0 + 1.4, deep / 2, z1 - 2.1), (2.4, deep - 3, 1.4), kit.felt('Band', (0.42, 0.04, 0.03)), 0.5, 2)
    wall = kit.box('Wall', (0, 46, 0), (900, 4, 900), kit.Nodes('Wall').material)
    wall.is_shadow_catcher = True
    shelf = kit.box('Shelf', (0, 0, z0 - 2.0), (900, 160, 4), kit.Nodes('Shelf').material)
    shelf.is_shadow_catcher = True
    kit.render('book', 88)


def lying():
    """A book lying down with its spine to the room. White cloth, so the page can dye it. It is cut in three, and the middle is stretched."""
    width, tall = 420, 46
    start(width, tall)
    white = linen_cover('White cloth', (0.80, 0.78, 0.74))
    thick, long = 34, 404
    outline = [(-long / 2 + 1, -thick / 2)]
    rows = 25
    vertices, faces = [], []
    for step in range(rows):
        angle = pi * (step / (rows - 1) - 0.5)
        for x in (-long / 2, long / 2):
            vertices.append((x, -20 - 7.0 * cos(angle), thick / 2 * sin(angle)))
        if step:
            k = len(vertices) - 1
            faces.append((k - 3, k - 1, k, k - 2))
    faces += [tuple(range(0, 2 * rows, 2)), tuple(range(1, 2 * rows, 2))[::-1]]
    kit.mesh('Spine', vertices, faces, white, smooth=False)
    for item in bpy.data.objects:
        if item.name == 'Spine':
            for polygon in item.data.polygons:
                polygon.use_smooth = len(polygon.vertices) == 4
    for z in (-thick / 2 + 0.9, thick / 2 - 0.9):
        kit.box('Board', (0, 4, z), (long, 50, 1.8), white, 0.7, 4)
    gold = kit.metal('Gold leaf', (0.78, 0.56, 0.24), 0.34)
    for x in (-long / 2 + 16, -long / 2 + 20, long / 2 - 20, long / 2 - 16):
        points = [(x, -20.25 - 7.0 * cos(pi * (i / 24 - 0.5)), (thick / 2 - 0.6) * sin(pi * (i / 24 - 0.5))) for i in range(25)]
        data = bpy.data.curves.new('Rule', 'CURVE')
        data.dimensions, data.bevel_depth = '3D', 0.42
        line = data.splines.new('POLY')
        line.points.add(24)
        for point, place in zip(line.points, points):
            point.co = (*place, 1)
        rule = bpy.data.objects.new('Rule', data)
        bpy.context.collection.objects.link(rule)
        data.materials.append(gold)
    shelf = kit.box('Shelf', (0, 0, -thick / 2 - 2.4), (900, 160, 4), kit.Nodes('Shelf').material)
    shelf.is_shadow_catcher = True
    kit.render('book-lying', 90)


back()
plank()
post()
crown()
book()
lying()
kit.save('Shelf')
