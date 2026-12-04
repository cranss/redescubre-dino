/**
 * Arranque: calidad → renderer → luces/cielo → UI → juego. Parámetros de URL
 * (pruebas y video del jurado):
 *   ?quality=low|high   calidad (si no, 'high' y baja sola si el FPS no da)
 *   ?demo=1             piloto automático (para grabar el corte de 1 minuto)
 *   ?cards=auto         las tarjetas se cierran solas a los 4 s
 *   ?stage=N            tarjeta de intro de la etapa N (1..4)
 *   ?shot=intro|title|play|evolve|escape|coast|sources|ending|cameo|dato   escenas para capturas
 *   ?skip=N             juega directo la etapa N (1..4), sin tarjetas
 *   ?tod=0..24          hora del día en la etapa 1 (reloj quieto; &cycle=1 para que avance). Sin ?tod: ciclo lento desde las 9
 */
import * as THREE from 'three';
import { resolveQuality, presetFor, saveQuality } from './engine/quality.js?v=dep1203n';
import { createRenderer, addLights, createSky } from './engine/renderer.js?v=dep1203n';
import { createFollowCamera, bindOrbit } from './engine/camera.js?v=dep1203n';
import { createInput } from './engine/input.js?v=dep1203n';
import { bindKitControls } from './engine/touch.js?v=dep1203n';
import { createBlobShadows } from './engine/blobShadows.js?v=dep1203n';
import { installAudioUnlock, setMuted, music, prefetchAudio } from './engine/audio.js?v=dep1203n';
import { setBootProgress, hideBoot } from './engine/preload.js?v=dep1203n';
import { createUI } from './game/ui.js?v=dep1203n';
import { createGame } from './game/game.js?v=dep1203n';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const dev = params.get('dev');
if (dev) document.documentElement.classList.add('dev-' + dev);


async function boot() {
  // 1) pre-carga del sitio: la música y los SFX se bajan antes que nada (tope 25 s por si la red es lenta)
  await Promise.race([prefetchAudio((d, t) => setBootProgress(d, t, d < t ? 'Cargando la música…' : '¡Listo!')), new Promise((r) => setTimeout(r, 25000))]);
  const q = resolveQuality();
  let level = q.level;
  let preset = presetFor(level);
  const { renderer, scene, camera } = createRenderer(app, preset);
  const lights = addLights(scene, preset);
  const sky = createSky(scene, { fog: preset.fog, radius: preset.far });
  const skyBaseFar = preset.far;
  const blob = createBlobShadows(scene);
  const cam = createFollowCamera(camera);
  const input = createInput(window);
  installAudioUnlock();

  const data = await (await fetch('data/stages.json', { cache: 'no-cache' })).json();
  try { data.copy = await (await fetch('data/copy.es-CL.json', { cache: 'no-cache' })).json(); } catch { data.copy = {}; }
  try { data.progression = await (await fetch('data/progression.json', { cache: 'no-cache' })).json(); } catch { data.progression = {}; }
  try { data.sprites = await (await fetch('ui/sprites/sprites.json', { cache: 'no-cache' })).json(); } catch { data.sprites = { sprites: [] }; }
  const ui = createUI(app, data);
  ui.setVideoPolicy(() => ({ low: level === 'low' })); // equipo débil → webp en vez de video
  const touch = bindKitControls(ui.root, input);
  bindOrbit(cam, renderer.domElement, {
    isActive: () => document.body.dataset.screen === 'play' && !ui.cardOpen()
  });
  const game = createGame({
    data, scene, camera, cam, lights, sky, blob, ui, input,
    getPreset: () => preset,
    opts: { demo: params.get('demo') === '1', seed: Number(params.get('seed')) || undefined }
  });
  ui.bindPause(() => game.api.setPaused(true), () => game.api.setPaused(false));

  // calidad en caliente (toggle o baja automática): sombras reales ↔ blob
  function applyQuality(next) {
    level = next; preset = presetFor(level);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.maxPixelRatio));
    renderer.shadowMap.enabled = !!preset.shadows;
    lights.sun.castShadow = !!preset.shadows;
    if (preset.shadows) lights.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    scene.traverse((o) => {
      if (o.isMesh && o.material) {
        if (o.name !== 'sky' && !o.userData?.isBlobShadow) o.castShadow = !!preset.shadows && o.userData?.castPolicy !== 'none' && o.geometry?.type !== 'CircleGeometry' && !o.material.transparent && !o.material.isMeshBasicMaterial;
        [].concat(o.material).forEach((m) => { m.needsUpdate = true; });
      }
    });
    scene.fog.near = preset.fog[0]; scene.fog.far = preset.fog[1];
    camera.far = preset.far; camera.updateProjectionMatrix();
    sky.mesh.scale.setScalar(preset.far / skyBaseFar); // el domo debe caber dentro del plano lejano (si no, queda negro)
  }
  let muted = false;
  ui.bindOptions({
    quality: { get: () => level, toggle: () => { applyQuality(level === 'high' ? 'low' : 'high'); saveQuality(level); } },
    sound: { get: () => !muted, toggle: () => { muted = !muted; setMuted(muted); } }
  });

  // bucle: dt con tope; muestreo de FPS los primeros 5 s de juego
  const clock = new THREE.Clock();
  let fpsT = 0; let fpsN = 0; let autoChecked = q.explicit;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    game.update(dt);
    sky.mesh.position.copy(camera.position);
    renderer.render(scene, camera);
    if (!autoChecked && game.api.state.mode === 'play') {
      fpsT += dt; fpsN += 1;
      if (fpsT >= 5) {
        autoChecked = true;
        if (fpsN / fpsT < 40 && level === 'high') { applyQuality('low'); ui.banner('Calidad ajustada: Baja', 1500); }
      }
    }
    requestAnimationFrame(frame);
  }

  window.__dino = { ...game.api, applyQuality, renderer, scene, camera, cam, touch, ui, music };
  const shot = params.get('shot');
  const stage = Number(params.get('stage'));
  if (shot === 'play') { game.api.skipToStage(0); game.api.setDemo(true); }
  else if (shot === 'evolve') { game.api.skipToStage(0); game.api.setDemo(true); setTimeout(() => game.api.forceEvolve(), 1500); }
  else if (shot === 'escape') { game.api.skipToStage(2); game.api.setDemo(true); setTimeout(() => { game.api.forceEscape(); setTimeout(() => ui.close(true), 600); }, 800); }
  else if (shot === 'coast') { game.api.skipToStage(2); game.api.setDemo(false); }
  else if (shot === 'sources') game.api.sources();
  else if (shot === 'cameo') game.api.cameo();
  else if (shot === 'ending' || shot === 'final') game.api.final();
  else if (shot === 'dato') game.api.dato();
  else if (shot === 'howto') game.api.howto();
  else if (shot === 'intro') game.api.start();
  else if (shot === 'title') game.api.title();
  else if (shot === 'flap') { game.api.skipToStage(1); game.api.setDemo(true); setTimeout(() => game.api.flap(), 900); }
  else if (Number(params.get('skip')) >= 1) game.api.skipToStage(Number(params.get('skip')) - 1);
  else if (stage >= 1) { game.api.showIntro(stage - 1); }
  else game.api.start();

  if (params.get('cards') === 'auto') setInterval(() => { if (ui.cardOpen()) ui.close(); }, 4000);
  document.body.classList.add('is-ready');
  hideBoot();
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  hideBoot();
  app.innerHTML = `<div class="fatal">No se pudo iniciar el juego (${String(err?.message || err)}). Prueba con otro navegador.</div>`;
});
