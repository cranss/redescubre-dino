/**
 * Árboles y plantas con FOTOS: troncos y ramas poligonales (pocos polígonos, textura de corteza) y copas,
 * frondas, pasto y arbustos como CARTAS (planos cruzados) con recortes de fotos CC0 del atlas
 * textures/foliage (alfa-test, sin blending, todo instanciado). Ver atlasData.js y CREDITS.md.
 *
 * Cada fábrica devuelve lo mismo que las antiguas de flora.js: { near, far, height, radius } (árboles con LOD)
 * o { geo, height, radius } (plantas bajas).
 */
import * as THREE from 'three';
import { GeoBuilder, col, M } from './geo.js?v=315faec-music';
import { ATLAS } from './atlasData.js?v=315faec-music';

const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(); const _q = new THREE.Quaternion(); const _e = new THREE.Euler();
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const RY = (a) => new THREE.Matrix4().makeRotationY(a);
const RX = (a) => new THREE.Matrix4().makeRotationX(a);
const RZ = (a) => new THREE.Matrix4().makeRotationZ(a);
const mul = (...ms) => ms.reduce((a, m) => a.multiply(m), new THREE.Matrix4());

/** Multiplicador de color para que la foto `name` quede cerca de `target` (mezcla k: 0 = foto cruda). */
const lin = (c) => ({ r: c.r, g: c.g, b: c.b });
export function tintFor(name, target, k = 0.75, gain = 1) {
  const m = ATLAS[name].m; const t = new THREE.Color(target);
  const f = (tv, mv) => Math.min(3.2, Math.max(0.35, (1 - k) + k * (tv / Math.max(mv, 0.004)))) * gain;
  return new THREE.Color(f(t.r, m[0]), f(t.g, m[1]), f(t.b, m[2]));
}

/** Cuadrilátero de foto. anchor: 'bottom' (raíz abajo), 'center', 'left' (raíz a la izquierda, crece hacia +x). */
export function quad(b, name, m, w, h, color, nrm, anchor = 'bottom', flip = false) {
  let x0 = -w / 2; let x1 = w / 2; let y0 = 0; let y1 = h;
  if (anchor === 'center') { y0 = -h / 2; y1 = h / 2; } else if (anchor === 'left') { x0 = 0; x1 = w; y0 = -h / 2; y1 = h / 2; }
  const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m));
  b.card(name, P, color, nrm, flip);
}
/** Dos tramos (base recta + punta doblada `bend` rad): frondas arqueadas. */
export function quadBent(b, name, m, w, h, bend, color, nrm, forceRot = false) {
  const e = ATLAS[name]; const r = e.r; const rot = !!e.rot || forceRot;
  const split = rot ? (r[0] + r[2]) / 2 : (r[1] + r[3]) / 2;
  const seg = (mm, y0, y1, rect) => {
    const P = [[-w / 2, y0], [w / 2, y0], [w / 2, y1], [-w / 2, y1]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(mm));
    b.card(rect, P, color, nrm, false, rot);
  };
  const h2 = h / 2;
  seg(m, 0, h2, rot ? [r[0], r[1], split, r[3]] : [r[0], r[1], r[2], split]);
  seg(mul(m.clone(), T(0, h2, 0), RX(bend)), 0, h2, rot ? [split, r[1], r[2], r[3]] : [r[0], split, r[2], r[3]]);
}

/** Racimo: 2 planos verticales cruzados (+1 casi horizontal) centrados en `c`. */
export function cluster(b, name, c, size, yaw, color, nrm, { planes = 3, ar = null, tilt = 0 } = {}) {
  const a = ar || ATLAS[name].a;
  const w = size; const h = size / a;
  const base = mul(T(c.x, c.y, c.z), RY(yaw));
  const n = Math.min(planes, 2);
  for (let k = 0; k < n; k++) quad(b, name, mul(base.clone(), RY(k * Math.PI / n), RX(tilt)), w, h, color, nrm, 'center', k === 1);
  if (planes >= 3) quad(b, name, mul(base.clone(), RX(-Math.PI / 2 + 0.18), RY(0.7)), w * 0.92, h * 0.92, color, nrm, 'center');
}

/** Normal «inflada»: sale del centro de la copa y se inclina al cielo (luz suave por racimo). */
export const bulge = (cx, cy, cz, up = 0.45, sy = 0.8) => {
  const v = new THREE.Vector3();
  return (p) => v.set(p.x - cx, (p.y - cy) * sy, p.z - cz).normalize().multiplyScalar(1 - up * 0.5).add(new THREE.Vector3(0, up, 0)).normalize().clone();
};
export const upNrm = (side = 0.35) => (p) => new THREE.Vector3(p.x * side, 1, p.z * side).normalize();

function branch(b, from, to, r0, r1, color, seg = 4) {
  const d = to.clone().sub(from); const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize());
  b.prim(new THREE.CylinderGeometry(r1, r0, len, seg, 1, true).translate(0, len / 2, 0), new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)), color, 'bark');
}
function trunk(b, h, r0, r1, color, seg = 6, lean = 0) {
  b.prim(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).translate(0, h / 2, 0), lean ? RZ(lean) : M.identity(), color, 'bark');
}
const barkTint = (hex) => tintFor('bark', hex, 1);

