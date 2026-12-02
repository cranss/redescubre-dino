/**
 * Arena con paisaje completo (terreno por capas + flora instanciada + cielo/nubes + día/noche +
 * agua + colisiones), una por época (stages.json → arena.theme):
 *   ischigualasto  Etapa 1 · Triásico (ver arenaTriassic.js)
 *   archipelago    Etapa 2 · Jurásico tardío, lagunas e islas de Solnhofen
 *   coast          Etapa 3 · Cretácico final, costa de Bélgica (el mar está en z < water.edge)
 *   bamboo         Etapa 4 · Holoceno, bosque de bambú con claro de cultivo
 * Misma interfaz de siempre (`group`, `radius`, `minZ`, `waterEdge`, `update`, `dispose`, `addVolcano`,
 * `cameraRig`, `heightAt`) y además COLISIONES:
 *   arena.resolveCollision(pos, radius)  → empuja `pos` (x,z) fuera de troncos y rocas (desliza); true si empujó.
 *   arena.colliders                      → { resolve, query, count } (círculos en grilla, solo los que se ven en Baja).
 *
 * URL:  ?tod=0..24  hora del día (reloj quieto; &cycle=1 para que avance). Sin ?tod parte a la hora de la etapa
 *       y el día pasa lento. ?seed=N cambia la semilla del paisaje.
 * Rendimiento: terreno de ~8 mil vértices (un draw call), flora en InstancedMesh con LOD y recorte,
 * 4 lecturas de textura en Alta / 1 en Baja, sin sombras reales en Baja.
 */
import * as THREE from 'three';
import { createTerrainField, buildTerrainMesh } from './triassic/terrain.js?v=315faec-music';
import { createVegetation } from './triassic/vegetation.js?v=315faec-music';
import { createDayCycle } from './triassic/daycycle.js?v=315faec-music';
import { createSkyDome } from '../engine/skyDome.js?v=315faec-music';
import { createArchipelagoField, createCoastField, createBambooField } from './scenery/fields.js?v=315faec-music';
import { createFloraArchipelago, createFloraCoast, createFloraBamboo } from './scenery/flora.js?v=315faec-music';
import { createColliders } from './scenery/colliders.js?v=315faec-music';
import { createFX, createWater } from './scenery/materials.js?v=315faec-music';
import { mountainGeo } from './scenery/rocks.js?v=315faec-music';

export const DAY_SECONDS = 480; // duración del ciclo (24 h de juego) de la etapa 1
const RIG = { height: 2.7, back: 7.4, lookAhead: 16 }; // cámara más baja: se ve el cielo

const SPLAT = (lowLayer, grass = null) => ({ layers: ['rock_boulder_dry', 'coast_sand_01', 'brown_mud_dry', grass], scales: [0.2, 0.3, 0.26, 0.33], lowLayer, detail: 0.85 });

const THEMES = {
  ischigualasto: {
    palette: 'ischigualasto', cover: 0.38, start: 9, daySeconds: DAY_SECONDS, terrain: { radius: 112, rings: 70, segs: 112 },
    field: ({ seed }) => createTerrainField(seed), flora: (o) => createVegetation(o), splat: SPLAT(2)
  },
  archipelago: {
    palette: 'solnhofen', cover: 0.47, start: 10.5, daySeconds: 900, terrain: { radius: 120, rings: 70, segs: 112 },
    field: ({ seed, R }) => createArchipelagoField(seed, R), flora: (o) => createFloraArchipelago(o), splat: SPLAT(1), pterosaurs: true
  },
  coast: {
    palette: 'costa', cover: 0.4, start: 9.5, daySeconds: 900, terrain: { radius: 120, rings: 70, segs: 112 },
    field: ({ seed, R, a }) => createCoastField(seed, R, a.water?.edge ?? -8), flora: (o) => createFloraCoast(o), splat: SPLAT(1)
  },
  bamboo: {
    palette: 'holoceno', cover: 0.34, start: 8.5, daySeconds: 900, terrain: { radius: 120, rings: 70, segs: 112 },
    field: ({ seed, R }) => createBambooField(seed, R), flora: (o) => createFloraBamboo(o), splat: SPLAT(3, 'aerial_grass_rock'), rows: true
  }
};
export const SCENERY_THEMES = Object.keys(THEMES);

