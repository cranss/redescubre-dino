/**
 * Flora y rocas de las etapas 2–4, por época (todo instanciado, con LOD y recorte, ver scatter.js):
 *
 *  Etapa 2 · Solnhofen, Jurásico tardío (~150 Ma): SIN pasto ni flores. Coníferas bajas y achaparradas
 *    (tipo Brachyphyllum, por el clima seco de la laguna), araucariáceas altas, cicadófitas y
 *    bennettitales, helechos arbóreos y helechos; lajas y bloques de caliza clara.
 *  Etapa 3 · Maastrichtiense, Cretácico final (~67 Ma), costa de Bélgica: primeras plantas con flor
 *    (árboles de hoja ancha tipo laurel/magnolia con flores claras, arbustos florecidos), palmeras,
 *    helechos, helechos arbóreos, colas de caballo y coníferas; todavía sin praderas de pasto.
 *  Etapa 4 · Holoceno, sudeste asiático: PASTO y flores, bambú, árboles de hoja ancha modernos,
 *    palmeras, plataneras y helechos.
 */
import * as THREE from 'three';
import { fbm2, createNoise2D } from '../../engine/noise.js?v=315faec-music';
import { GeoBuilder, col, M, Q, V, S1, E, mat, blade, blobGeo } from './geo.js?v=315faec-music';
import { createScatter, smooth } from './scatter.js?v=315faec-music';
import { foliageMaterial, rockMaterial } from './materials.js?v=315faec-music';
import { smoothRockGeo } from './rocks.js?v=315faec-music';
import { fernGeo, horsetailGeo } from '../triassic/vegetation.js?v=315faec-music';

const rnd = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------- geometrías ----------
function trunk(b, h, r0, r1, color, seg = 5, lean = 0) {
  b.prim(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).translate(0, h / 2, 0), lean ? new THREE.Matrix4().makeRotationZ(lean) : M.identity(), col(color));
}

function bushyConifer(rand) { // Brachyphyllum: copa redondeada y densa, tronco corto
  const b = new GeoBuilder();
  trunk(b, 1.5, 0.2, 0.1, '#6a5238');
  blobGeo(b, { y: 1.9, rx: 1.35, ry: 1.0, rz: 1.35, seed: 1, rough: 0.3, c0: '#4a6a44', c1: '#86a35f', detail: 2 });
  blobGeo(b, { x: 0.7, y: 1.3, z: 0.3, rx: 0.9, ry: 0.7, rz: 0.9, seed: 2, rough: 0.3, c0: '#4d6e46', c1: '#7f9d5a', detail: 2 });
  blobGeo(b, { x: -0.6, y: 1.55, z: -0.45, rx: 0.85, ry: 0.75, rz: 0.85, seed: 3, rough: 0.3, c0: '#476742', c1: '#7a9858', detail: 2 });
  const far = new GeoBuilder();
  trunk(far, 1.4, 0.18, 0.1, '#6a5238', 4);
  blobGeo(far, { y: 1.9, rx: 1.4, ry: 1.0, rz: 1.4, seed: 4, rough: 0.25, c0: '#4d6e46', c1: '#7f9d5a', detail: 1 });
  return { near: b.build(), far: far.build(), height: 3.0, radius: 1.8 };
}

function araucaria(rand) { // araucariácea: tronco alto y copa en pisos caídos
  const b = new GeoBuilder();
  trunk(b, 6.4, 0.22, 0.1, '#6a5845', 6);
  const tiers = [[3.2, 1.9], [3.9, 1.8], [4.6, 1.55], [5.3, 1.25], [5.9, 0.9]];
  tiers.forEach(([y, r], i) => {
    const m = new THREE.Matrix4().makeRotationY(i * 0.6);
    b.prim(new THREE.ConeGeometry(r, 0.8, 9, 1, true).translate(0, y, 0), m, col(['#3f6a45', '#467149', '#4d784c', '#558051', '#5d8956'][i]));
  });
  blobGeo(b, { y: 6.5, rx: 0.5, ry: 0.5, rz: 0.5, seed: 5, rough: 0.2, c0: '#4a7a4e', c1: '#6e9a62', detail: 1 });
  const far = new GeoBuilder();
  trunk(far, 3.2, 0.2, 0.12, '#6a5845', 4);
  far.prim(new THREE.ConeGeometry(1.9, 4.2, 6, 1, true).translate(0, 5.0, 0), M.identity(), col('#46704a'));
  return { near: b.build(), far: far.build(), height: 7, radius: 2.0 };
}

