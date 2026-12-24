"""How a long linen sheet falls from its roller and settles, simulated once and replayed in the browser.

Blender -b --factory-startup -P tools/roll/cloth.py
Writes assets/roll/model/cloth.bin (16-bit floats) and cloth.json (what is where in it).
Lengths are in sheet widths. x is to the right, y is up and z points at the viewer.
"""
import json
import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import kit

# The sheet in metres while it is simulated.
WIDE, LONG = 1.6, 1.5
COLUMNS, ROWS = 41, 41
FPS = 60
KEPT = (17, 25)
scene = kit.reset(16)
scene.render.fps = FPS


def grid(name, top):
    vertices = [((c / (COLUMNS - 1) - 0.5) * WIDE, 0, top - r / (ROWS - 1) * LONG) for r in range(ROWS) for c in range(COLUMNS)]
    faces = [(r * COLUMNS + c, (r + 1) * COLUMNS + c, (r + 1) * COLUMNS + c + 1, r * COLUMNS + c + 1) for r in range(ROWS - 1) for c in range(COLUMNS - 1)]
    return kit.mesh(name, vertices, faces)


def make_cloth(item, mass, bend, air):
    held = item.vertex_groups.new(name='Held')
    held.add(list(range(COLUMNS)), 1, 'REPLACE')
    modifier = item.modifiers.new('Cloth', 'CLOTH')
    settings = modifier.settings
    settings.quality = 14
    settings.mass = mass
    settings.air_damping = air
    settings.tension_stiffness = settings.compression_stiffness = 32
    settings.shear_stiffness = 14
    settings.bending_stiffness = bend
    settings.tension_damping = settings.compression_damping = 9
    settings.shear_damping = 7
    settings.bending_damping = 0.9
    settings.vertex_group_mass = 'Held'
    modifier.collision_settings.use_self_collision = False
    return modifier


def run(item, modifier, frames, path, sway):
    """Moves the held edge along `path` and reads the sheet back, relative to where a rigid one would be."""
    scene.frame_start, scene.frame_end = 1, frames
    modifier.point_cache.frame_start, modifier.point_cache.frame_end = 1, frames
    for frame in range(1, frames + 1):
        item.location.z = path((frame - 1) / FPS)
        # Linen leaves the front of the roller, so the sheet is thrown a little towards the room.
        item.location.y = -sway((frame - 1) / FPS)
        item.keyframe_insert('location', index=2, frame=frame)
        item.keyframe_insert('location', index=1, frame=frame)
    for curve in curves_of(item):
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
    taken = []
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
        graph = bpy.context.evaluated_depsgraph_get()
        seen = item.evaluated_get(graph)
        points = np.empty(len(seen.data.vertices) * 3, 'f')
        seen.data.vertices.foreach_get('co', points)
        points = points.reshape(ROWS, COLUMNS, 3)
        flat = np.empty_like(points.reshape(-1))
        item.data.vertices.foreach_get('co', flat)
        moved = points - flat.reshape(ROWS, COLUMNS, 3)
        moved[..., 1] += seen.matrix_world.translation.y
        taken.append(np.stack([moved[..., 0], moved[..., 2], -moved[..., 1]], -1) / WIDE)
    return np.array(taken)


def curves_of(item):
    action = item.animation_data.action
    if hasattr(action, 'fcurves'):
        return action.fcurves
    return [curve for layer in action.layers for strip in layer.strips for bag in strip.channelbags for curve in bag.fcurves]


def thin(frames, columns, rows):
    """Fewer points than were simulated. The browser joins them with smooth steps."""
    picked_rows = np.linspace(0, ROWS - 1, rows).round().astype(int)
    picked_columns = np.linspace(0, COLUMNS - 1, columns).round().astype(int)
    return frames[:, picked_rows][:, :, picked_columns]


def straighten(frames, share):
    """The rod in the hem is stiff, so the last rows bend towards one straight line."""
    rows = frames.shape[1]
    across = np.linspace(-0.5, 0.5, frames.shape[2])
    for frame in frames:
        for axis in range(3):
            slope, middle = np.polyfit(across, frame[-1, :, axis], 1)
            line = middle + slope * across
            for row in range(rows):
                pull = max(0, (row / (rows - 1) - (1 - share)) / share) ** 1.5
                frame[row, :, axis] = frame[row, :, axis] * (1 - pull) + line * pull
    return frames


def breeze(strength, seed, size):
    data = bpy.data.objects.new('Breeze', None)
    bpy.context.collection.objects.link(data)
    bpy.context.view_layer.objects.active = data
    data.select_set(True)
    bpy.ops.object.forcefield_toggle()
    data.field.type = 'TURBULENCE'
    data.field.strength, data.field.seed, data.field.size, data.field.flow = strength, seed, size, 0.4
    return data


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


