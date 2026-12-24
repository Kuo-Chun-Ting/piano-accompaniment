"""Shared helpers for the workspace models. One Blender unit is one centimetre unless a script says otherwise."""
import bpy
from math import pi
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / 'assets/roll/model'


def reset(samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    use_gpu()
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.transparent_max_bounces = 12
    scene.render.film_transparent = True
    # Plain sRGB keeps the colours of the page. The lights stay below clipping instead.
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.new('World')
    scene.world.use_nodes = True
    OUT.mkdir(parents=True, exist_ok=True)
    return scene


def use_gpu():
    preferences = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('METAL', 'OPTIX', 'CUDA'):
        try:
            preferences.compute_device_type = backend
        except TypeError:
            continue
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == backend
        bpy.context.scene.cycles.device = 'GPU'
        return


def is_draft():
    """A quick look while modelling. Write "draft" into .data/claude-render to turn it on."""
    marker = ROOT / '.data/claude-render'
    return marker.exists() and marker.read_text().strip() == 'draft'


def ambient(colour, strength):
    background = bpy.context.scene.world.node_tree.nodes['Background']
    background.inputs['Color'].default_value = (*colour, 1)
    background.inputs['Strength'].default_value = strength


def area(name, location, target, size, power, colour=(1, 1, 1), shape='RECTANGLE'):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = shape
    data.size, data.size_y = size if isinstance(size, tuple) else (size, size)
    data.energy = power
    data.color = colour
    light = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(light)
    light.location = location
    aim(light, target)
    return light


def aim(item, target):
    from mathutils import Vector
    direction = Vector(target) - item.location
    item.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


class Nodes:
    """Short names for building one Principled material."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.surface = self.tree.nodes['Principled BSDF']

    def add(self, kind, **values):
        node = self.tree.nodes.new('ShaderNode' + kind)
        for key, value in values.items():
            if key.startswith('in_'):
                self.set(node, key[3:], value)
            else:
                setattr(node, key, value)
        return node

    def set(self, node, name, value):
        socket = node.inputs[int(name)] if name.isdigit() else node.inputs[name.replace('_', ' ')]
        if hasattr(value, 'is_output'):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def surface_set(self, **values):
        for name, value in values.items():
            self.set(self.surface, name, value)
        return self

    def coordinates(self, scale=(1, 1, 1), kind='Object', rotation=(0, 0, 0), location=(0, 0, 0)):
        source = self.add('TexCoord')
        mapping = self.add('Mapping')
        self.tree.links.new(source.outputs[kind], mapping.inputs['Vector'])
        mapping.inputs['Scale'].default_value = scale
        mapping.inputs['Rotation'].default_value = rotation
        mapping.inputs['Location'].default_value = location
        return mapping.outputs['Vector']

    def noise(self, vector, scale, detail=6, roughness=0.6, distortion=0):
        node = self.add('TexNoise')
        node.inputs['Scale'].default_value = scale
        node.inputs['Detail'].default_value = detail
        node.inputs['Roughness'].default_value = roughness
        node.inputs['Distortion'].default_value = distortion
        self.tree.links.new(vector, node.inputs['Vector'])
        return node.outputs['Fac']

    def ramp(self, value, stops):
        node = self.add('ValToRGB')
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (position, colour) in zip(elements, stops):
            element.position = position
            element.color = (*colour, 1) if len(colour) == 3 else colour
        self.tree.links.new(value, node.inputs['Fac'])
        return node.outputs['Color']

    def math(self, operation, a, b=0.0, clamp=False):
        node = self.add('Math', operation=operation, use_clamp=clamp)
        self.set(node, '0', a)
        self.set(node, '1', b)
        return node.outputs[0]

    def mix(self, factor, a, b, blend='MIX'):
        node = self.add('MixRGB', blend_type=blend)
        self.set(node, 'Fac', factor)
        self.set(node, 'Color1', a if hasattr(a, 'is_output') else (*a, 1))
        self.set(node, 'Color2', b if hasattr(b, 'is_output') else (*b, 1))
        return node.outputs[0]

    def bump(self, height, strength=0.2, distance=0.1, normal=None):
        node = self.add('Bump')
        node.inputs['Strength'].default_value = strength
        node.inputs['Distance'].default_value = distance
        self.tree.links.new(height, node.inputs['Height'])
        if normal is not None:
            self.tree.links.new(normal, node.inputs['Normal'])
        return node.outputs['Normal']


def wood(name, dark, light, scale=1.0, along='X', gloss=0.36, coat=0.25):
    """Grain that follows the board. `along` is the axis of the grain in object space."""
    m = Nodes(name)
    stretch = {'X': (0.05, 1, 1), 'Y': (1, 0.05, 1), 'Z': (1, 1, 0.05)}[along]
    per_object = m.add('ObjectInfo').outputs['Random']
    shift = m.add('CombineXYZ')
    for axis in 'XYZ':
        m.tree.links.new(m.math('MULTIPLY', per_object, 37.0), shift.inputs[axis])
    source = m.add('TexCoord').outputs['Object']
    moved = m.add('VectorMath', operation='ADD')
    m.tree.links.new(source, moved.inputs[0])
    m.tree.links.new(shift.outputs[0], moved.inputs[1])
    mapping = m.add('Mapping')
    m.tree.links.new(moved.outputs[0], mapping.inputs['Vector'])
    mapping.inputs['Scale'].default_value = tuple(s * scale for s in stretch)
    vector = mapping.outputs['Vector']
    warp = m.noise(vector, 0.9, 3, 0.5)
    rings = m.add('TexWave', wave_type='BANDS', bands_direction={'X': 'Y', 'Y': 'X', 'Z': 'X'}[along], wave_profile='SAW')
    rings.inputs['Scale'].default_value = 0.8
    rings.inputs['Distortion'].default_value = 7.5
    rings.inputs['Detail'].default_value = 3
    rings.inputs['Detail Scale'].default_value = 1.4
    m.tree.links.new(vector, rings.inputs['Vector'])
    pores = m.noise(vector, 26, 4, 0.75)
    fine = m.noise(vector, 9, 5, 0.7)
    tone = m.math('ADD', m.math('MULTIPLY', rings.outputs['Fac'], 0.5), m.math('MULTIPLY', fine, 0.5))
    tone = m.math('ADD', tone, m.math('MULTIPLY', m.math('SUBTRACT', warp, 0.5), 0.5))
    colour = m.ramp(tone, [(0.22, dark), (0.52, tuple((a + b) / 2 for a, b in zip(dark, light))), (0.82, light)])
    colour = m.mix(m.math('MULTIPLY', m.math('LESS_THAN', pores, 0.39), 0.55), colour, tuple(c * 0.35 for c in dark))
    m.surface_set(Base_Color=colour, Roughness=m.math('ADD', gloss, m.math('MULTIPLY', fine, 0.16)),
                  Normal=m.bump(m.math('ADD', pores, m.math('MULTIPLY', tone, 0.4)), 0.12, 0.02))
    m.surface.inputs['Coat Weight'].default_value = coat
    m.surface.inputs['Coat Roughness'].default_value = 0.16
    return m.material


def metal(name, colour, roughness=0.3, brushed=0.0):
    m = Nodes(name)
    vector = m.coordinates((1, 1, 1))
    smear = m.noise(vector, 3.2, 6, 0.65)
    scratch = m.noise(m.coordinates((40, 1.5, 40)), 6, 4, 0.8)
    m.surface_set(Base_Color=m.mix(m.math('MULTIPLY', smear, 0.45), colour, tuple(c * 0.55 for c in colour)), Metallic=1.0,
                  Roughness=m.math('ADD', roughness, m.math('MULTIPLY', m.math('SUBTRACT', smear, 0.4), 0.3)),
                  Normal=m.bump(scratch, 0.05 + brushed, 0.01))
    return m.material


def lacquer(name='Lacquer'):
    m = Nodes(name)
    vector = m.coordinates()
    haze = m.noise(vector, 0.8, 5, 0.6)
    m.surface_set(Base_Color=(0.0065, 0.0055, 0.006, 1), Roughness=m.math('ADD', 0.1, m.math('MULTIPLY', haze, 0.12)),
                  Normal=m.bump(m.noise(vector, 2.2, 2, 0.4), 0.02, 0.05))
    m.surface.inputs['Coat Weight'].default_value = 1
    m.surface.inputs['Coat Roughness'].default_value = 0.04
    return m.material


def felt(name, colour, scale=1.0):
    m = Nodes(name)
    vector = m.coordinates()
    fuzz = m.noise(vector, 34 * scale, 8, 0.8, 0.6)
    patch = m.noise(vector, 1.4 * scale, 3, 0.5)
    m.surface_set(Base_Color=m.mix(m.math('MULTIPLY', patch, 0.6), colour, tuple(c * 0.5 for c in colour)), Roughness=0.96, Normal=m.bump(fuzz, 0.9, 0.06))
    m.surface.inputs['Sheen Weight'].default_value = 0.6
    m.surface.inputs['Sheen Roughness'].default_value = 0.45
    m.surface.inputs['Sheen Tint'].default_value = (*[min(1, c * 2.2 + 0.1) for c in colour], 1)
    return m.material


def mesh(name, vertices, faces, material=None, parent=None, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    item = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(item)
    if material:
        data.materials.append(material)
    if parent:
        item.parent = parent
    if smooth:
        for polygon in data.polygons:
            polygon.use_smooth = True
    return item


def box(name, centre, size, material=None, bevel=0.0, segments=3, parent=None):
    x, y, z = (value / 2 for value in size)
    corners = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    item = mesh(name, corners, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], material, parent)
    item.location = centre
    if bevel:
        round_edges(item, bevel, segments)
    return item


def round_edges(item, width, segments=3, angle=0.6):
    modifier = item.modifiers.new('Round', 'BEVEL')
    modifier.width, modifier.segments, modifier.limit_method, modifier.angle_limit = width, segments, 'ANGLE', angle
    modifier.harden_normals = True
    for polygon in item.data.polygons:
        polygon.use_smooth = True
    return item


def lathe(name, profile, material=None, axis='X', steps=96, parent=None):
    """Turned part. The profile is a list of (distance along the axis, radius)."""
    from math import cos, sin
    vertices, faces = [], []
    for index, (along, radius) in enumerate(profile):
        for step in range(steps):
            angle = 2 * pi * step / steps
            a, b = radius * cos(angle), radius * sin(angle)
            vertices.append({'X': (along, a, b), 'Y': (a, along, b), 'Z': (a, b, along)}[axis])
            if index:
                k, n = index * steps + step, index * steps + (step + 1) % steps
                faces.append((k - steps, n - steps, n, k))
    item = mesh(name, vertices, faces, material, parent, True)
    bpy.context.view_layer.objects.active = item
    normals = item.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    normals.keep_sharp = True
    return item


def ortho(name, location, target, width, resolution):
    """An orthographic camera whose picture is exactly `width` units wide."""
    data = bpy.data.cameras.new(name)
    data.type = 'ORTHO'
    camera = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(camera)
    camera.location = location
    aim(camera, target)
    scene = bpy.context.scene
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    data.ortho_scale = width if resolution[0] >= resolution[1] else width * resolution[1] / resolution[0]
    data.clip_end = 2000
    return camera


def render(name, quality=88, alpha=True, exposure=None):
    scene = bpy.context.scene
    if exposure is not None:
        scene.view_settings.exposure = exposure
    settings = scene.render.image_settings
    settings.file_format = 'WEBP'
    settings.color_mode = 'RGBA' if alpha else 'RGB'
    settings.quality = quality
    scene.render.filepath = str(OUT / (name + '.webp'))
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name, scene.render.resolution_x, scene.render.resolution_y)


def check(name, region, scale=100, alpha=False):
    """A close-up for review only. The region is (left, bottom, right, top) as shares of the picture."""
    scene = bpy.context.scene
    render_settings = scene.render
    keep = (render_settings.filepath, render_settings.resolution_percentage, scene.cycles.samples)
    render_settings.use_border = render_settings.use_crop_to_border = True
    render_settings.border_min_x, render_settings.border_min_y, render_settings.border_max_x, render_settings.border_max_y = region
    render_settings.resolution_percentage = scale
    settings = render_settings.image_settings
    settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGBA' if alpha else 'RGB', 92
    render_settings.filepath = str(ROOT / '.data' / ('claude-' + name + '.webp'))
    bpy.ops.render.render(write_still=True)
    render_settings.use_border = render_settings.use_crop_to_border = False
    render_settings.filepath, render_settings.resolution_percentage, scene.cycles.samples = keep


def save(name):
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (name + '.blend')), compress=True)