function cycadTall(rand, { trunkH = 1.5, fronds = 14, len = 1.7, c0 = '#3c6a36', c1 = '#8bb050' } = {}) {
  const b = new GeoBuilder();
  trunk(b, trunkH, 0.22, 0.16, '#6e5a3c', 6);
  for (let i = 0; i < fronds; i++) {
    const az = (i / fronds) * Math.PI * 2 + rand() * 0.3;
    const up = i % 2 ? 0.85 : 0.6;
    blade(b, mat(0, trunkH, 0, 0, az, up + rand() * 0.25), len * (0.8 + rand() * 0.35), 0.26, 8, -0.7, col(c0), col(c1));
  }
  return { geo: b.build(), height: trunkH + 1.2, radius: len * 0.95 };
}
function cycadBarrel(rand) { // bennettitales (Cycadeoidea): tronco bajo y panzón, hojas rígidas
  const b = new GeoBuilder();
  b.prim(new THREE.SphereGeometry(0.34, 7, 5).scale(1, 1.1, 1).translate(0, 0.32, 0), M.identity(), col('#76623f'));
  for (let i = 0; i < 16; i++) {
    const az = (i / 16) * Math.PI * 2 + rand() * 0.2;
    blade(b, mat(0, 0.6, 0, 0, az, 0.95 + rand() * 0.3), 1.25 * (0.85 + rand() * 0.3), 0.18, 7, -0.35, col('#41703a'), col('#93b856'));
  }
  return { geo: b.build(), height: 1.1, radius: 1.3 };
}
function treeFern(rand) {
  const b = new GeoBuilder();
  trunk(b, 1.5, 0.15, 0.1, '#57402c', 6);
  for (let i = 0; i < 11; i++) {
    const az = (i / 11) * Math.PI * 2 + rand() * 0.25;
    blade(b, mat(0, 1.5, 0, 0, az, 0.55 + rand() * 0.35), 1.6 * (0.85 + rand() * 0.3), 0.3, 9, -0.85, col('#3a6c33'), col('#8dbb56'));
  }
  return { geo: b.build(), height: 2.4, radius: 1.7 };
}
function palm(rand) {
  const b = new GeoBuilder();
  const segs = 6; let x = 0; let y = 0; const lean = (rand() - 0.5) * 0.5;
  for (let i = 0; i < segs; i++) {
    const h = 0.8; const r0 = 0.17 - i * 0.012; const r1 = 0.17 - (i + 1) * 0.012;
    b.prim(new THREE.CylinderGeometry(r1, r0, h, 6, 1, true).translate(0, h / 2, 0), new THREE.Matrix4().compose(V.set(x, y, 0), Q.setFromEuler(E.set(0, 0, -lean * (i + 0.5) * 0.35)), S1), col(i % 2 ? '#8a6e4c' : '#7a5f40'));
    y += h * Math.cos(lean * (i + 0.5) * 0.35); x += h * Math.sin(lean * (i + 0.5) * 0.35);
  }
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2 + rand() * 0.2;
    blade(b, mat(x, y, 0, 0, az, 0.35 + rand() * 0.35), 2.0 * (0.85 + rand() * 0.3), 0.24, 9, -1.1, col('#3a7a3a'), col('#86b94c'));
  }
  const far = new GeoBuilder();
  trunk(far, y, 0.14, 0.1, '#80644a', 4);
  far.prim(new THREE.ConeGeometry(1.8, 0.8, 6, 1, true).translate(x, y - 0.1, 0), M.identity(), col('#4a8a3e'));
  return { near: b.build(), far: far.build(), height: y + 0.8, radius: 2.0 };
}
function broadleaf(rand, { flower = null, h = 3.4, crown = ['#2f6a32', '#6aa346'], spread = 1.0, seed = 1 } = {}) {
  const b = new GeoBuilder();
  trunk(b, h, 0.24, 0.12, '#6a523a', 6);
  const bl = [[0, h + 0.9, 0, 1.9, 1.45], [1.2, h + 0.3, 0.5, 1.4, 1.1], [-1.1, h + 0.4, -0.5, 1.5, 1.15], [0.2, h + 1.7, -0.3, 1.2, 1.0], [-0.2, h + 0.5, 1.2, 1.2, 0.95]];
  bl.forEach(([x, y, z, rx, ry], i) => blobGeo(b, { x: x * spread, y, z: z * spread, rx: rx * spread, ry, rz: rx * spread, seed: seed * 10 + i, rough: 0.3, c0: crown[0], c1: crown[1], fleck: flower, detail: 2 }));
  const far = new GeoBuilder();
  trunk(far, h, 0.22, 0.12, '#6a523a', 4);
  blobGeo(far, { y: h + 1.0, rx: 2.4 * spread, ry: 1.7, rz: 2.2 * spread, seed: seed + 50, rough: 0.28, c0: crown[0], c1: crown[1], fleck: flower, detail: 1 });
  return { near: b.build(), far: far.build(), height: h + 2.6, radius: 2.6 * spread };
}
function shrub(rand, { c0 = '#3f6a3a', c1 = '#7aa851', fleck = null, s = 1 } = {}) {
  const b = new GeoBuilder();
  blobGeo(b, { y: 0.45 * s, rx: 0.8 * s, ry: 0.55 * s, rz: 0.8 * s, seed: 7, rough: 0.34, c0, c1, fleck, detail: 2, flat: 0.5 });
  blobGeo(b, { x: 0.5 * s, y: 0.35 * s, z: 0.25 * s, rx: 0.55 * s, ry: 0.4 * s, rz: 0.55 * s, seed: 8, rough: 0.34, c0, c1, fleck, detail: 1, flat: 0.5 });
  return { geo: b.build(), height: 1.0 * s, radius: 1.0 * s };
}
function bambooClump(rand) {
  const b = new GeoBuilder();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.6; const r = 0.1 + rand() * 0.28;
    const h = 4.2 + rand() * 2.8; const lean = 0.05 + rand() * 0.16;
    const root = new THREE.Matrix4().compose(V.set(Math.cos(a) * r, 0, Math.sin(a) * r), Q.setFromEuler(E.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean)), S1);
    const segN = 5;
    for (let s = 0; s < segN; s++) {
      const sh = h / segN; const w0 = 0.055 - s * 0.006;
      b.prim(new THREE.CylinderGeometry(w0 - 0.005, w0, sh, 5, 1, true).translate(0, s * sh + sh / 2, 0), root, col(s % 2 ? '#86b34a' : '#709f3b'));
    }
    // ramitas con hojas en el tercio alto
    for (let k = 0; k < 3; k++) {
      const by = h * (0.62 + k * 0.13);
      const az = a + k * 2.1 + rand();
      const bm = root.clone().multiply(new THREE.Matrix4().compose(V.set(0, by, 0), Q.setFromEuler(E.set(0, az, 0.0)), S1));
      for (let l = 0; l < 3; l++) blade(b, bm.clone().multiply(mat(0, 0, 0, 0, l * 2.1, 0.45 + rand() * 0.4)), 0.95, 0.13, 4, -0.5, col('#4f9a35'), col('#a8d256'));
    }
  }
  const far = new GeoBuilder();
  far.prim(new THREE.ConeGeometry(0.9, 6.4, 5, 1, true).translate(0, 3.4, 0), M.identity(), col('#5a9a3a'));
  return { near: b.build(), far: far.build(), height: 7, radius: 1.3 };
}
function banana(rand) {
  const b = new GeoBuilder();
  trunk(b, 1.1, 0.17, 0.12, '#7c9a4a', 6);
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + rand() * 0.4;
    blade(b, mat(0, 1.05, 0, 0, az, 0.5 + rand() * 0.35), 1.7 * (0.85 + rand() * 0.3), 0.5, 4, -0.7, col('#3f8a36'), col('#8cc74c'));
  }
  return { geo: b.build(), height: 2.0, radius: 1.6 };
}
function grassTuft(rand, { n = 9, h0 = 0.45, h1 = 0.8, tip = '#a6cf5a', base = '#47762a', w = 0.05 } = {}) {
  const b = new GeoBuilder();
  const cb = col(base); const ct = col(tip);
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.283; const r = rand() * 0.16; const h = h0 + rand() * (h1 - h0); const bend = 0.12 + rand() * 0.28;
    const ca = Math.cos(a); const sa = Math.sin(a);
    const x0 = Math.cos(a) * r; const z0 = Math.sin(a) * r;
    const tx = x0 + ca * bend; const tz = z0 + sa * bend;
    const px = -sa * w; const pz = ca * w;
    b.tri([x0 - px, 0, z0 - pz], [x0 + px, 0, z0 + pz], [tx, h, tz], cb, cb, ct);
  }
  return { geo: b.build(), height: h1, radius: 0.35 };
}
function flowerTuft(rand) {
  const b = new GeoBuilder();
  const heads = ['#fff4dc', '#ffd23f', '#e5569c', '#8f80e6', '#ff8a5a'];
  const cb = col('#47762a'); const ct = col('#7fb04a');
  for (let i = 0; i < 6; i++) {
    const a = rand() * 6.283; const r = rand() * 0.14; const h = 0.35 + rand() * 0.35;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    b.tri([x - 0.015, 0, z], [x + 0.015, 0, z], [x + 0.04, h, z + 0.03], cb, cb, ct);
    const hc = col(heads[(i + (rand() * 3 | 0)) % heads.length]);
    b.prim(new THREE.OctahedronGeometry(0.07, 0).translate(x + 0.04, h + 0.03, z + 0.03), M.identity(), hc);
  }
  for (let i = 0; i < 4; i++) { // hojas basales
    const a = i * 1.57 + rand(); const ca = Math.cos(a); const sa = Math.sin(a);
    b.tri([-sa * 0.04, 0, ca * 0.04], [sa * 0.04, 0, -ca * 0.04], [ca * 0.28, 0.2, sa * 0.28], cb, cb, ct);
  }
  return { geo: b.build(), height: 0.8, radius: 0.35 };
}

