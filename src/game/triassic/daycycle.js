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
// altura del sol (grados) → paleta
const KEYS = [
  { el: -18, zen: '#02040c', hor: '#0b1534', fog: '#101c40', cloudLit: '#26335a', cloudShade: '#070b1a', sun: '#ffb070', hemiSky: '#5a74b8', hemiGround: "#2a3452", hemiI: 1.1 },
  { el: -9, zen: '#0b1640', hor: '#3a3a72', fog: '#2d3160', cloudLit: '#6a5e92', cloudShade: '#14183a', sun: '#ff7a3a', hemiSky: '#6677b0', hemiGround: '#3a3446', hemiI: 0.95 },
  { el: -2.5, zen: '#26407f', hor: '#f0824a', fog: '#d98a68', cloudLit: '#ffa267', cloudShade: '#6a477a', sun: '#ff6d2e', hemiSky: '#8a8fc0', hemiGround: '#5a4030', hemiI: 0.85 },
  { el: 5, zen: '#3c70b6', hor: '#f6bf86', fog: '#ecc79d', cloudLit: '#ffd7a2', cloudShade: '#9a86a6', sun: '#ffa660', hemiSky: '#c6d6ee', hemiGround: '#85684a', hemiI: 1.0 },
  { el: 18, zen: '#4a86cb', hor: '#efd9b4', fog: '#ebd8b8', cloudLit: '#fff0d2', cloudShade: '#a9a3b4', sun: '#ffd9a8', hemiSky: '#d9ecff', hemiGround: '#8a7551', hemiI: 1.15 },
  { el: 42, zen: '#5ca2dd', hor: '#f0e2c0', fog: '#ecdfc0', cloudLit: '#fffaf0', cloudShade: '#b3b6c6', sun: '#fff0d6', hemiSky: '#dff1ff', hemiGround: '#8a7551', hemiI: 1.2 }
].map((k) => ({ ...k, zen: C(k.zen), hor: C(k.hor), fog: C(k.fog), cloudLit: C(k.cloudLit), cloudShade: C(k.cloudShade), sun: C(k.sun), hemiSky: C(k.hemiSky), hemiGround: C(k.hemiGround) }));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** Dirección (hacia el astro) a partir de altura y azimut respecto a «adelante» (-z). */
function dirFrom(elDeg, azDeg, out) {
  const el = elDeg * RAD; const az = azDeg * RAD;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

export function createDayCycle() {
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