// ===================== árboles de copa (hoja ancha / acacia / laurel / magnolia) =====================
/**
 * Tronco y ramas poligonales; racimos de fotos en la punta de cada rama.
 * o: { h, r0, r1, bark, sprites[], target, clusters (cerca), farClusters, crown (radio), size:[a,b], branches, spread, lowCrown }
 */
export function crownTree(rand, o) {
  const { h = 3.4, r0 = 0.26, r1 = 0.1, bark = '#7a6248', sprites, target = '#4f8a3a', crown = 2.1, size = [2.1, 2.7], branches = 5, clusters = 5, farClusters = 4, lowCrown = 0.55, k = 0.75, gain = 1.0 } = o;
  const near = new GeoBuilder(); const far = new GeoBuilder();
  const bc = barkTint(bark);
  const lean = (rand() - 0.5) * 0.08;
  trunk(near, h, r0, r1, bc, 6, lean);
  trunk(far, h, r0, r1 * 1.2, bc, 4, lean);
  const cy = h + crown * 0.28;
  const nrm = bulge(0, cy, 0);
  const pick = () => sprites[(rand() * sprites.length) | 0];
  const tips = [];
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + rand() * 0.8;
    const y0 = h * (lowCrown + (0.98 - lowCrown) * (i / Math.max(1, branches - 1)) ** 0.8) + 0.1;
    const el = 0.55 + rand() * 0.45; const L = crown * (0.55 + rand() * 0.45);
    const from = new THREE.Vector3(0, Math.min(y0, h - 0.1), 0);
    const to = new THREE.Vector3(Math.cos(a) * Math.cos(el) * L, from.y + Math.sin(el) * L * 0.9, Math.sin(a) * Math.cos(el) * L);
    branch(near, from, to, r1 * 0.75, 0.025, bc);
    tips.push(to);
  }
  // racimos en las puntas de las ramas + coronilla + centro (así la copa queda llena sin huecos)
  const all = tips.map((t) => t.clone().add(new THREE.Vector3(0, 0.35, 0)));
  all.push(new THREE.Vector3(0.2, h + crown * 0.62, -0.1), new THREE.Vector3(0, h + crown * 0.25, 0));
  while (all.length > clusters) all.splice(((rand() * (all.length - 2)) | 0), 1);
  all.forEach((c, i) => {
    const sz = size[0] + rand() * (size[1] - size[0]);
    const sp = pick();
    cluster(near, sp, c, sz, rand() * 3.14, tintFor(sp, target, k, gain * (0.9 + rand() * 0.25)), nrm, { planes: 3 });
  });
  // LOD lejano: pocos racimos grandes de 2 planos
  const fc = [new THREE.Vector3(0, cy + 0.2, 0)];
  for (let i = 1; i < farClusters; i++) { const a = (i / (farClusters - 1)) * Math.PI * 2 + rand(); fc.push(new THREE.Vector3(Math.cos(a) * crown * 0.55, h + crown * (0.05 + 0.25 * rand()), Math.sin(a) * crown * 0.55)); }
  fc.forEach((c) => { const sp = pick(); cluster(far, sp, c, size[1] * 1.25, rand() * 3.14, tintFor(sp, target, k, gain), bulge(0, cy, 0), { planes: 2 }); });
  return { near: near.build(), far: far.build(), height: h + crown * 1.0, radius: crown * 1.15 };
}

// ===================== coníferas de ramas en pisos (araucaria, podocarpáceas, braquifilo) =====================
export function sprayTree(rand, o) {
  const { h = 6.2, r0 = 0.24, r1 = 0.09, bark = '#6a5440', sprites = ['sprayA', 'sprayB', 'sprayC', 'sprayD'], target = '#3f6e45', tiers = 7, perTier = 6, baseY = 2.6, rBase = 2.0, rTop = 0.6, droop = 0.35, farTiers = 4, farPer = 5, k = 0.8, gain = 1.2, topTuft = true, bush = false } = o;
  const near = new GeoBuilder(); const far = new GeoBuilder();
  const bc = barkTint(bark);
  trunk(near, h, r0, r1, bc, 6); trunk(far, h, r0, r1 * 1.3, bc, 4);
  const nrmAt = (cy) => bulge(0, cy, 0, 0.55, 0.5);
  const build = (b, T_, K, scale) => {
    for (let i = 0; i < T_; i++) {
      const f = T_ === 1 ? 0 : i / (T_ - 1);
      const y = baseY + (h - 0.3 - baseY) * f; const R = rBase + (rTop - rBase) * f;
      for (let j = 0; j < K; j++) {
        const az = i * 0.7 + (j / K) * Math.PI * 2 + rand() * 0.4;
        const sp = sprites[(i * 3 + j) % sprites.length];
        const len = R * (1.05 + rand() * 0.3) * scale;
        const roll = 0.75 + rand() * 0.55;
        const m = mul(T(0, y + (rand() - 0.5) * 0.25, 0), RY(az), RZ(-(droop + rand() * 0.25)), RX(roll));
        quad(b, sp, m, len, len / ATLAS[sp].a, tintFor(sp, target, k, gain * (0.9 + rand() * 0.3)), nrmAt(y), 'left');
      }
    }
  };
  build(near, tiers, perTier, 1); build(far, farTiers, farPer, 1.25);
  if (topTuft) for (const b of [near, far]) for (let j = 0; j < 3; j++) {
    const sp = sprites[j % sprites.length]; const len = rTop * 1.5 + 0.5;
    quad(b, sp, mul(T(0, h - 0.5, 0), RY(j * 2.1 + rand()), RZ(-(1.1 + rand() * 0.2)), RX(0.5)), len, len / ATLAS[sp].a, tintFor(sp, target, k, gain * 1.1), nrmAt(h), 'left');
  }
  return { near: near.build(), far: far.build(), height: h + 0.5, radius: rBase * 1.1 };
}