function pterosaurs(group, R, updaters) {
  // 3 mallas instanciadas (cuerpo + 2 alas) que giran alto sobre la laguna; las alas aletean
  const body = new THREE.BufferGeometry();
  const bp = [0, 0, 0.9, -0.12, 0.04, 0.1, 0.12, 0.04, 0.1, 0, 0, 0.9, 0.12, 0.04, 0.1, 0, 0.14, 0.05, -0.12, 0.04, 0.1, 0, 0.14, 0.05, 0, 0, 0.9, // cabeza + pico
    -0.12, 0.04, 0.1, 0, 0, -0.55, 0.12, 0.04, 0.1, -0.12, 0.04, 0.1, 0, 0.14, 0.05, 0, 0, -0.55, 0.12, 0.04, 0.1, 0, 0, -0.55, 0, 0.14, 0.05, // torso
    0, 0.02, -0.5, 0, 0.02, -1.5, 0.06, 0.02, -0.5];
  body.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  body.computeVertexNormals();
  const wingL = new THREE.BufferGeometry();
  wingL.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 2.3, 0, -0.35, 0, 0, -0.45, 0, 0, 0.35, 1.2, 0.02, 0.1, 2.3, 0, -0.35], 3));
  wingL.computeVertexNormals();
  const wingR = wingL.clone().scale(-1, 1, 1);
  const m = new THREE.MeshBasicMaterial({ color: 0x3a3238, side: THREE.DoubleSide });
  const N = 5;
  const meshes = [body, wingL, wingR].map((g) => { const im = new THREE.InstancedMesh(g, m, N); im.frustumCulled = false; im.userData.castPolicy = 'none'; group.add(im); return im; });
  const base = new THREE.Matrix4(); const w = new THREE.Matrix4(); const o = new THREE.Object3D(); const q = new THREE.Euler();
  updaters.push((t) => {
    for (let i = 0; i < N; i++) {
      const ang = t * (0.1 + i * 0.015) + i * 1.3; const rad = R + 12 + i * 7;
      o.position.set(Math.cos(ang) * rad, 14 + i * 1.8 + Math.sin(t * 0.9 + i) * 0.7, Math.sin(ang) * rad);
      o.rotation.set(0, -ang + Math.PI, Math.sin(t * 0.7 + i) * 0.18); o.scale.setScalar(1.3 + (i % 2) * 0.5);
      o.updateMatrix(); base.copy(o.matrix); meshes[0].setMatrixAt(i, base);
      const flap = Math.sin(t * (5 + i * 0.4) + i) * 0.55;
      w.makeRotationFromEuler(q.set(0, 0, flap)); meshes[1].setMatrixAt(i, base.clone().multiply(w));
      w.makeRotationFromEuler(q.set(0, 0, -flap)); meshes[2].setMatrixAt(i, base.clone().multiply(w));
    }
    for (const im of meshes) im.instanceMatrix.needsUpdate = true;
  });
  return () => { body.dispose(); wingL.dispose(); wingR.dispose(); m.dispose(); meshes.forEach((x) => x.dispose()); };
}

