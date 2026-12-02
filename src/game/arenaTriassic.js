/**
 * Arena de la Etapa 1: Ischigualasto, Triásico tardío (~230 Ma).
 * Une terreno procedural + vegetación sin pasto + cielo/nubes + ciclo día/noche.
 * Misma interfaz que el resto de las arenas (`group`, `radius`, `minZ`, `update`,
 * `dispose`), más `heightAt(x,z)` para que los bichos pisen el terreno.
 *
 * URL:  ?tod=0..24   hora del día (0 = medianoche, 6 amanecer, 12 mediodía, 18 atardecer).
 *                    Con ?tod el reloj queda quieto (para capturas); agrega &cycle=1 para que avance.
 *       (sin ?tod)   parte a las 9:00 y el día pasa lento: 24 h en ~8 min.
 */
import * as THREE from 'three';
import { createTerrainField, buildTerrainMesh } from './triassic/terrain.js?v=315faec-music';
import { createVegetation } from './triassic/vegetation.js?v=315faec-music';
import { createDayCycle } from './triassic/daycycle.js?v=315faec-music';
import { createSkyDome } from '../engine/skyDome.js?v=315faec-music';

export const DAY_SECONDS = 480; // duración del ciclo por defecto (24 h de juego)

export function buildTriassicArena(stage, preset, rand, ctx = {}) {
  const a = stage.arena || {};
  const R = a.radius || 20;
  const { scene, camera, lights, sky, getPreset = () => preset, getPlayerPos = () => null } = ctx;
  const params = ctx.params || new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const seed = Number(params.get('seed')) || 20261205;

  const tBuild = performance.now();
  const group = new THREE.Group();
  group.name = `arena-${stage.id}`;

  const field = createTerrainField(seed);
  const terrain = buildTerrainMesh(field, { radius: 112, rings: 70, segs: 112, rand });
  terrain.mesh.receiveShadow = !!preset.shadows;
  group.add(terrain.mesh);

  const veg = createVegetation({ field, seed, preset });
  group.add(veg.group);

  const dome = createSkyDome(preset);
  const env = createDayCycle();
  const todParam = params.get('tod');
  const fixedTod = todParam !== null && todParam !== '' && Number.isFinite(Number(todParam));
  const cycle = fixedTod ? params.get('cycle') === '1' : params.get('cycle') !== '0';
  let tod = fixedTod ? Number(todParam) : (Number(params.get('start')) || 9);
  const secondsPerHour = (Number(params.get('day')) || DAY_SECONDS) / 24;

  let qName = preset.name;
  function applyEnv(t) {
    env.set(tod);
    dome.apply(env, t);
    lights?.setEnvironment({ dir: env.light.dir, color: env.light.color, intensity: env.light.intensity, hemiSky: env.hemiSky, hemiGround: env.hemiGround, hemiI: env.hemiI });
    if (scene?.fog) scene.fog.color.copy(env.fog);
  }
  sky?.useDome(dome.material());
  applyEnv(0);

  const buildMs = performance.now() - tBuild;
  const out = {
    buildMs,
    group, radius: R, minZ: -Infinity, waterEdge: null, volcano: null,
    heightAt: field.heightAt,
    normalAt: field.normalAt,
    /** Plataforma de cámara pensada para ver el cielo (la fija de las otras etapas mira muy hacia abajo). */
    cameraRig: { height: 2.7, back: 7.4, lookAhead: 16 },
    env, veg,
    get tod() { return tod; },
    setTod(h, run) { tod = ((h % 24) + 24) % 24; if (run !== undefined) out.running = !!run; applyEnv(out._t || 0); },
    running: cycle,
    update(t, dt) {
      out._t = t;
      const p = getPreset();
      if (p.name !== qName) {
        qName = p.name;
        veg.setQuality(p);
        sky?.useDome(dome.setQuality(p));
        terrain.mesh.receiveShadow = !!p.shadows;
      }
      if (out.running) tod = (tod + dt / secondsPerHour) % 24;
      applyEnv(t);
      if (camera) veg.update(camera, getPlayerPos(), dt);
    },
    dispose() {
      sky?.useDome(null);
      lights?.resetEnvironment();
      veg.dispose(); terrain.dispose(); dome.dispose();
    }
  };
  return out;
}