// ---------- utilidades ----------
function mkInfo(field, seed) {
  const nP = createNoise2D(seed ^ 0x9a1); const nQ = createNoise2D(seed ^ 0x9a2);
  const nrm = new THREE.Vector3();
  return (x, z) => {
    const p = field.parts(x, z);
    field.normalAt(x, z, nrm);
    return { h: p.h, slope: 1 - nrm.y, r: p.r, p, patch: fbm2(nP, x * 0.075, z * 0.075, 3), patch2: fbm2(nQ, x * 0.11 + 5, z * 0.11, 3) };
  };
}
const SPAWN = { x: 0, z: 4 };
// despejado alrededor del punto de salida y de donde parte la cámara (detrás del jugador)
const farFrom = (x, z, d) => Math.hypot(x - SPAWN.x, z - SPAWN.z) > d && Math.hypot(x - SPAWN.x, z - SPAWN.z - 7.4) > 4.5;
const tintFn = (lo, hi, hue = [0.92, 1.1]) => (rand, c) => { const b = lo + rand() * (hi - lo); c.setRGB(b * (hue[0] + rand() * (hue[1] - hue[0]) * 0.5), b, b * (hue[0] + rand() * 0.14)); };
const stone = (rand, c, warm = 1) => { const b = 0.8 + rand() * 0.42; c.setRGB(b * (0.98 + 0.04 * warm), b * 0.97, b * (0.93 - 0.04 * warm + rand() * 0.06)); };
const rockSpecies = ({ mat: m, shapes, counts, scale, accept, sinkK = 0.25, maxDist = [95, 64], collideK = 0.8, near = 0.45, id = 'rock' }) => shapes.map((g, i) => ({
  id: `${id}${i}`, lods: [{ geo: g.geo, upTo: [1e9, 1e9] }], count: counts[i], scale: g.scale || scale, radius: 1.2, height: g.h || 0.9, maxDist, thin: 0.2, cast: false, mat: m, sink: sinkK, squash: [0.7, 1.3], tint: stone, tilt: 0.5,
  collide: g.noCollide ? undefined : (s) => s * (g.k || collideK), near, accept: g.accept || accept
}));

