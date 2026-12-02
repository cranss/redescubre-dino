/**
 * Campos de terreno de las etapas 2–4 (misma interfaz que el de la etapa 1, ver triassic/terrain.js):
 *   heightAt(x,z), normalAt(x,z), parts(x,z) → { h, … }, colorAt(x,z,p,slope,out), splatAt(x,z,p,slope,out4)
 * `heightAt` es analítica y es la MISMA que usa la malla (la colisión con el suelo coincide con lo que se ve).
 * Capas de textura: [roca, arena, tierra, pasto].
 *
 *  archipelago  Etapa 2 · Solnhofen (Jurásico tardío): laguna somera, isla central de caliza clara y
 *               islotes con farallones de caliza en terrazas (plattenkalk).
 *  coast        Etapa 3 · costa del Maastrichtiense (Bélgica): playa y dunas a un lado, mar somero al otro,
 *               acantilados de creta claros a los costados y colinas boscosas detrás.
 *  bamboo       Etapa 4 · sudeste asiático (Holoceno): lomas suaves de pasto, claro de cultivo con
 *               sendero, bosque alrededor y una poza al fondo.
 */
import * as THREE from 'three';
import { createNoise2D, fbm2 } from '../../engine/noise.js?v=315faec-music';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const C = (h) => new THREE.Color(h);

