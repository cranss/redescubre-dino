/**
 * Bichos de greybox con primitivas, una malla por bicho (geometría fusionada
 * con colores por vértice → un draw call cada uno). Formas: dino, bug,
 * critter, chicken. Si el modelo de la etapa trae `glb`, se carga ese archivo
 * (Tripo) y la primitiva queda de respaldo mientras llega o si falla.
 * Si el GLB trae un rig (idle/walk/run/eat), se usa AnimationMixer; si no, la
 * animación procedural de siempre.
 */
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/jsm/utils/BufferGeometryUtils.js?v=dep1203n';
import { GLTFLoader } from '../../vendor/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../../vendor/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from '../../vendor/jsm/utils/SkeletonUtils.js?v=dep1203n';

const geoCache = new Map();
const matCache = new Map();

function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

const sphere = (r, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, w = 14, h = 10) =>
  new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
const cone = (r, len, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) =>
  new THREE.ConeGeometry(r, len, seg).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);

/** Partes en coordenadas de 1 unidad de alto aprox.; mira hacia -Z. 'B' = color base, 'A' = acento, 'E' = ojo. */
const SHAPES = {
  dino: (o) => [
    ['B', sphere(0.42, 1, 0.85, 1.25, 0, 0.62, 0)],           // cuerpo
    ['B', sphere(0.24, 1, 0.9, 1.15, 0, 1.0, -0.5)],          // cabeza
    ['A', sphere(0.12, 1.2, 0.5, 1.2, 0, 0.9, -0.68)],        // hocico
    ['B', cone(0.2, 0.95, 0, 0.62, 0.78, Math.PI / 2 + 0.25)], // cola
    ['A', sphere(0.11, 1, 2.2, 1, -0.2, 0.25, 0.05)],         // piernas
    ['A', sphere(0.11, 1, 2.2, 1, 0.2, 0.25, 0.05)],
    ['E', sphere(0.045, 1, 1, 1, -0.13, 1.08, -0.66, 8, 6)],
    ['E', sphere(0.045, 1, 1, 1, 0.13, 1.08, -0.66, 8, 6)],
    ...(o.feathers ? [['A', cone(0.16, 0.42, 0, 1.18, -0.32, -0.7)], ['A', cone(0.13, 0.36, 0, 0.98, 0.1, -1.1)]] : [])
  ],
  bug: () => [
    ['B', sphere(0.4, 1, 0.55, 1.3, 0, 0.25, 0)],
    ['A', sphere(0.22, 1, 0.8, 1, 0, 0.3, -0.5)],
    ['E', sphere(0.06, 1, 1, 1, -0.1, 0.38, -0.66, 8, 6)],
    ['E', sphere(0.06, 1, 1, 1, 0.1, 0.38, -0.66, 8, 6)]
  ],
  critter: () => [
    ['B', sphere(0.4, 1, 0.8, 1.2, 0, 0.36, 0)],
    ['B', sphere(0.22, 1, 1, 1, 0, 0.6, -0.42)],
    ['A', cone(0.08, 0.2, -0.12, 0.84, -0.42)],
    ['A', cone(0.08, 0.2, 0.12, 0.84, -0.42)],
    ['A', cone(0.07, 0.6, 0, 0.35, 0.6, Math.PI / 2)],
    ['E', sphere(0.04, 1, 1, 1, -0.09, 0.66, -0.6, 8, 6)],
    ['E', sphere(0.04, 1, 1, 1, 0.09, 0.66, -0.6, 8, 6)]
  ],
  lizard: () => [
    ['B', sphere(0.2, 1, 0.6, 2.4, 0, 0.14, 0)],
    ['B', sphere(0.14, 1, 0.8, 1.2, 0, 0.16, -0.5)],
    ['A', cone(0.1, 0.8, 0, 0.12, 0.75, Math.PI / 2)],
    ['A', sphere(0.06, 2, 1, 1, -0.2, 0.08, -0.15, 8, 6)],
    ['A', sphere(0.06, 2, 1, 1, 0.2, 0.08, -0.15, 8, 6)],
    ['A', sphere(0.06, 2, 1, 1, -0.2, 0.08, 0.25, 8, 6)],
    ['A', sphere(0.06, 2, 1, 1, 0.2, 0.08, 0.25, 8, 6)],
    ['E', sphere(0.03, 1, 1, 1, -0.07, 0.24, -0.58, 8, 6)],
    ['E', sphere(0.03, 1, 1, 1, 0.07, 0.24, -0.58, 8, 6)]
  ],
  crab: () => [
    ['B', sphere(0.34, 1.4, 0.6, 1, 0, 0.2, 0)],
    ['A', sphere(0.12, 1, 1, 1, -0.5, 0.26, -0.3, 8, 6)],
    ['A', sphere(0.12, 1, 1, 1, 0.5, 0.26, -0.3, 8, 6)],
    ['A', sphere(0.05, 1, 1, 3, -0.28, 0.1, 0.25, 8, 6)],
    ['A', sphere(0.05, 1, 1, 3, 0.28, 0.1, 0.25, 8, 6)],
    ['E', sphere(0.04, 1, 1, 1, -0.1, 0.42, -0.22, 8, 6)],
    ['E', sphere(0.04, 1, 1, 1, 0.1, 0.42, -0.22, 8, 6)]
  ],
  seed: () => [
    ['B', sphere(0.22, 0.9, 0.7, 1.4, 0, 0.16, 0, 8, 6)],
    ['A', sphere(0.12, 1, 0.7, 1.2, 0.05, 0.1, 0.12, 8, 6)]
  ],
  croc: () => [
    ['B', sphere(0.45, 1, 0.6, 1.9, 0, 0.45, 0.1)],
    ['B', sphere(0.28, 0.9, 0.8, 1.6, 0, 0.55, -0.85)],
    ['A', sphere(0.2, 1, 0.55, 1.6, 0, 0.5, -1.15)],
    ['B', cone(0.3, 1.1, 0, 0.42, 1.2, Math.PI / 2)],
    ['A', sphere(0.14, 1, 2.4, 1, -0.38, 0.25, -0.35)],
    ['A', sphere(0.14, 1, 2.4, 1, 0.38, 0.25, -0.35)],
    ['A', sphere(0.14, 1, 2.4, 1, -0.38, 0.25, 0.55)],
    ['A', sphere(0.14, 1, 2.4, 1, 0.38, 0.25, 0.55)],
    ['A', sphere(0.2, 1, 0.3, 2.2, 0, 0.82, 0.1, 10, 6)],      // placas dorsales (reconstrucción)
    ['E', sphere(0.05, 1, 1, 1, -0.2, 0.78, -0.95, 8, 6)],
    ['E', sphere(0.05, 1, 1, 1, 0.2, 0.78, -0.95, 8, 6)]
  ],
  mosasaur: () => [
    ['B', sphere(0.5, 1, 0.8, 2.2, 0, 0.5, 0.2)],
    ['B', sphere(0.34, 1, 0.8, 1.7, 0, 0.62, -0.95)],
    ['A', sphere(0.2, 1, 0.6, 1.8, 0, 0.58, -1.35)],
    ['B', cone(0.34, 1.6, 0, 0.5, 1.6, Math.PI / 2)],
    ['A', cone(0.12, 0.4, 0, 0.62, 2.4, Math.PI / 2, 0, 0.6)],
    ['A', sphere(0.34, 0.2, 0.9, 1.1, -0.55, 0.3, -0.2)],
    ['A', sphere(0.34, 0.2, 0.9, 1.1, 0.55, 0.3, -0.2)],
    ['E', sphere(0.06, 1, 1, 1, -0.28, 0.8, -1.05, 8, 6)],
    ['E', sphere(0.06, 1, 1, 1, 0.28, 0.8, -1.05, 8, 6)]
  ],
  bird: (o) => [
    ['B', sphere(0.34, 1, 0.95, 1.35, 0, 0.62, 0.02)],
    ['B', sphere(0.2, 1, 1, 1, 0, 1.0, -0.38)],
    ['Y', cone(0.06, 0.22, 0, 0.98, -0.62, -Math.PI / 2)],
    ['A', cone(0.16, 0.7, 0, 0.62, 0.62, Math.PI / 2 - 0.2)],      // cola
    ['Y', sphere(0.04, 1, 4, 1, -0.1, 0.2, 0, 8, 6)],
    ['Y', sphere(0.04, 1, 4, 1, 0.1, 0.2, 0, 8, 6)],
    ['E', sphere(0.035, 1, 1, 1, -0.1, 1.04, -0.52, 8, 6)],
    ['E', sphere(0.035, 1, 1, 1, 0.1, 1.04, -0.52, 8, 6)],
    ...(o.wings ? [['A', sphere(0.5, 0.14, 0.3, 1.2, -0.42, 0.7, 0.1)], ['A', sphere(0.5, 0.14, 0.3, 1.2, 0.42, 0.7, 0.1)],
                   ['A', sphere(0.07, 1, 1, 1, -0.85, 0.7, -0.35, 6, 5)], ['A', sphere(0.07, 1, 1, 1, 0.85, 0.7, -0.35, 6, 5)]] :
                  [['A', sphere(0.3, 0.2, 0.6, 1.2, -0.3, 0.64, 0.05)], ['A', sphere(0.3, 0.2, 0.6, 1.2, 0.3, 0.64, 0.05)]])
  ],
  eagle: () => [
    ['B', sphere(0.34, 1, 0.9, 1.4, 0, 0.6, 0)],
    ['A', sphere(0.2, 1, 1, 1, 0, 0.95, -0.4)],
    ['Y', cone(0.07, 0.22, 0, 0.9, -0.64, -Math.PI / 2 - 0.5)],
    ['A', sphere(0.8, 0.1, 0.25, 1, -0.95, 0.65, 0.05)],
    ['A', sphere(0.8, 0.1, 0.25, 1, 0.95, 0.65, 0.05)],
    ['A', cone(0.2, 0.55, 0, 0.55, 0.6, Math.PI / 2)],
    ['Y', sphere(0.04, 1, 4, 1, -0.1, 0.15, 0, 8, 6)],
    ['Y', sphere(0.04, 1, 4, 1, 0.1, 0.15, 0, 8, 6)],
    ['E', sphere(0.035, 1, 1, 1, -0.09, 1.0, -0.54, 8, 6)],
    ['E', sphere(0.035, 1, 1, 1, 0.09, 1.0, -0.54, 8, 6)]
  ],
  pterosaur: () => [   // azdárquido esquemático: cuello y pico largos, alas largas y angostas, sin plumas
    ['B', sphere(0.3, 0.9, 0.8, 1.5, 0, 0.6, 0.1)],
    ['B', sphere(0.12, 1, 1, 2.6, 0, 0.82, -0.6)],
    ['A', sphere(0.15, 1, 1, 1.3, 0, 1.02, -1.05)],
    ['Y', cone(0.05, 1.2, 0, 1.0, -1.65, -Math.PI / 2)],
    ['A', cone(0.05, 0.5, 0, 1.18, -1.0, Math.PI / 2 + 0.5)],
    ['A', sphere(1.15, 0.07, 0.2, 0.55, -1.2, 0.72, 0.05)],
    ['A', sphere(1.15, 0.07, 0.2, 0.55, 1.2, 0.72, 0.05)],
    ['A', cone(0.06, 0.5, 0, 0.55, 0.65, Math.PI / 2)],
    ['E', sphere(0.03, 1, 1, 1, -0.09, 1.07, -1.15, 8, 6)],
    ['E', sphere(0.03, 1, 1, 1, 0.09, 1.07, -1.15, 8, 6)]
  ],
  chicken: (o) => [
    ['B', sphere(0.45, 1, 0.95, 1.15, 0, 0.62, 0.05)],
    ['B', sphere(0.24, 1, 1.05, 1, 0, 1.15, -0.32)],
    ['R', cone(0.07, 0.18, 0, 1.43, -0.32)],
    ['R', cone(0.07, 0.16, 0, 1.4, -0.2)],
    ['R', sphere(0.06, 1, 1.4, 1, 0, 0.98, -0.52, 8, 6)],      // carúncula
    ['Y', cone(0.07, 0.2, 0, 1.12, -0.6, -Math.PI / 2)],     // pico
    ['B', cone(0.22, 0.4, 0, 0.92, 0.5, 0.9)],               // cola
    ['Y', sphere(0.06, 1, 3, 1, -0.16, 0.18, 0.05, 8, 6)],
    ['Y', sphere(0.06, 1, 3, 1, 0.16, 0.18, 0.05, 8, 6)],
    ['E', sphere(0.04, 1, 1, 1, -0.11, 1.2, -0.52, 8, 6)],
    ['E', sphere(0.04, 1, 1, 1, 0.11, 1.2, -0.52, 8, 6)],
    ...(o.junglefowl ? [['G', sphere(0.2, 1.2, 0.8, 1, 0, 1.02, -0.2, 10, 6)], ['T', cone(0.12, 0.8, 0, 0.98, 0.62, 1.1)], ['T', cone(0.09, 0.7, 0.14, 0.92, 0.55, 1.15, 0, -0.3)]] : [])
  ]
};

