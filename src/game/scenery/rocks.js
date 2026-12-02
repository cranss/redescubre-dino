/**
 * Rocas y montañas suaves: icosferas desplazadas por ruido 3D (con una pizca de
 * cresta para que parezcan roca y no pelotas), aplanadas por abajo (quedan
 * semienterradas) y con NORMALES SUAVES. Sin UV: el material las texturiza en
 * triplanar (ver materials.js), así una roca grande no estira la textura.
 */
import * as THREE from 'three';
import { mergeVertices } from '../../../vendor/jsm/utils/BufferGeometryUtils.js?v=315faec-music';

const fade = (t) => t * t * (3 - 2 * t);
function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Ruido de valor 3D en [0,1]. */
export function noise3(x, y, z) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const xf = fade(x - xi); const yf = fade(y - yi); const zf = fade(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), xf), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), xf), yf),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), xf), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), xf), yf),
    zf
  );
}
export function fbm3(x, y, z, oct = 3) {
  let s = 0; let a = 0.5; let f = 1; let n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise3(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.07; }
  return s / n;
}

/**
 * Roca suave. `shape`: 'boulder' (redonda), 'slab' (plana y ancha, tipo lajas de caliza),
 * 'tall' (alta, tipo peña), 'pebble' (guijarro). `detail` 3 = cerca, 2 = barata.
 */
export function smoothRockGeo(seed = 1, shape = 'boulder', detail = 3) {
  const S = {
    boulder: { sx: 1, sy: 0.78, sz: 0.92, rough: 0.34, ridge: 0.14, bottom: -0.32 },
    slab: { sx: 1.25, sy: 0.38, sz: 1.05, rough: 0.26, ridge: 0.12, bottom: -0.2 },
    tall: { sx: 0.7, sy: 1.25, sz: 0.62, rough: 0.3, ridge: 0.2, bottom: -0.3 },
    pebble: { sx: 1, sy: 0.7, sz: 0.85, rough: 0.2, ridge: 0.05, bottom: -0.3 }
  }[shape] || { sx: 1, sy: 0.78, sz: 0.92, rough: 0.34, ridge: 0.14, bottom: -0.32 };
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const o = seed * 13.37;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i); let y = p.getY(i); let z = p.getZ(i);
    const n1 = fbm3(x * 1.1 + o, y * 1.1 + o * 0.7, z * 1.1 - o, 3);
    const n2 = fbm3(x * 3.1 - o, y * 3.1, z * 3.1 + o * 0.3, 2);
    const rg = 1 - Math.abs(2 * noise3(x * 1.9 + o * 2, y * 1.9, z * 1.9) - 1); // cresta
    const k = 1 + (n1 - 0.5) * 2 * S.rough + (n2 - 0.5) * 0.16 + (rg - 0.5) * S.ridge;
    x *= k * S.sx; y *= k * S.sy; z *= k * S.sz;
    // base plana (semienterrada): lo que baja de `bottom` se aplasta suave
    if (y < S.bottom) y = S.bottom + (y - S.bottom) * 0.12;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Montaña / volcán / mesa de fondo: cono de varios anillos con crestas y terrazas (estratos),
 * normales suaves y color por vértice (base oscura → cima). `mesa` corta la cima plana.
 */
export function mountainGeo({ radius = 14, height = 16, seed = 3, radial = 40, rings = 14, mesa = 0, c0 = '#6a5a4a', c1 = '#9a8a70', c2 = '#c8b898', strata = 0 } = {}) {
  const pos = []; const col = []; const idx = [];
  const A = new THREE.Color(c0); const B = new THREE.Color(c1); const C = new THREE.Color(c2); const t = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const v = j / rings; // 0 base … 1 cima
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const ca = Math.cos(a); const sa = Math.sin(a);
      const ridge = fbm3(ca * 1.6 + seed, sa * 1.6, v * 2.2, 3);
      const rid2 = 1 - Math.abs(2 * noise3(ca * 3.2 + seed, sa * 3.2, v * 3) - 1);
      let prof = Math.pow(1 - v, 1.35);
      if (mesa) prof = Math.min(prof, 1 - mesa) + (prof > 1 - mesa ? 0 : 0);
      let r = radius * (prof * (0.82 + 0.5 * (ridge - 0.5) + 0.22 * (rid2 - 0.5)) + (v > 0.995 ? 0 : 0));
      if (mesa && v > 1 - mesa) r = radius * (1 - mesa) * (0.82 + 0.5 * (ridge - 0.5));
      let h = v * height * (0.92 + 0.2 * (ridge - 0.5));
      if (strata) { const q = h / strata; h = (Math.floor(q) + fade(Math.min(1, Math.max(0, (q - Math.floor(q) - 0.4) / 0.4)))) * strata; }
      pos.push(ca * Math.max(0.05, r), h, sa * Math.max(0.05, r));
      const k = Math.min(1, v * 1.5);
      t.copy(A).lerp(B, Math.min(1, k)).lerp(C, Math.max(0, (v - 0.55) * 2.2) + (rid2 - 0.5) * 0.3);
      t.multiplyScalar(0.88 + 0.24 * ridge);
      col.push(t.r, t.g, t.b);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < radial; i++) {
    const a = j * (radial + 1) + i; const b = a + radial + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // el vértice del borde 0 / 2π se duplicó: promedia sus normales para que no haya costura
  const n = g.attributes.normal;
  for (let j = 0; j <= rings; j++) {
    const a = j * (radial + 1); const b = a + radial;
    const x = n.getX(a) + n.getX(b); const y = n.getY(a) + n.getY(b); const z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  g.computeBoundingSphere();
  return g;
}