// ===================== coronas de frondas (helecho arbóreo, cicadófitas, palmeras) =====================
export function frondCrown(rand, o) {
  const { trunkH = 1.5, r0 = 0.2, r1 = 0.14, bark = '#6e5a3c', n = 12, len = 1.6, wid = 0.34, sprites = ['frond0', 'frond1', 'frond2', 'frond3', ['sprayA', 2.4], ['sprayC', 2.4]], target = '#4a8a3a', up = [0.5, 1.3], bend = 0.7, ball = false, farN = 0, k = 0.8, gain = 1.2, seg = 6, lean = 0, rise = 0 } = o;
  const near = new GeoBuilder(); const far = farN ? new GeoBuilder() : null;
  const bc = barkTint(bark);
  let topX = 0;
  const trunkTop = (b, kk) => {
    if (ball) b.prim(new THREE.SphereGeometry(r0 * 1.3, 7, 5).scale(1, 1.1, 1).translate(0, r0 * 1.2, 0), M.identity(), bc, 'bark');
    else trunk(b, trunkH, r0, r1, bc, kk, lean);
  };
  trunkTop(near, seg); if (far) trunkTop(far, 4);
  const y0 = ball ? r0 * 2 : trunkH * Math.cos(lean); const x0 = ball ? 0 : -Math.sin(lean) * trunkH;
  const nrmF = bulge(x0, y0 + 0.2, 0, 0.5, 0.7);
  const make = (b, N, scl) => {
    for (let i = 0; i < N; i++) {
      const az = (i / N) * Math.PI * 2 + rand() * 0.4;
      const th = up[0] + rand() * (up[1] - up[0]);           // inclinación desde la vertical
      const spe = sprites[i % sprites.length]; const sp = Array.isArray(spe) ? spe[0] : spe; const wm = Array.isArray(spe) ? spe[1] : 1;
      const L = len * (0.82 + rand() * 0.36) * scl; const W = wid * wm * (0.9 + rand() * 0.25) * scl;
      const m = mul(T(x0, y0 + rise, 0), RY(az), RZ(-th), RY(0.55 + (i % 2) * 0.9 + rand() * 0.3));
      quadBent(b, sp, m, W, L, -bend * (0.7 + rand() * 0.6), tintFor(sp, target, k, gain * (0.9 + rand() * 0.25)), nrmF, Array.isArray(spe));
    }
  };
  make(near, n, 1); if (far) make(far, farN, 1.2);
  const nb = near.build();
  return { near: nb, far: far ? far.build() : null, geo: nb, height: y0 + len * 0.55, radius: len * 0.95 };
}

// ===================== plantas bajas: helechos, pasto, arbustos, flores =====================
/** `names`: recortes que se alternan en los planos cruzados; w = ancho en metros; n = planos. */
export function plantCards(rand, o) {
  const { names, w = 1.0, n = 2, target = '#4a8a3a', k = 0.7, gain = 1.15, sideNrm = 0.5, jitter = 0.12, extra = 0 } = o;
  const b = new GeoBuilder();
  const nrm = upNrm(sideNrm);
  for (let i = 0; i < n; i++) {
    const nm = names[i % names.length]; const a = ATLAS[nm].a;
    const ww = w * (0.9 + rand() * jitter * 2); const yaw = (i / n) * Math.PI + rand() * 0.35;
    quad(b, nm, mul(T((rand() - 0.5) * 0.08, 0, (rand() - 0.5) * 0.08), RY(yaw), RX((rand() - 0.5) * 0.12)), ww, ww / a, tintFor(nm, target, k, gain * (0.9 + rand() * 0.25)), nrm, 'bottom', i % 2 === 1);
  }
  const g = b.build(); g.computeBoundingSphere();
  let hmax = 0; for (let i = 1; i < g.attributes.position.count; i += 1) hmax = Math.max(hmax, g.attributes.position.getY(i));
  return { geo: g, height: hmax, radius: w * 0.55 };
}
