"""Export the original fleet with Blender --background --factory-startup --python fleet.py."""
from pathlib import Path
from random import Random
import bpy

if not bpy.app.background:
    raise RuntimeError("Use a separate background process, not an interactive scene.")
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(97)


def paint(name, base, trim, rear, front):
    # One texel per tenth of a metre; pixel coordinates run from tail to nose.
    if name in ['Pickup','Estate','Saloon','Sunbird','Camper','Roadster']:
        base = 'e4ded3'
    pixels = [base] * (32 * 64)

    def rect(x, y, w, h, color):
        for row in range(y, y+h):
            for col in range(x, x+w):
                pixels[row*32+col] = color

    ink, chrome, glint = '23182a', 'a69985', 'fff1c4'
    rect(3, 5, 2, 54, ink)
    rect(26, 5, 2, 54, trim)
    rect(25, 6, 1, 51, glint)
    rect(6, 9, 1, 45, trim)
    rect(5, 7, 22, 2, chrome)
    for x in [6, 21]:
        rect(x, 8, 5, 2, 'fa3926')
        rect(x, 54, 5, 2, glint)
    for i in range(17):
        rect(rng.randrange(5, 26), rng.randrange(9, 54), 1, rng.randrange(1, 4),
             rng.choice([trim, base, base, chrome]))
    if name == 'Courier':
        for x in [11, 17]:
            rect(x, 8, 4, 49, ink)
            rect(x, 44, 1, 12, '8b3e1a')
        rect(10, 23, 12, 12, base)
        for row, line in enumerate(['11111','00011','00110','01100','01100']):
            for col, bit in enumerate(line):
                if bit == '1':
                    rect(11+col*2, 32-row*2, 2, 2, ink)
    if name in ['Patrol', 'Bruiser']:
        rect(7, 29, 18, 4, ink)
        for x in [8,18]:
            rect(x,30,6,2,'ff3338' if x==8 else 'ffe298')
            rect(x,45,6,6,ink)
            for y in [46,48,50]:
                rect(x,y,5,1,chrome)
        for x in [3, 26]:
            rect(x, 9, 3, 46, trim)
            for y in range(12, 53, 7):
                rect(x, y, 3, 2, glint)
    if name == 'Sawtooth':
        for x in [5, 24]:
            rect(x, 10, 3, 45, trim)
        for i in range(5):
            rect(9+i, 20+i*3, 14-2*i, 2, 'fff7c7')
        rect(11, 45, 10, 7, ink)
        for y in [46, 49]:
            rect(12, y, 8, 1, chrome)
    if name == 'Solstice':
        rect(6, 20, 20, 19, ink)
        rect(6, 39, 20, 3, '9bfafa')
        for x in [10, 19]:
            rect(x, 43, 3, 12, 'fff4c2')
            rect(x, 10, 3, 8, 'fff4c2')
    if name == 'Pickup':
        rect(7, 10, 18, 17, ink)
        for x in range(8, 25, 3):
            rect(x, 11, 2, 15, '68544a')
        rect(8, 21, 16, 4, chrome)
    if name == 'Estate':
        rect(8, 19, 16, 17, trim)
        for y in range(20, 36, 4):
            rect(8, y, 16, 1, chrome)
    if name == 'Saloon':
        rect(8, 22, 16, 15, 'ffe5b2')
        rect(15, 41, 2, 13, chrome)
    if name == 'Limousine':
        for x in [5,25]:
            rect(x, 9, 2, 46, 'ff3151')
        for y in [18,35,47]:
            rect(7, y, 18, 1, 'ecad51')
        rect(9,22,14,10,ink)
        rect(10,23,12,8,'435063')
        rect(12,23,2,8,'738b98')
    if name == 'Landau':
        rect(6,17,20,17,'f9e1b1')
        rect(6,26,20,2,trim)
        rect(14,43,4,12,chrome)
    if name == 'Hatch':
        rect(8,11,16,13,ink)
        for y in range(12,24,3):
            rect(9,y,14,1,chrome)
    if name == 'Panel':
        for x in range(8,25,4):
            rect(x,11,1,30,trim)
        for y in [15,35]:
            rect(6,y,20,2,chrome)
    if name == 'Camper':
        rect(7, 10, 18, 35, 'f3dbad')
        for y in range(17,32,3):
            rect(10,y,12,1,trim)
    if name == 'Roadster':
        rect(7,20,18,17,ink)
        for x in [9,18]:
            rect(x,23,5,9,trim)
            rect(x,23,5,3,'f0b97d')
    if name == 'Sunbird':
        for x in [7,23]:
            rect(x,9,2,45,glint)
        for y in range(13,25,2):
            rect(9,y,14,1,ink)
    for y, h in [(rear, 6), (front, 8)]:
        if not y:
            continue
        rect(7, y, 18, h, ink)
        for i in range(1, h-1):
            rect(8, y+i, 16, 1, '35546b')
            rect(9+i, y+i, 4, 1, '78a1b6')
            rect(15+i, y+i, 1, 1, 'a8efda')
            rect(8, y+i, 2, 1, '132438')
    return material_map(name, pixels)


