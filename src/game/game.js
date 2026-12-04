/**
 * Bucle del juego. Todo sale de data/stages.json (4 etapas + final):
 *   etapa forage  → come presas, esquiva amenazas; con `evolveAt` bocados (comidas, no puntos) evolucionas.
 *   stage.escape  → tras la meta, fase de escape (asteroide K-Pg): cielo naranja, ceniza, impactos.
 *   threats[].behavior: 'chase' | 'lurker' (golpea desde el agua) | 'swoop' (pica desde el aire).
 *   ending        → fanfarria → silencio → gallina → dato real → créditos.
 * Agregar una etapa = agregar un objeto al JSON. Ajustes de ciencia/redacción: data.settings.
 * Ganchos: window.__dino (pruebas / video).
 */
import * as THREE from 'three';
import { buildArena } from './arena.js?v=dep1203n';
import { createCreature, animateCreature, playCreatureAction, disposeCreature } from './creatures.js?v=dep1203n';
import { sfx, music, isMuted, onMuteChange, unlockAudio } from '../engine/audio.js?v=dep1203n';
import { facingYaw, turnToward, alignSpeed } from '../engine/facing.js?v=dep1203n';
import { gamePreload } from '../engine/preload.js?v=dep1203n';
import { createBoundary } from './boundary.js?v=dep1203n';
import { createSpeedLines } from '../engine/speedLines.js?v=dep1203n';
import { createProgression } from './progression.js?v=dep1203n';
import { createPowerups } from './powerups.js?v=dep1203n';
import { playOpening } from './opening.js?v=dep1203n';

export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ramp = (v, p) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * p : v);
const UP = new THREE.Vector3(0, 1, 0);
const BACK = new THREE.Vector3();
const BODY_R = 0.42; // radio de colisión por unidad de escala
const EVOLVE_S = 1.6;
const CARD_LOCK = 0; // GWE-51: sin cuenta regresiva; se puede continuar al tiro

/** GWE-50 (Cranss t964u): cámara ~35 % más cerca del jugador en todas las etapas (distancia ×0,65). */
const CAM_CLOSE = 0.65;