function shapeGeometry(shape, color, opts = {}) {
  const key = `${shape}|${color}|${opts.feathers ? 1 : 0}|${opts.wings ? 1 : 0}|${opts.junglefowl ? 1 : 0}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const base = new THREE.Color(color);
  const accent = base.clone().offsetHSL(0, -0.05, -0.16).getHex();
  const pal = { B: base.getHex(), A: accent, E: 0x1a1410, R: 0xd8352a, Y: 0xf2b134, G: 0xe3a52b, T: 0x1f5a4a };
  const parts = (SHAPES[shape] || SHAPES.bug)(opts).map(([k, g]) => colored(g, pal[k]));
  const geo = mergeGeometries(parts, false);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geoCache.set(key, geo);
  return geo;
}

function material() {
  if (!matCache.has('std')) matCache.set('std', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 }));
  return matCache.get('std');
}

let gltfLoader = null;
const glbCache = new Map();
async function loadGlb(url) {
  if (!glbCache.has(url)) {
    glbCache.set(url, (async () => {
      if (!gltfLoader) {
        gltfLoader = new GLTFLoader();
        gltfLoader.setMeshoptDecoder(MeshoptDecoder);
      }
      return gltfLoader.loadAsync(url); // escena + clips (idle/walk/run/eat)
    })());
  }
  return glbCache.get(url);
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _ctr = new THREE.Vector3();

/** Largo objetivo por forma cuando el JSON no trae `fit`. */
const DEFAULT_FIT = { dino: 1.7, bird: 1.3, chicken: 1.5, eagle: 2, pterosaur: 2.6, croc: 3, mosasaur: 4.5, bug: 0.9, lizard: 1.1, crab: 1, critter: 1, seed: 0.5 };


/** Caja en mundo. Con el GLB sin cuantizar, setFromObject coincide con la pose de bind. */
function boundsOf(obj, target = _box) {
  obj.updateMatrixWorld(true);
  target.setFromObject(obj);
  return target;
}

/**
 * Normaliza un GLB cargado: pies en y = 0, centrado en XZ, largo máximo = `fit`
 * (alto acotado a 1,25×fit), con yaw para que mire a -Z (Tripo suele mirar a +Z;
 * se ajusta con model.yaw en grados). Devuelve un Group listo para colgar de `body`.
 * `src` ya debe ser un clon (SkeletonUtils.clone si tiene skin).
 */
export function normalizeModel(src, model = {}) {
  const wrap = new THREE.Group();
  const inner = src;
  wrap.add(inner);
  inner.rotation.y = THREE.MathUtils.degToRad(model.yaw ?? 180);
  boundsOf(wrap);
  _box.getSize(_size);
  const fit = model.fit || DEFAULT_FIT[model.shape] || 1.5;
  const len = Math.max(_size.x, _size.z, 1e-6);
  let k = fit / len;
  if (_size.y * k > fit * 1.25) k = (fit * 1.25) / _size.y;
  inner.scale.multiplyScalar(k);
  boundsOf(wrap);
  _box.getCenter(_ctr);
  inner.position.x -= _ctr.x;
  inner.position.z -= _ctr.z;
  inner.position.y -= _box.min.y;
  wrap.userData.fit = fit;
  wrap.userData.fitInfo = { k, size: _size.toArray(), min: _box.min.toArray(), max: _box.max.toArray(), ctr: _ctr.toArray() };
  return wrap;
}

function clipKey(name) { return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

function setupMixer(c, root, animations) {
  if (!animations?.length) return;
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of animations) {
    const act = mixer.clipAction(clip);
    const key = clipKey(clip.name);
    if (key === 'eat' || key === 'flap') {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      act.enabled = true;
      act.setEffectiveWeight(0);
    } else {
      act.setLoop(THREE.LoopRepeat);
      act.play();
      act.setEffectiveWeight(key === 'idle' ? 1 : 0);
    }
    actions[key] = act;
  }
  mixer.addEventListener('finished', (e) => {
    if (e.action === actions.eat) {
      e.action.fadeOut(0.12);
      c.eatT = 0;
    }
    if (e.action === actions.flap) {
      e.action.fadeOut(0.12);
      c.flapAnimT = 0;
    }
  });
  c.mixer = mixer;
  c.actions = actions;
  c.eatT = 0;
}

/** Dispara un clip de un solo tiro (p. ej. `eat` al comer una presa). Si el GLB
 *  todavía no carga, queda en cola. */
export function playCreatureAction(c, name) {
  const key = clipKey(name);
  const act = c.actions?.[key];
  if (!act) { c.pendingAction = key; return false; }
  act.reset();
  act.setEffectiveWeight(1);
  act.fadeIn(0.08);
  act.play();
  if (key === 'flap') c.flapAnimT = act.getClip().duration;
  else c.eatT = act.getClip().duration;
  return true;
}

function updateMixer(c, dt, speed01) {
  const A = c.actions;
  if (!c.mixer || !A) return;
  if (c.pendingAction) { const n = c.pendingAction; c.pendingAction = null; playCreatureAction(c, n); }

  const m = c.model || {};
  const prey = isPreyModel(m);
  const runSpeed = c.runSpeed || 6;
  const walkSpeed = c.walkSpeed || 3.4;
  const walkFull = Math.max(0.18, walkSpeed / runSpeed);
  const s = Math.min(1.25, Math.max(0, speed01));

  let idle = 0, walk = 0, run = 0;
  if (prey) {
    // Velocidad propia de la presa (no la del jugador). Caminar al pasear,
    // correr al huir; quieta → idle. runAt por defecto queda entre 0.6× y 0.85× speed.
    const g = c._groundSpeed || 0;
    const runAt = m.runAt > 0 ? m.runAt : (m.speed || 2) * 0.75;
    if (g <= 0.08) idle = 1;
    else if (A.run && g >= runAt) run = 1;
    else if (A.walk) walk = 1;
    else if (A.run) run = 1;
    else idle = 1;
  } else if (s <= 0.03) idle = 1;
  else if (s < walkFull) {
    const k = (s - 0.03) / (walkFull - 0.03);
    idle = 1 - k; walk = k;
  } else if (s < 1) {
    const k = (s - walkFull) / (1 - walkFull);
    walk = 1 - k; run = k;
  } else run = 1;

  if ((c.eatT || 0) > 0 && A.eat) {
    c.eatT = Math.max(0, c.eatT - dt);
    const loc = Math.max(0, 1 - A.eat.getEffectiveWeight());
    idle *= loc; walk *= loc; run *= loc;
    if (c.eatT <= 0) A.eat.fadeOut(0.12);
  }
  if ((c.flapAnimT || 0) > 0 && A.flap) {
    c.flapAnimT = Math.max(0, c.flapAnimT - dt);
    const loc = Math.max(0, 1 - A.flap.getEffectiveWeight());
    idle *= loc; walk *= loc; run *= loc;
    if (c.flapAnimT <= 0) A.flap.fadeOut(0.12);
  }

  const blend = (name, w) => {
    const a = A[name]; if (!a) return;
    const cur = a.getEffectiveWeight();
    const next = cur + (w - cur) * Math.min(1, dt * 8);
    a.setEffectiveWeight(next);
    if (name !== 'eat' && next > 0.001 && !a.isRunning()) a.play();
  };
  blend('idle', idle);
  blend('walk', walk);
  blend('run', run);

  // timeScale = velocidad real / lo que cubre el clip a timeScale 1, para que
  // el paso coincida con el desplazamiento. Tope por defecto 4.5 en jugador/amenazas
  // (evita un ciclo borroso); un modelo puede subirlo con `tsCap` (las aves).
  // Las presas usan su desplazamiento real / gait, sin ese tope, salvo que el modelo traiga tsCap.
  const ground = prey ? (c._groundSpeed || 0) : s * runSpeed;
  const gait = (kind, fallbackFrac) => {
    const over = kind === 'run' ? m.runGait : m.walkGait;
    if (over > 0) return over;
    const act = A[kind];
    const dur = act?.getClip()?.duration || (kind === 'run' ? 0.6 : 1);
    const fit = m.fit || c.fitInfo?.fit || 1.5;
    const sc = c.root?.scale?.x || 1;
    const frac = m.strideFrac ?? fallbackFrac;
    return Math.max(0.2, (frac * fit * sc) / Math.max(0.2, dur));
  };
  if (!c._gait) c._gait = { walk: gait('walk', 0.4), run: gait('run', 0.55) };
  const ts = (kind) => {
    const base = c._gait[kind] || (kind === 'run' ? runSpeed : walkSpeed);
    if (prey) {
      if (ground <= 0.08) return 1;
      const raw = ground / base;
      return m.tsCap > 0 ? Math.min(m.tsCap, raw) : raw;
    }
    const cap = m.tsCap > 0 ? m.tsCap : 4.5;
    return Math.max(0.7, Math.min(cap, (ground > 0.08 ? ground : base) / base));
  };
  if (A.walk) A.walk.timeScale = ts('walk');
  if (A.run) A.run.timeScale = ts('run');
  if (A.idle) A.idle.timeScale = 1;
  c.mixer.update(dt);
}

/**
 * @param {{id?:string,shape?:string,color?:string,feathers?:boolean,wings?:boolean,junglefowl?:boolean,glb?:string,fit?:number,yaw?:number}} model
 * @param {number} scale
 * @param {{shadows?:boolean,walkSpeed?:number,runSpeed?:number}} o
 */
export function createCreature(model = {}, scale = 1, { shadows = false, walkSpeed, runSpeed } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = new THREE.Mesh(shapeGeometry(model.shape || 'bug', model.color || '#cccccc', model), material());
  mesh.castShadow = shadows;
  body.add(mesh);
  root.scale.setScalar(scale);
  const c = {
    root, body, glb: false, model,
    walkSpeed: walkSpeed ?? model.walkSpeed ?? 3.4,
    runSpeed: runSpeed ?? model.runSpeed ?? 6
  };
  if (model.glb) {
    loadGlb(model.glb).then((gltf) => {
      c.animCount = gltf.animations?.length || 0;
      const src = cloneSkinned(gltf.scene);
      const g = normalizeModel(src, model);
      c.fitInfo = g.userData.fitInfo;
      g.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = shadows;
          // skinned: la esfera de la pose base se queda corta al correr/saltar y la malla «parpadea»
          o.frustumCulled = !o.isSkinnedMesh;
          if (o.material?.map) o.material.map.anisotropy = 4;
        }
      });
      body.remove(mesh);
      body.add(g);
      c.glb = true;
      setupMixer(c, src, gltf.animations);
    }).catch((err) => { c.loadError = String(err && err.message || err); console.warn('[dino] GLB', model.glb, err); });
  }
  return c;
}

export function disposeCreature(c) {
  if (!c) return;
  c.mixer?.stopAllAction();
  c.mixer = null;
  c.actions = null;
}

/**
 * Animación procedural barata (sin rig): rebote al caminar, bamboleo lateral y
 * inclinación hacia adelante según la velocidad; `turn` (−1..1) inclina en curva.
 * Si hay mixer (rig idle/walk/run), se usa ese y no se mueve el `body`.
 */
function isPreyModel(model) {
  return typeof model?.id === 'string' && model.id.endsWith('_prey');
}

/** Velocidad real de una presa en XZ (u/s). Ignora teletransporte de respawn. */
function samplePreyGroundSpeed(c, t, dt) {
  const p = c.root.position;
  const prev = c._lastGround;
  const realDt = dt != null ? Math.max(0, dt) : (c._at != null ? Math.max(0, t - c._at) : 0);
  if (prev && realDt > 0) {
    const dist = Math.hypot(p.x - prev.x, p.z - prev.z);
    c._groundSpeed = dist / realDt > 20 ? 0 : dist / realDt;
  } else c._groundSpeed = 0;
  c._lastGround = { x: p.x, z: p.z };
}

export function animateCreature(c, t, speed01, phase = 0, turn = 0, dt) {
  if (c.mixer) {
    if (isPreyModel(c.model)) samplePreyGroundSpeed(c, t, dt);
    const step = dt != null ? Math.min(0.08, Math.max(0, dt)) : (c._at != null ? Math.min(0.08, Math.max(0, t - c._at)) : 1 / 60);
    c._at = t;
    updateMixer(c, step, speed01);
    return;
  }
  const s = Math.min(1, speed01);
  const f = 9 + 5 * s;
  const w = Math.sin(t * f + phase);
  c.body.position.y = Math.abs(w) * 0.09 * s;
  c.body.rotation.z = w * 0.09 * s - turn * 0.18 * s;
  c.body.rotation.x = -0.05 - 0.14 * s;
  c.body.rotation.y = Math.sin(t * f * 0.5 + phase) * 0.06 * s;
  if (s < 0.05) { c.body.position.y = Math.sin(t * 2 + phase) * 0.012; c.body.rotation.x = Math.sin(t * 1.6 + phase) * 0.02; }
}