// ============================================================ Etapa 2
export function createFloraArchipelago({ field, seed = 2026, preset, colliders, fx, R = 22 }) {
  const rand = rnd(seed ^ 0xa1);
  const fol = foliageMaterial(fx);
  const rockM = rockMaterial(fx, { tint: 0xf4ecd8, scale: 0.5 });
  const brachy = bushyConifer(rand); const arau = araucaria(rand);
  const cyT = cycadTall(rand); const cyB = cycadBarrel(rand); const tf = treeFern(rand);
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 }); const fern2 = fernGeo(rand, { fronds: 6, len: 0.7, tight: 0.15 });
  const bush = shrub(rand, { c0: '#58704a', c1: '#93a96a', s: 1.1 });
  const rocks = [smoothRockGeo(11, 'boulder', 3), smoothRockGeo(12, 'slab', 3), smoothRockGeo(13, 'slab', 3), smoothRockGeo(14, 'tall', 3), smoothRockGeo(15, 'pebble', 2)];
  const info = mkInfo(field, seed);
  const land = (i) => i.h > 0.22 && i.slope < 0.35;
  const ring = (i, a, b) => smooth(a, b, i.r);
  const tt = tintFn(0.82, 1.2);
  const defs = [
    { id: 'brachy', lods: [{ geo: brachy.near, upTo: [30, 20] }, { geo: brachy.far, upTo: [1e9, 1e9] }], count: 60, scale: [0.7, 1.3], radius: brachy.radius, height: brachy.height, maxDist: [100, 70], thin: 0.35, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.26, near: 0.5,
      accept: (i, x, z) => (land(i) && farFrom(x, z, 6) ? smooth(0.5, 0.64, i.patch) * smooth(R * 0.3, R * 0.6, i.r) * smooth(0.3, 0.9, i.h) : 0) },
    { id: 'araucaria', lods: [{ geo: arau.near, upTo: [34, 24] }, { geo: arau.far, upTo: [1e9, 1e9] }], count: 60, scale: [0.8, 1.45], radius: arau.radius, height: arau.height, maxDist: [110, 76], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.3, near: 0.5,
      accept: (i, x, z) => (land(i) && farFrom(x, z, 9) ? smooth(R * 0.55, R + 1, i.r) * smooth(0.54, 0.68, i.patch2) * smooth(0.3, 0.9, i.h) : 0) },
    { id: 'cycad', lods: [{ geo: cyT.geo, upTo: [1e9, 1e9] }], count: 90, scale: [0.7, 1.25], radius: cyT.radius, height: cyT.height, maxDist: [62, 42], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.26, near: 0.6,
      accept: (i, x, z) => (land(i) && farFrom(x, z, 4) ? 0.12 + 0.88 * smooth(0.5, 0.64, i.patch) : 0) },
    { id: 'cycadB', lods: [{ geo: cyB.geo, upTo: [1e9, 1e9] }], count: 90, scale: [0.7, 1.3], radius: cyB.radius, height: cyB.height, maxDist: [56, 38], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.36, near: 0.65,
      accept: (i, x, z) => (land(i) && farFrom(x, z, 3.5) ? 0.12 + 0.88 * smooth(0.46, 0.6, i.patch2) : 0) },
    { id: 'treefern', lods: [{ geo: tf.geo, upTo: [1e9, 1e9] }], count: 50, scale: [0.8, 1.3], radius: tf.radius, height: tf.height, maxDist: [58, 40], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.16, near: 0.55,
      accept: (i, x, z) => (land(i) && farFrom(x, z, 5) ? 0.1 + 0.9 * smooth(0.52, 0.66, i.patch2) : 0) },
    { id: 'shrub', lods: [{ geo: bush.geo, upTo: [1e9, 1e9] }], count: 80, scale: [0.6, 1.25], radius: bush.radius, height: bush.height, maxDist: [48, 32], thin: 0.7, cast: false, mat: fol, tint: tt, near: 0.7,
      accept: (i, x, z) => (i.h > 0.2 && i.slope < 0.45 && farFrom(x, z, 2.5) ? (0.06 + 0.94 * smooth(0.5, 0.64, i.patch)) * smooth(R * 0.35, R + 1, i.r) : 0) },
    { id: 'fern', lods: [{ geo: fern.geo, upTo: [1e9, 1e9] }], count: 330, scale: [0.3, 0.65], radius: fern.radius, height: fern.height, maxDist: [40, 28], thin: 0.75, cast: false, mat: fol, tint: tt, near: 0.75,
      accept: (i, x, z) => (i.h > 0.2 && i.slope < 0.45 && farFrom(x, z, 2) ? 0.05 + 0.95 * smooth(0.5, 0.66, i.patch2) : 0) },
    { id: 'fern2', lods: [{ geo: fern2.geo, upTo: [1e9, 1e9] }], count: 200, scale: [0.28, 0.55], radius: fern2.radius, height: fern2.height, maxDist: [36, 25], thin: 0.75, cast: false, mat: fol, tint: tt, near: 0.75,
      accept: (i, x, z) => (i.h > 0.2 && i.slope < 0.5 && farFrom(x, z, 1.8) ? 0.04 + 0.96 * smooth(0.52, 0.66, i.patch) : 0) },
    ...rockSpecies({
      mat: rockM, id: 'lime', shapes: [{ geo: rocks[0], k: 0.8 }, { geo: rocks[1], k: 1.0, h: 0.5 }, { geo: rocks[2], k: 1.0, h: 0.5 }, { geo: rocks[3], k: 0.6, h: 2.4, scale: [0.9, 2.4] }, { geo: rocks[4], noCollide: true, scale: [0.12, 0.38], h: 0.3 }],
      counts: [40, 40, 34, 14, 260], scale: [0.5, 2.1],
      accept: (i, x, z) => (i.h > -0.1 && i.slope < 0.75 && farFrom(x, z, 5) ? 0.4 + 0.6 * smooth(0.5, 3, i.h) : 0)
    })
  ];
  const sc = createScatter({ field, info, defs, seed, preset, colliders, name: 'flora-solnhofen' });
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}

