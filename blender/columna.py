"""Prepara en Blender la columna jónica de la web. No modifica ningún .blend de la carpeta superior.

    blender --background --factory-startup --python columna.py -- ORDEN [opciones]

  construir            columna-web.blend: la jónica con 5 diámetros de alto (la original tiene 9)
  malla                trabajo/malla.blend y trabajo/columna.raw.glb: una sola malla con UV
  color                trabajo/agx.bin y trabajo/escena.json: curva de color, luces y cámara
  luz [ángulos]        trabajo/datos/*.npy: mármol, cielo y rebotes para cada ángulo de giro (~20 min)
  imagen [giro] [alto] trabajo/cycles_GIRO.png: render de Cycles con la cámara de la página
"""
import json
import math
import os
import sys
import types

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.normpath(os.path.join(AQUI, '..', '..', 'scripts'))
TRABAJO = os.path.join(AQUI, 'trabajo')
DATOS = os.path.join(TRABAJO, 'datos')
BLEND = os.path.join(AQUI, 'columna-web.blend')
MALLA = os.path.join(TRABAJO, 'malla.blend')
sys.dont_write_bytecode = True

DIAMETROS, TAMBORES = 5.0, 4
H_BASE = 0.745
SOLES = ('key_sun', 'rim_sun', 'fill_sun')
# energía y ángulo aparente de cada luz; el cielo hace de fondo claro de la página
ENERGIA = {'key_sun': (5.6, 3.5), 'rim_sun': (2.2, 12.0), 'fill_sun': (0.3, 25.0)}
GIRO_LUCES = -24.0
CIELO, FUERZA_CIELO = (0.62, 0.65, 0.70), 0.42
CAMARA = {'fov': 17.0, 'ancho': 3.6, 'alto': 8.5, 'centro': 3.78, 'elevacion': 4.0}


# ------------------------------------------------------------------ utilidades
def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    for tipo in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            p.compute_device_type = tipo
        except TypeError:
            continue
        p.get_devices()
        if any(d.type == tipo for d in p.devices):
            for d in p.devices:
                d.use = d.type == tipo
            bpy.context.scene.cycles.device = 'GPU'
            return
    bpy.context.scene.cycles.device = 'CPU'


