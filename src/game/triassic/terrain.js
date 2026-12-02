/**
 * Terreno procedural de la Etapa 1 (Ischigualasto, Triásico ~230 Ma):
 * llanura aluvial árida en el centro (donde se juega), un cauce de río SECO que
 * la cruza, y alrededor cerros de «badlands» estratificados (rojizos, ocres,
 * cremas) que suben a medida que uno se aleja.
 *
 * `heightAt(x, z)` es analítica y es la MISMA función que usa la malla, así que
 * la colisión del jugador/bichos con el suelo coincide con lo que se ve.
 * La malla es polar (anillos que se espacian hacia afuera): más detalle donde se
 * juega, pocos triángulos lejos (~20 mil en total), un solo draw call.
 */
import * as THREE from 'three';
import { createNoise2D, fbm2, tileNoise } from '../../engine/noise.js?v=315faec-music';
import { terrainMaterial } from '../scenery/materials.js?v=315faec-music';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Estratos típicos de Ischigualasto: rojo, ocre, crema, rojo oscuro, gris violáceo. */
const STRATA = ['#b0603c', '#c98f52', '#dcc48c', '#9b4a37', '#c9a56a', '#8d6f70', '#d8c59a', '#b9784a'].map((h) => new THREE.Color(h));
const SOIL = new THREE.Color('#b69c64');
const SOIL_DARK = new THREE.Color('#9d8450');
const SAND = new THREE.Color('#d9cc9f');
const COBBLE = new THREE.Color('#9b9484');