# 1. The fall. It gathers speed under its own weight and is caught within a tenth of a second.
FALL = 0.82


def fallen(seconds):
    s = min(1.0, seconds / FALL)
    speeding = 0.8
    peak = 2 / (1 + (1 - speeding))
    if s < speeding:
        return LONG * peak * s * s / (2 * speeding) / 1.0
    rest = (s - speeding) / (1 - speeding)
    before = peak * speeding / 2
    return LONG * min(1.0, before + peak * (1 - speeding) * (rest - rest * rest / 2) * 1.0)


settle = fallen(FALL)
wind = breeze(420, 5, 0.6)
sheet = grid('Falling sheet', LONG)
for vertex in sheet.data.vertices:
    # Linen that has been rolled up keeps a little of the curl.
    vertex.co.y = 0.012 * sin(vertex.co.z * 8 + vertex.co.x * 2.6)
modifier = make_cloth(sheet, 0.36, 0.35, 1.0)
fall = run(sheet, modifier, 180, lambda t: -fallen(t) * LONG / settle, lambda t: 0.07 * sin(pi * min(1, t / FALL)) ** 2)
print('FALL', fall.shape, 'z', fall[..., 2].min(), fall[..., 2].max(), 'end', np.abs(fall[-1]).max())
bpy.data.objects.remove(sheet)
bpy.data.objects.remove(wind)

# 2. Winding on by one length. The sheet is pulled up, runs slack when the roller stops, then hangs again.
WIND = 0.9
wind = breeze(190, 11, 0.55)
sheet = grid('Rising sheet', 0)
modifier = make_cloth(sheet, 0.36, 0.35, 1.0)
rise = run(sheet, modifier, 150, lambda t: LONG * 0.92 * ease(t / WIND), lambda t: 0.03 * sin(pi * min(1, t / WIND)) ** 2)
print('RISE', rise.shape, 'z', rise[..., 2].min(), rise[..., 2].max(), 'end', np.abs(rise[-1]).max())
bpy.data.objects.remove(wind)

# 3. The sheet at rest. The middle hangs flat for the video. Loose cloth gathers in soft folds along the sides.
FINE = (97, 49)
across = np.linspace(-0.5, 0.5, FINE[0])
down = np.linspace(0, 1, FINE[1])
rest = np.zeros((FINE[1], FINE[0], 3))
for row, v in enumerate(down):
    for column, u in enumerate(across):
        side = max(0, (abs(u) - 0.405) / 0.095)
        hand = 1 if u > 0 else -1
        loose = side ** 1.4 * (0.35 + 0.65 * sin(pi * min(1, v * 0.9 + 0.12)) ** 0.7)
        wave = sin((abs(u) - 0.405) / 0.095 * 2.6 * pi + 0.7 * hand + v * 1.1) + 0.35 * sin(v * 7.3 + hand * 1.9 + u * 21)
        rest[row, column] = (-hand * loose * (0.0035 + 0.002 * sin(v * 5.1 + hand)), 0, loose * 0.0085 * wave + 0.0009 * sin(v * 4.1 + u * 6.3))

fall, rise = straighten(thin(fall, *KEPT), 0.16), straighten(thin(rise, *KEPT), 0.16)
# Both end exactly at rest, so nothing jumps when the replay is over.
for frames in (fall, rise):
    count = len(frames)
    for index in range(count):
        frames[index] -= frames[-1] * ease((index / count - 0.35) / 0.65)

blob, parts = b'', {}
for name, values in (('fall', fall), ('rise', rise), ('rest', rest[None])):
    parts[name] = {'offset': len(blob) // 2, 'frames': values.shape[0], 'rows': values.shape[1], 'columns': values.shape[2]}
    blob += values.astype('<f2').tobytes()
(kit.OUT / 'cloth.bin').write_bytes(blob)
travel = {
    'fall': [round(min(1, fallen(index / FPS) / settle), 5) for index in range(len(fall))],
    'rise': [round(ease(index / FPS / WIND), 5) for index in range(len(rise))],
}
(kit.OUT / 'cloth.json').write_text(json.dumps({'fps': FPS, 'parts': parts, 'travel': travel}, separators=(',', ':')) + '\n')
for name, values in (('fall', fall), ('rise', rise)):
    # The furthest the sheet stands out from its plane, ten times a second.
    print(name, [round(float(np.abs(values[i, 3:, :, 2]).max()), 3) for i in range(0, len(values), 6)])
print('BYTES', len(blob))
kit.save('Cloth')
