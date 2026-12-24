"""The metal bar the paper is read by. Every key has one hole in it, right above the key.

Blender -b --factory-startup -P tools/roll/reader.py
One unit is one white key. x = 0 is the left edge of A0. The bar is CHEEKS wider than the keys on each side.
"""
import sys
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit

# Keep in step with shared/roll/keyArt.ts and shared/roll/rollNotes.ts.
SHIFT = {1: -0.09, 3: 0.09, 6: -0.13, 8: 0.0, 10: 0.13}
WHITES, CHEEKS = 52, 8.0 / 2.35
HEIGHT = 1.0
SCALE = 64
random = Random(4)

scene = kit.reset(24 if kit.is_draft() else 160)


def centres():
    position = 0
    for midi in range(21, 109):
        note = midi % 12
        if note in SHIFT:
            yield position + SHIFT[note]
            continue
        yield position + 0.5
        position += 1


def worn_brass():
    m = kit.Nodes('Reader brass')
    vector = m.coordinates()
    streaks = m.noise(m.coordinates((0.35, 9, 1)), 3, 6, 0.75)
    spots = m.noise(vector, 0.55, 6, 0.7)
    # Paper has polished the middle for years. The ends keep their brown skin.
    split = m.add('SeparateXYZ')
    m.tree.links.new(vector, split.inputs[0])
    inside = m.math('SMOOTH_MIN', m.math('MULTIPLY', m.math('SUBTRACT', split.outputs['X'], -26.6), 1.6), m.math('MULTIPLY', m.math('SUBTRACT', 26.6, split.outputs['X']), 1.6))
    polish = m.math('ADD', m.math('MULTIPLY', inside, 1, True), m.math('MULTIPLY', m.math('SUBTRACT', streaks, 0.5), 0.8), True)
    dull = m.mix(spots, (0.30, 0.17, 0.065), (0.46, 0.29, 0.12))
    bright = m.mix(m.math('MULTIPLY', spots, 0.5), (0.80, 0.58, 0.30), (0.62, 0.42, 0.19))
    m.surface_set(Base_Color=m.mix(polish, dull, bright), Metallic=1.0,
                  Roughness=m.math('SUBTRACT', m.math('ADD', 0.42, m.math('MULTIPLY', streaks, 0.16)), m.math('MULTIPLY', polish, 0.14)),
                  Normal=m.bump(streaks, 0.12, 0.01))
    return m.material


total = WHITES + 2 * CHEEKS
brass = worn_brass()
bar = kit.box('Reader', (WHITES / 2, 0, -0.2), (total - 0.5, HEIGHT * 0.86, 0.5), brass)
cutter = None
for x in centres():
    hole = kit.box('Hole', (x, 0.02, 0), (0.27, 0.30, 1.4))
    kit.round_edges(hole, 0.09, 4, 0.5)
    bpy.context.view_layer.objects.active = hole
    hole.select_set(True)
    bpy.ops.object.modifier_apply(modifier='Round')
    if cutter:
        cutter.select_set(True)
        bpy.context.view_layer.objects.active = cutter
        bpy.ops.object.join()
    else:
        cutter = hole
    bpy.ops.object.select_all(action='DESELECT')
cut = bar.modifiers.new('Holes', 'BOOLEAN')
cut.object, cut.operation, cut.solver = cutter, 'DIFFERENCE', 'EXACT'
kit.round_edges(bar, 0.055, 4, 0.6)
cutter.hide_render = True
kit.box('Tubes', (WHITES / 2, 0, -0.62), (total - 0.6, HEIGHT * 0.8, 0.1), kit.Nodes('Dark').surface_set(Base_Color=(0.004, 0.003, 0.003, 1), Roughness=1.0).material)

steel = kit.metal('Screw steel', (0.52, 0.49, 0.44), 0.3)
for x in (-CHEEKS + 0.95, -CHEEKS + 2.7, WHITES + CHEEKS - 0.95, WHITES + CHEEKS - 2.7):
    screw = kit.lathe('Screw', [(0.0, 0.21), (0.05, 0.215), (0.085, 0.18), (0.1, 0.1), (0.103, 0.001)], steel, 'Z', 48)
    screw.location = (x, 0, 0.05)
    slot = kit.box('Slot', (x, 0, 0.15), (0.33, 0.045, 0.06), kit.Nodes('Slot').surface_set(Base_Color=(0.01, 0.008, 0.006, 1)).material)
    slot.rotation_euler[2] = random.uniform(0, 3)

kit.ortho('Front', (WHITES / 2, 0, 60), (WHITES / 2, 0, 0), total, (round(total * SCALE), round(HEIGHT * SCALE)))
scene.camera.rotation_euler = (0, 0, 0)

for name, world, lights in (
    ('day', ((1, 0.97, 0.93), 0.42), [((60, 16, 22), (30, 12), 9500, (1, 0.96, 0.88)), ((WHITES / 2, 26, 26), (70, 5), 5200, (1, 0.98, 0.95))]),
    ('lamp', ((0.42, 0.34, 0.30), 0.12), [((50, 12, 14), (9, 9), 2600, (1, 0.72, 0.42)), ((WHITES / 2, 22, 22), (66, 4), 1900, (1, 0.76, 0.48))]),
):
    for item in [item for item in bpy.data.objects if item.type == 'LIGHT']:
        bpy.data.objects.remove(item)
    kit.ambient(*world)
    for index, (place, size, power, colour) in enumerate(lights):
        kit.area('Light %d' % index, place, (WHITES / 2, 0, 0), size, power, colour)
    kit.render('reader-' + name, 90)
    kit.check('reader-' + name, (0.0, 0, 0.25, 1), 130)
kit.save('Reader')