export function createTerrainField(seed = 20261205) {
  const nA = createNoise2D(seed ^ 0x1111);
  const nB = createNoise2D(seed ^ 0x2222);
  const nC = createNoise2D(seed ^ 0x3333);
  const nD = createNoise2D(seed ^ 0x4444);

  /** Línea central del cauce seco (serpentea, cruza todo el valle de oeste a este). */
  const riverZ = (x) => -7 + 4.5 * Math.sin(x * 0.085 + 0.6) + 2.2 * Math.sin(x * 0.21 + 2.0);
  const BED = 2.4; // semiancho del lecho

  function parts(x, z) {
    const r = Math.hypot(x, z);
    const dz = z - riverZ(x);
    const adz = Math.abs(dz);
    // lecho: surco con orillas suaves (+ ancho variable)
    const wob = (nA(x * 0.07, 3.1) - 0.5) * 1.8;
    const bedW = BED + wob;
    const channel = 0.95 * (1 - smooth(bedW, bedW + 4.5, adz));
    // llanura: ondulación muy suave + borde que sube (cuenca)
    const plain = (fbm2(nB, x * 0.055, z * 0.055, 3) - 0.5) * 1.1 + (nC(x * 0.28, z * 0.28) - 0.5) * 0.16;
    const rim = 0.0022 * Math.min(14, Math.max(0, r - 8)) ** 2;
    // cerros: crestas (1-|2n-1|) + terrazas (estratos) y mucho menos en el corredor del río
    const q = 1 - Math.abs(2 * fbm2(nD, x * 0.034 + 7, z * 0.034, 4) - 1);
    let hill = q ** 1.7 * 12.5 + fbm2(nA, x * 0.09, z * 0.09, 3) * 3.2;
    const t = hill / 1.8;
    hill = lerp(hill, (Math.floor(t) + smooth(0.35, 0.8, t - Math.floor(t))) * 1.8, 0.75);
    const corridor = lerp(1, smooth(5, 32, adz) * 0.85 + 0.15, 1 - smooth(55, 105, r));
    // dos «pasos» abiertos hacia adelante-izquierda/derecha (donde sale/se pone el sol): cerros más bajos
    const az = Math.abs(Math.atan2(x, -(z - 4)) * 57.2958);
    const gap = 1 - 0.55 * smooth(8, 20, az) * (1 - smooth(46, 62, az)) * smooth(20, 40, r);
    const mask = smooth(19, 46, r) * corridor * gap;
    const h = plain + rim - channel + hill * mask;
    return { h, hill: hill * mask, adz, bedW, r, plain };
  }
  const heightAt = (x, z) => parts(x, z).h;
  const _n = new THREE.Vector3();
  function normalAt(x, z, out = _n, e = 0.6) {
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  /** Distancia al eje del cauce (≈ m). */
  const riverDist = (x, z) => Math.abs(z - riverZ(x));

  const tmpC = new THREE.Color();
  function colorAt(x, z, p, slope, out) {
    // estratos por altura (+ ruido para que las bandas ondulen)
    const bandV = p.h * 0.62 + (nC(x * 0.05, z * 0.05) - 0.5) * 2.6 + (nB(x * 0.4, z * 0.4) - 0.5) * 0.35;
    const bi = Math.floor(bandV); const bf = bandV - bi;
    const c0 = STRATA[((bi % STRATA.length) + STRATA.length) % STRATA.length];
    const c1 = STRATA[(((bi + 1) % STRATA.length) + STRATA.length) % STRATA.length];
    out.copy(c0).lerp(c1, smooth(0.8, 1, bf));
    // llanura (ocre suelo) → cerros (estratos)
    const mott = nA(x * 0.5, z * 0.5);
    tmpC.copy(SOIL).lerp(SOIL_DARK, smooth(0.35, 0.8, nD(x * 0.11, z * 0.11)) * 0.7).lerp(COBBLE, smooth(0.8, 0.95, mott) * 0.25);
    const hillW = smooth(0.6, 3.0, p.hill) * 0.9 + smooth(0.35, 0.8, slope) * 0.35;
    out.lerpColors(tmpC, out, Math.min(1, hillW));
    // lecho seco: arena clara con cantos
    const bedW = 1 - smooth(p.bedW - 0.3, p.bedW + 1.6, p.adz);
    tmpC.copy(SAND).lerp(COBBLE, smooth(0.55, 0.85, nB(x * 0.9, z * 0.9)) * 0.55);
    out.lerp(tmpC, bedW * (1 - smooth(1.5, 3.5, p.hill)));
    // grano fino
    out.multiplyScalar(0.93 + nD(x * 1.7, z * 1.7) * 0.14);
    return out;
  }

  /** Pesos de capas [roca, arena, tierra, pasto]: cerros → roca (estratos), lecho → arena, llanura → tierra. Sin pasto (Triásico). */
  function splatAt(x, z, p, slope, out) {
    const bedW = 1 - smooth(p.bedW - 0.3, p.bedW + 1.6, p.adz);
    const rock = Math.min(1, smooth(0.6, 3.0, p.hill) * 0.9 + smooth(0.3, 0.7, slope) * 0.6);
    const sand = bedW * (1 - smooth(1.5, 3.5, p.hill));
    const soil = Math.max(0, 1 - rock - sand);
    const t = rock + sand + soil || 1;
    out[0] = rock / t; out[1] = sand / t; out[2] = soil / t; out[3] = 0;
    return out;
  }

  return { heightAt, normalAt, riverDist, riverZ, parts, colorAt, splatAt, BED };
}

/** Textura de detalle gris (granito de arena y cantos), mipmaps, tilea cada ~3 m. */
function detailTexture(rand) {
  const N = 128;
  const n = tileNoise(777, 8); // periódico: la textura no deja costura al repetirse
  const n2 = tileNoise(778, 16);
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    // ruido de valor periódico simple (se repite a N) para que no se vea el borde
    const u = i / N; const v = j / N;
    const a = n(u * 8, v * 8) * 0.6 + n2(u * 16, v * 16) * 0.4;
    const g = 0.86 + 0.14 * (a * 2 - 1) + (rand() - 0.5) * 0.12;
    const k = (j * N + i) * 4; const b = Math.round(255 * Math.min(1, Math.max(0.6, g)));
    data[k] = data[k + 1] = data[k + 2] = b; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Malla polar: anillos con radio r_k = R·(k/N)^1.6 (más finos al centro) y S segmentos.
 * Normales analíticas (sin costura en el ángulo 0/2π). Colores por vértice.
 */
export function buildTerrainMesh(field, { radius = 112, rings = 84, segs = 144, rand = Math.random, splat = null, quality = 'high' } = {}) {
  const nv = (rings + 1) * (segs + 1);
  const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const col = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2);
  const spl = splat && field.splatAt ? new Float32Array(nv * 4) : null; const w4 = [0, 0, 0, 0];
  const c = new THREE.Color(); const n = new THREE.Vector3();
  let vi = 0;
  for (let k = 0; k <= rings; k++) {
    const r = radius * (k / rings) ** 1.6;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      const p = field.parts(x, z);
      field.normalAt(x, z, n);
      field.colorAt(x, z, p, 1 - n.y, c);
      pos[vi * 3] = x; pos[vi * 3 + 1] = p.h; pos[vi * 3 + 2] = z;
      nor[vi * 3] = n.x; nor[vi * 3 + 1] = n.y; nor[vi * 3 + 2] = n.z;
      col[vi * 3] = c.r; col[vi * 3 + 1] = c.g; col[vi * 3 + 2] = c.b;
      uv[vi * 2] = x / 3; uv[vi * 2 + 1] = z / 3;
      if (spl) { field.splatAt(x, z, p, 1 - n.y, w4); spl[vi * 4] = w4[0]; spl[vi * 4 + 1] = w4[1]; spl[vi * 4 + 2] = w4[2]; spl[vi * 4 + 3] = w4[3]; }
      vi++;
    }
  }
  const idx = new Uint32Array(rings * segs * 6);
  let ii = 0;
  for (let k = 0; k < rings; k++) {
    for (let s = 0; s < segs; s++) {
      const a = k * (segs + 1) + s; const b = a + segs + 1;
      // CCW visto desde arriba (+y)
      idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = b;
      idx[ii++] = a + 1; idx[ii++] = b + 1; idx[ii++] = b;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  if (spl) {
    // capas reales (CC0): pesos por vértice + 4 (Alta) o 1 (Baja) lecturas de textura
    geo.setAttribute('aSplat', new THREE.BufferAttribute(spl, 4));
    const matH = terrainMaterial({ ...splat, low: false });
    const matL = terrainMaterial({ ...splat, low: true });
    const mesh = new THREE.Mesh(geo, quality === 'low' ? matL : matH);
    mesh.name = 'terrain';
    mesh.userData.castPolicy = 'none';
    mesh.frustumCulled = false;
    return { mesh, setQuality(p) { mesh.material = p.name === 'low' ? matL : matH; }, dispose() { geo.dispose(); matH.dispose(); matL.dispose(); } };
  }
  const tex = detailTexture(rand);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  mesh.userData.castPolicy = 'none'; // el suelo recibe sombras pero no las proyecta
  mesh.frustumCulled = false;
  return { mesh, setQuality() {}, dispose() { geo.dispose(); mat.dispose(); tex.dispose(); } };
}
