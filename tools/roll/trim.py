"""Small sewn and turned things that lie on the cloth, seen from straight above.

Blender -b --factory-startup -P tools/roll/trim.py
Run weave.py first. Every picture is transparent and brings its own shadow, so the page can lay it on the linen.
One unit is one CSS pixel, and each picture is drawn at three times that.
"""
import sys
from math import cos, pi, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit

DRAFT = kit.is_draft()
SCALE = 3
random = Random(12)
# One tile of linen covers this many CSS pixels. Keep in step with shared/roll/cloth.ts.
TILE = 132


def start():
    scene = kit.reset(24 if DRAFT else 144)
    kit.ambient((1, 0.985, 0.95), 0.4)
    return scene


def lights(size):
    # Far away, so every tile is lit the same from edge to edge.
    reach = max(size) * 1.4 + 1500
    kit.area('Window', (reach * 0.55, reach * 0.8, reach * 1.05), (0, 0, 0), reach * 0.42, reach * reach * 9.4, (1, 0.96, 0.89))
    kit.area('Room', (-reach * 0.9, -reach * 0.5, reach), (0, 0, 0), reach, reach * reach * 1.7, (1, 0.95, 0.88))


def above(width, height):
    kit.ortho('Above', (0, 0, 400), (0, 0, 0), max(width, height), (round(width * SCALE), round(height * SCALE)))
    bpy.context.scene.camera.rotation_euler = (0, 0, 0)
    bpy.context.scene.camera.data.ortho_scale = max(width, height)


def catcher(width, height):
    """Takes the shadow without showing itself."""
    plane = kit.box('Shadow', (0, 0, -0.5), (width * 3, height * 3, 1), kit.Nodes('Catcher').material)
    plane.is_shadow_catcher = True
    return plane


def cloth(name, tint, scale=1.0, amount=1.0, relief=0.55):
    """The woven tile on a dyed ground."""
    m = kit.Nodes(name)
    folder = kit.OUT
    vector = m.coordinates((1 / TILE * scale,) * 3)
    colour = m.add('TexImage', image=bpy.data.images.load(str(folder / 'linen.webp'), check_existing=True))
    slope_image = bpy.data.images.load(str(folder / 'linen-relief.webp'), check_existing=True)
    slope_image.colorspace_settings.name = 'Non-Color'
    slope = m.add('TexImage', image=slope_image)
    for node in (colour, slope):
        m.tree.links.new(vector, node.inputs['Vector'])
    split = m.add('SeparateColor')
    m.tree.links.new(slope.outputs['Color'], split.inputs[0])
    grey = m.add('RGBToBW')
    m.tree.links.new(colour.outputs['Color'], grey.inputs[0])
    # Keep the threads and replace their colour.
    shade = m.math('ADD', 1 - amount, m.math('MULTIPLY', grey.outputs[0], amount / 0.60))
    dyed = m.mix(1.0, tint, m.add('CombineColor', in_0=shade, in_1=shade, in_2=shade).outputs[0], 'MULTIPLY')
    m.surface_set(Base_Color=dyed, Roughness=0.93, Normal=m.bump(split.outputs[2], relief, 1.6))
    m.surface.inputs['Sheen Weight'].default_value = 0.25
    return m.material


def spun(name, colour):
    m = kit.Nodes(name)
    vector = m.coordinates((1, 1, 1))
    m.surface_set(Base_Color=m.mix(m.noise(vector, 0.9, 5, 0.7), colour, tuple(c * 0.62 for c in colour)), Roughness=0.8)
    m.surface.inputs['Sheen Weight'].default_value = 0.4
    return m.material


def strand(points, radius, material, name='Strand'):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions, data.bevel_depth, data.bevel_resolution, data.resolution_u = '3D', radius, 4, 6
    spline = data.splines.new('NURBS')
    spline.points.add(len(points) - 1)
    for point, place in zip(spline.points, points):
        point.co = (*place, 1)
    spline.use_endpoint_u, spline.order_u = True, 4
    item = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(item)
    data.materials.append(material)
    return item


