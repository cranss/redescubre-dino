/**
 * Vegetación de la Etapa 1 (Ischigualasto, Triásico tardío, ~230 Ma).
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │  SIN PASTO, A PROPÓSITO.  Las gramíneas (Poaceae) aparecen recién en │
 * │  el Cretácico tardío (~70 Ma); en el Triásico el suelo estaba        │
 * │  desnudo o cubierto de helechos, colas de caballo y plantitas bajas. │
 * │  Por eso el «pasto» del juego son parches de helechos y cola de      │
 * │  caballo, y no se dibuja ningún césped.                              │
 * └─────────────────────────────────────────────────────────────────────┘
 * Flora representada (inspirada en la flora de la Fm. Ischigualasto y otras
 * floras del Triásico de Gondwana): Dicroidium (semillas-helecho, hojas que se
 * bifurcan), coníferas altas (tipo podocarpáceas/araucariáceas), colas de
 * caballo (Neocalamites), helechos y cicadófitas/bennettitales bajas.
 *
 * Rendimiento (notebook de 4 GB / iPhone 13 Pro):
 *  - todo va en InstancedMesh (un draw call por especie y nivel de detalle);
 *  - las matrices de TODAS las instancias se calculan una vez; cada tanto
 *    (cuando la cámara se mueve ~0,3 m) se vuelven a elegir las visibles:
 *    se descartan las que están lejos, fuera del frustum o «ralas» (cada
 *    instancia tiene un rango fijo → el raleo es estable, sin parpadeo);
 *  - LOD de árboles: modelo detallado cerca, uno mínimo lejos;
 *  - la calidad Alta/Baja escala densidad y alcance (y las sombras, que solo
 *    proyectan los árboles cercanos en Alta).
 */
import * as THREE from 'three';
import { mulberry32, createNoise2D, fbm2 } from '../../engine/noise.js?v=315faec-music';
import { GeoBuilder, col, M, S1, Q, V, E, mat, blade } from '../scenery/geo.js?v=315faec-music';
import { createScatter, smooth } from '../scenery/scatter.js?v=315faec-music';
import { foliageMaterial, rockMaterial } from '../scenery/materials.js?v=315faec-music';
import { smoothRockGeo } from '../scenery/rocks.js?v=315faec-music';

// ---------- modelos ----------
function coniferGeos() {
  const b = new GeoBuilder(); const trunk = col('#5c4630');
  b.prim(new THREE.CylinderGeometry(0.12, 0.26, 5.6, 5, 1, true).translate(0, 2.8, 0), M.identity(), trunk);
  const tiers = ['#4a7c4f', '#4f8453', '#568c58', '#5f9660'];
  tiers.forEach((h, i) => b.prim(new THREE.ConeGeometry(2.15 - i * 0.42, 1.5, 8, 1, true).translate(0, 2.35 + i * 1.05, 0), M.identity(), col(h)));
  b.prim(new THREE.ConeGeometry(0.34, 1.1, 5, 1, true).translate(0, 6.0, 0), M.identity(), col('#5a8a5a'));
  const far = new GeoBuilder();
  far.prim(new THREE.ConeGeometry(1.7, 6.4, 5, 1, true).translate(0, 3.5, 0), M.identity(), col('#41704a'));
  return { near: b.build(), far: far.build(), height: 6.6, radius: 2.3 };
}

function dicroidiumGeos(rand) {
  const b = new GeoBuilder();
  const th = 1.9;
  b.prim(new THREE.CylinderGeometry(0.1, 0.19, th, 5, 1, true).translate(0, th / 2, 0), M.identity(), col('#6b5236'));
  const green0 = col('#4f7f33'); const green1 = col('#9bb44a');
  const nF = 7;
  for (let i = 0; i < nF; i++) {
    const az = (i / nF) * Math.PI * 2 + rand() * 0.3;
    const pitch = 0.55 + rand() * 0.25; // sube y luego cae
    const base = mat(0, th, 0, 0, az, pitch);
    const len1 = 0.8; const bend1 = -0.55;
    blade(b, base, len1, 0.16, 3, bend1, green0, green0.clone().lerp(green1, 0.4));
    // la fronda se BIFURCA (rasgo de Dicroidium): dos ramas a cada lado
    const end = new THREE.Vector3(len1, bend1 * len1, 0);
    const slope = Math.atan(2 * bend1);
    for (const side of [-1, 1]) {
      const m = base.clone().multiply(new THREE.Matrix4().compose(end, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side * 0.5, slope, 'YXZ')), S1));
      blade(b, m, 1.15, 0.2, 5, -0.5, green0.clone().lerp(green1, 0.3), green1);
    }
  }
  const far = new GeoBuilder();
  far.prim(new THREE.CylinderGeometry(0.1, 0.18, th, 4, 1, true).translate(0, th / 2, 0), M.identity(), col('#6b5236'));
  far.prim(new THREE.ConeGeometry(2.1, 1.0, 6, 1, true).translate(0, th + 0.3, 0), M.identity(), col('#6f9540'));
  return { near: b.build(), far: far.build(), height: 3.0, radius: 2.3 };
}

