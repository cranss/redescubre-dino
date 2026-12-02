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

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- constructor de geometría con color por vértice ----------
class GeoBuilder {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ca, cb = ca, cc = ca) {
    this.p.push(...a, ...b, ...c);
    this.c.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }
  /** Primitiva de three transformada por `m` y teñida de un color. */
  prim(geo, m, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const pos = g.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) { this.p.push(pos[i], pos[i + 1], pos[i + 2]); this.c.push(color.r, color.g, color.b); }
    g.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
const col = (h) => new THREE.Color(h);
const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S1 = new THREE.Vector3(1, 1, 1);
const E = new THREE.Euler();
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));

/**
 * Fronda «espina de pescado»: eje con folíolos triangulares a cada lado.
 * Local: crece hacia +X, lateral en Z; `bend` curva el eje (y = bend·len·s²).
 */
function blade(b, m, len, width, n, bend, cBase, cTip) {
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

function horsetailGeo(rand) {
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

function fernGeo(rand, { fronds = 8, len = 1.05, tight = 0.0 } = {}) {
  const b = new GeoBuilder();
  const c0 = col('#3e7a37'); const c1 = col('#86b552');
  for (let i = 0; i < fronds; i++) {
    const az = (i / fronds) * Math.PI * 2 + rand() * 0.4;
    const m = mat(0, 0.03, 0, 0, az, 0.7 - tight + rand() * 0.35);
    blade(b, m, len * (0.8 + rand() * 0.4), 0.2, 5, -0.62, c0, c1);
  }
  return { geo: b.build(), radius: 1.2, height: 0.9 };
}

function cycadGeo(rand) {
  const b = new GeoBuilder();
  b.prim(new THREE.CylinderGeometry(0.17, 0.24, 0.45, 6, 1, false).translate(0, 0.22, 0), M.identity(), col('#7a6644'));
  const c0 = col('#44703a'); const c1 = col('#86ae52');
  for (let i = 0; i < 11; i++) {
    const az = (i / 11) * Math.PI * 2 + rand() * 0.3;
    blade(b, mat(0, 0.42, 0, 0, az, 0.8 + rand() * 0.5), 1.35, 0.2, 6, -0.7, c0, c1);
  }
  return { geo: b.build(), radius: 1.5, height: 1.2 };
}

function rockGeo(rand, color = '#a89576') {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const pos = g.attributes.position;
  const jit = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!jit.has(k)) jit.set(k, 0.75 + rand() * 0.5);
    const s = jit.get(k);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.72, pos.getZ(i) * s);
  }
  const c = col(color); const cols = [];
  for (let i = 0; i < pos.count; i++) cols.push(c.r, c.g, c.b);
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------- sistema ----------
export function createVegetation({ field, seed = 20261205, preset }) {
  const rand = mulberry32(seed ^ 0xbeef);
  const nPatch = createNoise2D(seed ^ 0x9a1);
  const nPatch2 = createNoise2D(seed ^ 0x9a2);
  const group = new THREE.Group();
  group.name = 'vegetation-triassic';
  const foliageMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const disposables = [foliageMat, rockMat];

  const conifer = coniferGeos();
  const dicro = dicroidiumGeos(rand);
  const horse = horsetailGeo(rand);
  const fernA = fernGeo(rand);
  const fernB = fernGeo(rand, { fronds: 6, len: 0.75, tight: 0.15 });
  const cycad = cycadGeo(rand);
  const boulder = rockGeo(rand, '#b49670');
  const cobble = rockGeo(rand, '#9c9484');
  disposables.push(conifer.near, conifer.far, dicro.near, dicro.far, horse.geo, fernA.geo, fernB.geo, cycad.geo, boulder, cobble);

  const SPAWN = { x: 0, z: 4 };
  const info = (x, z) => {
    const h = field.heightAt(x, z);
    const n = field.normalAt(x, z, new THREE.Vector3());
    return { h, slope: 1 - n.y, rd: field.riverDist(x, z), r: Math.hypot(x, z), patch: fbm2(nPatch, x * 0.075, z * 0.075, 3), patch2: fbm2(nPatch2, x * 0.11 + 5, z * 0.11, 3), bed: field.parts(x, z).bedW };
  };
  const farFromSpawn = (x, z, d) => Math.hypot(x - SPAWN.x, z - SPAWN.z) > d;

  // especies: count = candidatas en Alta; Baja usa una fracción (rango fijo por instancia)
  const defs = [
    { id: 'conifer', lods: [{ geo: conifer.near, upTo: [34, 24] }, { geo: conifer.far, upTo: [1e9, 1e9] }], count: 170, scale: [0.8, 1.55], radius: conifer.radius, height: conifer.height, maxDist: [108, 74], thin: 0.3, cast: true, mat: foliageMat,
      near: 0.45, accept: (i, x, z) => i.slope < 0.3 && i.h < 5.5 && i.r > 17 && farFromSpawn(x, z, 8) && i.rd > i.bed + 3 ? (0.15 + 0.85 * smooth(0.5, 0.68, i.patch)) * smooth(17, 26, i.r) * (1 - 0.5 * smooth(40, 90, i.r)) : 0 },
    { id: 'dicroidium', lods: [{ geo: dicro.near, upTo: [30, 22] }, { geo: dicro.far, upTo: [1e9, 1e9] }], count: 200, scale: [0.8, 1.35], radius: dicro.radius, height: dicro.height, maxDist: [84, 58], thin: 0.35, cast: true, mat: foliageMat,
      near: 0.5, accept: (i, x, z) => i.slope < 0.38 && i.h < 4.2 && i.rd > i.bed + 1.5 && farFromSpawn(x, z, 6) ? (0.12 + 0.88 * smooth(0.45, 0.62, i.patch2)) * smooth(12, 22, i.r + 6 * i.patch2) * (1 - 0.6 * smooth(50, 95, i.r)) : 0 },
    { id: 'horsetail', lods: [{ geo: horse.geo, upTo: [1e9, 1e9] }], count: 300, scale: [0.45, 0.85], radius: horse.radius, height: horse.height, maxDist: [50, 34], thin: 0.7, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.4 && i.rd > i.bed + 0.4 && i.rd < 17 && i.h < 3 && farFromSpawn(x, z, 2.5) ? (0.1 + 0.9 * smooth(0.46, 0.62, i.patch)) * (1 - smooth(8, 17, i.rd) * 0.8) : 0 },
    { id: 'fern', lods: [{ geo: fernA.geo, upTo: [1e9, 1e9] }], count: 460, scale: [0.3, 0.62], radius: fernA.radius, height: fernA.height, maxDist: [42, 29], thin: 0.75, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.45 && i.rd > i.bed + 1 && i.h < 3.6 && farFromSpawn(x, z, 2) ? 0.05 + 0.95 * smooth(0.52, 0.66, i.patch2) : 0 },
    { id: 'fern2', lods: [{ geo: fernB.geo, upTo: [1e9, 1e9] }], count: 240, scale: [0.28, 0.55], radius: fernB.radius, height: fernB.height, maxDist: [38, 26], thin: 0.75, cast: false, mat: foliageMat,
      near: 0.7, accept: (i, x, z) => i.slope < 0.5 && i.h < 4 && farFromSpawn(x, z, 1.8) ? 0.04 + 0.96 * smooth(0.54, 0.68, i.patch) * (i.rd > i.bed ? 1 : 0.2) : 0 },
    { id: 'cycad', lods: [{ geo: cycad.geo, upTo: [1e9, 1e9] }], count: 90, scale: [0.5, 0.95], radius: cycad.radius, height: cycad.height, maxDist: [58, 40], thin: 0.6, cast: false, mat: foliageMat,
      near: 0.5, accept: (i, x, z) => i.slope < 0.35 && i.h < 5 && i.rd > i.bed + 3 && farFromSpawn(x, z, 4) ? 0.35 : 0 },
    { id: 'boulder', lods: [{ geo: boulder, upTo: [1e9, 1e9] }], count: 90, scale: [0.5, 2.2], radius: 1.4, height: 1, maxDist: [95, 64], thin: 0.2, cast: false, mat: rockMat, sink: 0.25,
      near: 0.4, accept: (i, x, z) => (i.slope < 0.7 && farFromSpawn(x, z, 5) ? 0.5 + 0.5 * smooth(2, 8, i.h) : 0) },
    { id: 'cobble', lods: [{ geo: cobble, upTo: [1e9, 1e9] }], count: 300, scale: [0.1, 0.34], radius: 0.4, height: 0.3, maxDist: [30, 21], thin: 0.8, cast: false, mat: rockMat, sink: 0.4,
      near: 0.9, accept: (i, x, z) => (i.rd < i.bed + 4 && i.r < 70 && farFromSpawn(x, z, 1.5) ? 0.9 - 0.7 * smooth(i.bed - 0.3, i.bed + 4, i.rd) : 0) }
  ];

  const tint = new THREE.Color();
  const species = defs.map((d) => {
    const n = d.count;
    const s = { ...d, n, M: new Float32Array(n * 16), C: new Float32Array(n * 3), P: new Float32Array(n * 4), rank: new Float32Array(n), kept: 0, meshes: [] };
    let k = 0;
    for (let tries = 0; tries < n * 40 && k < n; tries++) {
      // 'near'% de los intentos caen cerca de donde se juega (r<30), el resto hasta el horizonte
      const nearZone = rand() < d.near;
      const r = nearZone ? Math.sqrt(rand()) * 30 : 30 + Math.sqrt(rand()) * 78;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      const inf = info(x, z);
      if (rand() > d.accept(inf, x, z)) continue;
      const sc = d.scale[0] + (d.scale[1] - d.scale[0]) * rand() ** 1.3;
      const squash = d.id === 'boulder' || d.id === 'cobble' ? 0.7 + rand() * 0.6 : 0.9 + rand() * 0.25;
      // suelo = el más bajo alrededor (la malla lejana es más gruesa que `heightAt`: así nada flota)
      const off = 0.5 + 0.025 * inf.r;
      const gy = Math.min(inf.h, field.heightAt(x + off, z), field.heightAt(x - off, z), field.heightAt(x, z + off), field.heightAt(x, z - off));
      const y = gy - (d.sink || 0) * sc * (d.id === 'boulder' || d.id === 'cobble' ? 1 : 0.15);
      Q.setFromEuler(E.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06, 'YXZ'));
      M.compose(V.set(x, y, z), Q, new THREE.Vector3(sc, sc * squash, sc));
      M.toArray(s.M, k * 16);
      const b = 0.82 + rand() * 0.34;
      tint.setRGB(b * (0.96 + rand() * 0.08), b, b * (0.94 + rand() * 0.1));
      s.C[k * 3] = tint.r; s.C[k * 3 + 1] = tint.g; s.C[k * 3 + 2] = tint.b;
      s.P[k * 4] = x; s.P[k * 4 + 1] = y + d.height * sc * 0.5; s.P[k * 4 + 2] = z; s.P[k * 4 + 3] = Math.max(d.radius, d.height * 0.5) * sc * 1.05;
      s.rank[k] = rand();
      k++;
    }
    s.kept = k;
    for (const lod of d.lods) {
      const mesh = new THREE.InstancedMesh(lod.geo, d.mat, Math.max(1, k));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, k) * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // el recorte lo hago yo, instancia por instancia
      mesh.count = 0;
      mesh.name = `veg-${d.id}`;
      mesh.userData.castPolicy = d.cast && lod === d.lods[0] ? 'cast' : 'none';
      mesh.castShadow = !!preset.shadows && mesh.userData.castPolicy === 'cast';
      group.add(mesh);
      s.meshes.push(mesh);
    }
    return s;
  });

  const q = { density: 1, dist: 1, lodIdx: 0 };
  function setQuality(p) {
    const low = p.name === 'low';
    q.density = low ? 0.36 : 1;
    q.dist = low ? 1 : 0;
    q.lodIdx = low ? 1 : 0;
    for (const s of species) for (const m of s.meshes) m.castShadow = !!p.shadows && m.userData.castPolicy === 'cast';
    last.force = true;
  }

  const frustum = new THREE.Frustum(); const pv = new THREE.Matrix4(); const inv = new THREE.Matrix4();
  const sph = new THREE.Sphere(); const last = { x: 1e9, y: 0, z: 0, fx: 0, fz: 0, force: true, t: 0 }; const fw = new THREE.Vector3();
  const stats = { visible: 0, bySpecies: {} };

  function cull(camera, player) {
    camera.updateMatrixWorld();
    inv.copy(camera.matrixWorld).invert();
    pv.multiplyMatrices(camera.projectionMatrix, inv);
    frustum.setFromProjectionMatrix(pv);
    const cx = camera.position.x; const cy = camera.position.y; const cz = camera.position.z;
    const px = player ? player.x : cx; const pz = player ? player.z : cz;
    const li = q.lodIdx;
    stats.visible = 0;
    const t0 = performance.now();
    for (const s of species) {
      const maxD = s.maxDist[li]; const maxD2 = maxD * maxD;
      const fadeFrom = maxD * 0.4;
      const split = s.lods.length > 1 ? s.lods[0].upTo[li] : Infinity;
      let kNear = 0; let kFar = 0;
      const mNear = s.meshes[0]; const mFar = s.meshes[1];
      for (let i = 0; i < s.kept; i++) {
        const x = s.P[i * 4]; const y = s.P[i * 4 + 1]; const z = s.P[i * 4 + 2]; const rad = s.P[i * 4 + 3];
        const dx = x - cx; const dy = y - cy; const dz = z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxD2) continue;
        const d = Math.sqrt(d2);
        const dens = q.density * (1 - s.thin * smooth(fadeFrom, maxD, d));
        if (s.rank[i] > dens) continue;
        // cerca del jugador siempre se evalúa (para que su sombra entre al mapa de sombras)
        const pdx = x - px; const pdz = z - pz;
        const nearPlayer = pdx * pdx + pdz * pdz < 18 * 18;
        if (!nearPlayer || d > 22) {
          sph.center.set(x, y, z); sph.radius = rad + 2.5; // margen: no hay «pop» entre recortes
          if (!frustum.intersectsSphere(sph)) continue;
        }
        const dst = d < split ? mNear : mFar;
        const k = dst === mNear ? kNear++ : kFar++;
        dst.instanceMatrix.array.set(s.M.subarray(i * 16, i * 16 + 16), k * 16);
        dst.instanceColor.array[k * 3] = s.C[i * 3]; dst.instanceColor.array[k * 3 + 1] = s.C[i * 3 + 1]; dst.instanceColor.array[k * 3 + 2] = s.C[i * 3 + 2];
      }
      mNear.count = kNear; mNear.instanceMatrix.needsUpdate = true; mNear.instanceColor.needsUpdate = true;
      if (mFar) { mFar.count = kFar; mFar.instanceMatrix.needsUpdate = true; mFar.instanceColor.needsUpdate = true; }
      stats.bySpecies[s.id] = kNear + kFar;
      stats.visible += kNear + kFar;
    }
    stats.cullMs = performance.now() - t0;
    stats.cullMsMax = Math.max(stats.cullMsMax || 0, stats.cullMs);
  }

  setQuality(preset);
  return {
    group,
    stats,
    setQuality,
    /** Llamar cada frame: re-elige visibles solo si la cámara se movió/giró o cada 0,5 s. */
    update(camera, player, dt) {
      last.t += dt;
      camera.getWorldDirection(fw);
      const moved = Math.hypot(camera.position.x - last.x, camera.position.z - last.z) + Math.abs(camera.position.y - last.y);
      const turned = Math.abs(fw.x - last.fx) + Math.abs(fw.z - last.fz);
      if (last.force || moved > 0.3 || turned > 0.04 || last.t > 0.5) {
        cull(camera, player);
        last.x = camera.position.x; last.y = camera.position.y; last.z = camera.position.z; last.fx = fw.x; last.fz = fw.z; last.force = false; last.t = 0;
      }
    },
    totalInstances: () => species.reduce((a, s) => a + s.kept, 0),
    counts: () => Object.fromEntries(species.map((s) => [s.id, s.kept])),
    dispose() { for (const s of species) for (const m of s.meshes) m.dispose(); disposables.forEach((d) => d.dispose?.()); }
  };
}