def stitch(a, b, material, radius=0.62, lift=0.95):
    """Two plies wound round each other, pulled down into the cloth at both ends."""
    (ax, ay), (bx, by) = a, b
    length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
    ux, uy = (bx - ax) / length, (by - ay) / length
    for ply in (0, pi):
        points = []
        for step in range(15):
            t = step / 14
            twist = ply + t * length * 0.62
            rise = lift * min(1, sin(pi * t) * 2.2) - 0.5
            side = 0.34 * cos(twist)
            points.append((ax + ux * length * t - uy * side, ay + uy * length * t + ux * side, rise + 0.34 * sin(twist)))
        strand(points, radius * 0.62, material)


def seam(points, material, long=6.4, gap=3.2, pitch=None):
    """Evenly spaced stitches along straight runs. Hands are never perfectly even.

    A given pitch fits a whole number of times into one tile of linen, so the run can be repeated.
    """
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        count = int((length + gap) / pitch) if pitch else max(1, round((length + gap) / (long + gap)))
        step = pitch or (length + gap) / count
        start = (length + gap - count * step) / 2
        ux, uy = (bx - ax) / length, (by - ay) / length
        for index in range(count):
            from_ = start + index * step + random.uniform(-0.25, 0.25)
            to = from_ + step - gap + random.uniform(-0.3, 0.3)
            shift = random.uniform(-0.16, 0.16)
            stitch((ax + ux * from_ - uy * shift, ay + uy * from_ + ux * shift), (ax + ux * to - uy * shift, ay + uy * to + ux * shift), material)


def soft_box(name, size, height, corner, material, puff=0.0):
    """A folded piece of cloth: rounded corners, rolled edges and a slight swell in the middle."""
    width, tall = size[0] / 2, size[1] / 2
    ring, rolls = [], [(0, 0), (0.0, height * 0.55), (height * 0.18, height * 0.86), (height * 0.55, height)]
    for cx, cy, start in ((width - corner, tall - corner, 0), (corner - width, tall - corner, pi / 2), (corner - width, corner - tall, pi), (width - corner, corner - tall, 1.5 * pi)):
        for step in range(9):
            ring.append((cx, cy, start + step / 8 * pi / 2))
    vertices, faces = [], []
    for inset, z in rolls:
        for cx, cy, angle in ring:
            wobble = 0.12 * sin(cx * 0.7 + angle * 5) if z else 0
            vertices.append((cx + (corner - inset + wobble) * cos(angle), cy + (corner - inset + wobble) * sin(angle), z))
    n = len(ring)
    for level in range(len(rolls) - 1):
        for i in range(n):
            faces.append((level * n + i, level * n + (i + 1) % n, (level + 1) * n + (i + 1) % n, (level + 1) * n + i))
    faces.append(tuple(range((len(rolls) - 1) * n, len(rolls) * n)))
    return kit.mesh(name, vertices, faces, material, smooth=True)


OUTLINE = (0.33, 0.20, 0.105)
CREAM = (0.86, 0.77, 0.61)


def field():
    """The stitched outline of a place to write. Nine slices of 24, so any size can be made from it."""
    start()
    lights((120, 120))
    above(120, 120)
    catcher(120, 120)
    thread = spun('Thread', OUTLINE)
    edge = 60 - 9
    corner = 5
    seam([(-edge + corner, edge), (edge - corner, edge)], thread)
    seam([(-edge + corner, -edge), (edge - corner, -edge)], thread)
    seam([(-edge, edge - corner), (-edge, -edge + corner)], thread)
    seam([(edge, edge - corner), (edge, -edge + corner)], thread)
    kit.render('field', 88)


PITCH = TILE / 14


def patch(name, tint, thread_colour, height=2.2):
    """Nine slices of 16. The middle is exactly one tile of linen, so it repeats without a step."""
    start()
    size = TILE + 32
    lights((size, size))
    above(size, size)
    catcher(size, size)
    soft_box('Patch', (size - 12, size - 12), height, 7, cloth(name, tint))
    inner = size / 2 - 12.5
    thread = spun('Patch thread', thread_colour)
    group = bpy.context.collection
    before = set(group.objects)
    for a, b in (((-inner + 2, inner), (inner - 2, inner)), ((-inner + 2, -inner), (inner - 2, -inner)), ((-inner, inner - 2), (-inner, -inner + 2)), ((inner, inner - 2), (inner, -inner + 2))):
        seam([a, b], thread, pitch=PITCH)
    for item in set(group.objects) - before:
        item.location.z = height
    kit.render(name, 86)