export function createGame({ data, scene, camera, cam, lights, sky, blob, ui, input, getPreset, opts = {} }) {
  const rand = mulberry32(opts.seed ?? 20261205);
  const stages = (data.stages || []).slice(0, 4);
  const cfg = data.settings || {};
  const relation = cfg.wording?.relation || 'Convivió con';
  const asteroid = (cfg.kpgCause || 'asteroid') !== 'volcano';
  const S = {
    mode: 'title', phase: 'forage', stageIndex: 0, stage: null, arena: null,
    player: null, prey: [], threats: [], meteors: [], marks: [], fx: [], ash: null,
    stagePoints: 0, score: 0, lives: 3, maxLives: 3, invuln: 0,
    stats: { speed: 3.4, runSpeed: 6 }, impulseCD: 0, bursting: false, burst: 0, fxSpeed: 0, cdPulse: 0, brokeWarned: false,
    bad: false, alt: null, altSwapped: false, esc: null, escapeTotal: 10, bolide: null, volleys: [], skyPhase: -1, rumbleClock: 0,
    time: 0, t: 0, escapeLeft: 0, meteorClock: 0, evolveT: 0, shake: 0, stepClock: 0, eats: 0, wait: 0, waitFn: null,
    airborne: false, flapVy: 0, flapBoost: 0, flapCD: 0, flapT: 0,
    knock: new THREE.Vector3(), demo: !!opts.demo, paused: false,
    sky: { top: new THREE.Color(), hor: new THREE.Color(), toTop: new THREE.Color(), toHor: new THREE.Color(), k: 1, dur: 3 }
  };
  const world = new THREE.Group();
  scene.add(world);
  /** Movimiento: costos en puntos, salto, giro (data.settings.moves; ver stages.json). */
  const MV = Object.assign({ jumpCost: 0.25, runDrain: 0.4, brokeCooldown: 3, brokeRunBurst: 0.8, holdMs: 170, turnRate: 11,
    hop: { vy: 5.4, boost: 2.4, invuln: 0.3, cd: 0.5 }, flap: { vy: 6.4, boost: 8.2, invuln: 0.42, cd: 0.72 } }, cfg.moves || {});
  input.setHoldMs?.(MV.holdMs);
  input.setGate?.(() => S.mode === 'play' && !S.paused && !ui.cardOpen());
  const lines = createSpeedLines(scene, camera, { count: getPreset().name === 'low' ? 14 : 22 });
  const prog = createProgression(data.progression || {});
  const pow = createPowerups({
    data: data.progression || {}, world, rand,
    getPlayer: () => S.player?.mesh.position || null,
    getArenaRadius: () => S.arena?.radius || 20,
    getMinZ: () => S.arena?.minZ ?? -Infinity,
    onPickup: (id, def) => { sfx.eat(); ui.banner(def.banner || def.name || '¡Power-up!', 1400); }
  });
  const mods = () => {
    const a = prog.modifiers(); const b = pow.modifiers();
    return { speedMul: a.speedMul * b.speedMul, runDrainMul: a.runDrainMul * b.runDrainMul, jumpCostMul: a.jumpCostMul * b.jumpCostMul };
  };
  const axis = { x: 0, z: 0 };
  const tmp = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const srcLabel = (ids = []) => ids.map((id) => data.sources?.[id]?.short).filter(Boolean);
  const cameoCardOpts = (st) => {
    const c = st.cameo || {};
    return {
      kicker: c.kicker,
      title: c.title,
      text: c.text,
      sources: srcLabel(c.sources),
      illustration: c.illustration,
      illustrationAlt: c.illustrationAlt || 'Reconstrucción en vida de Chilesaurus, por Nobu Tamura',
      credit: c.credit,
      creditArtist: c.creditArtist,
      creditUrl: c.creditUrl,
      licenseUrl: c.licenseUrl,
      button: 'Continuar',
      variant: 'cameo',
      lock: CARD_LOCK,
      bg: st.ui?.bg || ''
    };
  };

  // ---------- creación ----------
  function actor(model, scale, extra = {}) {
    const c = createCreature(model, scale, {
      shadows: !!getPreset().shadows,
      walkSpeed: extra.walkSpeed ?? model.walkSpeed ?? S.stats?.speed,
      runSpeed: extra.runSpeed ?? model.runSpeed ?? S.stats?.runSpeed
    });
    world.add(c.root);
    return { ...extra, c, mesh: c.root, scale, radius: BODY_R * scale, vel: new THREE.Vector3(), target: new THREE.Vector3(), phase: rand() * 6, dead: false, respawn: 0, yaw: 0 };
  }
  const minZ = () => S.arena?.minZ ?? -Infinity;
  const randomSpot = (out, minDistFromPlayer = 0) => {
    const R = S.arena.radius - 1.5;
    for (let k = 0; k < 24; k++) {
      const r = Math.sqrt(rand()) * R; const t = rand() * Math.PI * 2;
      out.set(Math.cos(t) * r, 0, Math.sin(t) * r);
      if (out.z < minZ() + 1) continue;
      if (!S.player || out.distanceTo(S.player.mesh.position) >= minDistFromPlayer) break;
    }
    return out;
  };
  /** Presas cerca del jugador (anillo ~2–10 m) para no tener que ir a buscarlas. Amenazas siguen usando randomSpot. */
  const placePreyNear = (out, minD = 2, maxD = 10) => {
    const R = S.arena.radius - 1.5;
    const pp = S.player?.mesh.position;
    const ox = pp ? pp.x : 0, oz = pp ? pp.z : 0;
    for (let k = 0; k < 24; k++) {
      const t = rand() * Math.PI * 2;
      const r = minD + Math.sqrt(rand()) * (maxD - minD);
      out.set(ox + Math.cos(t) * r, 0, oz + Math.sin(t) * r);
      if (out.length() > R) out.setLength(R);
      if (out.z < minZ() + 1) continue;
      if (!pp || out.distanceTo(pp) >= minD * 0.75) break;
    }
    return out;
  };
  const colorOf = (hex, c) => c.set(hex);

  /**
   * Colisión con el terreno: si la arena tiene relieve (`arena.heightAt`, etapa 1), los bichos
   * que van por el suelo pisan la altura del terreno. Voladores (altura propia) y el lurker no.
   */
  function groundY(x = 0, z = 0) {
    return S.arena?.heightAt ? S.arena.heightAt(x, z) : 0;
  }
  function snapToGround() {
    // colisión con troncos y rocas (arena.resolveCollision): empuja en x,z y el actor desliza por el borde
    const put = (a) => {
      if (!a || a.dead) return;
      S.arena?.resolveCollision?.(a.mesh.position, (a.radius || 0.4) * 0.7);
      a.mesh.position.y = groundY(a.mesh.position.x, a.mesh.position.z);
    };
    if (!S.airborne) put(S.player);
    for (const a of S.prey) put(a);
    for (const a of S.threats) { const b = a.def?.behavior; if (b !== 'swoop' && b !== 'lurker') put(a); }
  }

  function clearWorld() {
    disposeCreature(S.player?.c);
    for (const a of S.prey || []) disposeCreature(a.c);
    for (const a of S.threats || []) disposeCreature(a.c);
    for (const o of [...world.children]) world.remove(o);
    S.boundary?.dispose(); S.boundary = null;
    S.arena?.dispose?.();
    S.prey = []; S.threats = []; S.meteors = []; S.marks = []; S.fx = []; S.ash = null; S.bolide = null;
    pow.clear();
  }

  function setSky(topHex, horHex, instant = true, dur = 3) {
    const k = S.sky;
    if (instant) { k.top.set(topHex); k.hor.set(horHex); k.k = 1; sky.set(k.top, k.hor); return; }
    k.toTop.set(topHex); k.toHor.set(horHex); k.fromTop = k.top.clone(); k.fromHor = k.hor.clone(); k.k = 0; k.dur = dur;
  }
  function updateSky(dt) {
    const k = S.sky;
    if (k.k >= 1) return;
    k.k = Math.min(1, k.k + dt / k.dur);
    k.top.copy(k.fromTop).lerp(k.toTop, k.k); k.hor.copy(k.fromHor).lerp(k.toHor, k.k);
    sky.set(k.top, k.hor);
  }

  function loadStage(i) {
    clearWorld();
    S.stageIndex = i;
    const st = S.stage = stages[i];
    S.phase = 'forage';
    S.bad = false; S.alt = null; S.altSwapped = false; S.esc = null; prog.reset();
    S.stats = { speed: st.speed, runSpeed: st.runSpeed };
    S.arena = buildArena(st, getPreset(), rand, { scene, camera, lights, sky, getPreset, getPlayerPos: () => S.player?.mesh.position || null });
    world.add(S.arena.group);
    S.boundary = createBoundary(world, S.arena.radius, S.arena.minZ);
    cam.setRig(S.arena.cameraRig || null);
    setSky(st.arena?.skyTop || '#6fb4e8', st.arena?.skyHorizon || '#f4dcb4');
    S.player = actor(st.model, st.scale, { isPlayer: true });
    S.player.mesh.position.set(0, 0, Math.max(4, minZ() + 6));
    snapToGround();
    for (const p of st.prey || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p });
      placePreyNear(a.mesh.position); a.target.copy(a.mesh.position);
      S.prey.push(a);
    }
    for (const p of st.threats || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p, state: 'idle', stT: 0, rest: 0, roarT: 0, alt: 0 });
      if (p.behavior === 'lurker') {
        a.mesh.position.set(0, -1.4, (S.arena.waterEdge ?? -8) - 3.2); a.noShadow = true;
      } else if (p.behavior === 'swoop') {
        a.mesh.position.set(8, 7, -6); a.state = 'circle'; a.stT = 2.5 + k * 1.6; a.phase += k * 3.1; a.noShadow = false; a.yShadow = true;
      } else { randomSpot(a.mesh.position, 12); a.target.copy(a.mesh.position); }
      S.threats.push(a);
    }
    snapToGround();
    S.stagePoints = 0;
    S.maxLives = S.lives = st.lives || 3;
    S.invuln = 0; S.blinkT = 0; S.knock.set(0, 0, 0);
    S.impulseCD = 0; S.bursting = false; S.burst = 0; S.fxSpeed = 0; S.brokeWarned = false;
    S.airborne = false; S.flapVy = 0; S.flapBoost = 0; S.flapCD = 0; S.flapT = 0;
    S.escapeLeft = 0; S.meteorClock = 0; S.eats = 0;
    ui.setStage({ ...st, n: i + 1 }, stages.length);
    cam.setZoom((0.75 + st.scale * 0.45) * CAM_CLOSE);
    cam.snap(S.player.mesh.position);
    lights.follow(S.player.mesh.position);
    music.setStage(i);
    music.setDanger(false);
    music.play(st.music || 'gameplay');
  }

  // ---------- tarjetas ----------
  // La tarjeta se pinta primero; el 3D (etapa 1 pesada) carga en el siguiente frame.
  let stageReady = Promise.resolve();
  function openStage(i) {
    introCard(i);
    stageReady = new Promise((res) => {
      requestAnimationFrame(() => requestAnimationFrame(() => { loadStage(i); res(); }));
    });
  }
  function threatNames(st) { return (st.threats || []).map((t) => t.name).filter(Boolean); }
  function introCard(i) {
    S.stageIndex = i;
    const st = stages[i];
    S.mode = 'card';
    ui.showHud(false);
    const showCard = () => ui.showStageCard({
      bg: st.ui?.bg,
      period: st.chips?.period,
      place: st.chips?.place,
      species: st.name,
      italic: st.ui?.speciesItalic !== false,
      text: st.intro,
      note: st.showLineageNote ? cfg.lineageNote : '',
      source: st.ui?.sourceChip,
      illustration: st.ui?.illustration,
      stageN: i + 1,
      button: 'Continuar',
      lock: CARD_LOCK
    }, () => { stageReady.then(() => { S.mode = 'play'; ui.showHud(true); }); });
    if (st.bridge) {
      ui.showBridge({ text: st.bridge, lock: CARD_LOCK }, showCard);
    } else showCard();
  }

  function sourcesCard(back) {
    S.mode = 'card';
    ui.showHud(false);
    ui.showSources(back);
  }

  function howtoThenStart() {
    S.mode = 'card';
    ui.showHowto(() => { S.time = 0; S.score = 0; gamePreload(gameAssetUrls()).then(() => openStage(0)); });
  }

  /** Todo lo pesado de las 4 etapas (modelos, texturas, fondos, video del final) para que la partida no se trabe. */
  function gameAssetUrls() {
    const low = getPreset().name === 'low';
    const urls = [];
    const portrait = innerHeight > innerWidth;
    for (const st of stages) {
      for (const m of [st.model, ...(st.threats || []), ...(st.prey || [])]) if (m?.glb) urls.push(m.glb);
      if (st.ui?.bg) urls.push(`ui/bg/${st.ui.bg}-${portrait ? '1170x2532' : '1920x1080'}.webp`);
      if (st.cameo?.illustration) urls.push(st.cameo.illustration);
    }
    urls.push(...['aerial_grass_rock', 'brown_mud_dry', 'coast_sand_01', 'mossy_rock', 'rock_boulder_dry'].map((n) => `textures/cc0/${n}.jpg`));
    urls.push(`textures/foliage/atlas-${low ? 1024 : 2048}.webp`);
    if (!low) urls.push('ui/video/dinastia-final-gallina-v1.mp4');
    return urls;
  }

  /** GWE-49: antes del título, la pantalla del hallazgo chileno; «Continuar» desbloquea el audio y arranca la música del menú. */
  let titleMusicOn = false;
  function prologueCard() {
    S.mode = 'intro';
    ui.showHud(false);
    ui.showPrologue({
      onContinue: () => {
        // GWE-53: silencio total mientras corre la apertura; la música del título parte solo al terminar/saltar.
        music.play(null);
        unlockAudio();
        S.mode = 'opening';
        titleMusicOn = false;
        playOpening(() => titleCard(), { isMuted });
      }
    });
  }

  /** Idempotente: una sola orden de música de menú por entrada al título. */
  function startTitleMusic() {
    if (titleMusicOn && music.desired() === 'menu') return;
    titleMusicOn = true;
    music.play('menu');
  }

  function titleCard() {
    S.mode = 'title';
    startTitleMusic();
    ui.showHud(false);
    ui.showTitle({ onPlay: howtoThenStart, onSources: () => sourcesCard(titleCard) });
  }


  // ---------- evolución / fases ----------
  function evolve() {
    S.mode = 'evolving';
    S.evolveT = 0;
    sfx.evolve();
    music.duck();
    ui.banner('¡Evolución!', 1500);
  }

  function reachedGoal() {
    if (S.phase !== 'forage' || S.mode !== 'play') return;
    if (S.stage.escape) startEscape(); else evolve();
  }

  function startEscape() {
    const e = S.stage.escape;
    S.mode = 'card';
    ui.showHud(false);
    sfx.rumble();
    ui.showCard({
      kicker: e.kicker, title: e.title, text: e.text,
      extra: asteroid ? e.volcanoNote || '' : '', sources: srcLabel(e.sources), button: '¡Corre!', variant: 'escape', lock: CARD_LOCK
    }, () => {
      beginEscape(e);
      S.mode = 'play'; ui.showHud(true);
    });
  }

  /** Fase de escape (asteroide K-Pg). `bad` = final malo de una evolución alternativa: no se puede ganar. */
  function beginEscape(e, { bad = false } = {}) {
    S.phase = 'escape'; S.bad = bad; S.esc = e;
    S.escapeTotal = e.seconds || 10; S.escapeLeft = S.escapeTotal; S.meteorClock = 0;
    S.volleys = (e.volleys || []).map((at) => ({ at, done: false }));
    S.skyPhase = -1; S.rumbleClock = 0;
    for (const a of S.prey) { a.dead = true; a.mesh.visible = false; a.respawn = 1e9; }
    for (const a of S.threats) {
      if (bad || isAerialThreat(a)) {
        a.dead = true; a.mesh.visible = false;
        if (a.mk) { dropMark(a.mk); a.mk = null; }
      }
    }
    setSky(e.skyTop || '#6a2c1e', e.skyHorizon || '#e98a46', false, 3);
    S.skyPhase = 0;
    S.arena.addVolcano?.({ prominent: !asteroid });
    makeAsh();
    makeBolide();
    music.setDanger(true);
    music.play(e.music || 'escape');
  }

  function makeAsh() {
    const n = getPreset().shadows ? 420 : 180;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rand() - 0.5) * 30; pos[i * 3 + 1] = rand() * 14; pos[i * 3 + 2] = (rand() - 0.5) * 30; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setDrawRange(0, Math.floor(n * 0.35));
    const m = new THREE.PointsMaterial({ color: 0xd9cfc4, size: 0.14, transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    world.add(pts);
    S.ash = { pts, pos, n };
  }
  function updateAsh(dt) {
    if (!S.ash) return;
    const { pts, pos, n } = S.ash;
    const p = S.player.mesh.position;
    const k = S.phase === 'escape' ? 1 - Math.max(0, S.escapeLeft) / S.escapeTotal : 0;
    pts.geometry.setDrawRange(0, Math.floor(n * (0.35 + 0.65 * k)));
    const fall = 1 + k * 1.2;
    for (let i = 0; i < n; i++) {
      pos[i * 3 + 1] -= (1.2 + (i % 5) * 0.25) * fall * dt;
      pos[i * 3] += (0.5 + Math.sin(S.t + i) * 0.2) * dt;
      if (pos[i * 3 + 1] < 0) { pos[i * 3 + 1] = 13 + rand(); pos[i * 3] = p.x + (rand() - 0.5) * 30; pos[i * 3 + 2] = p.z + (rand() - 0.5) * 30; }
      if (pos[i * 3] - p.x > 15) pos[i * 3] -= 30;
    }
    pts.geometry.attributes.position.needsUpdate = true;
  }

  /** El asteroide: una bola incandescente que crece y baja por el cielo (barato: 2 esferas y un cono). */
  function makeBolide() {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffd8a0, fog: false }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.7, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.35, depthWrite: false, fog: false }));
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.9, 9, 10, 1, true).translate(0, 4.5, 0), new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.4, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    g.add(glow, core, tail);
    g.frustumCulled = false; g.visible = false;
    world.add(g);
    S.bolide = { g, core, glow, tail };
  }
  function updateBolide(p) {
    const b = S.bolide; if (!b) return;
    const pp = S.player.mesh.position;
    b.g.visible = true;
    const k = p * p;
    const r = 1.2 + 6.5 * k;
    b.g.position.set(pp.x - 26 + 14 * p, pp.y + 44 - 28 * p, pp.z - 50 + 14 * p);
    b.core.scale.setScalar(r); b.glow.scale.setScalar(r * (1 + 0.06 * Math.sin(S.t * 9)));
    b.tail.scale.set(r, r * (1 + 1.5 * p), r);
    b.tail.quaternion.setFromUnitVectors(UP, BACK.set(-14, 28, -14).normalize());
  }

  function nextStage() {
    const prev = stages[S.stageIndex];
    const go = () => {
      const i = S.stageIndex + 1;
      if (i >= stages.length) return endingCheer();
      openStage(i);
    };
    if (prev?.cameo?.enabled) {
      S.mode = 'card'; ui.showHud(false);
      ui.showCard(cameoCardOpts(prev), go);
    } else go();
  }

  function hurt(from) {
    if (S.invuln > 0 || S.mode !== 'play') return;
    if (S.bad) { S.shake = Math.max(S.shake, 0.3); sfx.lavaBurst(); return; } // un dinosaurio gigante no se inmuta (el final ya está escrito)
    S.lives -= 1;
    S.stagePoints = Math.max(0, S.stagePoints - 1);
    S.invuln = 1.6; S.blinkT = 1.6; // el parpadeo es SOLO por daño (el salto da invulnerabilidad pero sin parpadeo)
    S.shake = 0.35;
    if (from) S.knock.subVectors(S.player.mesh.position, from).setY(0).normalize().multiplyScalar(9);
    sfx.hurt();
    if (S.lives <= 0) {
      S.mode = 'card';
      ui.showHud(false);
      ui.showCard({ kicker: S.stage.title, title: S.phase === 'escape' ? '¡Uf, casi!' : '¡Te atraparon!', text: 'Pasa en la naturaleza. Inténtalo de nuevo.', button: 'Reintentar', variant: 'dead', lock: 350 },
        () => { const i = S.stageIndex; loadStage(i); S.mode = 'play'; ui.showHud(true); });
    } else ui.banner(`¡Auch! Te quedan ${S.lives}`, 900);
  }

  // ---------- final: fanfarria → silencio → gallina → dato real → créditos ----------
  function endingScene(model, scale) {
    clearWorld();
    S.mode = 'ending';
    S.arena = buildArena({ id: 'final', arena: { theme: 'bamboo', radius: 12, ground: '#8fb25c', clearing: true } }, getPreset(), rand);
    world.add(S.arena.group);
    setSky('#7cc0f0', '#fde9c4');
    S.player = actor(model, scale, { isPlayer: true });
    S.player.mesh.position.set(0, 0, 0);
    cam.setZoom(0.85);
    cam.snap(S.player.mesh.position);
    lights.follow(S.player.mesh.position);
  }
  function restartRun() {
    S.time = 0; S.score = 0; openStage(0);
  }

  function endingCheer() {
    const e = data.ending || {};
    const vf = ui.endVideo?.();
    if (vf) return endingVideo(e, vf);
    endingScene(stages[stages.length - 1].model, 1.5);
    ui.showHud(false);
    music.play('fanfare');
    music.duck();
    S.mode = 'ending';
    S.wait = 1.0;
    S.waitFn = () => {
      sfx.cluck?.();
      ui.showFinal({
        line1: e.cheer?.text,
        line2: e.reveal?.text,
        cluck: e.reveal?.cluck,
        onAgain: restartRun
      }, (next) => { if (next === 'fact' || next == null) endingFact(); });
    };
  }

  /**
   * Final bueno con video (dinastia-final-gallina-v1.mp4, con audio): la música del juego se apaga
   * (0,5 s) y suena el audio del video; la fanfarria v1 NO suena a la vez. Si el video no puede
   * sonar (autoplay bloqueado / falla / se entrecorta) se usa la fanfarria como antes.
   */
  function endingVideo(e, vf) {
    ui.showHud(false);
    S.mode = 'ending';
    music.play(null);
    let fanfared = false;
    const fanfare = () => { if (fanfared || isMuted()) return; fanfared = true; music.play('fanfare'); music.duck(); };
    ui.showFinal({
      line1: e.cheer?.text,
      line2: e.reveal?.text,
      cluck: e.reveal?.cluck,
      onAgain: restartRun,
      video: { src: vf.src, poster: vf.poster, isMuted, onMute: onMuteChange },
      onVideoStart: ({ audible }) => { if (!audible) fanfare(); },
      onVideoFail: fanfare,
      onReveal: () => sfx.cluck?.()
    }, (next) => { if (next === 'fact' || next == null) endingFact(); });
  }

  function endingFact() {
    const e = data.ending || {};
    ui.showDatoReal({
      text: e.fact?.text,
      lock: CARD_LOCK,
      onAgain: restartRun
    }, (next) => { if (next === 'sources' || next == null) sourcesCard(titleCard); });
  }


  function spawnConfetti() {
    const n = 160;
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    const cols = [0xf25c54, 0xf7b267, 0x70c1b3, 0x5e60ce, 0xffe066];
    const parts = []; const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      parts.push({ x: (rand() - 0.5) * 10, y: 4 + rand() * 8, z: (rand() - 0.5) * 10, v: 0.8 + rand() * 1.4, r: rand() * 6, s: 1 + rand() * 3 });
      m.setColorAt(i, col.setHex(cols[i % cols.length]));
    }
    m.frustumCulled = false;
    world.add(m);
    S.fx.push({ kind: 'confetti', m, parts, d: new THREE.Object3D() });
  }

  // ---------- meteoritos (fase de escape) ----------
  const warnGeo = new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2);
  const markFillGeo = new THREE.CircleGeometry(0.72, 24).rotateX(-Math.PI / 2);
  const markBarGeo = new THREE.PlaneGeometry(0.14, 1.7).rotateX(-Math.PI / 2);
  const rockGeo = new THREE.IcosahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, emissive: 0xff5a1a, emissiveIntensity: 0.9, roughness: 1, flatShading: true });
  const isAerialThreat = (a) => {
    const b = a.def?.behavior || '';
    const key = `${a.def?.id || ''} ${a.def?.shape || ''} ${a.def?.name || ''}`.toLowerCase();
    return b === 'swoop' || /eagle|pterosaur|azhdarch|águila|aguila/.test(key);
  };
  function makeImpactMark(pos, r) {
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.95, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xff3318, transparent: true, opacity: 0.38, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(markFillGeo, fillMat), new THREE.Mesh(warnGeo, ringMat));
    const bar = new THREE.Mesh(markBarGeo, ringMat);
    const bar2 = bar.clone(); bar2.rotation.z = Math.PI / 2;
    g.add(bar, bar2);
    g.position.copy(pos).setY(groundY(pos.x, pos.z) + 0.12);
    g.scale.setScalar(r * 0.22);
    g.renderOrder = 2;
    g.userData.ringMat = ringMat;
    g.userData.fillMat = fillMat;
    return g;
  }
  function spawnMeteor() {
    const e = S.stage.escape || {};
    const p = S.player.mesh.position;
    const pos = new THREE.Vector3(p.x + (rand() - 0.5) * 9, 0, p.z + (rand() - 0.5) * 9);
    if (pos.length() > S.arena.radius - 1) pos.setLength(S.arena.radius - 1);
    pos.z = Math.max(pos.z, minZ() + 1.5);
    const pr = 1 - Math.max(0, S.escapeLeft) / S.escapeTotal;
    const r = ramp(e.meteorRadius, pr) || 1.5;
    const warn = makeImpactMark(pos, r);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.castShadow = !!getPreset().shadows; rock.scale.setScalar(r * 0.8);
    world.add(warn, rock);
    S.meteors.push({ pos, r, t: 0, warnT: ramp(e.warn, pr) || 1, warn, rock });
  }

  // ---------- update ----------
  const hazards = () => [...S.meteors.map((m) => ({ pos: m.pos, r: m.r })), ...S.marks.map((m) => ({ pos: m.pos, r: m.r }))];

  function steerDemo() {
    const p = S.player.mesh.position;
    let best = null; let bd = Infinity;
    for (const a of S.prey) { if (a.dead) continue; const d = a.mesh.position.distanceToSquared(p); if (d < bd) { bd = d; best = a; } }
    dir.set(0, 0, 0);
    if (S.phase === 'forage' && best) dir.subVectors(best.mesh.position, p).setY(0).normalize();
    for (const q of S.threats) {
      if (q.def.behavior === 'lurker') continue;
      const d = q.mesh.position.distanceTo(p);
      if (d < 6.5) dir.add(tmp.subVectors(p, q.mesh.position).setY(0).normalize().multiplyScalar(2.4 * (6.5 - d) / 6.5));
    }
    for (const h of hazards()) {
      const d = h.pos.distanceTo(p);
      if (d < h.r + 1.6) dir.add(tmp.subVectors(p, h.pos).setY(0).normalize().multiplyScalar(2.2));
    }
    if (S.arena.waterEdge != null && p.z < S.arena.minZ + 4.5) dir.z += 1.6;
    if (S.phase === 'escape' && !hazards().length) dir.set(Math.sin(S.t * 0.7), 0, Math.cos(S.t * 0.9));
    if (p.length() > S.arena.radius - 3) dir.add(tmp.copy(p).negate().normalize());
    const l = Math.hypot(dir.x, dir.z) || 1;
    axis.x = dir.x / l; axis.z = dir.z / l;
    return S.threats.some((q) => q.mesh.position.distanceTo(p) < 5) || hazards().length > 0;
  }

  /**
   * Movimiento del jugador.
   *  - Entrada relativa a la cámara; el modelo gira suave hacia donde va (facing.js, como Webgeons).
   *  - Espacio / botón: toque = salta (aletea en etapas de aves), mantener = correr (input.js).
   *  - Correr gasta puntos por segundo y saltar un poco por salto (settings.moves). Sin puntos se
   *    puede igual, pero cada impulso (salto o ráfaga de carrera) tiene espera de brokeCooldown s.
   */
  function movePlayer(dt) {
    const pl = S.player;
    const M = mods();
    let wantRun; let fyaw = null;
    if (S.demo) { wantRun = steerDemo(); fyaw = facingYaw(0, axis.x, axis.z); }
    else {
      input.axis(axis);
      fyaw = facingYaw(cam.yaw(), axis.x, axis.z);   // con la entrada cruda, antes de rotarla al marco de la cámara
      cam.applyAxis(axis);
      wantRun = input.running();
    }
    const moving = !!(axis.x || axis.z);
    S.impulseCD = Math.max(0, S.impulseCD - dt);
    S.cdPulse = Math.max(0, S.cdPulse - dt);

    // ---- correr: cuesta puntos
    const broke = S.stagePoints <= 0.001;
    let run = false;
    if (S.bursting) {
      run = wantRun && moving;
      if (!broke) S.bursting = false; // volvió a tener puntos: corre normal
    } else if (wantRun && moving) {
      if (!broke) { run = true; S.stagePoints = Math.max(0, S.stagePoints - MV.runDrain * M.runDrainMul * dt); }
      else if (S.impulseCD <= 0) { S.bursting = true; S.burst = MV.brokeRunBurst; run = true; }
      else if (S.cdPulse <= 0) S.cdPulse = 0.35;
    }
    if (S.bursting) {
      S.burst -= dt;
      if (S.burst <= 0 || !run) { S.bursting = false; S.burst = 0; S.impulseCD = MV.brokeCooldown; run = run && S.burst > 0; }
    }
    if (S.stagePoints <= 0.001 && !S.brokeWarned && S.mode === 'play') {
      S.brokeWarned = true;
      ui.banner(`Sin puntos: un impulso cada ${MV.brokeCooldown} s`, 1400);
    } else if (S.stagePoints > 0.5) S.brokeWarned = false;

    // ---- giro hacia donde va (sin strafing ni moonwalk)
    let turn = 0; let err = 0;
    if (moving && fyaw != null) {
      const r = turnToward(pl.mesh.rotation.y, fyaw, dt, MV.turnRate);
      err = r.err; turn = Math.max(-1, Math.min(1, r.err));
      pl.mesh.rotation.y = r.yaw;
    }
    const sp = (run ? S.stats.runSpeed : S.stats.speed) * M.speedMul * (moving ? alignSpeed(err) : 1);
    pl.vel.set(axis.x * sp, 0, axis.z * sp);

    // ---- salto / aleteo (todas las etapas): toque corto de la acción
    const jd = S.stage.fly ? MV.flap : MV.hop;
    S.flapCD = Math.max(0, S.flapCD - dt);
    S.flapT = Math.max(0, S.flapT - dt);
    const queued = input.consumeJump?.() || false;
    const demoJump = S.demo && S.threats.some((q) => !q.dead && q.mesh.position.distanceTo(pl.mesh.position) < 4.6);
    if (S.time > 0.3 && !S.airborne && S.flapCD <= 0 && (queued || demoJump)) {
      let ok = true;
      if (S.stagePoints > 0.001) S.stagePoints = Math.max(0, S.stagePoints - MV.jumpCost * M.jumpCostMul);
      else if (S.impulseCD <= 0 && !S.bursting) S.impulseCD = MV.brokeCooldown;
      else ok = false;
      if (ok) {
        S.airborne = true; S.flapVy = jd.vy; S.flapBoost = jd.boost; S.flapT = 0.62; S.flapCD = jd.cd;
        if (S.stage.fly) playCreatureAction(S.player.c, 'flap');
        S.invuln = Math.max(S.invuln, jd.invuln);
        sfx.step(1.4);
      } else S.cdPulse = 0.35;
    }
    if (S.airborne || S.flapBoost > 0) {
      const faceX = moving ? axis.x : -Math.sin(pl.mesh.rotation.y);
      const faceZ = moving ? axis.z : -Math.cos(pl.mesh.rotation.y);
      const fl = Math.hypot(faceX, faceZ) || 1;
      pl.vel.x += (faceX / fl) * S.flapBoost;
      pl.vel.z += (faceZ / fl) * S.flapBoost;
      S.flapBoost = Math.max(0, S.flapBoost - 14 * dt);
    }
    pl.mesh.position.addScaledVector(pl.vel, dt).addScaledVector(S.knock, dt);
    S.knock.multiplyScalar(Math.exp(-6 * dt));
    if (S.airborne) {
      S.flapVy -= 22 * dt;
      pl.mesh.position.y += S.flapVy * dt;
      const gy = groundY(pl.mesh.position.x, pl.mesh.position.z);
      if (pl.mesh.position.y <= gy) {
        pl.mesh.position.y = gy;
        S.airborne = false; S.flapVy = 0; S.flapBoost = 0;
      }
    }
    const lim = S.arena.radius - pl.radius;
    if (pl.mesh.position.length() > lim) pl.mesh.position.setLength(lim);
    if (pl.mesh.position.z < minZ()) pl.mesh.position.z = minZ();
    if (moving) {
      S.stepClock -= dt;
      if (S.stepClock <= 0) { sfx.step(0.6); S.stepClock = run ? 0.17 : 0.28; }
    }
    // líneas de velocidad: al correr, al aletear (etapas de aves) y con power-ups de velocidad
    let fx = run ? 1 : 0;
    if (S.airborne && S.stage.fly) fx = Math.max(fx, 0.85);
    if (moving && M.speedMul > 1.05) fx = Math.max(fx, 0.6);
    S.fxSpeed = fx;
    animateCreature(pl.c, S.t, Math.hypot(pl.vel.x, pl.vel.z) / (S.stats.runSpeed || 6), 0, turn, dt);
    pl.mesh.visible = S.blinkT <= 0 || Math.floor(S.blinkT * 12) % 2 === 0;
  }

  function wander(a) {
    if (a.mesh.position.distanceToSquared(a.target) < 0.6 || rand() < 0.003) randomSpot(a.target);
    dir.subVectors(a.target, a.mesh.position).setY(0);
    const l = dir.length();
    if (l > 0.01) dir.multiplyScalar(1 / l);
    return dir;
  }
  function face(a, d, dt) {
    if (!d.x && !d.z) return;
    const yaw = Math.atan2(-d.x, -d.z);
    let k = yaw - a.mesh.rotation.y; k = Math.atan2(Math.sin(k), Math.cos(k));
    a.mesh.rotation.y += k * Math.min(1, 8 * dt);
  }

  function updatePrey(dt) {
    const pp = S.player.mesh.position;
    for (const a of S.prey) {
      if (a.dead) {
        a.respawn -= dt;
        if (a.respawn <= 0) { a.dead = false; a.mesh.visible = true; placePreyNear(a.mesh.position); a.target.copy(a.mesh.position); }
        continue;
      }
      const d = a.mesh.position.distanceTo(pp);
      if (a.def.speed > 0) {
        let sp = a.def.speed * 0.6; let v;
        if (d < 2.4 + S.player.scale) { v = dir.subVectors(a.mesh.position, pp).setY(0).normalize(); sp = a.def.speed * 0.85; } else v = wander(a);
        a.mesh.position.addScaledVector(v, sp * dt);
        const lim = S.arena.radius - a.radius;
        if (a.mesh.position.length() > lim) { a.mesh.position.setLength(lim); randomSpot(a.target); }
        if (a.mesh.position.z < minZ() + 0.5) { a.mesh.position.z = minZ() + 0.5; randomSpot(a.target); }
        face(a, v, dt);
        animateCreature(a.c, S.t, sp / 3, a.phase, 0, dt);
      } else animateCreature(a.c, S.t, 0, a.phase, 0, dt);
      if (S.mode === 'play' && S.phase === 'forage' && d < (a.radius + S.player.radius) * 0.95) {
        a.dead = true; a.mesh.visible = false; a.respawn = S.stage.preyRespawn ?? 1.8; // GWE-50: etapa 1 usa 3 s (stages.json)
        const pts = (a.def.points || 1) * 10;
        S.stagePoints += a.def.points || 1; S.score += pts;
        sfx.eat(); // solo «chomp»: se quitó el «om-nom-nom» (GWE-49, Cranss t962u)
        S.eats += 1;
        playCreatureAction(S.player.c, 'eat');
        if (ui.floatPoints) {
          const v = a.mesh.position.clone().project(camera);
          ui.floatPoints((v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, `+${pts}`);
        }
        if (S.stageIndex === stages.length - 1 && S.eats % 3 === 0) sfx.cluck();
        if (S.eats >= (S.stage.evolveAt || 5)) reachedGoal();
      }
    }
  }

  const ringMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  function addMark(pos, r, color) {
    const m = new THREE.Mesh(warnGeo, ringMat()); m.material.color.set(color);
    // forma + patrón: anillo y cruz (no solo color)
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 1.7).rotateX(-Math.PI / 2), m.material);
    const cross2 = cross.clone(); cross2.rotation.y = Math.PI / 2;
    m.add(cross, cross2);
    m.scale.setScalar(r); m.position.copy(pos).setY(groundY(pos.x, pos.z) + 0.12);
    world.add(m);
    const mk = { pos: pos.clone(), r, mesh: m };
    S.marks.push(mk);
    return mk;
  }
  const dropMark = (mk) => { world.remove(mk.mesh); mk.mesh.material.dispose(); const i = S.marks.indexOf(mk); if (i >= 0) S.marks.splice(i, 1); };
  const roar = (a) => { if (S.t - a.roarT > 5) { a.roarT = S.t; if (a.def.roar === 'roar_big') sfx.roarBig(); else sfx.roarSmall(); } };

  function updateThreats(dt) {
    const pp = S.player.mesh.position;
    for (const a of S.threats) {
      if (a.dead || a.mesh.visible === false) continue;
      const beh = a.def.behavior || 'chase';
      const d = a.mesh.position.distanceTo(pp);
      a.stT -= dt;
      if (beh === 'lurker') {
        const edge = S.arena.waterEdge ?? -8;
        const strip = pp.z < edge + 5;
        if (a.state === 'idle') {
          a.mesh.position.x += (pp.x - a.mesh.position.x) * Math.min(1, 1.6 * dt);
          a.mesh.position.y += (-1.3 - a.mesh.position.y) * Math.min(1, 4 * dt);
          a.mesh.position.z = edge - 3.2;
          a.alt = strip && S.mode === 'play' ? a.alt + dt : Math.max(0, a.alt - dt);
          if (a.alt > 0.6 && !a.rest) { a.state = 'telegraph'; a.stT = 1.0; a.markPos = new THREE.Vector3(pp.x, 0, edge + 2.2); a.mk = addMark(a.markPos, 2.4, 0xff4b2b); roar(a); }
          a.rest = Math.max(0, (a.rest || 0) - dt);
        } else if (a.state === 'telegraph') {
          a.mesh.position.x += (a.markPos.x - a.mesh.position.x) * Math.min(1, 6 * dt);
          a.mk.mesh.material.opacity = 0.4 + 0.45 * Math.abs(Math.sin(S.t * 12));
          if (a.stT <= 0) { a.state = 'strike'; a.stT = 0.5; }
        } else if (a.state === 'strike') {
          const k = 1 - Math.max(0, a.stT) / 0.5;
          a.mesh.position.y = -1.3 + 1.3 * Math.sin(Math.min(1, k * 1.2) * Math.PI * 0.5);
          a.mesh.position.z = edge - 3.2 + 4.4 * Math.min(1, k * 1.5);
          if (S.mode === 'play' && pp.distanceTo(a.markPos) < a.mk.r + S.player.radius * 0.6 && k > 0.35) hurt(a.mesh.position);
          if (a.stT <= 0) { a.state = 'retreat'; a.stT = 1.2; dropMark(a.mk); a.mk = null; }
        } else if (a.state === 'retreat') {
          a.mesh.position.y += (-1.3 - a.mesh.position.y) * Math.min(1, 3 * dt);
          a.mesh.position.z += ((edge - 3.2) - a.mesh.position.z) * Math.min(1, 3 * dt);
          if (a.stT <= 0) { a.state = 'idle'; a.alt = 0; a.rest = 1.5; }
        }
        a.mesh.rotation.y = 0;
        animateCreature(a.c, S.t, 0.35, a.phase, 0, dt);
        continue;
      }
      if (beh === 'swoop') {
        const alt = 7;
        if (a.state === 'circle') {
          const ang = S.t * 0.7 + a.phase;
          const tx = pp.x + Math.cos(ang) * 9; const tz = pp.z + Math.sin(ang) * 9;
          a.mesh.position.x += (tx - a.mesh.position.x) * Math.min(1, 2.5 * dt);
          a.mesh.position.z += (tz - a.mesh.position.z) * Math.min(1, 2.5 * dt);
          a.mesh.position.y += (alt - a.mesh.position.y) * Math.min(1, 3 * dt);
          face(a, tmp.set(-Math.sin(ang), 0, Math.cos(ang)), dt);
          if (a.stT <= 0 && S.mode === 'play') { a.state = 'mark'; a.stT = a.def.markT || 1.2; a.markPos = pp.clone().setY(0); a.mk = addMark(a.markPos, 1.5, 0xff4b2b); roar(a); }
        } else if (a.state === 'mark') {
          if (a.stT > 0.5) a.markPos.lerp(tmp.copy(pp).setY(0), Math.min(1, 5 * dt));
          a.mk.pos.copy(a.markPos); a.mk.mesh.position.set(a.markPos.x, 0.08, a.markPos.z);
          a.mk.mesh.material.opacity = 0.4 + 0.45 * Math.abs(Math.sin(S.t * 12));
          a.mesh.position.x += (a.markPos.x - a.mesh.position.x) * Math.min(1, 3 * dt);
          a.mesh.position.z += (a.markPos.z + 4 - a.mesh.position.z) * Math.min(1, 3 * dt);
          face(a, tmp.subVectors(a.markPos, a.mesh.position).setY(0), dt);
          if (a.stT <= 0) { a.state = 'dive'; a.stT = 0.55; a.diveFrom = a.mesh.position.clone(); }
        } else if (a.state === 'dive') {
          const k = 1 - Math.max(0, a.stT) / 0.55;
          a.mesh.position.lerpVectors(a.diveFrom, tmp.set(a.markPos.x, 0.2, a.markPos.z), k);
          if (a.stT <= 0) {
            if (S.mode === 'play' && pp.distanceTo(a.markPos) < a.mk.r + S.player.radius * 0.5) hurt(a.mesh.position);
            dropMark(a.mk); a.mk = null; a.state = 'climb'; a.stT = 1.2;
          }
        } else if (a.state === 'climb') {
          a.mesh.position.y += (alt - a.mesh.position.y) * Math.min(1, 3 * dt);
          if (a.stT <= 0) { a.state = 'circle'; a.stT = a.def.circleT || 2.4; }
        }
        animateCreature(a.c, S.t, 0.6, a.phase, 0, dt);
        continue;
      }
      // chase
      let v; let sp;
      a.rest = Math.max(0, (a.rest || 0) - dt);
      if (d < (a.def.aggro || 8) && S.mode === 'play' && !a.rest) { v = dir.subVectors(pp, a.mesh.position).setY(0).normalize(); sp = a.def.speed; roar(a); } else { v = wander(a); sp = a.def.speed * 0.4; }
      a.mesh.position.addScaledVector(v, sp * dt);
      const lim = S.arena.radius - a.radius;
      if (a.mesh.position.length() > lim) a.mesh.position.setLength(lim);
      if (a.mesh.position.z < minZ() + 0.5) a.mesh.position.z = minZ() + 0.5;
      face(a, v, dt);
      animateCreature(a.c, S.t, sp / 4, a.phase, 0, dt);
      if (d < (a.radius + S.player.radius) * 0.85 && S.invuln <= 0 && S.mode === 'play') { hurt(a.mesh.position); a.rest = 2.2; }
    }
    // separación simple entre amenazas terrestres
    const ground = S.threats.filter((q) => (q.def.behavior || 'chase') === 'chase');
    for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) {
      const A = ground[i].mesh.position; const B = ground[j].mesh.position;
      const min = ground[i].radius + ground[j].radius;
      tmp.subVectors(A, B).setY(0); const l = tmp.length();
      if (l > 0 && l < min) { tmp.multiplyScalar((min - l) / (2 * l)); A.add(tmp); B.sub(tmp); }
    }
  }

  function updateEscape(dt) {
    const e = S.esc || S.stage.escape || {};
    S.escapeLeft -= dt;
    S.meteorClock += dt;
    const p = Math.min(1, Math.max(0, 1 - S.escapeLeft / S.escapeTotal));
    // el cielo se va cargando por fases
    const phases = e.skyPhases || [];
    while (S.skyPhase + 1 < phases.length && p >= phases[S.skyPhase + 1].at) {
      S.skyPhase += 1;
      const ph = phases[S.skyPhase];
      if (S.skyPhase > 0) setSky(ph.top, ph.hor, false, 3.5);
    }
    updateBolide(p);
    S.rumbleClock += dt;
    if (S.rumbleClock >= 3 && p > 0.2) { S.rumbleClock = 0; sfx.rumble(); }
    if (p > 0.45 && !cfg.reduceMotion) S.shake = Math.max(S.shake, 0.03 + 0.07 * p);
    const every = ramp(e.meteorEvery, p) || 0.6;
    if (S.escapeLeft > 1.2 && S.meteorClock >= every) { S.meteorClock = 0; spawnMeteor(); }
    for (const v of S.volleys) if (!v.done && p >= v.at && S.escapeLeft > 1.2) {
      v.done = true;
      for (let k = 0; k < (e.volleySize || 3); k++) spawnMeteor();
    }
    for (let i = S.meteors.length - 1; i >= 0; i--) {
      const m = S.meteors[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.warnT);
      m.rock.position.set(m.pos.x + (1 - k) * 6, (1 - k) * 22, m.pos.z - (1 - k) * 10);
      const pulse = 0.5 + 0.5 * Math.abs(Math.sin(m.t * 9));
      m.warn.scale.setScalar(m.r * (0.22 + 0.78 * k) * (1 + 0.06 * Math.sin(m.t * 10)));
      if (m.warn.userData.ringMat) m.warn.userData.ringMat.opacity = 0.55 + 0.4 * pulse;
      if (m.warn.userData.fillMat) m.warn.userData.fillMat.opacity = 0.22 + 0.28 * k + 0.1 * pulse;
      if (k >= 1) {
        if (S.mode === 'play' && S.player.mesh.position.distanceTo(m.pos) < m.r + S.player.radius * 0.6) hurt(m.pos);
        S.shake = Math.max(S.shake, 0.15);
        sfx.lavaBurst();
        world.remove(m.warn, m.rock);
        m.warn.userData.ringMat?.dispose();
        m.warn.userData.fillMat?.dispose();
        S.meteors.splice(i, 1);
      }
    }
    if (S.escapeLeft <= 0 && S.mode === 'play') {
      for (const m of S.meteors) {
        world.remove(m.warn, m.rock);
        m.warn.userData.ringMat?.dispose();
        m.warn.userData.fillMat?.dispose();
      }
      S.meteors = [];
      if (S.bad) { badEnding(); return; }
      S.score += 100;
      S.mode = 'evolving'; S.evolveT = 0; sfx.evolve(); music.duck(); ui.banner('¡Sobreviviste!', 1500);
    }
  }

  // ---------- evoluciones alternativas (árbol de habilidades; final malo) ----------
  function buySkill(id) {
    if (S.mode !== 'play' || S.phase !== 'forage') return false;
    const n = prog.node(id);
    if (!n) return false;
    if (!prog.canAfford(id, S.stagePoints)) {
      ui.banner(`Te faltan ${Math.ceil(n.cost - S.stagePoints - 1e-6)} puntos para ${n.name}`, 1200);
      return false;
    }
    const bought = prog.buy(id, S.stagePoints, S.stageIndex);
    if (!bought) return false;
    S.stagePoints = Math.max(0, S.stagePoints - bought.cost);
    if (bought.kind === 'evolution') {
      S.alt = bought; S.altSwapped = false;
      S.mode = 'evolving'; S.evolveT = 0;
      sfx.evolve(); music.duck();
      ui.banner(bought.banner || '¡Evolución!', 1800);
    }
    return true;
  }
  function swapPlayerBody(node) {
    const from = node.body?.from || {};
    const def = (stages[from.stage ?? 0]?.threats || []).find((q) => q.name === from.threat) || stages[from.stage ?? 0]?.model;
    const old = S.player;
    const pos = old.mesh.position.clone(); const rot = old.mesh.rotation.y;
    disposeCreature(old.c);
    world.remove(old.mesh);
    const np = actor(def, node.body.scale, { isPlayer: true });
    np.mesh.position.copy(pos); np.mesh.rotation.y = rot;
    S.player = np;
    S.stats = { speed: node.body.speed, runSpeed: node.body.runSpeed };
    cam.setZoom((0.75 + node.body.scale * 0.45) * CAM_CLOSE);
    S.altSwapped = true;
    sfx.roarBig?.();
  }
  function startExtinction(node) {
    const base = stages.find((s) => s.escape)?.escape || {};
    const e = { ...base, seconds: node.seconds || 14, label: node.label || base.label, music: 'escape' };
    S.alt = null; S.rexNode = node;
    S.mode = 'play'; S.invuln = 0; S.blinkT = 0;
    beginEscape(e, { bad: true });
    ui.showHud(true);
    sfx.rumble();
  }
  function badEnding() {
    const n = prog.node('tyrannosaurus') || {};
    const end = (S.rexNode || n).ending || n.ending || {};
    S.mode = 'card';
    ui.showHud(false);
    S.shake = 0.5; sfx.lavaBurst();
    music.setDanger(false);
    music.play('menu');
    ui.showCard({
      kicker: end.kicker || 'Final malo', title: end.title || '¡Extinción!',
      text: end.text || 'El asteroide no hizo distinciones.', button: end.button || 'Reintentar', variant: 'dead', lock: 1500
    }, () => { const i = S.stageIndex; loadStage(i); S.mode = 'play'; ui.showHud(true); });
  }

  function updateFx(dt) {
    for (const f of S.fx) if (f.kind === 'confetti') {
      f.parts.forEach((p, i) => {
        p.y -= p.v * dt; p.r += p.s * dt;
        if (p.y < 0) p.y = 8 + rand() * 4;
        f.d.position.set(p.x, p.y, p.z); f.d.rotation.set(p.r, p.r * 0.7, 0); f.d.updateMatrix();
        f.m.setMatrixAt(i, f.d.matrix);
      });
      f.m.instanceMatrix.needsUpdate = true;
    }
  }

  function update(dt) {
    S.t += dt;
    updateSky(dt);
    S.arena?.update?.(S.t, dt);
    S.boundary?.update(dt, S.player?.mesh.position);
    if (S.paused) { lines.update(dt, 0); cam.update(S.player?.mesh.position || new THREE.Vector3(), dt, { heightAt: S.arena?.heightAt }); return; }
    if (S.mode === 'title' || !S.player) return;
    if (S.wait > 0) { S.wait -= dt; if (S.wait <= 0) { const f = S.waitFn; S.waitFn = null; f?.(); } }
    if (S.mode !== 'play') { input.consumeJump?.(); S.fxSpeed = 0; }
    if (S.mode === 'play') {
      S.time += dt;
      S.invuln = Math.max(0, S.invuln - dt);
      S.blinkT = Math.max(0, (S.blinkT || 0) - dt);
      movePlayer(dt);
      pow.update(dt, S.phase === 'forage');
      if (S.phase === 'escape') updateEscape(dt);
    }
    { const pm = S.player.mesh; lines.update(dt, S.mode === 'play' ? S.fxSpeed * (ui.isReducedMotion?.() ? 0.4 : 1) : 0, pm.position, S.player.vel.x, S.player.vel.z, Math.max(1.2, S.player.scale * 2.2)); }
    if (S.mode === 'play' || S.mode === 'card' || S.mode === 'evolving') { updatePrey(dt); updateThreats(dt); }
    if (S.phase === 'escape') updateAsh(dt);
    if (S.mode === 'evolving') {
      S.evolveT += dt;
      const next = stages[S.stageIndex + 1];
      const alt = S.alt;
      const to = alt ? alt.body.scale * 1.15 : (next?.scale || S.player.scale * 1.4) * 1.25;
      const k = Math.min(1, S.evolveT / EVOLVE_S);
      if (alt && !S.altSwapped && k >= 0.5) swapPlayerBody(alt);
      const s = S.player.scale + (to - S.player.scale) * (k * k * (3 - 2 * k));
      S.player.mesh.scale.setScalar(s * (1 + 0.08 * Math.sin(S.evolveT * 30) * (1 - k)));
      S.player.mesh.rotation.y += dt * 9 * (1 - k * 0.6);
      S.player.mesh.visible = true;
      if (S.evolveT >= EVOLVE_S + 0.25) {
        if (alt) { S.player.mesh.scale.setScalar(alt.body.scale); startExtinction(alt); }
        else { S.mode = 'card'; nextStage(); }
      }
    }
    if (S.mode === 'ending') {
      S.player.mesh.rotation.y += dt * 0.8;
      animateCreature(S.player.c, S.t, 0.5, 0, 0, dt);
      updateFx(dt);
    }
    if (S.mode === 'play' && S.player) {
      const pp = S.player.mesh.position;
      let huntDist = Infinity;
      let bossDist = Infinity;
      for (const a of S.threats) {
        if (a.dead) continue;
        const d = a.mesh.position.distanceTo(pp);
        const big = a.def.roar === 'roar_big' || (a.def.scale || 0) >= 1.8;
        const beh = a.def.behavior || 'chase';
        const hunting = beh === 'chase'
          ? (d < (a.def.aggro || 8) && !a.rest)
          : (a.state === 'telegraph' || a.state === 'strike' || a.state === 'mark' || a.state === 'dive');
        if (hunting && big) bossDist = Math.min(bossDist, d);
        if (hunting || (beh === 'chase' && d < (a.def.aggro || 8))) huntDist = Math.min(huntDist, d);
      }
      music.setField({ huntDist, bossDist, danger: S.phase === 'escape', dt });
    }

    // cámara + sombras
    const p = S.player.mesh.position;
    snapToGround();
    cam.update(p, dt, { heightAt: S.arena.heightAt });
    if (S.shake > 0 && !cfg.reduceMotion) { S.shake = Math.max(0, S.shake - dt); camera.position.x += (rand() - 0.5) * S.shake; camera.position.y += (rand() - 0.5) * S.shake; }
    cam.aim();
    lights.follow(p);
    if (blob && getPreset().blobShadows) blob.update([S.player, ...S.prey, ...S.threats.filter((q) => !q.noShadow)], S.arena.heightAt || 0); else blob?.update([]);
    if (S.mode === 'play' || S.mode === 'evolving') {
      const esc = S.phase === 'escape';
      const broke = S.stagePoints <= 0.001;
      ui.update({
        label: esc ? `${(S.esc || S.stage.escape)?.label || '¡Aguanta! '}${Math.max(0, Math.ceil(S.escapeLeft))} s` : `Presas ${S.eats} / ${S.stage.evolveAt}`,
        progress: esc ? 1 - S.escapeLeft / S.escapeTotal : S.eats / S.stage.evolveAt,
        lives: S.lives, maxLives: S.maxLives, score: S.score, time: S.time,
        timer: esc ? S.escapeLeft : false,
        impulse: { cd: S.impulseCD, total: MV.brokeCooldown, broke, bursting: S.bursting, pulse: S.cdPulse > 0 }
      });
      const offer = (S.mode === 'play' && S.phase === 'forage') ? prog.offers(S.stageIndex)[0] : null;
      ui.setOffer(offer ? { id: offer.id, label: offer.button || offer.name, cost: offer.cost, ready: prog.canAfford(offer.id, S.stagePoints), missing: Math.max(0, Math.ceil(offer.cost - S.stagePoints - 1e-6)) } : null);
      const pp = S.player.mesh.position;
      let best = null, bestD = Infinity;
      for (const t of S.threats) {
        if (!t.def?.name || t.dead) continue;
        const d = t.mesh.position.distanceTo(pp);
        if (d < bestD) { bestD = d; best = t; }
      }
      if (best) {
        const v = best.mesh.position.clone().project(camera);
        const off = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
        const rot = Math.atan2(v.y, v.x) * 180 / Math.PI;
        // Las amenazas del kit miran a la izquierda; se reflejan si vienen desde la izquierda de la pantalla.
        const mirror = v.x < 0;
        ui.setThreat({ name: best.def.name, suffix: best.def.suffix || '', visible: true, rot: off ? rot : 0, mirror, stage: S.stageIndex + 1 });
      } else ui.setThreat({ visible: false });
    } else { ui.setThreat({ visible: false }); ui.setOffer(null); }
  }

  input.onConfirm(() => ui.close());
  input.onHotkey?.('KeyT', () => { const o = S.mode === 'play' && S.phase === 'forage' ? prog.offers(S.stageIndex)[0] : null; if (o) buySkill(o.id); });
  ui.bindOffer?.((id) => buySkill(id));

  const api = {
    state: S,
    start() { prologueCard(); },
    title() { titleCard(); },
    skipToStage(i) { ui.close(true); S.score = 0; loadStage(Math.max(0, Math.min(stages.length - 1, i))); S.mode = 'play'; ui.showHud(true); },
    showIntro(i) { openStage(i); },
    addPoints(n) { S.stagePoints += n; },
    forceEvolve() { if (S.stage) { S.eats = S.stage.evolveAt || 5; reachedGoal(); } },
    forceEscape() { if (S.stage?.escape && S.mode === 'play') startEscape(); },
    ending() { endingCheer(); },
    final() { ui.showHud(false); ui.showFinal({ line1: (data.ending||{}).cheer?.text, line2: (data.ending||{}).reveal?.text, cluck: (data.ending||{}).reveal?.cluck, onAgain: restartRun }, (next) => { if (next === 'fact' || next == null) endingFact(); }); },
    dato() { ui.showHud(false); ui.showDatoReal({ text: (data.ending||{}).fact?.text, onAgain: restartRun }, (next) => { if (next === 'sources' || next == null) sourcesCard(titleCard); }); },
    howto() { howtoThenStart(); },

    sources() { sourcesCard(titleCard); },
    cameo() {
      const st = stages.find((s) => s.cameo?.enabled) || stages[1];
      S.mode = 'card';
      ui.showHud(false);
      ui.showCard(cameoCardOpts(st), titleCard);
    },
    setDemo(v) { S.demo = !!v; },
    setPaused(v) { S.paused = !!v; music.setPaused(v); },
    flap() { input.queueJump?.(); },
    jump() { input.queueJump?.(); },
    moves: MV,
    powerups: pow,
    progression: prog,
    buySkill,
    speedLines: lines,
    /** Simula sin dibujar (pruebas de ritmo): avanza `seconds` a 30 Hz, cierra tarjetas y anota tiempos. */
    simulate(seconds, log = []) {
      for (let k = 0; k < seconds * 30; k++) {
        if (ui.cardOpen()) { log.push({ at: +S.time.toFixed(1), mode: S.mode, stage: S.stageIndex, phase: S.phase, lives: S.lives }); ui.close(true); }
        update(1 / 30);
      }
      return log;
    }
  };
  return { update, api };
}
