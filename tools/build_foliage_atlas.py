#!/usr/bin/env python3
"""
Arma textures/foliage/atlas-2048.webp (+ atlas-1024.webp para ?q=low) y src/game/scenery/atlasData.js.
Fuentes: renders de modelos fotoescaneados CC0 de Poly Haven (ver textures/cc0/CREDITS.md); los PNG de
entrada (con alfa) salen de tools/ph_render (three.js, mallas con textura, fondo transparente).
Uso: python3 tools/build_foliage_atlas.py <carpeta_con_renders>
"""
import sys, json, numpy as np
from PIL import Image
from scipy import ndimage as ndi
SRC = sys.argv[1]
A = 2048; PAD = 8
atlas = np.zeros((A, A, 4), np.float32)
data = {}
rng = np.random.default_rng(7)

def noise_field(h, w, sigma, seed):
    r = np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32)
    f = ndi.gaussian_filter(r, sigma, mode='wrap'); return f / (f.std() + 1e-6)

def premult_resize(im, size):
    a = np.asarray(im, np.float32) / 255.0
    pm = a.copy(); pm[..., :3] *= a[..., 3:4]
    t = [Image.fromarray(pm[..., i]).resize(size, Image.LANCZOS) for i in range(4)]
    o = np.stack([np.asarray(x) for x in t], -1)
    al = np.clip(o[..., 3:4], 0, 1)
    rgb = np.where(al > 1e-3, o[..., :3] / np.maximum(al, 1e-3), 0)
    return np.concatenate([np.clip(rgb, 0, 1), al], -1)

def blob_mask(im, kind, seed):
    """Recorta el racimo con borde orgánico (elipse + ruido) para que no se vea el corte cuadrado."""
    a = np.asarray(im).copy(); h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    n = noise_field(h, w, w / 14, seed) * 0.12 + noise_field(h, w, w / 40, seed + 1) * 0.06
    m = (r + n) < 0.98
    a[..., 3] = np.where(m, a[..., 3], 0)
    return Image.fromarray(a)

