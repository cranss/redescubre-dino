/**
 * Utilidades de geometría para el paisaje: constructor con color por vértice,
 * fronda «espina de pescado» y copas/arbustos con ruido (normales suaves).
 */
import * as THREE from 'three';
import { mergeVertices } from '../../../vendor/jsm/utils/BufferGeometryUtils.js?v=315faec-music';
import { noise3, fbm3 } from './rocks.js?v=315faec-music';
import { ATLAS } from './atlasData.js?v=315faec-music';

const WHITE = [(ATLAS.white.r[0] + ATLAS.white.r[2]) / 2, (ATLAS.white.r[1] + ATLAS.white.r[3]) / 2];

// ---------- constructor de geometría con color por vértice ----------
export class GeoBuilder {
  constructor() { this.p = []; this.c = []; this.cards = []; }
  tri(a, b, c, ca, cb = ca, cc = ca) {
    this.p.push(...a, ...b, ...c);
    this.c.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }
  /** Primitiva de three transformada por `m` y teñida de un color. `rect` (nombre del atlas) estira su UV sobre esa zona (corteza). */
  prim(geo, m, color, rect = null) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const pos = g.attributes.position.array;
    const start = this.p.length / 3;
    for (let i = 0; i < pos.length; i += 3) { this.p.push(pos[i], pos[i + 1], pos[i + 2]); this.c.push(color.r, color.g, color.b); }
    if (rect && g.attributes.uv) {
      const r = ATLAS[rect].r; const uv = g.attributes.uv.array; const o = new Float32Array(uv.length);
      for (let i = 0; i < uv.length; i += 2) { o[i] = r[0] + (r[2] - r[0]) * uv[i]; o[i + 1] = r[1] + (r[3] - r[1]) * uv[i + 1]; }
      this.cards.push({ start, uv: o });
    }
    g.dispose();
  }
  /**
   * Carta de follaje: cuadrilátero (p00,p10,p11,p01) con una recorte del atlas (foto, alfa-test).
   * `nrm(p)` da la normal por vértice (normales «infladas» hacia afuera: luz suave en el racimo).
   */
  card(name, P, color, nrm = null, flip = false, rotFlag = false) {
    const r = Array.isArray(name) ? name : ATLAS[name].r;
    const rot = Array.isArray(name) ? rotFlag : !!ATLAS[name].rot;
    // rot: el recorte está girado 90° en el atlas (frondas largas): v de la fronda → u del atlas
    const uvs = rot ? [[r[0], r[3]], [r[0], r[1]], [r[2], r[1]], [r[2], r[3]]] : [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
    const idx = [0, 1, 2, 0, 2, 3];
    const start = this.p.length / 3; const uv = new Float32Array(12); const nn = new Float32Array(18);
    idx.forEach((k, j) => {
      const q = P[k]; this.p.push(q.x, q.y, q.z); this.c.push(color.r, color.g, color.b);
      const t = uvs[flip ? [1, 0, 3, 2][k] : k]; uv[j * 2] = t[0]; uv[j * 2 + 1] = t[1];
      if (nrm) { const v = nrm(q); nn[j * 3] = v.x; nn[j * 3 + 1] = v.y; nn[j * 3 + 2] = v.z; }
    });
    this.cards.push({ start, uv });
    if (nrm) (this.ov || (this.ov = [])).push({ start, n: nn });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const nv = this.p.length / 3; const uv = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) { uv[i * 2] = WHITE[0]; uv[i * 2 + 1] = WHITE[1]; }
    for (const c of this.cards) uv.set(c.uv, c.start * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    if (this.ov) {
      const na = g.attributes.normal.array;
      for (const o of this.ov) na.set(o.n, o.start * 3);
    }
    g.computeBoundingSphere();
    return g;
  }
}
export const col = (h) => new THREE.Color(h);
export const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S1 = new THREE.Vector3(1, 1, 1);
export const E = new THREE.Euler();
export const mat = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));

/**
 * Fronda «espina de pescado»: eje con folíolos triangulares a cada lado.
 * Local: crece hacia +X, lateral en Z; `bend` curva el eje (y = bend·len·s²).
 */
export function blade(b, m, len, width, n, bend, cBase, cTip) {
  const pt = (s, side = 0, w = 0) => new THREE.Vector3(s * len, bend * len * s * s, side * w).applyMatrix4(m);
  for (let i = 0; i < n; i++) {
    const s0 = i / n; const s1 = (i + 1) / n;
    const w = width * Math.sin(Math.PI * Math.min(1, (i + 0.55) / (n + 0.4))) ** 0.8;
    const a = pt(s0); const bb = pt(s1);
    const k0 = cBase.clone().lerp(cTip, s0); const k1 = cBase.clone().lerp(cTip, s1);
    const tipS = Math.min(1, s1 + 0.5 / n);
    const kt = cBase.clone().lerp(cTip, tipS).multiplyScalar(1.08);
    b.tri(a.toArray(), bb.toArray(), pt(tipS, -1, w).toArray(), k0, k1, kt);
    b.tri(bb.toArray(), a.toArray(), pt(tipS, 1, w).toArray(), k1, k0, kt);
  }
}

export { Q, V, S1 };

/**
 * Copa / arbusto: icosfera desplazada por ruido con NORMALES SUAVES y color por vértice.
 * `fleck` = [hex, probabilidad] para flores o manchas de color.
 */
export function blobGeo(b, { x = 0, y = 0, z = 0, rx = 1, ry = 1, rz = 1, detail = 2, seed = 1, rough = 0.28, c0, c1, fleck = null, flat = 0 }) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const a = col(c0); const t = col(c1); const fl = fleck ? col(fleck[0]) : null;
  const tmp = new THREE.Color();
  const cols = [];
  for (let i = 0; i < p.count; i++) {
    let px = p.getX(i); let py = p.getY(i); let pz = p.getZ(i);
    const n = fbm3(px * 1.6 + seed * 7.1, py * 1.6 + seed * 3.3, pz * 1.6 + seed, 3);
    const k = 1 + (n - 0.5) * 2 * rough;
    px *= k; py *= k; pz *= k;
    if (flat && py < 0) py *= (1 - flat);
    const h = Math.min(1, Math.max(0, (py + 1) / 2));
    tmp.copy(a).lerp(t, h * 0.8 + (n - 0.5) * 0.5);
    if (fl && noise3(px * 6 + seed, py * 6, pz * 6) > 1 - fleck[1]) tmp.lerp(fl, 0.9);
    cols.push(tmp.r, tmp.g, tmp.b);
    p.setXYZ(i, x + px * rx, y + py * ry, z + pz * rz);
  }
  g.computeVertexNormals();
  const nr = g.attributes.normal.array; const idx = g.index.array;
  const start = b.p.length / 3; const ov = new Float32Array(idx.length * 3);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    b.p.push(p.getX(v), p.getY(v), p.getZ(v));
    b.c.push(cols[v * 3], cols[v * 3 + 1], cols[v * 3 + 2]);
    ov[i * 3] = nr[v * 3]; ov[i * 3 + 1] = nr[v * 3 + 1]; ov[i * 3 + 2] = nr[v * 3 + 2];
  }
  (b.ov || (b.ov = [])).push({ start, n: ov });
  g.dispose();
}