def hem():
    """The cut and folded edge around the video. The middle is open. Nine slices of 26 around one tile of linen."""
    start()
    size = TILE + 52
    lights((size, size))
    above(size, size)
    catcher(size, size)
    material = cloth('Hem', (0.86, 0.67, 0.45))
    outer, inner, height = size / 2 - 10, size / 2 - 24, 2.6
    for index, (x, y, w, h) in enumerate(((0, (outer + inner) / 2, outer * 2, outer - inner), (0, -(outer + inner) / 2, outer * 2, outer - inner), ((outer + inner) / 2, 0, outer - inner, inner * 2 + 1.5), (-(outer + inner) / 2, 0, outer - inner, inner * 2 + 1.5))):
        band = soft_box('Hem %d' % index, (w, h), height, 1.6, material)
        band.location = (x, y, 0)
    group = bpy.context.collection
    before = set(group.objects)
    thread = spun('Hem thread', CREAM)
    for line in (outer - 3.4, inner + 3.4):
        seam([(-line + 3, line), (line - 3, line)], thread, pitch=PITCH)
        seam([(-line + 3, -line), (line - 3, -line)], thread, pitch=PITCH)
        seam([(-line, line - 3), (-line, -line + 3)], thread, pitch=PITCH)
        seam([(line, line - 3), (line, -line + 3)], thread, pitch=PITCH)
    for item in set(group.objects) - before:
        item.location.z = height
    kit.render('hem', 86)


def pleat():
    """The raised tuck that the timeline is printed on and the pegs hold. It repeats along x."""
    start()
    width, tall = 132, 74
    lights((width, tall))
    above(width, tall)
    catcher(width, tall)
    material = cloth('Tuck', (0.94, 0.77, 0.55))
    profile = [(23, 0), (23.2, 1.5), (22, 2.6), (18, 3.0), (-17, 3.4), (-21.5, 3.1), (-23.2, 1.9), (-23, 0.2)]
    count = 24
    vertices = [((i / count - 0.5) * width * 1.0, y, z) for i in range(count + 1) for y, z in profile]
    n = len(profile)
    faces = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(count) for k in range(n - 1)]
    for shift in (-width, 0, width):
        item = kit.mesh('Tuck', vertices, faces, material, smooth=True)
        item.location.x = shift
    thread = spun('Tuck thread', CREAM)
    pitch = width / 14
    for index in range(-3, 17):
        x = -width / 2 + index * pitch
        drift = random.uniform(-0.2, 0.2) if 0 <= index < 14 else 0
        before = set(bpy.context.collection.objects)
        stitch((x + 1.4, 19.2 + drift), (x + pitch - 1.6, 19.2 + drift), thread)
        for item in set(bpy.context.collection.objects) - before:
            item.location.z = 2.9
    kit.render('pleat', 86)


def peg():
    """A small beech clothes peg that bites the tuck from below."""
    start()
    width, tall = 40, 96
    lights((width, tall))
    above(width, tall)
    catcher(width, tall)
    beech = kit.wood('Beech', (0.40, 0.235, 0.115), (0.72, 0.50, 0.29), 0.16, 'Y', 0.5, 0.1)
    wire = kit.metal('Spring', (0.42, 0.39, 0.35), 0.32)
    half = 7.4
    # Two arms. The upper one is what the finger meets.
    for lower in (True, False):
        profile = [(38, 1.0), (39, 3.0), (36, 5.4), (27, 6.2), (20, 5.2), (13, 6.4), (4, 7.2), (-12, 8.0), (-30, 9.4), (-39, 9.8), (-41, 8.4), (-40.5, 5.6), (-28, 4.6), (-8, 3.4), (10, 2.4), (26, 1.4)]
        if lower:
            profile = [(y, max(0.05, 3.0 - z * 0.32)) for y, z in profile]
        n = len(profile)
        vertices = [(side * half * (0.93 if lower else 1), y, z) for side in (-1, 1) for y, z in profile]
        faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        arm = kit.mesh('Lower arm' if lower else 'Upper arm', vertices, faces, beech)
        kit.round_edges(arm, 0.75, 4, 0.5)
    for turn in range(5):
        x = -half - 1.1 + turn * (2 * half + 2.2) / 4
        points = [(x + step * 0.12, 7.6 + 3.1 * cos(step * pi / 8), 5.2 + 3.1 * sin(step * pi / 8)) for step in range(17)]
        if turn in (0, 4):
            strand(points, 0.62, wire)
    strand([(-half - 1, 7.6, 8.6), (0, 7.4, 8.9), (half + 1, 7.6, 8.6)], 0.66, wire)
    strand([(-half - 0.9, 10, 6), (-half - 0.7, 20, 5.9), (-half + 1.6, 23.4, 6.1), (0, 23.6, 6.2), (half - 1.6, 23.4, 6.1), (half + 0.7, 20, 5.9), (half + 0.9, 10, 6)], 0.6, wire)
    # The grooves a thumb looks for.
    dark = kit.wood('Groove wood', (0.10, 0.05, 0.02), (0.2, 0.11, 0.05), 0.16, 'Y', 0.7, 0)
    for y in (-26, -29.2, -32.4):
        kit.box('Groove', (0, y, 9.18 + (-26 - y) * 0.04), (half * 1.5, 0.8, 0.5), dark)
    kit.render('peg', 90)