// ============================================================ Etapa 3
export function createFloraCoast({ field, seed = 2027, preset, colliders, fx, R = 22 }) {
  const rand = rnd(seed ^ 0xb2);
  const fol = foliageMaterial(fx);
  const rockM = rockMaterial(fx, { tint: 0xf2eddc, scale: 0.5 });
  const pm = palm(rand); const arau = araucaria(rand);
  const mag = broadleaf(rand, { flower: ['#fff1f4', 0.07], h: 3.0, crown: ['#2f6a3a', '#6fa84c'], seed: 3 });
  const lau = broadleaf(rand, { flower: ['#ffe9a8', 0.04], h: 3.6, crown: ['#285f34', '#5f9a48'], seed: 4, spread: 0.9 });
  const tf = treeFern(rand); const cyB = cycadBarrel(rand);
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 }); const fern2 = fernGeo(rand, { fronds: 6, len: 0.7, tight: 0.15 });
  const horse = horsetailGeo(rand);
  const bloom = shrub(rand, { c0: '#3b6a3a', c1: '#74a64e', fleck: ['#ffe8ee', 0.1], s: 1.1 });
  const rocks = [smoothRockGeo(21, 'boulder', 3), smoothRockGeo(22, 'slab', 3), smoothRockGeo(23, 'tall', 3), smoothRockGeo(24, 'pebble', 2)];
  const info = mkInfo(field, seed);
  const tt = tintFn(0.82, 1.2);
  const dry = (i) => i.p.d > 3.5 && i.slope < 0.4 && i.h < 6.5;
  const defs = [
    { id: 'palm', lods: [{ geo: pm.near, upTo: [34, 24] }, { geo: pm.far, upTo: [1e9, 1e9] }], count: 70, scale: [0.85, 1.4], radius: pm.radius, height: pm.height, maxDist: [100, 70], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.22, near: 0.55,
      accept: (i, x, z) => (dry(i) && farFrom(x, z, 5) ? (0.25 + 0.75 * smooth(0.45, 0.6, i.patch)) * smooth(R * 0.6, R + 2, i.r) * smooth(4, 10, i.p.d) : 0) },
    { id: 'magnolia', lods: [{ geo: mag.near, upTo: [34, 24] }, { geo: mag.far, upTo: [1e9, 1e9] }], count: 90, scale: [0.8, 1.4], radius: mag.radius, height: mag.height, maxDist: [105, 72], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.28, near: 0.5,
      accept: (i, x, z) => (dry(i) && i.p.d > 9 && farFrom(x, z, 8) ? (0.15 + 0.85 * smooth(0.46, 0.62, i.patch2)) * smooth(R * 0.55, R + 2, i.r) : 0) },
    { id: 'laurel', lods: [{ geo: lau.near, upTo: [34, 24] }, { geo: lau.far, upTo: [1e9, 1e9] }], count: 90, scale: [0.8, 1.45], radius: lau.radius, height: lau.height, maxDist: [105, 72], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.28, near: 0.5,
      accept: (i, x, z) => (dry(i) && i.p.d > 12 && farFrom(x, z, 8) ? (0.15 + 0.85 * smooth(0.5, 0.64, i.patch)) * smooth(R * 0.55, R + 2, i.r) : 0) },
    { id: 'araucaria', lods: [{ geo: arau.near, upTo: [34, 24] }, { geo: arau.far, upTo: [1e9, 1e9] }], count: 60, scale: [0.9, 1.5], radius: arau.radius, height: arau.height, maxDist: [110, 76], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.3, near: 0.35,
      accept: (i, x, z) => (i.p.d > 14 && i.slope < 0.5 && farFrom(x, z, 9) ? smooth(R * 0.8, R + 8, i.r) * 0.8 : 0) },
    { id: 'bloom', lods: [{ geo: bloom.geo, upTo: [1e9, 1e9] }], count: 150, scale: [0.6, 1.3], radius: bloom.radius, height: bloom.height, maxDist: [48, 32], thin: 0.7, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.4, near: 0.7,
      accept: (i, x, z) => (i.p.d > 4 && i.slope < 0.5 && farFrom(x, z, 3) ? 0.08 + 0.92 * smooth(0.46, 0.62, i.patch) : 0) },
    { id: 'treefern', lods: [{ geo: tf.geo, upTo: [1e9, 1e9] }], count: 60, scale: [0.8, 1.3], radius: tf.radius, height: tf.height, maxDist: [58, 40], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.16, near: 0.55,
      accept: (i, x, z) => (dry(i) && i.p.d > 8 && farFrom(x, z, 5) ? 0.1 + 0.9 * smooth(0.5, 0.64, i.patch2) : 0) },
    { id: 'cycadB', lods: [{ geo: cyB.geo, upTo: [1e9, 1e9] }], count: 40, scale: [0.7, 1.2], radius: cyB.radius, height: cyB.height, maxDist: [54, 38], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.34, near: 0.6,
      accept: (i, x, z) => (dry(i) && i.p.d > 6 && farFrom(x, z, 4) ? 0.25 : 0) },
    { id: 'fern', lods: [{ geo: fern.geo, upTo: [1e9, 1e9] }], count: 360, scale: [0.3, 0.66], radius: fern.radius, height: fern.height, maxDist: [40, 28], thin: 0.75, cast: false, mat: fol, tint: tt, near: 0.75,
      accept: (i, x, z) => (i.p.d > 6 && i.slope < 0.45 && farFrom(x, z, 2) ? 0.05 + 0.95 * smooth(0.5, 0.66, i.patch2) * smooth(6, 14, i.p.d) : 0) },
    { id: 'fern2', lods: [{ geo: fern2.geo, upTo: [1e9, 1e9] }], count: 200, scale: [0.28, 0.55], radius: fern2.radius, height: fern2.height, maxDist: [36, 25], thin: 0.75, cast: false, mat: fol, tint: tt, near: 0.75,
      accept: (i, x, z) => (i.p.d > 5 && i.slope < 0.5 && farFrom(x, z, 1.8) ? 0.04 + 0.96 * smooth(0.52, 0.66, i.patch) : 0) },
    { id: 'horsetail', lods: [{ geo: horse.geo, upTo: [1e9, 1e9] }], count: 90, scale: [0.4, 0.7], radius: horse.radius, height: horse.height, maxDist: [46, 32], thin: 0.7, cast: false, mat: fol, tint: tt, near: 0.7,
      accept: (i, x, z) => (i.p.d > 3 && i.p.d < 22 && i.slope < 0.35 && farFrom(x, z, 3) ? 0.9 * smooth(0.58, 0.68, i.patch) : 0) },
    ...rockSpecies({
      mat: rockM, id: 'chalk', shapes: [{ geo: rocks[0], k: 0.8 }, { geo: rocks[1], k: 1.0, h: 0.5 }, { geo: rocks[2], k: 0.6, h: 2.4, scale: [1.0, 2.8], accept: (i, x, z) => (i.slope < 0.7 && i.h > 2 && farFrom(x, z, 12) ? 0.8 : 0) }, { geo: rocks[3], noCollide: true, scale: [0.12, 0.38], h: 0.3 }],
      counts: [34, 30, 20, 240], scale: [0.5, 2.0],
      accept: (i, x, z) => (i.p.d > 0.5 && i.slope < 0.75 && farFrom(x, z, 5) ? 0.35 + 0.65 * smooth(1, 7, i.h) : 0)
    })
  ];
  const sc = createScatter({ field, info, defs, seed, preset, colliders, name: 'flora-maastricht' });
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}