def material_map(name, pixels):
    image = bpy.data.images.new(name, 32, 64, alpha=False)
    image.pixels[:] = [v/255 for px in pixels for v in (*bytes.fromhex(px), 255)]
    image.pack()
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Closest'
    material.node_tree.links.new(tex.outputs[0], nodes['Principled BSDF'].inputs['Base Color'])
    return material


def build(name, base, trim, rear, front, profile):
    verts, faces = [], []

    def loft(rings):
        first = len(verts)
        for y, w, z, top in rings:
            n = len(verts)
            for x, height in [(w, z), (w, top-.24), (.73*w, top), (0, top+.07),
                              (-.73*w, top), (-w, top-.24), (-w, z)]:
                verts.append((x, y, height))
            if n != first:
                for i in range(7):
                    a, b = n+i, n+(i+1)%7
                    faces.append((a-7, a, b, b-7))
        faces.extend([tuple(range(first, first+7)), tuple(reversed(range(n, n+7)))])

    length = 2.75 if name == 'Bruiser' else 2.4
    width = 1.38 if name == 'Bruiser' else 1.19
    for y in [-1.55, 1.55]:
        loft([(y-.4, width+.04, .04, .68), (y+.4, width+.04, .04, .68)])
    loft([(y*length, w*width, .31, top) for y, w, top in profile])
    start = (rear-32)/10 if rear else (-.55 if name == 'Pickup' else -2.55)
    stop = (front-24)/10
    roof = 2.2 if name == 'Panel' else 1.73 if name in ['Pickup', 'Bruiser'] else 1.56
    if name == 'Solstice':
        loft([(.72, 1, .94, 1.53), (1.06, 1, .9, 1.1)])
    else:
        loft([(start, 1, .88, 1.15), (start+(.6 if rear else .1), .87, .9, roof),
              (stop-.8, .87, .9, roof), (stop, 1, .85, 1.15)])
    if name in ['Courier', 'Patrol', 'Bruiser']:
        loft([(-length, width*.91, 1, 1.26), (-length+.23, width*.94, 1, 1.32)])
        loft([(1.32, .51, 1, 1.28), (1.99, .36, 1, 1.18)])
    if name == 'Pickup':
        loft([(-2.11, .89, .9, 1.17), (-.65, .89, .9, 1.17)])
    if name == 'Camper':
        loft([(-2.18,.97,1.4,2.06),(1.17,.94,1.4,2.17)])
    if name == 'Roadster':
        loft([(.39,.96,1.2,1.69),(.59,.98,1.2,1.66)])
    if name == 'Landau':
        loft([(-2.4,1.08,.78,1.35),(-1.93,1.14,.75,1.21),(-1.1,.85,.73,1.04)])
    if name == 'Panel':
        loft([(-2.27,1.11,1.1,2.12),(.76,1.13,1.1,2.18)])
    export_mesh(name, verts, faces, paint(name, base, trim, rear, front))


def export_mesh(name, verts, faces, material, colors=None):
    mesh = bpy.data.meshes.new(name)
    if name in ['Limousine','Hatch','Landau']:
        scale = {'Limousine':1.56, 'Hatch':.81, 'Landau':1.12}[name]
        mesh.from_pydata([(x,y*scale,z) for x,y,z in verts], [], faces)
    else:
        mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        x, y, _ = verts[loop.vertex_index]
        uv.data[loop.index].uv = ((colors[loop.vertex_index]+.5)/32, .5) if colors else (
            (16+10*x)/32, (32+10*y)/64)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))