def button(name, colour, gloss=0.22, pearl=0.0):
    """A turned button with a raised rim. The sign on it is drawn by the page."""
    start()
    lights((72, 72))
    above(72, 72)
    catcher(72, 72)
    m = kit.Nodes(name)
    vector = m.coordinates((0.05, 0.05, 0.05))
    cloud = m.noise(vector, 1.6, 7, 0.62, 1.8)
    streak = m.noise(m.coordinates((0.02, 0.22, 0.05), rotation=(0, 0, 0.5)), 2.2, 6, 0.7, 0.8)
    tone = m.math('ADD', m.math('MULTIPLY', cloud, 0.55), m.math('MULTIPLY', streak, 0.45))
    m.surface_set(Base_Color=m.ramp(tone, [(0.3, tuple(c * 0.66 for c in colour)), (0.52, colour), (0.76, tuple(min(1, c * 1.22 + 0.02) for c in colour))]), Roughness=gloss)
    m.surface.inputs['Coat Weight'].default_value = 0.7
    m.surface.inputs['Coat Roughness'].default_value = 0.12
    m.surface.inputs['Subsurface Weight'].default_value = 0.12
    m.surface.inputs['Subsurface Radius'].default_value = (3, 2, 1.5)
    profile = [(0.4, 27), (1.6, 29.2), (3.4, 30), (5.2, 29.4), (6.4, 27.4), (6.5, 25.6), (5.6, 23.8), (4.4, 22.4), (3.9, 20), (3.75, 10), (3.7, 0.01)]
    disc = kit.lathe(name, profile, m.material, 'Z', 160)
    disc.modifiers.clear()
    smooth = disc.modifiers.new('Round', 'SUBSURF')
    smooth.levels = smooth.render_levels = 2
    kit.render(name, 90)


def side_hem():
    """The folded left edge of the long sheet. It repeats downwards. The right edge is its mirror image."""
    start()
    width, tall = 30, 132
    lights((width, tall))
    above(width, tall)
    catcher(width, tall)
    material = cloth('Side hem', (0.90, 0.735, 0.53))
    profile = [(-14.6, 0), (-14.9, 1.3), (-14.0, 2.5), (-11.5, 2.9), (1.5, 2.7), (4.6, 2.3), (5.6, 1.3), (5.5, 0.1)]
    count, n = 40, len(profile)
    vertices = [(x, (i / count - 0.5) * tall, z) for i in range(count + 1) for x, z in profile]
    faces = [(i * n + k, (i + 1) * n + k, (i + 1) * n + k + 1, i * n + k + 1) for i in range(count) for k in range(n - 1)]
    for shift in (-tall, 0, tall):
        kit.mesh('Side hem', vertices, faces, material, smooth=True).location.y = shift
    thread = spun('Hem thread', OUTLINE)
    pitch = tall / 14
    before = set(bpy.context.collection.objects)
    for index in range(-3, 17):
        y = -tall / 2 + index * pitch
        drift = random.uniform(-0.2, 0.2) if 0 <= index < 14 else 0
        stitch((1.2 + drift, y + 1.4), (1.2 + drift, y + pitch - 1.7), thread)
    for item in set(bpy.context.collection.objects) - before:
        item.location.z = 2.5
    kit.render('side-hem', 86)


