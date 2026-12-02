/**
 * Bucle del juego. Todo sale de data/stages.json (4 etapas + final):
 *   etapa forage  → come presas (puntos), esquiva amenazas; con `evolveAt` puntos evolucionas.
 *   stage.escape  → tras la meta, fase de escape (asteroide K-Pg): cielo naranja, ceniza, impactos.
 *   threats[].behavior: 'chase' | 'lurker' (golpea desde el agua) | 'swoop' (pica desde el aire).
 *   ending        → fanfarria → silencio → gallina → dato real → créditos.
 * Agregar una etapa = agregar un objeto al JSON. Ajustes de ciencia/redacción: data.settings.
 * Ganchos: window.__dino (pruebas / video).
 */
import * as THREE from 'three';
import { buildArena } from './arena.js?v=315faec-music';
import { createCreature, animateCreature } from './creatures.js?v=315faec-music';
import { sfx, music } from '../engine/audio.js?v=315faec-music';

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

const BODY_R = 0.42; // radio de colisión por unidad de escala
const EVOLVE_S = 1.6;
const CARD_LOCK = 3000; // ui-guidelines: «Continuar» disponible tras 3 s

export function createGame({ data, scene, camera, cam, lights, sky, blob, ui, input, getPreset, opts = {} }) {
  const rand = mulberry32(opts.seed ?? 20261205);
  const stages = (data.stages || []).slice(0, 4);
  const cfg = data.settings || {};
  const relation = cfg.wording?.relation || 'Convivió con';
  const asteroid = (cfg.kpgCause || 'asteroid') !== 'volcano';
  const S = {
    mode: 'title', phase: 'forage', stageIndex: 0, stage: null, arena: null,
    player: null, prey: [], threats: [], meteors: [], marks: [], fx: [], ash: null,
    stagePoints: 0, score: 0, lives: 3, maxLives: 3, energy: 1, invuln: 0,
    time: 0, t: 0, escapeLeft: 0, meteorClock: 0, evolveT: 0, shake: 0, stepClock: 0, eats: 0, wait: 0, waitFn: null,
    airborne: false, flapVy: 0, flapBoost: 0, flapCD: 0, flapT: 0,
    knock: new THREE.Vector3(), demo: !!opts.demo, paused: false,
    sky: { top: new THREE.Color(), hor: new THREE.Color(), toTop: new THREE.Color(), toHor: new THREE.Color(), k: 1, dur: 3 }
  };
  const world = new THREE.Group();
  scene.add(world);
  const axis = { x: 0, z: 0 };
  const tmp = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const srcLabel = (ids = []) => ids.map((id) => data.sources?.[id]?.short).filter(Boolean);

  // ---------- creación ----------
  function actor(model, scale, extra = {}) {
    const c = createCreature(model, scale, { shadows: !!getPreset().shadows });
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
  const colorOf = (hex, c) => c.set(hex);

  /**
   * Colisión con el terreno: si la arena tiene relieve (`arena.heightAt`, etapa 1), los bichos
   * que van por el suelo pisan la altura del terreno. Voladores (altura propia) y el lurker no.
   */
  function groundY(x = 0, z = 0) {
    return S.arena?.heightAt ? S.arena.heightAt(x, z) : 0;
  }
  function snapToGround() {
    const put = (a) => { if (a && !a.dead) a.mesh.position.y = groundY(a.mesh.position.x, a.mesh.position.z); };
    if (!S.airborne) put(S.player);
    for (const a of S.prey) put(a);
    for (const a of S.threats) { const b = a.def?.behavior; if (b !== 'swoop' && b !== 'lurker') put(a); }
  }

  function clearWorld() {
    for (const o of [...world.children]) world.remove(o);
    S.arena?.dispose?.();
    S.prey = []; S.threats = []; S.meteors = []; S.marks = []; S.fx = []; S.ash = null;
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
    S.arena = buildArena(st, getPreset(), rand, { scene, camera, lights, sky, getPreset, getPlayerPos: () => S.player?.mesh.position || null });
    world.add(S.arena.group);
    cam.setRig(S.arena.cameraRig || null);
    setSky(st.arena?.skyTop || '#6fb4e8', st.arena?.skyHorizon || '#f4dcb4');
    S.player = actor(st.model, st.scale, { isPlayer: true });
    S.player.mesh.position.set(0, 0, Math.max(4, minZ() + 6));
    snapToGround();
    for (const p of st.prey || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p });
      randomSpot(a.mesh.position, 4); a.target.copy(a.mesh.position);
      S.prey.push(a);
    }
    for (const p of st.threats || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p, state: 'idle', stT: 0, rest: 0, roarT: 0, alt: 0 });
      if (p.behavior === 'lurker') {
        a.mesh.position.set(0, -1.4, (S.arena.waterEdge ?? -8) - 3.2); a.noShadow = true;
      } else if (p.behavior === 'swoop') {
        a.mesh.position.set(8, 7, -6); a.state = 'circle'; a.stT = 2.5; a.noShadow = false; a.yShadow = true;
      } else { randomSpot(a.mesh.position, 12); a.target.copy(a.mesh.position); }
      S.threats.push(a);
    }
    snapToGround();
    S.stagePoints = 0;
    S.maxLives = S.lives = st.lives || 3;
    S.energy = 1; S.invuln = 0; S.knock.set(0, 0, 0);
    S.airborne = false; S.flapVy = 0; S.flapBoost = 0; S.flapCD = 0; S.flapT = 0;
    S.escapeLeft = 0; S.meteorClock = 0; S.eats = 0;
    ui.setStage({ ...st, n: i + 1 }, stages.length);
    cam.setZoom(0.75 + st.scale * 0.45);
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
      ui.showBridge({ text: st.bridge, lock: 2000 }, showCard);
    } else showCard();
  }

  function sourcesCard(back) {
    S.mode = 'card';
    ui.showHud(false);
    ui.showSources(back);
  }

  function howtoThenStart() {
    S.mode = 'card';
    ui.showHowto(() => { S.time = 0; S.score = 0; openStage(0); });
  }

  function titleCard() {
    S.mode = 'title';
    music.play('menu');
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
      S.phase = 'escape';
      S.escapeLeft = e.seconds || 10; S.meteorClock = 0;
      for (const a of S.prey) { a.dead = true; a.mesh.visible = false; a.respawn = 1e9; }
      setSky(e.skyTop || '#6a2c1e', e.skyHorizon || '#e98a46', false, 3);
      S.arena.addVolcano?.({ prominent: !asteroid });
      makeAsh();
      music.setDanger(true);
      music.play(e.music || 'escape');
      S.mode = 'play'; ui.showHud(true);
    });
  }

  function makeAsh() {
    const n = getPreset().shadows ? 260 : 120;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rand() - 0.5) * 30; pos[i * 3 + 1] = rand() * 14; pos[i * 3 + 2] = (rand() - 0.5) * 30; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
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
    for (let i = 0; i < n; i++) {
      pos[i * 3 + 1] -= (1.2 + (i % 5) * 0.25) * dt;
      pos[i * 3] += (0.5 + Math.sin(S.t + i) * 0.2) * dt;
      if (pos[i * 3 + 1] < 0) { pos[i * 3 + 1] = 13 + rand(); pos[i * 3] = p.x + (rand() - 0.5) * 30; pos[i * 3 + 2] = p.z + (rand() - 0.5) * 30; }
      if (pos[i * 3] - p.x > 15) pos[i * 3] -= 30;
    }
    pts.geometry.attributes.position.needsUpdate = true;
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
      ui.showCard({ kicker: prev.cameo.kicker, title: prev.cameo.title, text: prev.cameo.text, sources: srcLabel(prev.cameo.sources), button: 'Continuar', variant: 'cameo', lock: CARD_LOCK }, go);
    } else go();
  }

  function hurt(from) {
    if (S.invuln > 0 || S.mode !== 'play') return;
    S.lives -= 1;
    S.stagePoints = Math.max(0, S.stagePoints - 1);
    S.invuln = 1.6;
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
  const rockGeo = new THREE.IcosahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, emissive: 0xff5a1a, emissiveIntensity: 0.9, roughness: 1, flatShading: true });
  function spawnMeteor() {
    const e = S.stage.escape || {};
    const p = S.player.mesh.position;
    const pos = new THREE.Vector3(p.x + (rand() - 0.5) * 9, 0, p.z + (rand() - 0.5) * 9);
    if (pos.length() > S.arena.radius - 1) pos.setLength(S.arena.radius - 1);
    pos.z = Math.max(pos.z, minZ() + 1.5);
    const r = e.meteorRadius || 1.5;
    const warn = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.8, depthWrite: false }));
    warn.scale.setScalar(r); warn.position.copy(pos).setY(0.07);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.castShadow = !!getPreset().shadows; rock.scale.setScalar(r * 0.8);
    world.add(warn, rock);
    S.meteors.push({ pos, r, t: 0, warnT: e.warn || 1, warn, rock });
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

  function movePlayer(dt) {
    const pl = S.player;
    let wantRun;
    if (S.demo) wantRun = steerDemo(); else { input.axis(axis); cam.applyAxis(axis); wantRun = input.running(); }
    const moving = axis.x || axis.z;
    const run = wantRun && moving && S.energy > 0.02;
    S.energy = Math.max(0, Math.min(1, S.energy + (run ? -0.38 : 0.22) * dt));
    const sp = run ? S.stage.runSpeed : S.stage.speed;
    pl.vel.set(axis.x * sp, 0, axis.z * sp);
    // Aleteo (solo etapa 2): salto corto + planeo y un empujón para escapar.
    const canFlap = (S.stageIndex === 1) && S.mode === 'play';
    S.flapCD = Math.max(0, S.flapCD - dt);
    S.flapT = Math.max(0, S.flapT - dt);
    const queued = input.consumeFlap?.() || false;
    const wantFlap = canFlap && S.time > 0.3 && (queued || (S.demo && S.threats.some((q) => q.mesh.position.distanceTo(pl.mesh.position) < 4.6) && S.flapCD <= 0 && !S.airborne));
    if (wantFlap && !S.airborne && S.flapCD <= 0) {
      S.airborne = true;
      S.flapVy = 6.4;
      S.flapBoost = 8.2;
      S.flapT = 0.62;
      S.flapCD = 0.72;
      S.invuln = Math.max(S.invuln, 0.42);
      S.energy = Math.max(0, S.energy - 0.08);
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
    let turn = 0;
    if (moving) {
      const yaw = Math.atan2(-axis.x, -axis.z);
      let d = yaw - pl.mesh.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      pl.mesh.rotation.y += d * Math.min(1, 12 * dt);
      turn = Math.max(-1, Math.min(1, d));
      S.stepClock -= dt;
      if (S.stepClock <= 0) { sfx.step(0.6); S.stepClock = run ? 0.17 : 0.28; }
    }
    animateCreature(pl.c, S.t, Math.hypot(pl.vel.x, pl.vel.z) / (S.stage.runSpeed || 6), 0, turn);
    pl.mesh.visible = S.invuln <= 0 || Math.floor(S.invuln * 12) % 2 === 0;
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
        if (a.respawn <= 0) { a.dead = false; a.mesh.visible = true; randomSpot(a.mesh.position, 7); a.target.copy(a.mesh.position); }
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
        animateCreature(a.c, S.t, sp / 3, a.phase);
      } else animateCreature(a.c, S.t, 0, a.phase);
      if (S.mode === 'play' && S.phase === 'forage' && d < (a.radius + S.player.radius) * 0.95) {
        a.dead = true; a.mesh.visible = false; a.respawn = 1.8;
        const pts = (a.def.points || 1) * 10;
        S.stagePoints += a.def.points || 1; S.score += pts;
        sfx.eat(); S.eats += 1;
        if (ui.floatPoints) {
          const v = a.mesh.position.clone().project(camera);
          ui.floatPoints((v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, `+${pts}`);
        }
        if (S.stageIndex === stages.length - 1 && S.eats % 3 === 0) sfx.cluck();
        if (S.stagePoints >= S.stage.evolveAt) reachedGoal();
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
    m.scale.setScalar(r); m.position.copy(pos).setY(0.08);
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
        animateCreature(a.c, S.t, 0.35, a.phase);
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
          if (a.stT <= 0 && S.mode === 'play') { a.state = 'mark'; a.stT = 1.2; a.markPos = pp.clone().setY(0); a.mk = addMark(a.markPos, 1.5, 0xff4b2b); roar(a); }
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
          if (a.stT <= 0) { a.state = 'circle'; a.stT = 2.4; }
        }
        animateCreature(a.c, S.t, 0.6, a.phase);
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
      animateCreature(a.c, S.t, sp / 4, a.phase);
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
    const e = S.stage.escape || {};
    S.escapeLeft -= dt;
    S.meteorClock += dt;
    if (S.escapeLeft > 1.2 && S.meteorClock >= (e.meteorEvery || 0.6)) { S.meteorClock = 0; spawnMeteor(); }
    for (let i = S.meteors.length - 1; i >= 0; i--) {
      const m = S.meteors[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.warnT);
      m.rock.position.set(m.pos.x + (1 - k) * 6, (1 - k) * 22, m.pos.z - (1 - k) * 10);
      m.warn.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(m.t * 10));
      if (k >= 1) {
        if (S.mode === 'play' && S.player.mesh.position.distanceTo(m.pos) < m.r + S.player.radius * 0.6) hurt(m.pos);
        S.shake = Math.max(S.shake, 0.15);
        sfx.lavaBurst();
        world.remove(m.warn, m.rock);
        m.warn.material.dispose();
        S.meteors.splice(i, 1);
      }
    }
    if (S.escapeLeft <= 0 && S.mode === 'play') {
      S.score += 100;
      for (const m of S.meteors) world.remove(m.warn, m.rock);
      S.meteors = [];
      S.mode = 'evolving'; S.evolveT = 0; sfx.evolve(); music.duck(); ui.banner('¡Sobreviviste!', 1500);
    }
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
    if (S.paused) { cam.update(S.player?.mesh.position || new THREE.Vector3(), dt, { heightAt: S.arena?.heightAt }); return; }
    if (S.mode === 'title' || !S.player) return;
    if (S.wait > 0) { S.wait -= dt; if (S.wait <= 0) { const f = S.waitFn; S.waitFn = null; f?.(); } }
    if (S.mode === 'play') {
      S.time += dt;
      S.invuln = Math.max(0, S.invuln - dt);
      movePlayer(dt);
      if (S.phase === 'escape') updateEscape(dt);
    }
    if (S.mode === 'play' || S.mode === 'card' || S.mode === 'evolving') { updatePrey(dt); updateThreats(dt); }
    if (S.phase === 'escape') updateAsh(dt);
    if (S.mode === 'evolving') {
      S.evolveT += dt;
      const next = stages[S.stageIndex + 1];
      const to = (next?.scale || S.player.scale * 1.4) * 1.25;
      const k = Math.min(1, S.evolveT / EVOLVE_S);
      const s = S.player.scale + (to - S.player.scale) * (k * k * (3 - 2 * k));
      S.player.mesh.scale.setScalar(s * (1 + 0.08 * Math.sin(S.evolveT * 30) * (1 - k)));
      S.player.mesh.rotation.y += dt * 9 * (1 - k * 0.6);
      S.player.mesh.visible = true;
      if (S.evolveT >= EVOLVE_S + 0.25) { S.mode = 'card'; nextStage(); }
    }
    if (S.mode === 'ending') {
      S.player.mesh.rotation.y += dt * 0.8;
      animateCreature(S.player.c, S.t, 0.5, 0);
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
      ui.update({
        label: esc ? `${S.stage.escape?.label || '¡Aguanta! '}${Math.max(0, Math.ceil(S.escapeLeft))} s` : `Presas ${S.stagePoints} / ${S.stage.evolveAt}`,
        progress: esc ? 1 - S.escapeLeft / (S.stage.escape?.seconds || 1) : S.stagePoints / S.stage.evolveAt,
        lives: S.lives, maxLives: S.maxLives, score: S.score, time: S.time, energy: S.energy,
        timer: esc ? S.escapeLeft : false
      });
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
    } else ui.setThreat({ visible: false });
  }

  input.onConfirm(() => ui.close());

  const api = {
    state: S,
    start() { titleCard(); },
    skipToStage(i) { ui.close(true); S.score = 0; loadStage(Math.max(0, Math.min(stages.length - 1, i))); S.mode = 'play'; ui.showHud(true); },
    showIntro(i) { openStage(i); },
    addPoints(n) { S.stagePoints += n; if (S.stagePoints >= S.stage.evolveAt) reachedGoal(); },
    forceEvolve() { if (S.stage) { S.stagePoints = S.stage.evolveAt; reachedGoal(); } },
    forceEscape() { if (S.stage?.escape && S.mode === 'play') startEscape(); },
    ending() { endingCheer(); },
    final() { ui.showHud(false); ui.showFinal({ line1: (data.ending||{}).cheer?.text, line2: (data.ending||{}).reveal?.text, cluck: (data.ending||{}).reveal?.cluck, onAgain: restartRun }, (next) => { if (next === 'fact' || next == null) endingFact(); }); },
    dato() { ui.showHud(false); ui.showDatoReal({ text: (data.ending||{}).fact?.text, onAgain: restartRun }, (next) => { if (next === 'sources' || next == null) sourcesCard(titleCard); }); },
    howto() { howtoThenStart(); },

    sources() { sourcesCard(titleCard); },
    setDemo(v) { S.demo = !!v; },
    setPaused(v) { S.paused = !!v; music.setPaused(v); },
    flap() { input.queueFlap?.(); },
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