fastback = [(-1,.85,1), (-.73,1,1.15), (-.1,.86,.98), (.64,1,1.1), (.93,.88,.94), (1,.63,.86)]
wagon = [(-1,.86,1), (-.91,1,1.05), (.54,1,1.13), (.92,.96,1), (1,.79,.94)]
build('Courier', 'ff7013', 'ec440c', 17, 35, fastback)
build('Pickup', '859fac', '42576b', 0, 37, wagon)
build('Estate', '898f72', '674236', 12, 36, wagon)
build('Saloon', '958983', '574c4c', 16, 36, [(-1,.65,.9),(-.8,.98,1),(.72,.97,1.12),(1,.69,.93)])
build('Patrol', '34253e', 'fa3a22', 17, 35, fastback)
build('Bruiser', '502347', 'ff224d', 15, 36,
      [(-1,.85,1),(-.85,1,1.21),(-.37,1,1.12),(.08,.82,1),(.46,1,1.17),(.9,1,1.28),(1,.77,1)])
build('Sunbird', 'cc993f', '6b492f', 19, 36, fastback)
build('Camper', '689d94', '584340', 0, 43, wagon)
build('Roadster', '8b5650', 'ac623e', 14, 37, [(-1,.7,.89),(-.76,1,1.02),(.52,.92,1.01),(1,.57,.81)])
build('Limousine', '221a39', 'c09150', 11, 38, wagon)
build('Sawtooth', '162b48', 'ffb216', 15, 35, [(-1,.91,1),(-.7,1,1.26),(.6,1,1.17),(1,.84,.93)])
build('Solstice', 'ee1745', '831334', 17, 37, [(-1,.78,.85),(-.63,1,1.04),(.1,.9,.91),(.7,1,.99),(1,.66,.79)])
build('Landau', 'ddd3bf', '734337', 12, 33, [(-1,.97,1.22),(-.55,1,1),(.68,.95,1.12),(1,.78,.99)])
build('Hatch', 'e1d8c8', '644935', 13, 38, [(-1,1,1.18),(-.85,1,1.3),(.56,.98,1.04),(1,.72,.76)])
build('Panel', 'dfdace', '6b6160', 0, 43, wagon)


