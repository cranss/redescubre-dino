/**
 * Ciclo de día y noche (puro: solo cálculo, sin three.js de escena).
 * `tod` en horas 0..24 (6 = amanecer, 12 = mediodía, 18 = atardecer, 0 = medianoche).
 * Entrega dirección del sol y de la luna, color/intensidad de las luces y
 * colores de cielo, niebla y nubes. Los colores se interpolan por la ALTURA del
 * sol (no por la hora), así el amanecer y el atardecer son simétricos.
 *
 * Cielo diurno de Ischigualasto: azul pálido y horizonte arenoso (polvo del desierto).
 */
import * as THREE from 'three';

const C = (h) => new THREE.Color(h);
// altura del sol (grados) → paleta. Cada etapa tiene la suya (mismas horas de noche/amanecer, otro «grading» de día).
const prep = (list) => list.map((k) => ({ ...k, zen: C(k.zen), hor: C(k.hor), fog: C(k.fog), cloudLit: C(k.cloudLit), cloudShade: C(k.cloudShade), sun: C(k.sun), hemiSky: C(k.hemiSky), hemiGround: C(k.hemiGround) }));
const NIGHT = [
  { el: -18, zen: '#02040c', hor: '#0b1534', fog: '#101c40', cloudLit: '#26335a', cloudShade: '#070b1a', sun: '#ffb070', hemiSky: '#5a74b8', hemiGround: '#2a3452', hemiI: 1.1 },
  { el: -9, zen: '#0b1640', hor: '#3a3a72', fog: '#2d3160', cloudLit: '#6a5e92', cloudShade: '#14183a', sun: '#ff7a3a', hemiSky: '#6677b0', hemiGround: '#3a3446', hemiI: 0.95 }
];
const PALETTES = {
  // Etapa 1 · Ischigualasto: cielo azul pálido y horizonte arenoso (polvo del desierto)
  ischigualasto: prep([...NIGHT,
    { el: -2.5, zen: '#26407f', hor: '#f0824a', fog: '#d98a68', cloudLit: '#ffa267', cloudShade: '#6a477a', sun: '#ff6d2e', hemiSky: '#8a8fc0', hemiGround: '#5a4030', hemiI: 0.85 },
    { el: 5, zen: '#3c70b6', hor: '#f6bf86', fog: '#ecc79d', cloudLit: '#ffd7a2', cloudShade: '#9a86a6', sun: '#ffa660', hemiSky: '#c6d6ee', hemiGround: '#85684a', hemiI: 1.0 },
    { el: 18, zen: '#4a86cb', hor: '#efd9b4', fog: '#ebd8b8', cloudLit: '#fff0d2', cloudShade: '#a9a3b4', sun: '#ffd9a8', hemiSky: '#d9ecff', hemiGround: '#8a7551', hemiI: 1.15 },
    { el: 42, zen: '#5ca2dd', hor: '#f0e2c0', fog: '#ecdfc0', cloudLit: '#fffaf0', cloudShade: '#b3b6c6', sun: '#fff0d6', hemiSky: '#dff1ff', hemiGround: '#8a7551', hemiI: 1.2 }]),
  // Etapa 2 · Solnhofen (Jurásico tardío): trópico seco, laguna y caliza clara → cielo azul intenso, horizonte aguamarina, rebote cálido de la arena clara
  solnhofen: prep([...NIGHT,
    { el: -2.5, zen: '#2c4a8c', hor: '#f27f6a', fog: '#d9907c', cloudLit: '#ff9a78', cloudShade: '#6d4a82', sun: '#ff6a3a', hemiSky: '#9a98c8', hemiGround: '#6a5240', hemiI: 0.9 },
    { el: 5, zen: '#3a86cf', hor: '#f8c9a0', fog: '#efd0b0', cloudLit: '#ffdcb4', cloudShade: '#9c8fb0', sun: '#ffb070', hemiSky: '#cfe0f4', hemiGround: '#a89070', hemiI: 1.05 },
    { el: 18, zen: '#2f8ae0', hor: '#cdeaf0', fog: '#cfe7e6', cloudLit: '#ffffff', cloudShade: '#a4b4cc', sun: '#ffe9c6', hemiSky: '#d2eaff', hemiGround: '#c2ae82', hemiI: 1.2 },
    { el: 42, zen: '#1f7fe0', hor: '#bfe8f2', fog: '#c8e6e8', cloudLit: '#ffffff', cloudShade: '#9fb6d2', sun: '#fff4dc', hemiSky: '#d6edff', hemiGround: '#cdb98c', hemiI: 1.28 }]),
  // Etapa 3 · costa del Maastrichtiense (Bélgica): mar somero cálido, aire húmedo, bruma blanca-azulada
  costa: prep([...NIGHT,
    { el: -2.5, zen: '#2a4686', hor: '#f08a70', fog: '#d6948a', cloudLit: '#ff9f80', cloudShade: '#6b4a80', sun: '#ff6e3c', hemiSky: '#9a9cc8', hemiGround: '#5e4c42', hemiI: 0.9 },
    { el: 5, zen: '#4284c8', hor: '#f4cfae', fog: '#ecd2b8', cloudLit: '#ffe0bd', cloudShade: '#9c92b2', sun: '#ffb272', hemiSky: '#cfe0f2', hemiGround: '#9c8a68', hemiI: 1.05 },
    { el: 18, zen: '#3f94dc', hor: '#d9ecf2', fog: '#d6e6ea', cloudLit: '#ffffff', cloudShade: '#a8b8d0', sun: '#fff0d4', hemiSky: '#d6ecff', hemiGround: '#a89a74', hemiI: 1.18 },
    { el: 42, zen: '#3a9ae4', hor: '#d0e9f4', fog: '#d2e6ee', cloudLit: '#ffffff', cloudShade: '#a4b8d4', sun: '#fff4dc', hemiSky: '#dcf0ff', hemiGround: '#a89c78', hemiI: 1.24 }]),
  // Etapa 4 · bosque secundario de bambú (Holoceno, sudeste asiático): aire verde-cálido, rebote del pasto
  holoceno: prep([...NIGHT,
    { el: -2.5, zen: '#2a4584', hor: '#f08a62', fog: '#d09a7c', cloudLit: '#ff9d74', cloudShade: '#654a7c', sun: '#ff703a', hemiSky: '#9a9cc6', hemiGround: '#4c4a36', hemiI: 0.9 },
    { el: 5, zen: '#3f86c6', hor: '#f6d6a4', fog: '#e8d6ae', cloudLit: '#ffe2b4', cloudShade: '#9a92a8', sun: '#ffb46a', hemiSky: '#cde2ee', hemiGround: '#7f8a52', hemiI: 1.05 },
    { el: 18, zen: '#3d95da', hor: '#e4efd6', fog: '#dce8cc', cloudLit: '#fffbea', cloudShade: '#a8b6c4', sun: '#fff0cc', hemiSky: '#d8eeff', hemiGround: '#7f9a4e', hemiI: 1.18 },
    { el: 42, zen: '#3590e0', hor: '#e2f0dc', fog: '#d8e8d0', cloudLit: '#ffffff', cloudShade: '#a6b8c8', sun: '#fff4d4', hemiSky: '#dcf0ff', hemiGround: '#86a352', hemiI: 1.24 }])
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** Dirección (hacia el astro) a partir de altura y azimut respecto a «adelante» (-z). */
function dirFrom(elDeg, azDeg, out) {
  const el = elDeg * RAD; const az = azDeg * RAD;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

export function createDayCycle(theme = 'ischigualasto') {
  const KEYS = PALETTES[theme] || PALETTES.ischigualasto;
  const env = {
    tod: 12,
    sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(),
    sunEl: 45, moonEl: -30, night: 0, // night: 0 día … 1 noche cerrada
    zen: new THREE.Color(), hor: new THREE.Color(), fog: new THREE.Color(), cloudLit: new THREE.Color(), cloudShade: new THREE.Color(), sunCol: new THREE.Color(),
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), hemiI: 1,
    light: { dir: new THREE.Vector3(), color: new THREE.Color(), intensity: 2 },
    moonVis: 0
  };
  const moonCol = C('#9fb4ff');

  function pick(el, field, out) {
    if (el <= KEYS[0].el) return out.copy(KEYS[0][field]);
    if (el >= KEYS[KEYS.length - 1].el) return out.copy(KEYS[KEYS.length - 1][field]);
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i]; const b = KEYS[i + 1];
      if (el >= a.el && el <= b.el) return out.copy(a[field]).lerp(b[field], smooth(a.el, b.el, el));
    }
    return out;
  }
  function pickN(el, field) {
    if (el <= KEYS[0].el) return KEYS[0][field];
    if (el >= KEYS[KEYS.length - 1].el) return KEYS[KEYS.length - 1][field];
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i]; const b = KEYS[i + 1];
      if (el >= a.el && el <= b.el) return a[field] + (b[field] - a[field]) * smooth(a.el, b.el, el);
    }
    return 1;
  }

  env.set = function set(tod) {
    const t = ((tod % 24) + 24) % 24;
    env.tod = t;
    const a = ((t - 6) / 12) * Math.PI; // 0 = sale, π = se pone
    const sunEl = 66 * Math.sin(a);
    const sunAz = -38 * Math.cos(a); // sale a la izquierda, se pone a la derecha de «adelante»
    env.sunEl = sunEl;
    dirFrom(sunEl, sunAz, env.sunDir);
    // luna: sale cuando se pone el sol, del lado contrario; su arco es más bajo (queda a la vista de la cámara)
    const moonEl = -17 * Math.sin(a) + 3;
    env.moonEl = moonEl;
    dirFrom(moonEl, 34 * Math.cos(a), env.moonDir);

    pick(sunEl, 'zen', env.zen); pick(sunEl, 'hor', env.hor); pick(sunEl, 'fog', env.fog);
    pick(sunEl, 'cloudLit', env.cloudLit); pick(sunEl, 'cloudShade', env.cloudShade); pick(sunEl, 'sun', env.sunCol);
    pick(sunEl, 'hemiSky', env.hemiSky); pick(sunEl, 'hemiGround', env.hemiGround);
    env.hemiI = pickN(sunEl, 'hemiI');
    env.night = 1 - smooth(-14, 2, sunEl);
    env.moonVis = smooth(-2, 8, moonEl) * env.night;

    // luz direccional: sol si está sobre el horizonte, luna de noche (se cruzan en el crepúsculo, ambas bajas)
    const sunI = 2.3 * smooth(-3, 22, sunEl);
    const moonI = 1.7 * smooth(-4, 12, moonEl) * env.night;
    if (sunI >= moonI) {
      env.light.dir.copy(env.sunDir); env.light.color.copy(env.sunCol); env.light.intensity = sunI;
    } else {
      env.light.dir.copy(env.moonDir); env.light.color.copy(moonCol); env.light.intensity = moonI;
    }
    // sombras: nunca desde casi horizontal (el mapa de sombras sigue al jugador y los cerros taparían la luz)
    if (env.light.dir.y < 0.28) { env.light.dir.y = 0.28; env.light.dir.normalize(); }
    return env;
  };
  env.set(9);
  return env;
}