def place(name, im, cell, anchor='bottom', keep=True, rot=False):
    x, y, cw, ch = cell
    iw, ih = cw - 2 * PAD, ch - 2 * PAD
    bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(bb)
    up_ar = im.width / im.height
    if rot: im = im.rotate(-90, expand=True)  # horizontal en el atlas: la punta queda a la derecha
    s = min(iw / im.width, ih / im.height)
    nw, nh = max(1, int(im.width * s)), max(1, int(im.height * s))
    sp = premult_resize(im, (nw, nh))
    ox = x + PAD + (iw - nw) // 2
    oy = y + PAD + (ih - nh if anchor == 'bottom' else (ih - nh) // 2)
    cellimg = np.zeros((ch, cw, 4), np.float32)
    cellimg[oy - y:oy - y + nh, ox - x:ox - x + nw] = sp
    # dilata el color hacia afuera (sin halos oscuros al filtrar / mipmaps)
    al = cellimg[..., 3]
    solid = al > 0.5
    idx = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    rgb = cellimg[..., :3][idx[0], idx[1]]
    cellimg[..., :3] = np.where(solid[..., None], cellimg[..., :3], rgb) if True else rgb
    # donde alfa parcial, color ya viene des-premultiplicado
    atlas[y:y + ch, x:x + cw] = cellimg
    msk = sp[..., 3] > 0.5
    lin = np.where(sp[..., :3] <= 0.04045, sp[..., :3] / 12.92, ((sp[..., :3] + 0.055) / 1.055) ** 2.4)
    mean = lin[msk].mean(0) if msk.any() else np.array([0.2, 0.2, 0.2])
    data[name] = dict(mean=[round(float(v), 4) for v in mean], u0=(ox) / A, u1=(ox + nw) / A, v0=1 - (oy + nh) / A, v1=1 - oy / A, ar=(1 / (nw / nh)) if rot else nw / nh, rot=1 if rot else 0)

def L(f): return Image.open(f'{SRC}/{f}').convert('RGBA')
def crop(f, x, y, w, h): return L(f).crop((x, y, x + w, y + h))

# ---- celdas (x, y, w, h) ----
C512 = lambda c, r: (c * 512, r * 512, 512, 512)
# racimos de copa
place('broadA', blob_mask(crop('t_isl_leaves.png', 867, 740, 700, 700), 0, 1), C512(0, 0), 'center')
place('broadB', blob_mask(crop('t_isl_leaves.png', 490, 853, 700, 700), 0, 3), C512(1, 0), 'center')
place('acacA', blob_mask(crop('t_ts2_leaves.png', 785, 387, 640, 640), 0, 5), C512(2, 0), 'center')
place('acacB', blob_mask(crop('t_ts2_leaves.png', 535, 551, 640, 640), 0, 7), C512(3, 0), 'center')
place('pachA', L('v_leaves_c.png'), C512(0, 1), 'center')
place('pachB', L('v_leaves_a.png'), C512(1, 1), 'center')
place('shrubA', L('v_shrub_02_a.png'), C512(2, 1), 'bottom')
place('shrubC', L('v_shrub_02_c.png'), C512(3, 1), 'bottom')
# ramas de conífera (512x256)
for i, (nm, x, y, seed) in enumerate([('sprayA', 370, 1683, 11), ('sprayB', 526, 1173, 12), ('sprayC', 866, 1596, 13), ('sprayD', 649, 760, 14)]):
    im = crop('t_fir7_twigs.png', x, y, 640, 320)
    place(nm, blob_mask(im, 0, seed), (i * 512, 1024, 512, 256), 'center')
# fila 3 (h 384)
place('fernB', L('f_b.png'), (0, 1280, 512, 384), 'bottom')
place('fernD', L('f_d.png'), (512, 1280, 512, 384), 'bottom')
place('grassC', L('v_grass_medium_02_c.png'), (1024, 1280, 384, 384), 'bottom')
place('grassD', L('v_grass_medium_02_d.png'), (1408, 1280, 384, 384), 'bottom')
place('flowerA', L('v_shrub_03_a.png'), (1792, 1280, 256, 384), 'bottom')
# fila 4 (h 384)
place('grassE', L('v_grass_medium_02_e.png'), (0, 1664, 384, 384), 'bottom')
# frondas (componentes del render en espacio UV)
uv = L('uv_fern_b.png'); lab, n = ndi.label(np.asarray(uv.getchannel('A')) > 40)
objs = []
for fn in ('uv_fern_b.png', 'uv_fern_c.png'):
    uvi = L(fn); lab, n = ndi.label(np.asarray(uvi.getchannel('A')) > 40)
    for i, sl in enumerate(ndi.find_objects(lab)):
        objs.append((sl[0].stop - sl[0].start, fn, uvi, lab, i + 1, sl))
objs.sort(key=lambda t: -t[0])
cells = [(640, 1664, 640, 192), (640, 1856, 640, 192), (1280, 1664, 640, 192), (1280, 1856, 640, 192)]
for i, (hh, fn, uvi, lab, lid, sl) in enumerate(objs[:4]):
    arr = np.asarray(uvi).copy(); arr[..., 3] = np.where(lab == lid, arr[..., 3], 0)
    sub = Image.fromarray(arr).crop((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
    place(f'frond{i}', sub, cells[i], 'center', rot=True)
# corteza (256x384) – Poly Haven «Bark Brown 02», CC0
bark = Image.open(f'{SRC}/bark_brown_02_diff_1k.jpg').convert('RGB').resize((256 - 2 * PAD, 384 - 2 * PAD), Image.LANCZOS)
b = np.asarray(bark, np.float32) / 255
b = np.pad(b, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
atlas[1664:2048, 384:640, :3] = b; atlas[1664:2048, 384:640, 3] = 1
blin = np.where(b <= 0.04045, b / 12.92, ((b + 0.055) / 1.055) ** 2.4)
data['bark'] = dict(mean=[round(float(v), 4) for v in blin.reshape(-1, 3).mean(0)], u0=(384 + PAD) / A, u1=(640 - PAD) / A, v0=1 - (2048 - PAD) / A, v1=1 - (1664 + PAD) / A, ar=1)
# bloque blanco opaco (partes poligonales sin textura) – 64x64
atlas[1984:2048, 1984:2048, :3] = 1; atlas[1984:2048, 1984:2048, 3] = 1
data['white'] = dict(u0=1992 / A, u1=2040 / A, v0=1 - 2040 / A, v1=1 - 1992 / A, ar=1)

out = (np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8)
img = Image.fromarray(out, 'RGBA')
import os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
img.save(f'{root}/textures/foliage/atlas-2048.webp', quality=88, method=6, alpha_quality=100, exact=True)
img.resize((1024, 1024), Image.LANCZOS)  # placeholder, se hace premultiplicado abajo
lo = premult_resize(img, (1024, 1024)); lo8 = (np.clip(lo, 0, 1) * 255 + 0.5).astype(np.uint8)
# dilatar de nuevo el color en el atlas chico
al = lo8[..., 3] > 127
idx = ndi.distance_transform_edt(~al, return_distances=False, return_indices=True)
lo8[..., :3] = np.where(al[..., None], lo8[..., :3], lo8[..., :3][idx[0], idx[1]])
Image.fromarray(lo8, 'RGBA').save(f'{root}/textures/foliage/atlas-1024.webp', quality=86, method=6, alpha_quality=100, exact=True)
Image.fromarray(out, 'RGBA').save('/tmp/atlas-preview.png')
js = '/* Generado por tools/build_foliage_atlas.py — rectángulos UV del atlas de follaje (u0,v0,u1,v1, ar = ancho/alto). */\nexport const ATLAS = ' + json.dumps({k: {'a': round(v['ar'], 4), 'm': v.get('mean', [1, 1, 1]), 'rot': v.get('rot', 0), 'r': [round(v['u0'], 5), round(v['v0'], 5), round(v['u1'], 5), round(v['v1'], 5)]} for k, v in data.items()}, indent=1) + ';\n'
open(f'{root}/src/game/scenery/atlasData.js', 'w').write(js)
print({k: round(v['ar'], 2) for k, v in data.items()})