export function horsetailGeo(rand) {
  const b = new GeoBuilder();
  const stemC = col('#789c47'); const whorlC = col('#648c3c');
  const nS = 5;
  for (let i = 0; i < nS; i++) {
    const a = rand() * 6.283; const r = rand() * 0.32; const h = 1.0 + rand() * 1.3;
    const tx = (rand() - 0.5) * 0.14; const tz = (rand() - 0.5) * 0.14;
    const root = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, 0, tz)), S1);
    b.prim(new THREE.CylinderGeometry(0.016, 0.03, h, 4, 1, true).translate(0, h / 2, 0), root, stemC);
    for (const f of [0.34, 0.64]) {
      b.prim(new THREE.ConeGeometry(0.15 * (1 - f * 0.45), 0.14, 6, 1, true).translate(0, h * f - 0.03, 0), root, whorlC);
    }
    b.prim(new THREE.ConeGeometry(0.035, 0.22, 4, 1, true).translate(0, h + 0.08, 0), root, col('#8aa650')); // estróbilo
  }
  return { geo: b.build(), radius: 0.8, height: 2.2 };
}

export function fernGeo(rand, { fronds = 8, len = 1.05, tight = 0.0 } = {}) {
  const b = new GeoBuilder();
  const c0 = col('#3e7a37'); const c1 = col('#86b552');
  for (let i = 0; i < fronds; i++) {
    const az = (i / fronds) * Math.PI * 2 + rand() * 0.4;
    const m = mat(0, 0.03, 0, 0, az, 0.7 - tight + rand() * 0.35);
    blade(b, m, len * (0.8 + rand() * 0.4), 0.2, 5, -0.62, c0, c1);
  }
  return { geo: b.build(), radius: 1.2, height: 0.9 };
}

export function cycadGeo(rand) {
  const b = new GeoBuilder();
  b.prim(new THREE.CylinderGeometry(0.17, 0.24, 0.45, 6, 1, false).translate(0, 0.22, 0), M.identity(), col('#7a6644'));
  const c0 = col('#44703a'); const c1 = col('#86ae52');
  for (let i = 0; i < 11; i++) {
    const az = (i / 11) * Math.PI * 2 + rand() * 0.3;
    blade(b, mat(0, 0.42, 0, 0, az, 0.8 + rand() * 0.5), 1.35, 0.2, 6, -0.7, c0, c1);
  }
  return { geo: b.build(), radius: 1.5, height: 1.2 };
}

/** Conífera esbelta (podocarpácea): copa angosta en 5 pisos, otro verde, otra silueta que la primera. */
function slimConiferGeos() {
  const b = new GeoBuilder(); const trunk = col('#5a4531');
  b.prim(new THREE.CylinderGeometry(0.1, 0.22, 6.4, 5, 1, true).translate(0, 3.2, 0), M.identity(), trunk);
  const tiers = ['#3f6f48', '#46784c', '#4d8150', '#558a55', '#5f935c'];
  tiers.forEach((h, i) => b.prim(new THREE.ConeGeometry(1.45 - i * 0.26, 1.7, 7, 1, true).translate(0, 2.6 + i * 0.95, 0), M.identity(), col(h)));
  b.prim(new THREE.ConeGeometry(0.22, 1.0, 5, 1, true).translate(0, 7.1, 0), M.identity(), col('#6a9a62'));
  const far = new GeoBuilder();
  far.prim(new THREE.ConeGeometry(1.25, 7.2, 5, 1, true).translate(0, 3.9, 0), M.identity(), col('#3f6c48'));
  return { near: b.build(), far: far.build(), height: 7.5, radius: 1.6 };
}