def activar(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def yup(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def girar_luces(grados):
    """Que la columna gire `grados` equivale a girar las luces al revés."""
    for n in SOLES:
        ob = bpy.data.objects[n]
        ob.rotation_euler.z = ob['z0'] - math.radians(grados)


def encender(*nombres):
    for n in SOLES:
        bpy.data.objects[n].hide_render = n not in nombres


# ------------------------------------------------------------------ construir
def construir():
    ruta = os.path.join(SCRIPTS, 'ic_common.py')
    with open(ruta, encoding='utf-8') as f:
        fuente = f.read()
    if 'H_TOTAL = 9.0 * D' not in fuente:
        raise SystemExit('ic_common.py ha cambiado: revisa H_TOTAL')
    sys.path.insert(0, SCRIPTS)
    m = types.ModuleType('ic_common')
    m.__file__ = ruta
    sys.modules['ic_common'] = m
    exec(compile(fuente.replace('H_TOTAL = 9.0 * D', 'H_TOTAL = %r * D' % DIAMETROS), ruta, 'exec'), m.__dict__)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import ic_build
    ic_build.reload_modules = lambda: None
    ic_build.build_all(ornaments=True, material='marble')
    for mat in bpy.data.materials:
        for n in mat.node_tree.nodes:
            if n.type == 'GROUP' and 'Tambores' in n.inputs:
                n.inputs['Tambores'].default_value = TAMBORES
    for n, (energia, angulo) in ENERGIA.items():
        ob = bpy.data.objects[n]
        ob.data.energy, ob.data.angle = energia, math.radians(angulo)
        ob.rotation_euler.z += math.radians(GIRO_LUCES)
        ob['z0'] = ob.rotation_euler.z
    cielo()
    camara()
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)


def cielo():
    nt = bpy.context.scene.world.node_tree
    nt.nodes.clear()
    nuevo, une = nt.nodes.new, nt.links.new
    tc, sep, mr = nuevo('ShaderNodeTexCoord'), nuevo('ShaderNodeSeparateXYZ'), nuevo('ShaderNodeMapRange')
    ramp, bg, out = nuevo('ShaderNodeValToRGB'), nuevo('ShaderNodeBackground'), nuevo('ShaderNodeOutputWorld')
    une(tc.outputs['Generated'], sep.inputs[0])
    mr.inputs['From Min'].default_value = -1.0
    une(sep.outputs[2], mr.inputs['Value'])
    une(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = 0.30, 0.85
    medio = e.new(0.5)
    for el, k in ((e[0], (0.30, 0.29, 0.27)), (medio, (0.80, 0.79, 0.77)), (e[-1], (1.15, 1.15, 1.15))):
        el.color = (*[a * b for a, b in zip(k, CIELO)], 1.0)
    bg.inputs['Strength'].default_value = FUERZA_CIELO
    une(ramp.outputs[0], bg.inputs[0])
    une(bg.outputs[0], out.inputs[0])
    for i, n in enumerate((tc, sep, mr, ramp, bg, out)):
        n.location = (i * 220, 0)


def camara():
    s = bpy.context.scene
    c = bpy.data.cameras.new('cam_web')
    c.sensor_fit, c.angle = 'VERTICAL', math.radians(CAMARA['fov'])
    ob = bpy.data.objects.new('cam_web', c)
    s.collection.objects.link(ob)
    d = CAMARA['alto'] / (2 * math.tan(math.radians(CAMARA['fov'] / 2)))
    el, t = math.radians(CAMARA['elevacion']), Vector((0, 0, CAMARA['centro']))
    ob.location = t + Vector((0, -math.cos(el), math.sin(el))) * d
    ob.rotation_euler = (t - ob.location).to_track_quat('-Z', 'Y').to_euler()
    s.camera = ob
    s.render.resolution_x, s.render.resolution_y = 720, 1700
    s.render.film_transparent = True
    s.render.image_settings.file_format, s.render.image_settings.color_mode = 'PNG', 'RGBA'
    s.cycles.samples, s.cycles.use_denoising = 192, True
    bpy.data.objects['_MAIN_CONTROLLER'].rotation_euler.z = math.radians(-28)


# ------------------------------------------------------------------ malla
def malla():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    bpy.data.objects['_MAIN_CONTROLLER'].rotation_euler.z = 0.0
    for ob in bpy.data.objects:
        for m in ob.modifiers:
            if m.type == 'SUBSURF':
                m.levels = 1
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    piezas = []
    for oi in deps.object_instances:
        if oi.object.type != 'MESH':
            continue
        me = bpy.data.meshes.new_from_object(oi.object, depsgraph=deps)
        if len(me.polygons):
            me.transform(oi.matrix_world)
            me.transform(Matrix.Translation((0, 0, -H_BASE)))
            piezas.append((oi.object.name, me))
    col = bpy.data.collections.new('WEB')
    bpy.context.scene.collection.children.link(col)
    objs = []
    for n, me in piezas:
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        for a in [a.name for a in me.attributes if not a.is_internal and not a.is_required]:
            if a not in ('sharp_face', 'sharp_edge', 'material_index', 'cc_fuste'):
                me.attributes.remove(me.attributes[a])
        if me.attributes.get('cc_fuste') is None:
            me.attributes.new('cc_fuste', 'FLOAT', 'POINT')
        me.attributes['cc_fuste'].data.foreach_set('value', [float(n == 'column')] * len(me.vertices))
        me.materials.clear()
        me.materials.append(bpy.data.materials['cc_marble'])
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(38))
        me.uv_layers.new(name='UV')
        ob = bpy.data.objects.new('web_' + n, me)
        ob.location.z = H_BASE
        col.objects.link(ob)
        objs.append((n, ob))
    for ob in list(bpy.data.objects):
        if ob.type == 'MESH' and not ob.name.startswith('web_'):
            bpy.data.objects.remove(ob)
    for n, ob in objs:
        quitar_tapadas(n, ob.data)
    for n, ob in objs:
        desplegar(n, ob)
    bpy.ops.object.select_all(action='DESELECT')
    for _, ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = dict(objs)['column']
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = 'columna'
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True, margin_method='FRACTION',
                            margin=0.0022, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.wm.save_as_mainfile(filepath=MALLA)
    cerrar_basa(ob)
    activar(ob)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.materials.clear()
    ob.data.materials.append(bpy.data.materials.new('marmol'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(TRABAJO, 'columna.raw.glb'), export_format='GLB',
                              use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
                              export_attributes=False, export_vertex_color='NONE', export_animations=False)


def quitar_tapadas(n, me):
    """Borra las caras que nunca se ven, para dar más textura a las demás."""
    zs = [v.co.z for v in me.vertices]
    z0, z1 = min(zs), max(zs)
    regla = {
        'base_2': lambda f, c: f.normal.z < -0.95 and c.z < z0 + 0.01,
        'abacus_base': lambda f, c: abs(f.normal.z) > 0.95,
        'base': lambda f, c: abs(f.normal.z) > 0.98 and (c.z < z0 + 0.004 or c.z > z1 - 0.004),
        'abacus': lambda f, c: f.normal.z < -0.98 and c.z < z0 + 0.004 and max(abs(c.x), abs(c.y)) < 0.5,
    }.get(n)
    if regla is None:
        return
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if regla(f, f.calc_center_median())], context='FACES')
    bm.to_mesh(me)
    bm.free()