export function buildLandscapeArena(themeName, stage, preset, rand, ctx = {}) {
  const T = THEMES[themeName];
  const a = stage.arena || {};
  const R = a.radius || 20;
  const { scene, camera, lights, sky, getPreset = () => preset, getPlayerPos = () => null } = ctx;
  const params = ctx.params || new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const seed = (Number(params.get('seed')) || 20261205) + (themeName === 'ischigualasto' ? 0 : themeName.length * 977);

  const tBuild = performance.now();
  const group = new THREE.Group();
  group.name = `arena-${stage.id}`;
  const fx = createFX();
  const colliders = createColliders();
  const field = T.field({ seed, R, a });

  const terrain = buildTerrainMesh(field, { ...T.terrain, rand, splat: T.splat, quality: preset.name });
  terrain.mesh.receiveShadow = !!preset.shadows;
  group.add(terrain.mesh);

  const veg = T.flora({ field, seed, preset, colliders, fx, R });
  group.add(veg.group);

  let water = null;
  if (field.water) { water = createWater({ field, radius: 160, ...field.water }); group.add(water.mesh); }

  const updaters = []; const extraDispose = [];
  if (T.pterosaurs && a.pterosaurs !== false) extraDispose.push(pterosaurs(group, R, updaters));

  // surcos de cultivo (arroz de secano): hileras de brotes sobre el suelo del claro
  if (T.rows && a.clearing) {
    const sprout = new THREE.ConeGeometry(0.1, 0.5, 5);
    const mat = new THREE.MeshLambertMaterial({ color: 0x9bc24a });
    const rows = 7; const per = 9;
    const im = new THREE.InstancedMesh(sprout, mat, rows * per); const d = new THREE.Object3D();
    for (let i = 0; i < rows * per; i++) {
      const r = Math.floor(i / per); const c = i % per;
      const x = (c - (per - 1) / 2) * 0.9; const z = (r - (rows - 1) / 2) * 1.6 - 1;
      d.position.set(x, field.heightAt(x, z) + 0.2, z); d.scale.setScalar(0.9 + rand() * 0.4); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
    }
    im.userData.castPolicy = 'none';
    group.add(im); extraDispose.push(() => { sprout.dispose(); mat.dispose(); im.dispose(); });
  }

  const dome = createSkyDome(preset);
  dome.setCover(T.cover);
  const env = createDayCycle(T.palette);
  const todParam = params.get('tod');
  const fixedTod = todParam !== null && todParam !== '' && Number.isFinite(Number(todParam));
  const cycle = fixedTod ? params.get('cycle') === '1' : params.get('cycle') !== '0';
  let tod = fixedTod ? Number(todParam) : (Number(params.get('start')) || T.start);
  const secondsPerHour = (Number(params.get('day')) || T.daySeconds) / 24;

  // tinte de escena (p. ej. el asteroide de la etapa 3): game.js pide colores de cielo con sky.set(); con el domo
  // activo los mezclamos acá (peso = cuánto se alejó del cielo base hacia el color de «escape»)
  const C = (v) => new THREE.Color(v);
  const baseTop = C(a.skyTop || '#6fb4e8'); const escTop = stage.escape?.skyTop ? C(stage.escape.skyTop) : null;
  const tintTop = new THREE.Color(); const tintHor = new THREE.Color(); let tintW = 0;
  const dist = (p, q) => Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b);
  const ASH_LIT = C('#ff9a5a'); const ASH_SHADE = C('#3a1c16'); const ASH_SUN = C('#ff8a4a');
  if (sky) {
    sky.onSet = (top, hor) => {
      if (!escTop) { tintW = 0; return; }
      tintTop.set(top); tintHor.set(hor);
      tintW = Math.min(1, Math.max(0, dist(tintTop, baseTop) / (dist(escTop, baseTop) || 1)));
    };
  }

  let qName = preset.name;
  function applyEnv(t) {
    env.set(tod);
    if (tintW > 0.001) {
      const w = tintW;
      env.zen.lerp(tintTop, w); env.hor.lerp(tintHor, w); env.fog.lerp(tintHor, w * 0.95);
      env.cloudLit.lerp(ASH_LIT, w); env.cloudShade.lerp(ASH_SHADE, w);
      env.hemiSky.lerp(tintHor, w * 0.5);
      env.light.color.lerp(ASH_SUN, w * 0.6); env.light.intensity *= 1 - 0.3 * w; env.sunCol.lerp(ASH_SUN, w);
      env.night *= 1 - w;
    }
    dome.apply(env, t);
    dome.setCover(T.cover + (tintW > 0 ? (0.24 - T.cover) * tintW : 0));
    lights?.setEnvironment({ dir: env.light.dir, color: env.light.color, intensity: env.light.intensity, hemiSky: env.hemiSky, hemiGround: env.hemiGround, hemiI: env.hemiI });
    if (scene?.fog) scene.fog.color.copy(env.fog);
    water?.apply(env, t);
  }
  sky?.useDome(dome.material());
  applyEnv(0);

  let volcano = null;
  function addVolcano({ prominent = false } = {}) {
    if (volcano) { group.remove(volcano); }
    const g = new THREE.Group();
    const geo = mountainGeo({ radius: 15, height: 17, seed: 5, radial: 36, rings: 12, c0: '#3d3430', c1: '#5a4a40', c2: '#7a6a5c', mesa: 0.07 });
    const cone = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    const lava = new THREE.Mesh(new THREE.CircleGeometry(2.6, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a1a, fog: false }));
    lava.position.y = 17 * 0.93 + 0.05; lava.material.color.multiplyScalar(prominent ? 1.1 : 0.7);
    g.add(cone, lava);
    g.position.set(prominent ? 0 : -34, -3, -(R + 40)); g.scale.setScalar(prominent ? 1.1 : 0.95);
    g.userData.castPolicy = 'none'; cone.userData.castPolicy = 'none';
    group.add(g);
    volcano = g; out.volcano = g;
    return g;
  }

  const buildMs = performance.now() - tBuild;
  const out = {
    buildMs,
    group, radius: R, minZ: themeName === 'coast' && a.water ? a.water.edge + 1.2 : -Infinity, waterEdge: themeName === 'coast' && a.water ? a.water.edge : null, volcano: null,
    heightAt: field.heightAt,
    normalAt: field.normalAt,
    cameraRig: RIG,
    env, veg, field, colliders,
    resolveCollision: (pos, radius) => colliders.resolve(pos, radius),
    addVolcano,
    get tod() { return tod; },
    setTod(h, run) { tod = ((h % 24) + 24) % 24; if (run !== undefined) out.running = !!run; applyEnv(out._t || 0); },
    running: cycle,
    update(t, dt) {
      out._t = t;
      const p = getPreset();
      if (p.name !== qName) {
        qName = p.name;
        veg.setQuality(p);
        terrain.setQuality(p);
        sky?.useDome(dome.setQuality(p));
        terrain.mesh.receiveShadow = !!p.shadows;
      }
      if (out.running) tod = (tod + dt / secondsPerHour) % 24;
      applyEnv(t);
      fx.update(t, env, camera);
      for (const u of updaters) u(t, dt);
      if (camera) veg.update(camera, getPlayerPos(), dt);
    },
    dispose() {
      if (sky) sky.onSet = null;
      sky?.useDome(null);
      lights?.resetEnvironment();
      veg.dispose(); terrain.dispose(); dome.dispose(); water?.dispose();
      extraDispose.forEach((f) => f());
    }
  };
  return out;
}