// ---------- sistema ----------
export function createVegetation({ field, seed = 20261205, preset, colliders = null, fx }) {
  const rand = mulberry32(seed ^ 0xbeef);
  const nPatch = createNoise2D(seed ^ 0x9a1);
  const nPatch2 = createNoise2D(seed ^ 0x9a2);
  const foliageMat = foliageMaterial(fx);
  const rockMat = rockMaterial(fx, { tint: 0xe6b894, scale: 0.5 });
  const disposables = [foliageMat, rockMat];

  const conifer = coniferGeos();
  const conifer2 = slimConiferGeos();
  const dicro = dicroidiumGeos(rand);
  const horse = horsetailGeo(rand);
  const fernA = fernGeo(rand);
  const fernB = fernGeo(rand, { fronds: 6, len: 0.75, tight: 0.15 });
  const cycad = cycadGeo(rand);
  // rocas suaves (ruido + normales suaves); cada forma es un InstancedMesh
  const rockA = smoothRockGeo(1, 'boulder', 3); const rockB = smoothRockGeo(2, 'boulder', 3);
  const slab = smoothRockGeo(3, 'slab', 3); const tall = smoothRockGeo(4, 'tall', 3);
  const cobble = smoothRockGeo(5, 'pebble', 2);
  disposables.push(conifer.far, conifer2.far, dicro.far, cobble);

  const SPAWN = { x: 0, z: 4 };
  const info = (x, z) => {
    const h = field.heightAt(x, z);
    const n = field.normalAt(x, z, new THREE.Vector3());
    return { h, slope: 1 - n.y, rd: field.riverDist(x, z), r: Math.hypot(x, z), patch: fbm2(nPatch, x * 0.075, z * 0.075, 3), patch2: fbm2(nPatch2, x * 0.11 + 5, z * 0.11, 3), bed: field.parts(x, z).bedW };
  };
  const farFromSpawn = (x, z, d) => Math.hypot(x - SPAWN.x, z - SPAWN.z) > d;
  const rockOk = (i, x, z) => (i.slope < 0.7 && farFromSpawn(x, z, 5) ? 0.5 + 0.5 * smooth(2, 8, i.h) : 0);
  const treeTint = (rand2, c) => { const b = 0.8 + rand2() * 0.4; c.setRGB(b * (0.9 + rand2() * 0.18), b * (0.95 + rand2() * 0.1), b * (0.86 + rand2() * 0.16)); };
  const rockTint = (rand2, c) => { const b = 0.72 + rand2() * 0.5; c.setRGB(b * (0.95 + rand2() * 0.1), b * (0.92 + rand2() * 0.08), b * (0.86 + rand2() * 0.1)); };
  const rk = { cast: false, mat: rockMat, sink: 0.22, squash: [0.7, 1.25], tint: rockTint, tilt: 0.5, thin: 0.2, near: 0.4 };

  // especies: count = candidatas en Alta; Baja usa una fracción (rango fijo por instancia)
  const defs = [
    { id: 'conifer', lods: [{ geo: conifer.near, upTo: [34, 24] }, { geo: conifer.far, upTo: [1e9, 1e9] }], count: 110, scale: [0.8, 1.55], radius: conifer.radius, height: conifer.height, maxDist: [108, 74], thin: 0.3, cast: true, mat: foliageMat, tint: treeTint, collide: (s) => s * 0.3,
      near: 0.45, accept: (i, x, z) => i.slope < 0.3 && i.h < 5.5 && i.r > 17 && farFromSpawn(x, z, 8) && i.rd > i.bed + 3 ? (0.15 + 0.85 * smooth(0.5, 0.68, i.patch)) * smooth(17, 26, i.r) * (1 - 0.5 * smooth(40, 90, i.r)) : 0 },
    { id: 'conifer2', lods: [{ geo: conifer2.near, upTo: [34, 24] }, { geo: conifer2.far, upTo: [1e9, 1e9] }], count: 80, scale: [0.8, 1.45], radius: conifer2.radius, height: conifer2.height, maxDist: [108, 74], thin: 0.3, cast: true, mat: foliageMat, tint: treeTint, collide: (s) => s * 0.26,
      near: 0.45, accept: (i, x, z) => i.slope < 0.3 && i.h < 5.5 && i.r > 15 && farFromSpawn(x, z, 8) && i.rd > i.bed + 3 ? (0.1 + 0.9 * smooth(0.46, 0.64, i.patch2)) * smooth(15, 24, i.r) * (1 - 0.5 * smooth(40, 90, i.r)) : 0 },
    { id: 'dicroidium', lods: [{ geo: dicro.near, upTo: [30, 22] }, { geo: dicro.far, upTo: [1e9, 1e9] }], count: 200, scale: [0.8, 1.35], radius: dicro.radius, height: dicro.height, maxDist: [84, 58], thin: 0.35, cast: true, mat: foliageMat, tint: treeTint, collide: (s) => s * 0.24,
      near: 0.5, accept: (i, x, z) => i.slope < 0.38 && i.h < 4.2 && i.rd > i.bed + 1.5 && farFromSpawn(x, z, 6) ? (0.12 + 0.88 * smooth(0.45, 0.62, i.patch2)) * smooth(12, 22, i.r + 6 * i.patch2) * (1 - 0.6 * smooth(50, 95, i.r)) : 0 },
    { id: 'horsetail', lods: [{ geo: horse.geo, upTo: [1e9, 1e9] }], count: 300, scale: [0.45, 0.85], radius: horse.radius, height: horse.height, maxDist: [50, 34], thin: 0.7, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.4 && i.rd > i.bed + 0.4 && i.rd < 17 && i.h < 3 && farFromSpawn(x, z, 2.5) ? (0.1 + 0.9 * smooth(0.46, 0.62, i.patch)) * (1 - smooth(8, 17, i.rd) * 0.8) : 0 },
    { id: 'fern', lods: [{ geo: fernA.geo, upTo: [1e9, 1e9] }], count: 460, scale: [0.3, 0.62], radius: fernA.radius, height: fernA.height, maxDist: [42, 29], thin: 0.75, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.45 && i.rd > i.bed + 1 && i.h < 3.6 && farFromSpawn(x, z, 2) ? 0.05 + 0.95 * smooth(0.52, 0.66, i.patch2) : 0 },
    { id: 'fern2', lods: [{ geo: fernB.geo, upTo: [1e9, 1e9] }], count: 240, scale: [0.28, 0.55], radius: fernB.radius, height: fernB.height, maxDist: [38, 26], thin: 0.75, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.5 && i.h < 4 && farFromSpawn(x, z, 1.8) ? 0.04 + 0.96 * smooth(0.54, 0.68, i.patch) * (i.rd > i.bed ? 1 : 0.2) : 0 },
    { id: 'cycad', lods: [{ geo: cycad.geo, upTo: [1e9, 1e9] }], count: 90, scale: [0.5, 0.95], radius: cycad.radius, height: cycad.height, maxDist: [58, 40], thin: 0.6, cast: false, mat: foliageMat, tint: treeTint, collide: (s) => s * 0.28,
      near: 0.5, accept: (i, x, z) => i.slope < 0.35 && i.h < 5 && i.rd > i.bed + 3 && farFromSpawn(x, z, 4) ? 0.35 : 0 },
    { ...rk, id: 'boulder', lods: [{ geo: rockA, upTo: [1e9, 1e9] }], count: 45, scale: [0.5, 2.2], radius: 1.2, height: 1, maxDist: [95, 64], collide: (s) => s * 0.8, accept: rockOk },
    { ...rk, id: 'boulderB', lods: [{ geo: rockB, upTo: [1e9, 1e9] }], count: 35, scale: [0.45, 1.9], radius: 1.2, height: 1, maxDist: [95, 64], collide: (s) => s * 0.8, accept: rockOk },
    { ...rk, id: 'slab', lods: [{ geo: slab, upTo: [1e9, 1e9] }], count: 30, scale: [0.6, 2.0], radius: 1.4, height: 0.6, maxDist: [95, 64], collide: (s) => s * 0.95, accept: rockOk },
    { ...rk, id: 'tall', lods: [{ geo: tall, upTo: [1e9, 1e9] }], count: 22, scale: [0.9, 2.6], radius: 1.0, height: 2.4, maxDist: [105, 70], collide: (s) => s * 0.6, accept: (i, x, z) => (i.slope < 0.6 && i.h > 1.5 && farFromSpawn(x, z, 10) ? 0.7 : 0) },
    { ...rk, id: 'cobble', lods: [{ geo: cobble, upTo: [1e9, 1e9] }], count: 300, scale: [0.1, 0.34], radius: 0.4, height: 0.3, maxDist: [30, 21], thin: 0.8, sink: 0.4, near: 0.9, squash: [0.7, 1.3],
      accept: (i, x, z) => (i.rd < i.bed + 4 && i.r < 70 && farFromSpawn(x, z, 1.5) ? 0.9 - 0.7 * smooth(i.bed - 0.3, i.bed + 4, i.rd) : 0) }
  ];

  const sc = createScatter({ field, info, defs, seed, preset, colliders, name: 'vegetation-triassic' });
  const dispose = sc.dispose;
  sc.dispose = () => { dispose(); disposables.forEach((d) => d.dispose?.()); };
  return sc;
}
