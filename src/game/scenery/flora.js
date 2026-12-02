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
import { sprayTree, crownTree, frondCrown, plantCards } from './cards.js?v=315faec-music';

const rnd = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------- geometrías (troncos poligonales + fotos, ver cards.js) ----------
function trunk(b, h, r0, r1, color, seg = 5, lean = 0) {
  b.prim(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).translate(0, h / 2, 0), lean ? new THREE.Matrix4().makeRotationZ(lean) : M.identity(), col(color));
}

// Brachyphyllum: conífera baja y achaparrada
const bushyConifer = (rand) => sprayTree(rand, { h: 2.6, r0: 0.18, r1: 0.1, baseY: 0.5, rBase: 1.5, rTop: 0.5, tiers: 5, perTier: 5, farTiers: 3, farPer: 4, target: '#587f48', droop: 0.5 });
// araucariácea: tronco alto y ramas en pisos caídos
const araucaria = (rand) => sprayTree(rand, { h: 6.4, r0: 0.22, r1: 0.09, baseY: 2.6, rBase: 2.0, rTop: 0.7, tiers: 8, perTier: 7, target: '#3f6e46', droop: 0.42, gain: 1.3 });
const cycadTall = (rand) => frondCrown(rand, { trunkH: 1.5, r0: 0.22, r1: 0.16, bark: '#6e5a3c', n: 14, len: 1.7, wid: 0.4, up: [0.45, 1.15], bend: 0.75, target: '#4e8a3a' });
const cycadBarrel = (rand) => frondCrown(rand, { ball: true, r0: 0.3, bark: '#76623f', n: 15, len: 1.25, wid: 0.34, up: [0.55, 1.3], bend: 0.55, target: '#4a8238' });
const treeFern = (rand) => frondCrown(rand, { trunkH: 1.6, r0: 0.16, r1: 0.1, bark: '#5a4330', n: 11, len: 1.75, wid: 0.42, up: [0.7, 1.4], bend: 0.9, target: '#4c8c3a' });
const palm = (rand) => {
  const lean = (rand() - 0.5) * 0.3;
  return frondCrown(rand, { trunkH: 3.6, r0: 0.17, r1: 0.1, bark: '#8a6e4c', lean, seg: 6, n: 13, farN: 6, len: 2.2, wid: 0.5, up: [0.95, 1.65], bend: 1.0, target: '#4d9040' });
};
/** Árbol de hoja ancha: kind = 'mag' (magnolia: hojas grandes), 'lau' (laurel), 'oak', 'acac' (hojas compuestas). */
const SPR = { mag: ['pachA', 'pachB', 'pachA'], lau: ['acacA', 'broadA', 'acacB'], oak: ['broadA', 'broadB', 'broadA'], acac: ['acacA', 'acacB', 'acacA'], mix: ['broadB', 'acacB', 'pachA'] };
function broadleaf(rand, { kind = 'oak', h = 3.4, target = '#4f8a3a', spread = 1.0, bark = '#7a6248', clusters = 5 } = {}) {
  return crownTree(rand, { h, r0: 0.25, r1: 0.1, bark, sprites: SPR[kind], target, crown: 2.1 * spread, size: [2.1 * spread, 2.7 * spread], branches: 5, clusters, farClusters: 4 });
}
const shrub = (rand, { target = '#5a8a40', s = 1, names = ['shrubA', 'shrubC'] } = {}) => { const r = plantCards(rand, { names, w: 1.25 * s, n: 3, target, jitter: 0.15 }); return r; };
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
const grassTuft = (rand, { names = ['grassC', 'grassD', 'grassE'], w = 1.1, target = '#6f9a38' } = {}) => plantCards(rand, { names, w, n: 3, target, k: 0.85, gain: 1.25, sideNrm: 0.25 });
const flowerTuft = (rand) => plantCards(rand, { names: ['flowerA', 'flowerA'], w: 0.7, n: 2, target: '#7a9a4a', k: 0.2, gain: 1.15, sideNrm: 0.2 });

// ---------- utilidades ----------
/** En Baja: atlas de 1024 px (la mitad de memoria). */
function hookLow(sc, fol) { const sq = sc.setQuality; sc.setQuality = (p) => { fol.userData.setLow(p.name === 'low'); sq(p); }; }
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
  const fol = foliageMaterial(fx, { tint: 0xfff6e6, low: preset.name === 'low' });
  const rockM = rockMaterial(fx, { tint: 0xf4ecd8, scale: 0.5 });
  const brachy = bushyConifer(rand); const arau = araucaria(rand);
  const cyT = cycadTall(rand); const cyB = cycadBarrel(rand); const tf = treeFern(rand);
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 }); const fern2 = fernGeo(rand, { fronds: 6, len: 0.7, tight: 0.15 });
  const bush = shrub(rand, { target: '#6c7f4c', s: 1.0 });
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
  hookLow(sc, fol);
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}

// ============================================================ Etapa 3
export function createFloraCoast({ field, seed = 2027, preset, colliders, fx, R = 22 }) {
  const rand = rnd(seed ^ 0xb2);
  const fol = foliageMaterial(fx, { tint: 0xf2fbff, low: preset.name === 'low' });
  const rockM = rockMaterial(fx, { tint: 0xf2eddc, scale: 0.5 });
  const pm = palm(rand); const arau = araucaria(rand);
  const mag = broadleaf(rand, { kind: 'mag', h: 3.0, target: '#3f7d3c', spread: 1.0 });
  const lau = broadleaf(rand, { kind: 'lau', h: 3.6, target: '#356f3c', spread: 0.95 });
  const tf = treeFern(rand); const cyB = cycadBarrel(rand);
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 }); const fern2 = fernGeo(rand, { fronds: 6, len: 0.7, tight: 0.15 });
  const horse = horsetailGeo(rand);
  const bloom = shrub(rand, { names: ['flowerA', 'shrubC', 'flowerA'], target: '#5a8a46', s: 1.0 });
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
  hookLow(sc, fol);
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}

// ============================================================ Etapa 4
export function createFloraBamboo({ field, seed = 2028, preset, colliders, fx, R = 22 }) {
  const rand = rnd(seed ^ 0xc3);
  const fol = foliageMaterial(fx, { wind: 1.2, tint: 0xfffbea, low: preset.name === 'low' });
  const rockM = rockMaterial(fx, { tex: 'mossy_rock', tint: 0xe4ecd0, scale: 0.5 });
  const bam = bambooClump(rand); const pm = palm(rand); const ban = banana(rand);
  const tree1 = broadleaf(rand, { kind: 'oak', h: 3.8, target: '#4d8a36', bark: '#76604a' });
  const tree2 = broadleaf(rand, { kind: 'mix', h: 3.0, target: '#5e9a3c', spread: 0.9, bark: '#6c5842' });
  const fern = fernGeo(rand, { fronds: 9, len: 1.0 });
  const grass = grassTuft(rand); const grassT = grassTuft(rand, { names: ['grassE', 'grassC'], w: 1.25, target: '#8aa844' });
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
  hookLow(sc, fol);
  const dispose = sc.dispose; sc.dispose = () => { dispose(); fol.dispose(); rockM.dispose(); };
  return sc;
}