def specialty(name):
    # A single palette atlas keeps each multi-part silhouette in one draw call.
    palette = ['1c1728', 'ff6615', 'ffcc47', 'fff1c4', '254256', '72cddd',
               'a43926', '637465', '303944', 'e63232', '9baca9', '814027']
    verts, faces, colors = [], [], []

    def section(color, rings):
        first = len(verts)
        for x, y, w, z, h in rings:
            n = len(verts)
            for dx, dz in [(1,0), (1,.55), (.64,1), (-.64,1), (-1,.55), (-1,0)]:
                verts.append((x+w*dx, y, z+h*dz))
                colors.append(color)
            if n != first:
                for i in range(6):
                    a, b = n+i, n+(i+1)%6
                    faces.append((a-6, a, b, b-6))
        faces.extend([tuple(range(first, first+6)), tuple(reversed(range(n, n+6)))])

    def bar(color, x, y, width, length, z, height):
        section(color, [(x, y+sign*length/2, width/2, z, height) for sign in [-1, 1]])

    if name == 'Skimmer':
        section(1, [(0,-2.48,1.06,.06,.74),(0,-1.7,1.32,.02,.85),(0,.6,1.23,.03,.88),
                    (0,2.15,.72,.25,.81),(0,3.12,.04,.52,.67)])
        bar(0,0,-.53,1.85,2.42,.84,.19)
        section(4, [(0,-.2,.93,1,.49),(0,.63,.81,.94,.19)])
        bar(5,0,.19,1.53,.19,1.36,.06)
        bar(8,0,-2.35,.74,1.03,.59,.61)
        bar(10,0,-2.41,.48,.18,1.21,.06)
        for s in [-1,1]:
            bar(11,s*.43,-.98,.6,.91,1,.29)
            bar(3,s*.43,-1.33,.56,.2,1.29,.09)
            bar(0,s*.63,-2.08,.35,.47,.88,.12)
            section(3, [(s*1.08,-2.28,.09,.7,.24),(s*1.2,-1,.1,.76,.26),
                        (s*1.07,.7,.1,.8,.24),(s*.14,2.84,.035,1.05,.18)])
            section(0, [(s*.27,.66,.16,.86,.17),(s*.14,2.55,.075,1.03,.12)])
    elif name == 'Riptide':
        for s in [-1,1]:
            section(9,[(s*.94,-2.48,.49,.06,.45),(s*.88,.8,.5,.04,.6),(s*.74,3,.03,.29,.41)])
            section(2,[(s*.94,-2,.12,.51,.08),(s*.78,2.45,.06,.66,.08)])
            bar(0,s*.86,-2.42,.56,.86,.44,.54)
        section(8,[(0,-2,1,.25,.44),(0,.57,1,.28,.53),(0,2.45,.04,.4,.38)])
        section(0,[(0,-1.41,.48,.65,.38),(0,-.48,.68,.67,.62),(0,.98,.3,.74,.18)])
        bar(2,0,-.65,.77,.45,1.27,.16)
        bar(5,0,.1,.75,.17,1.1,.14)
    elif name in ['Rowboat','Kayak']:
        narrow = name == 'Kayak'
        w = .53 if narrow else 1
        section(2 if narrow else 3,[(0,-2.3,.06 if narrow else .66,.12,.44),
            (0,-1,w,.02,.57),(0,.66,w,.02,.56),(0,2.3,.04,.14,.56)])
        section(0 if narrow else 11,[(0,-1.74,w*.53,.57,.06),(0,.35,w*.76,.56,.09),(0,1.78,.08,.61,.06)])
        if narrow:
            bar(4,0,-.22,.63,1.48,.65,.19)
            bar(3,0,0,3.36,.13,.91,.11)
            for s in [-1,1]:
                bar(9,s*1.57,0,.78,.34,.95,.11)
        else:
            for y in [-1.14,0,1]:
                bar(2,0,y,1.48,.33,.7,.1)
            for s in [-1,1]:
                bar(11,s*1.39,.36,1.86,.13,.82,.11)
                bar(3,s*2.19,.36,.68,.33,.85,.13)
    elif name == 'Kestrel':
        section(7, [(0,-2.1,.46,.6,.97),(0,-1,1.3,.33,1.7),(0,.79,1.27,.31,1.72),
                    (0,2.1,.84,.48,1.1),(0,2.45,.32,.57,.74)])
        section(4, [(0,.48,1.24,1.55,.59),(0,1.77,1.02,1.22,.65),(0,2.29,.51,1.1,.43)])
        bar(8,0,1.33,.15,1.81,1.55,.64)
        section(8, [(0,-6.25,.14,.93,.69),(0,-1.24,.59,.71,.95)])
        bar(9,0,-5.44,2.45,.54,1.46,.22)
        bar(2,0,-4.52,.56,.38,1.59,.08)
        bar(0,0,-5.79,.3,1.44,1.52,.87)
        for s in [-1,1]:
            bar(0,s*1.53,.08,.19,3.63,.12,.21)
            for y in [-.9,.86]:
                bar(8,s*1.25,y,.69,.19,.32,.32)
            bar(5,s*.65,1.29,.56,.26,1.92,.14)
            bar(8,s*.69,-1.07,.72,1.92,1.59,.67)
            bar(0,s*.69,-1.89,.48,.64,1.68,.37)
            bar(2,s*.69,-1.39,.7,.28,2.25,.09)
        bar(2,0,2.28,.6,.54,1.39,.22)
    else:
        for s in [-1,1]:
            bar(0,0,s*1.16,.48,1.13,.09,.71)
            bar(10,s*.32,0,.21,2.57,.38,.32)
            bar(0,s*.46,-.34,.34,1.14,.69,.45)
            section(11, [(s*.47,-.13,.23,1.06,.47),(s*.74,.67,.16,1.12,.25)])
            bar(0,s*.76,.74,.38,.29,1.14,.31)
        bar(9,0,-1.02,.71,.66,.78,.26)
        bar(2,0,-1.26,.43,.18,1.04,.08)
        bar(9,0,.85,.68,.95,.77,.38)
        bar(10,0,.74,1.63,.16,1.15,.15)
        section(11, [(0,-.81,.29,.86,.53),(0,-.07,.58,1,.68),(0,.35,.38,1.15,.39)])
        bar(2,0,-.32,.88,.23,1.65,.07)
        bar(3,0,.33,.88,.88,1.49,.61)
        bar(0,0,.64,.78,.27,2,.14)
        bar(9,0,.21,.17,.55,2.1,.05)
    export_mesh(name, verts, faces, material_map(name, (palette+['000000']*(32-len(palette)))*64), colors)


for name in ['Skimmer', 'Kestrel', 'Rider', 'Rowboat', 'Kayak', 'Riptide']:
    specialty(name)
out = Path(__file__).resolve().parent / 'public' / 'fleet.glb'
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB')