// ============================================================ Etapa 4
export function createFloraBamboo({ field, seed = 2028, preset, colliders, fx, R = 22 }) {
  const rand = rnd(seed ^ 0xc3);
  const fol = foliageMaterial(fx, { wind: 1.2 });
  const rockM = rockMaterial(fx, { tex: 'mossy_rock', tint: 0xe4ecd0, scale: 0.5 });
  const bam = bambooClump(rand); const pm = palm(rand); const ban = banana(rand);
  const tree1 = broadleaf(rand, { h: 3.8, crown: ['#2e6a30', '#74ac46'], seed: 5 });
  const tree2 = broadleaf(rand, { h: 3.0, crown: ['#3f7a34', '#a0c85a'], seed: 6, spread: 0.85 });
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 });
  const grass = grassTuft(rand); const grassT = grassTuft(rand, { n: 7, h0: 0.8, h1: 1.35, tip: '#d9c97c', base: '#5a8530', w: 0.045 });
  const flowers = flowerTuft(rand);
  const rocks = [smoothRockGeo(31, 'boulder', 3), smoothRockGeo(32, 'slab', 3), smoothRockGeo(33, 'pebble', 2)];
  const info = mkInfo(field, seed);
  const tt = tintFn(0.84, 1.18);
  const gt = (rand2, c) => { const b = 0.78 + rand2() * 0.4; c.setRGB(b * (0.92 + rand2() * 0.16), b, b * (0.82 + rand2() * 0.14)); };
  const dryl = (i) => i.p.pd > 12 && i.slope < 0.45 && i.h < 7;
  const offPath = (i) => 0.25 + 0.75 * smooth(1.2, 3.2, i.p.pdist);
  const defs = [
    { id: 'bamboo', lods: [{ geo: bam.near, upTo: [30, 22] }, { geo: bam.far, upTo: [1e9, 1e9] }], count: 150, scale: [0.85, 1.3], radius: bam.radius, height: bam.height, maxDist: [100, 70], thin: 0.35, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.55, near: 0.5,
      accept: (i, x, z) => (dryl(i) && farFrom(x, z, 6) ? (0.15 + 0.85 * smooth(0.46, 0.62, i.patch)) * smooth(R * 0.55, R + 2, i.r) * (i.p.pdist > 2.2 ? 1 : 0) : 0) },
    { id: 'tree', lods: [{ geo: tree1.near, upTo: [34, 24] }, { geo: tree1.far, upTo: [1e9, 1e9] }], count: 70, scale: [0.85, 1.45], radius: tree1.radius, height: tree1.height, maxDist: [108, 74], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.3, near: 0.4,
      accept: (i, x, z) => (dryl(i) && farFrom(x, z, 8) ? (0.1 + 0.9 * smooth(0.5, 0.64, i.patch2)) * smooth(R * 0.8, R + 8, i.r) * (i.p.pdist > 3 ? 1 : 0) : 0) },
    { id: 'tree2', lods: [{ geo: tree2.near, upTo: [34, 24] }, { geo: tree2.far, upTo: [1e9, 1e9] }], count: 70, scale: [0.85, 1.45], radius: tree2.radius, height: tree2.height, maxDist: [108, 74], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.28, near: 0.4,
      accept: (i, x, z) => (dryl(i) && farFrom(x, z, 8) ? (0.1 + 0.9 * smooth(0.46, 0.6, i.patch)) * smooth(R * 0.8, R + 8, i.r) * (i.p.pdist > 3 ? 1 : 0) : 0) },
    { id: 'palm', lods: [{ geo: pm.near, upTo: [34, 24] }, { geo: pm.far, upTo: [1e9, 1e9] }], count: 36, scale: [0.9, 1.4], radius: pm.radius, height: pm.height, maxDist: [100, 70], thin: 0.3, cast: true, mat: fol, tint: tt, collide: (s) => s * 0.22, near: 0.45,
      accept: (i, x, z) => (dryl(i) && farFrom(x, z, 7) ? 0.25 * smooth(R * 0.7, R + 6, i.r) : 0) },
    { id: 'banana', lods: [{ geo: ban.geo, upTo: [1e9, 1e9] }], count: 36, scale: [0.8, 1.3], radius: ban.radius, height: ban.height, maxDist: [60, 40], thin: 0.5, cast: false, mat: fol, tint: tt, collide: (s) => s * 0.2, near: 0.6,
      accept: (i, x, z) => (dryl(i) && farFrom(x, z, 5) ? 0.12 + 0.6 * smooth(R * 0.45, R * 1.2, i.r) * smooth(0.5, 0.64, i.patch2) : 0) },
    { id: 'fern', lods: [{ geo: fern.geo, upTo: [1e9, 1e9] }], count: 200, scale: [0.3, 0.66], radius: fern.radius, height: fern.height, maxDist: [40, 28], thin: 0.75, cast: false, mat: fol, tint: tt, near: 0.7,
      accept: (i, x, z) => (i.slope < 0.5 && i.p.pd > 11 && farFrom(x, z, 2) ? 0.04 + 0.96 * smooth(0.52, 0.66, i.patch2) * smooth(R * 0.4, R + 4, i.r) : 0) },
    { id: 'grass', lods: [{ geo: grass.geo, upTo: [1e9, 1e9] }], count: 1100, scale: [0.7, 1.4], radius: grass.radius, height: grass.height, maxDist: [34, 22], thin: 0.7, cast: false, mat: fol, tint: gt, near: 0.82,
      accept: (i, x, z) => (i.slope < 0.5 && i.p.pd > 10 && i.h < 8 ? (0.45 + 0.55 * smooth(0.35, 0.6, i.patch)) * offPath(i) * (1 - 0.7 * smooth(R * 0.5, R * 0.3, i.r)) : 0) },
    { id: 'grassTall', lods: [{ geo: grassT.geo, upTo: [1e9, 1e9] }], count: 340, scale: [0.8, 1.4], radius: grassT.radius, height: grassT.height, maxDist: [40, 26], thin: 0.7, cast: false, mat: fol, tint: gt, near: 0.7,
      accept: (i, x, z) => (i.slope < 0.45 && i.p.pd > 10 && farFrom(x, z, 3) ? 0.06 + 0.94 * smooth(0.5, 0.64, i.patch2) * offPath(i) * smooth(R * 0.4, R + 4, i.r) : 0) },
    { id: 'flowers', lods: [{ geo: flowers.geo, upTo: [1e9, 1e9] }], count: 200, scale: [0.8, 1.3], radius: flowers.radius, height: flowers.height, maxDist: [32, 22], thin: 0.7, cast: false, mat: fol, near: 0.8,
      accept: (i, x, z) => (i.slope < 0.4 && i.p.pd > 10 && farFrom(x, z, 2) ? 0.04 + 0.96 * smooth(0.52, 0.66, i.patch) * offPath(i) : 0) },
    ...rockSpecies({
      mat: rockM, id: 'moss', shapes: [{ geo: rocks[0], k: 0.8 }, { geo: rocks[1], k: 1.0, h: 0.5 }, { geo: rocks[2], noCollide: true, scale: [0.12, 0.36], h: 0.3 }],
      counts: [26, 20, 170], scale: [0.5, 1.8],
      accept: (i, x, z) => (i.p.pd > 3 && i.slope < 0.75 && farFrom(x, z, 5) ? 0.35 + 0.65 * smooth(0.6, 4, i.h) : 0)
    })
  ];
  const sc = createScatter({ field, info, defs, seed, preset, colliders, name: 'flora-bamboo' });
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}