def eyelet(name, hole=None):
    """One step of the work. A ring of stitches marks it, and a hole is cut when the step is reached."""
    start()
    lights((48, 48))
    above(48, 48)
    catcher(48, 48)
    thread = spun('Eyelet thread', (0.42, 0.25, 0.12))
    if hole is None:
        for index in range(12):
            angle = index / 12 * 2 * pi
            ends = [(10.5 * cos(angle + side * 0.155), 10.5 * sin(angle + side * 0.155)) for side in (-1, 1)]
            stitch(*ends, thread, 0.55)
        return kit.render(name, 90)
    m = kit.Nodes('Through')
    m.surface_set(Base_Color=(0.02, 0.012, 0.008, 1), Roughness=1.0)
    if hole:
        m.surface.inputs['Emission Color'].default_value = (*hole, 1)
        m.surface.inputs['Emission Strength'].default_value = 1
    kit.lathe('Hole', [(0.02, 8.6), (0.021, 0.01)], m.material, 'Z', 64)
    for index in range(40):
        angle = index / 40 * 2 * pi + random.uniform(-0.02, 0.02)
        near, far = 7.9, 12.6 + random.uniform(-0.3, 0.3)
        points = [(near * cos(angle), near * sin(angle), 0.1), (8.6 * cos(angle), 8.6 * sin(angle), 1.7), (10.6 * cos(angle), 10.6 * sin(angle), 1.9), (far * cos(angle), far * sin(angle), -0.2)]
        strand(points, 0.62, thread)
    kit.render(name, 90)


def pin():
    """The playing position: a dressmaker's pin with a head of red glass."""
    start()
    width, tall = 20, 88
    lights((width, tall))
    above(width, tall)
    catcher(width, tall)
    steel = kit.metal('Pin', (0.55, 0.53, 0.50), 0.22)
    shaft = kit.lathe('Shaft', [(-40, 0.05), (-34, 0.62), (30, 0.72)], steel, 'Y', 24)
    shaft.location.z = 3.4
    glass = kit.Nodes('Red glass')
    glass.surface_set(Base_Color=(0.50, 0.018, 0.014, 1), Roughness=0.06)
    glass.surface.inputs['Coat Weight'].default_value = 1
    glass.surface.inputs['Subsurface Weight'].default_value = 0.3
    profile = [(30 + 5.2 - 5.2 * cos(step / 24 * pi), max(0.01, 5.2 * sin(step / 24 * pi))) for step in range(25)]
    kit.lathe('Head', profile, glass.material, 'Y', 48).location.z = 4.6
    kit.render('pin', 90)


def ribbon():
    """Practice mark: woven silk with a swallow tail."""
    start()
    width, tall = 44, 72
    lights((width, tall))
    above(width, tall)
    catcher(width, tall)
    m = kit.Nodes('Silk')
    rib = m.add('TexWave', wave_type='BANDS', bands_direction='Y', wave_profile='SIN')
    rib.inputs['Scale'].default_value = 0.34
    m.tree.links.new(m.coordinates(), rib.inputs['Vector'])
    warp = m.add('TexWave', wave_type='BANDS', bands_direction='X', wave_profile='SIN')
    warp.inputs['Scale'].default_value = 0.5
    m.tree.links.new(m.coordinates(), warp.inputs['Vector'])
    weave = m.math('ADD', rib.outputs['Fac'], m.math('MULTIPLY', warp.outputs['Fac'], 0.5))
    tone = m.noise(m.coordinates((0.2, 0.05, 0.2)), 1.2, 5, 0.6)
    m.surface_set(Base_Color=m.mix(tone, (0.27, 0.010, 0.012), (0.40, 0.022, 0.020)), Roughness=0.46, Normal=m.bump(weave, 0.5, 0.35))
    m.surface.inputs['Sheen Weight'].default_value = 0.5
    m.surface.inputs['Anisotropic'].default_value = 0.6
    columns, rows = 14, 40
    vertices, faces = [], []
    for row in range(rows + 1):
        v = row / rows
        for column in range(columns + 1):
            u = column / columns - 0.5
            notch = 8.5 * (1 - abs(u) * 2)
            y = 31 - v * (62 - notch)
            z = 1.0 + 1.5 * sin(v * 5.2 + 0.4) * (0.3 + v) + 0.5 * cos(u * pi) + (1.4 * max(0, v - 0.86) / 0.14 * abs(u) * 2)
            vertices.append((u * 26, y, max(0.3, z)))
            if row and column:
                k = len(vertices) - 1
                faces.append((k - columns - 2, k - columns - 1, k, k - 1))
    item = kit.mesh('Ribbon', vertices, faces, m.material, smooth=True)
    solid = item.modifiers.new('Thick', 'SOLIDIFY')
    solid.thickness = 0.35
    # A folded top with a line of stitches, as it is sewn to a page.
    kit.box('Fold', (0, 29.4, 2.3), (26.3, 3.6, 1.3), m.material, 0.5, 3)
    before = set(bpy.context.collection.objects)
    seam([(-11, 29.4), (11, 29.4)], spun('Gold thread', (0.72, 0.50, 0.24)), 4, 2.2)
    for thing in set(bpy.context.collection.objects) - before:
        thing.location.z = 2.9
    kit.render('ribbon', 90)