function finish(parts, colorAt, splatAt, extra = {}) {
  const heightAt = (x, z) => parts(x, z).h;
  const _n = new THREE.Vector3();
  function normalAt(x, z, out = _n, e = 0.6) {
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  return { heightAt, normalAt, parts, colorAt, splatAt, ...extra };
}
function norm4(out, a, b, c, d) {
  const t = a + b + c + d || 1;
  out[0] = a / t; out[1] = b / t; out[2] = c / t; out[3] = d / t;
  return out;
}

// ============================================================ Etapa 2 · archipiélago
const LIME = ['#efe4c4', '#dccb98', '#f3ead2', '#cdb98a', '#e6d7ac'].map(C);
export function createArchipelagoField(seed = 2026, R = 22) {
  const nF = createNoise2D(seed ^ 0x2a11); const nI = createNoise2D(seed ^ 0x2a22); const nP = createNoise2D(seed ^ 0x2a33); const nG = createNoise2D(seed ^ 0x2a44);
  const SEA = 0;
  function parts(x, z) {
    const r = Math.hypot(x, z);
    const floor = -1.55 + (fbm2(nF, x * 0.045, z * 0.045, 3) - 0.5) * 0.9 - 0.4 * smooth(60, 120, r);
    // isla central: plana donde se juega, orilla irregular y suave hacia la laguna
    const wob = (fbm2(nP, x * 0.07 + 9, z * 0.07, 3) - 0.5) * 6 * smooth(R - 4, R + 10, r);
    const main = 1 - smooth(R + 1.0, R + 10.5, r + wob);
    const plain = 0.3 + (fbm2(nP, x * 0.08 + 4, z * 0.08, 3) - 0.5) * 0.4 + (nG(x * 0.4, z * 0.4) - 0.5) * 0.05;
    let h = lerp(floor, plain, main);
    // islotes lejanos: farallones de caliza en terrazas
    const m = smooth(0.54, 0.7, fbm2(nI, x * 0.021 + 11, z * 0.021 - 3, 3)) * smooth(36, 54, r);
    let isle = -99;
    if (m > 0) {
      const ridge = fbm2(nF, x * 0.06 + 2, z * 0.06, 3);
      const top = 3.0 + 7 * ridge * ridge;
      const t = top / 1.15; const tt = (Math.floor(t) + smooth(0.3, 0.72, t - Math.floor(t))) * 1.15;
      isle = lerp(floor, 0.35 + tt, smooth(0.0, 0.42, m));
    }
    h = Math.max(h, isle);
    return { h, r, floor, isle: m, main };
  }
  const tmp = new THREE.Color();
  function colorAt(x, z, p, slope, out) {
    const h = p.h;
    const band = h * 0.9 + (nF(x * 0.07, z * 0.07) - 0.5) * 1.6;
    const bi = Math.floor(band); const bf = band - bi;
    const L0 = LIME[((bi % 5) + 5) % 5]; const L1 = LIME[(((bi + 1) % 5) + 5) % 5];
    const cliff = out.copy(L0).lerp(L1, smooth(0.75, 1, bf));
    // arena clara / polvo de caliza
    tmp.set('#eee1bd').lerp(C('#d9c795'), smooth(0.35, 0.8, nG(x * 0.1, z * 0.1)) * 0.6);
    out.lerpColors(tmp, cliff, Math.min(1, smooth(1.4, 3.2, h) * 0.9 + smooth(0.3, 0.7, slope) * 0.5));
    // orilla mojada y fondo de laguna (el agua lo tiñe encima)
    if (h < 0.18) {
      const wet = smooth(0.18, -0.02, h);
      out.lerp(C('#b3a27c'), wet * 0.8);
      const sub = smooth(-0.08, -1.4, h);
      out.lerp(C('#bde0cb'), sub * 0.75);
      out.lerp(C('#5f9ea0'), smooth(-1.2, -2.4, h) * 0.8);
    }
    out.multiplyScalar(0.94 + nG(x * 1.7, z * 1.7) * 0.12);
    return out;
  }
  function splatAt(x, z, p, slope, out) {
    const rock = Math.min(1, smooth(1.2, 3.0, p.h) + smooth(0.28, 0.7, slope) * 0.8);
    const under = smooth(0.12, -0.2, p.h);
    const soil = (1 - rock) * (1 - under) * smooth(0.4, 0.75, nG(x * 0.06 + 3, z * 0.06)) * 0.55;
    const sand = Math.max(0, 1 - rock - soil);
    return norm4(out, rock, sand, soil, 0);
  }
  return finish(parts, colorAt, splatAt, { seaLevel: SEA, water: { level: SEA - 0.02, shallow: '#7fe3cf', deep: '#0f86a6' }, dryR: R + 4 });
}

// ============================================================ Etapa 3 · costa
const CHALK = ['#f1ecda', '#dcd3b6', '#ece4cc', '#cfc6a8', '#e6dec4'].map(C);
export function createCoastField(seed = 2027, R = 22, edge = -8) {
  const nD = createNoise2D(seed ^ 0x3b11); const nH = createNoise2D(seed ^ 0x3b22); const nC = createNoise2D(seed ^ 0x3b33); const nG = createNoise2D(seed ^ 0x3b44);
  const edgeAt = (x) => edge + smooth(R + 2, R + 34, Math.abs(x)) * 12 * (0.5 + 0.5 * Math.sin(x * 0.045 + 0.7));
  function parts(x, z) {
    const r = Math.hypot(x, z);
    const e = edgeAt(x); const d = z - e;
    let h;
    if (d < 0) {
      const u = -d;
      h = -3.9 * smooth(0, 5.5, u) - 0.04 * Math.min(u, 40);
    } else {
      const beach = 0.02 + 0.5 * smooth(0, 9, d);
      const dunes = (fbm2(nD, x * 0.06, z * 0.06, 3) - 0.5) * 0.9 * smooth(8, 24, d);
      const rise = smooth(28, 80, d) * (6 + 9 * fbm2(nH, x * 0.03, z * 0.03, 3));
      const cl = smooth(R + 6, R + 36, Math.abs(x)) * smooth(-3, 8, d) * (4.5 + 9 * fbm2(nC, x * 0.045 + 3, z * 0.045, 3));
      h = beach + dunes + rise + cl;
      // estratos suaves en los acantilados
      if (cl > 2) { const t = h / 1.4; h = lerp(h, (Math.floor(t) + smooth(0.35, 0.8, t - Math.floor(t))) * 1.4, 0.55 * smooth(2, 6, cl)); }
    }
    return { h, r, d, cl: h > 2.2 ? h : 0 };
  }
  const tmp = new THREE.Color();
  function colorAt(x, z, p, slope, out) {
    const h = p.h; const d = p.d;
    // arena seca → suelo de bosque húmedo hacia adentro
    out.set('#e9d9ac').lerp(C('#d9c692'), smooth(0.4, 0.8, nG(x * 0.1, z * 0.1)) * 0.6);
    tmp.set('#76804a').lerp(C('#5d6c3a'), smooth(0.35, 0.8, nG(x * 0.08 + 9, z * 0.08)) * 0.7);
    out.lerp(tmp, smooth(14, 34, d) * 0.9);
    // creta clara en acantilados y colinas (estratos)
    const band = h * 0.75 + (nC(x * 0.06, z * 0.06) - 0.5) * 1.6; const bi = Math.floor(band); const bf = band - bi;
    const c0 = CHALK[((bi % 5) + 5) % 5]; const c1 = CHALK[(((bi + 1) % 5) + 5) % 5];
    tmp.copy(c0).lerp(c1, smooth(0.75, 1, bf));
    out.lerp(tmp, Math.min(1, smooth(2.0, 4.2, h) * 0.85 + smooth(0.45, 0.9, slope) * 0.5) * smooth(-3, 8, d));
    // orilla mojada y fondo marino
    if (h < 0.3) {
      out.lerp(C('#b0a07c'), smooth(0.28, -0.02, h) * 0.75);
      out.lerp(C('#c7dcc2'), smooth(-0.1, -1.5, h) * 0.75);
      out.lerp(C('#5b9aa0'), smooth(-1.4, -3.2, h) * 0.8);
    }
    out.multiplyScalar(0.94 + nG(x * 1.7, z * 1.7) * 0.12);
    return out;
  }
  function splatAt(x, z, p, slope, out) {
    const rock = Math.min(1, smooth(2.2, 4.5, p.h) * 0.85 + smooth(0.4, 0.85, slope) * 0.7);
    const inland = smooth(12, 28, p.d) * (1 - rock);
    const sand = Math.max(0, 1 - rock - inland);
    return norm4(out, rock, sand, inland, 0);
  }
  return finish(parts, colorAt, splatAt, { seaLevel: 0, edgeAt, water: { level: 0.0, shallow: '#78e0d0', deep: '#0e7f9c' } });
}

// ============================================================ Etapa 4 · bambú
export function createBambooField(seed = 2028, R = 22) {
  const nB = createNoise2D(seed ^ 0x4c11); const nH = createNoise2D(seed ^ 0x4c22); const nG = createNoise2D(seed ^ 0x4c33);
  const POND = { x: -2.1 * R, z: -2.2 * R, r: 9 };
  const pathX = (z) => 3.2 * Math.sin(z * 0.11 + 0.8) + 1.4 * Math.sin(z * 0.27);
  function parts(x, z) {
    const r = Math.hypot(x, z);
    const flat = 0.35 + 0.65 * smooth(R * 0.22, R * 0.75, r); // el claro del centro es más plano
    let h = 0.25 + (fbm2(nB, x * 0.05, z * 0.05, 3) - 0.5) * 1.4 * flat + (nG(x * 0.3, z * 0.3) - 0.5) * 0.08;
    const pd = Math.hypot(x - POND.x, z - POND.z);
    h += smooth(R + 4, R + 42, r) * (2.5 + 9 * fbm2(nH, x * 0.035 + 6, z * 0.035, 3)) * smooth(POND.r * 1.3, POND.r * 3.6, pd);
    h = Math.max(h, 0.06);
    h += -1.9 * (1 - smooth(POND.r * 0.55, POND.r * 1.5, pd));
    const pdist = Math.abs(x - pathX(z));
    return { h, r, pd, pdist };
  }
  const tmp = new THREE.Color();
  function colorAt(x, z, p, slope, out) {
    const patch = fbm2(nG, x * 0.07, z * 0.07, 3);
    out.set('#6d9a3c').lerp(C('#8fb84c'), smooth(0.4, 0.7, patch) * 0.8).lerp(C('#587f33'), smooth(0.55, 0.3, patch) * 0.5);
    out.lerp(C('#4d7a35'), smooth(R * 0.9, R * 1.6, p.r) * 0.55); // más oscuro bajo el bosque
    // suelo del claro de cultivo y sendero
    const clear = (1 - smooth(R * 0.45, R * 0.62, p.r)) * 0.85 * smooth(0.25, 0.6, nG(x * 0.2 + 5, z * 0.2));
    const path = (1 - smooth(0.9, 2.3, p.pdist)) * smooth(R * 1.5, R * 0.5, p.r);
    out.lerp(C('#8b6a45'), Math.max(clear, path * 0.9));
    out.lerp(C('#908a7a'), smooth(0.25, 0.6, slope) * 0.8);
    // orilla de la poza
    if (p.pd < POND.r * 1.5) { out.lerp(C('#6b5a3c'), (1 - smooth(POND.r * 0.7, POND.r * 1.5, p.pd)) * 0.85); }
    out.multiplyScalar(0.93 + nG(x * 1.9, z * 1.9) * 0.14);
    return out;
  }
  function splatAt(x, z, p, slope, out) {
    const rock = smooth(0.22, 0.55, slope);
    const clear = (1 - smooth(R * 0.45, R * 0.62, p.r)) * 0.85 * smooth(0.25, 0.6, nG(x * 0.2 + 5, z * 0.2));
    const path = (1 - smooth(0.9, 2.3, p.pdist)) * smooth(R * 1.5, R * 0.5, p.r);
    const soil = Math.min(1, Math.max(clear, path * 0.9)) * (1 - rock);
    const shore = (1 - smooth(POND.r * 0.7, POND.r * 1.5, p.pd)) * (1 - rock);
    const grass = Math.max(0, 1 - rock - soil - shore);
    return norm4(out, rock, shore, soil, grass);
  }
  return finish(parts, colorAt, splatAt, { seaLevel: -0.15, pond: POND, pathX, water: { level: -0.15, shallow: '#8fc9a0', deep: '#2a7a73' } });
}
