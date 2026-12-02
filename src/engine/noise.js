/**
 * Ruido de valor determinista (sin dependencias, también corre en node):
 * 2D para el terreno y la vegetación; texturas de ruido horneadas una vez en
 * CPU (cielo/nubes). La textura de nebulosa (ruido 3D sobre la esfera, sin
 * costura) está adaptada de `nebulaTexture` del cielo de Webgeons
 * (3DEngine/public/src/core/sky/types/network.js).
 */
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fade = (t) => t * t * (3 - 2 * t);
function lattice(seed) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  return p;
}

/** Ruido de valor 2D en [0,1]. `period` > 0 lo hace tileable (enteros). */
export function createNoise2D(seed = 1) {
  const p = lattice(seed);
  const h = (x, y) => p[(p[x & 255] + y) & 511] / 255;
  return function noise(x, y) {
    const xi = Math.floor(x); const yi = Math.floor(y);
    const xf = fade(x - xi); const yf = fade(y - yi);
    const a = h(xi, yi); const b = h(xi + 1, yi); const c = h(xi, yi + 1); const d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

export function fbm2(noise, x, y, oct = 4, lac = 2.03, gain = 0.5) {
  let s = 0; let a = 0.5; let f = 1; let n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise(x * f, y * f); n += a; a *= gain; f *= lac; }
  return s / n;
}

/** Ruido 2D tileable (período entero `per` en celdas de la retícula, 256 máx.). */
export function tileNoise(seed, per) {
  const p = lattice(seed);
  const h = (x, y) => p[(p[((x % per) + per) % per] + (((y % per) + per) % per)) & 511] / 255;
  return (x, y) => {
    const xi = Math.floor(x); const yi = Math.floor(y);
    const xf = fade(x - xi); const yf = fade(y - yi);
    const a = h(xi, yi); const b = h(xi + 1, yi); const c = h(xi, yi + 1); const d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

/**
 * Textura 2D tileable de fbm: R = nubes (forma), G = detalle, B = otra semilla
 * (turbulencia de borde). Una lectura por canal en el shader reemplaza octavas.
 */
export function cloudNoiseTexture(size = 256, seed = 0xc10d) {
  const data = new Uint8Array(size * size * 4);
  const chans = [[seed, 4, 4], [seed + 17, 8, 3], [seed + 41, 16, 3]]; // [semilla, período base, octavas]
  // una retícula por canal y octava (el período se duplica → sigue tileando)
  const fns = chans.map(([s, per0, oct]) => Array.from({ length: oct }, (_, o) => ({ fn: tileNoise(s + o * 7, per0 * 2 ** o), per: per0 * 2 ** o, amp: 0.5 ** (o + 1) })));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = (j * size + i) * 4;
      for (let c = 0; c < 3; c++) {
        let s = 0; let norm = 0;
        for (const { fn, per, amp } of fns[c]) { s += amp * fn((i / size) * per, (j / size) * per); norm += amp; }
        data[k + c] = Math.round(255 * Math.min(1, Math.max(0, s / norm)));
      }
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Nebulosa equirectangular (ruido 3D sobre la esfera, sin costura). Adaptada de Webgeons. */
export function nebulaTexture(w = 256, h = 128, seed = 0x5eed) {
  const p = lattice(seed ^ 0xabcdef);
  const hash = (x, y, z) => p[(p[(p[x & 255] + y) & 511] + z) & 511] / 255;
  const lerp = (a, b, t) => a + (b - a) * t;
  const noise = (x, y, z) => {
    const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
    const xf = fade(x - xi); const yf = fade(y - yi); const zf = fade(z - zi);
    return lerp(
      lerp(lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), xf), lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), xf), yf),
      lerp(lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), xf), lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), xf), yf),
      zf
    );
  };
  const fbm = (x, y, z, oct) => { let s = 0; let a = 0.5; let f = 1; for (let o = 0; o < oct; o++) { s += a * noise(x * f, y * f, z * f); a *= 0.5; f *= 2.03; } return s; };
  const shape = (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * Math.PI * 2;
      const x = Math.cos(lat) * Math.cos(lon); const y = Math.sin(lat); const z = Math.cos(lat) * Math.sin(lon);
      const k = (j * w + i) * 4;
      data[k] = Math.round(255 * shape(fbm(x * 2.2 + 11, y * 2.2, z * 2.2, 4), 0.45, 0.78) ** 1.6);
      data[k + 1] = Math.round(255 * shape(fbm(x * 4.1, y * 4.1 + 7, z * 4.1, 3), 0.4, 0.8));
      data[k + 2] = Math.round(255 * shape(fbm(x * 1.6 - 5, y * 1.6, z * 1.6 + 3, 4), 0.48, 0.8) ** 1.4);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