def card():
    """A thick deckle-edged card with one corner that will not lie flat. Nine slices of 60."""
    start()
    width = 260
    lights((width, width))
    above(width, width)
    catcher(width, width)
    m = kit.Nodes('Card')
    vector = m.coordinates((1 / 200,) * 3)
    colour = m.add('TexImage', image=bpy.data.images.load(str(kit.OUT / 'paper.webp'), check_existing=True))
    m.tree.links.new(vector, colour.inputs['Vector'])
    tooth = m.noise(m.coordinates(), 0.35, 7, 0.75)
    m.surface_set(Base_Color=m.mix(0.62, colour.outputs['Color'], (0.905, 0.845, 0.72)), Roughness=0.92, Normal=m.bump(tooth, 0.2, 0.8))
    m.surface.inputs['Subsurface Weight'].default_value = 0.1
    half, count = 112, 90
    noise = [random.gauss(0, 1) for _ in range(4 * count)]
    soft = [(noise[i - 2] + 2 * noise[i - 1] + 3 * noise[i] + 2 * noise[(i + 1) % len(noise)] + noise[(i + 2) % len(noise)]) / 9 for i in range(len(noise))]
    ring = []
    for side in range(4):
        for step in range(count):
            t = step / count * 2 - 1
            x, y = {0: (t, 1), 1: (1, -t), 2: (-t, -1), 3: (-1, t)}[side]
            ring.append((x, y, soft[side * count + step]))
    vertices, faces = [], []
    levels = [(1.0, 0.0), (0.4, 1.4), (-0.6, 2.6), (-2.0, 3.0), (-9, 3.05), (-40, 3.0)]
    for grow, z in levels:
        for x, y, rough in ring:
            jitter = rough * (0.85 if grow > -3 else 0.1)
            px, py = x * (half + grow + jitter), y * (half + grow + jitter)
            curl = max(0, (px - py) / (2 * half) - 0.80) / 0.2
            vertices.append((px, py, z + 9 * curl ** 2))
    n = len(ring)
    for level in range(len(levels) - 1):
        faces += [(level * n + i, level * n + (i + 1) % n, (level + 1) * n + (i + 1) % n, (level + 1) * n + i) for i in range(n)]
    faces.append(tuple(range((len(levels) - 1) * n, len(levels) * n)))
    kit.mesh('Card', vertices, faces, m.material, smooth=True)
    kit.render('card', 88)


field()
patch('patch', (0.82, 0.615, 0.39), OUTLINE)
patch('patch-madder', (0.33, 0.066, 0.036), (0.90, 0.72, 0.47))
hem()
pleat()
peg()
button('button-horn', (0.27, 0.142, 0.066))
button('button-red', (0.56, 0.040, 0.030), 0.18)
side_hem()
eyelet('eyelet-mark')
eyelet('eyelet-lit', (1.0, 0.70, 0.34))
pin()
ribbon()
card()
kit.save('Trim')