def desplegar(n, ob):
    activar(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    if n != 'column':
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.3)
    else:                              # el fuste, de una pieza: una costura vertical y dos anillos
        bm = bmesh.from_edit_mesh(ob.data)
        medio = math.pi / 24

        def linea(v):
            return abs(math.atan2(v.co.y, v.co.x) + medio) < 1e-3
        zs = sorted({round(v.co.z, 4) for v in bm.verts if linea(v)})
        cortes = (min(zs, key=lambda z: abs(z - 0.045)), max(z for z in zs if z < zs[-1] - 0.40))
        for e in bm.edges:
            if all(linea(v) for v in e.verts) or any(all(abs(v.co.z - c) < 2e-3 for v in e.verts) for c in cortes):
                e.seam = True
        bmesh.update_edit_mesh(ob.data)
        bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=0.0)
        bpy.ops.uv.minimize_stretch(fill_holes=True, iterations=60)
    bpy.ops.object.mode_set(mode='OBJECT')


def cerrar_basa(ob):
    """Reborde hacia dentro en lo alto de la basa: tapa la rendija con el fuste."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    uv = bm.loops.layers.uv[0]

    def radio(v):
        return math.hypot(v.co.x, v.co.y)
    borde = [e for e in bm.edges if e.is_boundary and max(radio(v) for v in e.verts) > 0.8151
             and all(abs(v.co.z) < 0.02 and 0.5 < radio(v) < 1.0 for v in e.verts)]
    dentro = {}
    for e in borde:
        a, b = e.link_loops[0], e.link_loops[0].link_loop_next
        uvs = {a.vert: a[uv].uv.copy(), b.vert: b[uv].uv.copy()}
        for v in (a.vert, b.vert):
            if v not in dentro:
                k = 0.74 / radio(v)
                dentro[v] = bm.verts.new((v.co.x * k, v.co.y * k, v.co.z))
        f = bm.faces.new((b.vert, a.vert, dentro[a.vert], dentro[b.vert]))
        f.smooth = True
        for lp, v in zip(f.loops, (b.vert, a.vert, a.vert, b.vert)):
            lp[uv].uv = uvs[v]
    bm.to_mesh(ob.data)
    bm.free()


# ------------------------------------------------------------------ color
def color():
    import PyOpenColorIO as ocio
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    bpy.context.view_layer.update()
    d = {'camara': CAMARA, 'luces': {}, 'cielo': {'color': CIELO, 'fuerza': FUERZA_CIELO}}
    for n in SOLES:
        ob = bpy.data.objects[n]
        d['luces'][n[:-4]] = {'hacia': yup(ob.rotation_euler.to_matrix() @ Vector((0, 0, 1))),
                              'color': [round(c, 4) for c in ob.data.color],
                              'energia': round(ob.data.energy, 4), 'angulo': round(math.degrees(ob.data.angle), 3)}
    with open(os.path.join(TRABAJO, 'escena.json'), 'w') as f:
        json.dump(d, f, indent=1)
    v = bpy.context.scene.view_settings
    cfg = ocio.Config.CreateFromFile(os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'colormanagement',
                                                  'config.ocio'))
    tuberia = ocio.LegacyViewingPipeline()
    tuberia.setDisplayViewTransform(ocio.DisplayViewTransform(
        src=cfg.getColorSpace('scene_linear').getName(), display='sRGB', view=v.view_transform))
    if v.look != 'None':
        tuberia.setLooksOverrideEnabled(True)
        tuberia.setLooksOverride(v.look)
    cpu = tuberia.getProcessor(cfg).getDefaultCPUProcessor()
    n, e, tope = 33, 0.002, 32.0                         # los mismos valores que en sombreador.ts
    eje = np.exp2(np.linspace(np.log2(e), np.log2(tope + e), n)) - e
    b, g, r = np.meshgrid(eje, eje, eje, indexing='ij')
    p = np.stack([r, g, b], -1).reshape(-1, 3).astype('f4').copy()
    cpu.applyRGB(p)
    tabla = np.full((n ** 3, 4), 255, 'u1')
    tabla[:, :3] = np.clip(p, 0, 1) * 255 + 0.5
    tabla.tofile(os.path.join(TRABAJO, 'agx.bin'))


# ------------------------------------------------------------------ luz
def luz(angulos=40):
    bpy.ops.wm.open_mainfile(filepath=MALLA)
    gpu()
    os.makedirs(DATOS, exist_ok=True)
    s = bpy.context.scene
    s.cycles.use_denoising = s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces, s.cycles.diffuse_bounces = 8, 5
    nt = bpy.data.materials['cc_marble'].node_tree
    grupo = next(n for n in nt.nodes if n.type == 'GROUP')
    grupo.inputs['Translucidez'].default_value = 0.0     # la página la imita con un desenfoque mínimo
    activar(bpy.data.objects['columna'])
    fondo = next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND').inputs['Strength']

    def hornear(nombre, tipo, filtro, muestras, lado=2048, mascara=None):
        im = bpy.data.images.new('horno', lado, lado, alpha=True, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        nodo = nt.nodes.new('ShaderNodeTexImage')
        nodo.image = im
        nt.nodes.active = nodo
        s.cycles.samples = muestras
        extra = {'pass_filter': filtro} if filtro else {}
        bpy.ops.object.bake(type=tipo, margin=lado // 200, margin_type='EXTEND', use_clear=True, **extra)
        p = np.empty(lado * lado * 4, 'f4')
        im.pixels.foreach_get(p)
        p = p.reshape(lado, lado, 4)
        np.save(os.path.join(DATOS, nombre + '.npy'), p[..., :3].astype('f2'))
        if mascara:
            np.save(os.path.join(DATOS, mascara + '.npy'), p[..., 3] > 0.5)
        nt.nodes.remove(nodo)
        bpy.data.images.remove(im)
        print('HORNO', nombre, flush=True)

    hornear('albedo4k', 'DIFFUSE', {'COLOR'}, 48, 4096, 'mascara4k')
    s.world.light_settings.distance = 0.9
    hornear('ao', 'AO', None, 256, mascara='mascara')
    encender()
    hornear('cielo', 'DIFFUSE', {'DIRECT', 'INDIRECT'}, 384)
    fondo.default_value = 0.0
    for i in range(angulos):
        girar_luces(360.0 * i / angulos)
        encender(*SOLES)
        hornear('ind_%03d' % i, 'DIFFUSE', {'INDIRECT'}, 112)
        encender('fill_sun')
        hornear('rel_%03d' % i, 'DIFFUSE', {'DIRECT'}, 48)


# ------------------------------------------------------------------ imagen
def imagen(giro=-28.0, alto=1700):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    gpu()
    s = bpy.context.scene
    bpy.data.objects['_MAIN_CONTROLLER'].rotation_euler.z = math.radians(giro)
    s.render.resolution_y, s.render.resolution_x = int(alto), round(alto * CAMARA['ancho'] / CAMARA['alto'])
    s.render.resolution_percentage = 100
    s.render.filepath = os.path.join(TRABAJO, 'cycles_%d.png' % round(giro))
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    orden, *resto = sys.argv[sys.argv.index('--') + 1:]
    os.makedirs(TRABAJO, exist_ok=True)
    {'construir': construir, 'malla': malla, 'color': color,
     'luz': lambda: luz(*[int(x) for x in resto]),
     'imagen': lambda: imagen(*[float(x) for x in resto])}[orden]()
    print('LISTO', orden)
