/**
 * Bucle del juego. Las etapas vienen de data/stages.json (máx. 4 + final):
 *   type 'forage' → come presas (puntos), arranca de depredadores; con
 *                   `evolveAt` puntos evolucionas a la siguiente etapa.
 *   type 'escape' → extinción: esquiva lo que cae durante `escape.seconds`.
 *   ending 'chicken' → fanfarria: te convertiste en pollo.
 * Agregar una etapa = agregar un objeto al JSON; no hay código por etapa.
 * Ganchos: STAGE_TYPES (nuevos tipos), window.__dino (pruebas / video).
 */
import * as THREE from 'three';
import { buildArena } from './arena.js';
import { createCreature, animateCreature } from './creatures.js';
import { sfx } from '../engine/audio.js';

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

export function createGame({ data, scene, camera, cam, lights, sky, blob, ui, input, getPreset, opts = {} }) {
  const rand = mulberry32(opts.seed ?? 20261205);
  const stages = (data.stages || []).slice(0, 4);
  const S = {
    mode: 'title', stageIndex: 0, stage: null, arena: null,
    player: null, prey: [], preds: [], meteors: [], fx: [],
    stagePoints: 0, score: 0, lives: 3, maxLives: 3, energy: 1, invuln: 0,
    time: 0, t: 0, escapeLeft: 0, meteorClock: 0, evolveT: 0, shake: 0,
    knock: new THREE.Vector3(), demo: !!opts.demo
  };
  const world = new THREE.Group();
  scene.add(world);
  const axis = { x: 0, z: 0 };

  // ---------- creación ----------
  function actor(model, scale, extra = {}) {
    const c = createCreature(model, scale, { shadows: !!getPreset().shadows });
    world.add(c.root);
    return { ...extra, c, mesh: c.root, scale, radius: BODY_R * scale, vel: new THREE.Vector3(), target: new THREE.Vector3(), phase: rand() * 6, dead: false, respawn: 0 };
  }
  const randomSpot = (out, minDistFromPlayer = 0) => {
    const R = S.arena.radius - 1.5;
    for (let k = 0; k < 20; k++) {
      const r = Math.sqrt(rand()) * R; const t = rand() * Math.PI * 2;
      out.set(Math.cos(t) * r, 0, Math.sin(t) * r);
      if (!S.player || out.distanceTo(S.player.mesh.position) >= minDistFromPlayer) break;
    }
    return out;
  };

  function clearWorld() {
    for (const o of [...world.children]) world.remove(o);
    S.arena?.dispose?.();
    S.prey = []; S.preds = []; S.meteors = []; S.fx = [];
  }

  function loadStage(i, { keepPlayerScale = false } = {}) {
    clearWorld();
    S.stageIndex = i;
    const st = S.stage = stages[i];
    S.arena = buildArena(st, getPreset(), rand);
    world.add(S.arena.group);
    sky.set(st.arena?.skyTop || '#6fb4e8', st.arena?.skyHorizon || '#f4dcb4');
    const prevScale = S.player?.scale;
    S.player = actor(st.model, keepPlayerScale && prevScale ? prevScale : st.scale, { isPlayer: true });
    S.player.mesh.position.set(0, 0, 4);
    S.player.mesh.rotation.y = 0;
    for (const p of st.prey || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p });
      randomSpot(a.mesh.position, 4); a.target.copy(a.mesh.position);
      S.prey.push(a);
    }
    for (const p of st.predators || []) for (let k = 0; k < (p.count || 0); k++) {
      const a = actor(p, p.scale, { def: p });
      randomSpot(a.mesh.position, 12); a.target.copy(a.mesh.position);
      S.preds.push(a);
    }
    S.stagePoints = 0;
    S.maxLives = S.lives = st.lives || 3;
    S.energy = 1; S.invuln = 0; S.knock.set(0, 0, 0);
    S.escapeLeft = st.escape?.seconds || 0;
    S.meteorClock = 0;
    ui.setStage(st);
    cam.setZoom(0.75 + st.scale * 0.45);
    cam.snap(S.player.mesh.position);
    lights.follow(S.player.mesh.position);
  }

  // ---------- flujo de tarjetas ----------
  function introCard(i) {
    const st = stages[i];
    S.mode = 'card';
    ui.showHud(false);
    ui.showCard({
      kicker: st.title, title: st.species, sub: st.era, text: st.intro,
      extra: st.type === 'escape' ? `¡Aguanta ${st.escape?.seconds || 0} segundos!` : `Meta: ${st.evolveAt} puntos para evolucionar`,
      button: '¡Vamos!', variant: st.type
    }, () => { S.mode = 'play'; ui.showHud(true); });
  }

  function titleCard() {
    const t = data.title || {};
    S.mode = 'card';
    ui.showHud(false);
    ui.showCard({ kicker: t.subtitle, title: t.title, text: t.text, extra: 'Mover: WASD / flechas · Correr: Shift\nEn el celu: joystick + botón Correr', button: t.button || 'Jugar', variant: 'title' },
      () => { S.time = 0; S.score = 0; loadStage(0); introCard(0); });
  }

  function evolve() {
    S.mode = 'evolving';
    S.evolveT = 0;
    sfx.evolve();
    ui.banner('¡Evolucionaste!', 1500);
  }

  function nextStage() {
    const i = S.stageIndex + 1;
    if (i >= stages.length) return ending();
    loadStage(i);
    introCard(i);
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
      const escape = S.stage.type === 'escape';
      ui.showCard({ kicker: S.stage.title, title: escape ? '¡Uf, casi!' : '¡Te comieron!', text: 'Pasa en la naturaleza. Inténtalo de nuevo.', button: 'Reintentar', variant: 'dead' },
        () => { loadStage(S.stageIndex); S.mode = 'play'; ui.showHud(true); });
    } else ui.banner(`¡Auch! Te quedan ${S.lives}`, 900);
  }

  function ending() {
    clearWorld();
    const e = data.ending || {};
    S.mode = 'ending';
    S.arena = buildArena({ id: 'final', arena: { radius: 12, ground: '#8fb25c' } }, getPreset(), rand);
    world.add(S.arena.group);
    sky.set('#7cc0f0', '#fde9c4');
    S.player = actor(e.model || { shape: 'chicken', color: '#fbf6ec' }, 1.6, { isPlayer: true });
    S.player.mesh.position.set(0, 0, 0);
    spawnConfetti();
    cam.setZoom(0.9);
    lights.follow(S.player.mesh.position);
    sfx.fanfare();
    ui.showHud(false);
    const mm = Math.floor(S.time / 60); const ss = String(Math.floor(S.time % 60)).padStart(2, '0');
    ui.showCard({ kicker: e.title, title: e.subtitle, text: e.text, extra: `Puntaje: ${S.score} · Tiempo: ${mm}:${ss}`, button: e.button || 'Jugar de nuevo', variant: 'ending' },
      () => { S.time = 0; S.score = 0; loadStage(0); introCard(0); });
  }

  function spawnConfetti() {
    const n = 160;
    const geo = new THREE.PlaneGeometry(0.12, 0.2);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: false });
    const m = new THREE.InstancedMesh(geo, mat, n);
    const cols = [0xf25c54, 0xf7b267, 0x70c1b3, 0x5e60ce, 0xffe066];
    const parts = [];
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      parts.push({ x: (rand() - 0.5) * 10, y: 4 + rand() * 8, z: (rand() - 0.5) * 10, v: 0.8 + rand() * 1.4, r: rand() * 6, s: 1 + rand() * 3 });
      m.setColorAt(i, col.setHex(cols[i % cols.length]));
    }
    m.frustumCulled = false;
    world.add(m);
    S.fx.push({ kind: 'confetti', m, parts, d: new THREE.Object3D() });
  }

  // ---------- meteoritos (etapa escape) ----------
  const warnGeo = new THREE.RingGeometry(0.75, 1, 28).rotateX(-Math.PI / 2);
  const rockGeo = new THREE.IcosahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a2a24, emissive: 0xff5a1a, emissiveIntensity: 0.9, roughness: 1, flatShading: true });
  function spawnMeteor() {
    const e = S.stage.escape || {};
    const p = S.player.mesh.position;
    const pos = new THREE.Vector3(p.x + (rand() - 0.5) * 9, 0, p.z + (rand() - 0.5) * 9);
    const lim = S.arena.radius - 1;
    if (pos.length() > lim) pos.setLength(lim);
    const r = e.meteorRadius || 1.5;
    const warn = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.8, depthWrite: false }));
    warn.scale.setScalar(r); warn.position.copy(pos).setY(0.04);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.castShadow = !!getPreset().shadows;
    rock.scale.setScalar(r * 0.8);
    world.add(warn, rock);
    S.meteors.push({ pos, r, t: 0, warnT: e.warn || 1, warn, rock });
  }

  // ---------- update ----------
  const tmp = new THREE.Vector3();
  const dir = new THREE.Vector3();

  function steerDemo() {
    const p = S.player.mesh.position;
    let best = null; let bd = Infinity;
    for (const a of S.prey) { if (a.dead) continue; const d = a.mesh.position.distanceToSquared(p); if (d < bd) { bd = d; best = a; } }
    dir.set(0, 0, 0);
    if (best) dir.subVectors(best.mesh.position, p).setY(0).normalize();
    for (const q of S.preds) {
      const d = q.mesh.position.distanceTo(p);
      if (d < 6) dir.add(tmp.subVectors(p, q.mesh.position).setY(0).normalize().multiplyScalar(2.2 * (6 - d) / 6));
    }
    for (const m of S.meteors) {
      const d = m.pos.distanceTo(p);
      if (d < m.r + 1.2) dir.add(tmp.subVectors(p, m.pos).setY(0).normalize().multiplyScalar(2));
    }
    if (S.stage.type === 'escape' && !S.meteors.length) dir.set(Math.sin(S.t * 0.7), 0, Math.cos(S.t * 0.9));
    if (p.length() > S.arena.radius - 3) dir.add(tmp.copy(p).negate().normalize());
    const l = Math.hypot(dir.x, dir.z) || 1;
    axis.x = dir.x / l; axis.z = dir.z / l;
    return S.preds.some((q) => q.mesh.position.distanceTo(p) < 5) || S.meteors.length > 0;
  }

  function movePlayer(dt) {
    const pl = S.player;
    let wantRun;
    if (S.demo) wantRun = steerDemo(); else { input.axis(axis); wantRun = input.running(); }
    const moving = axis.x || axis.z;
    const run = wantRun && moving && S.energy > 0.02;
    S.energy = Math.max(0, Math.min(1, S.energy + (run ? -0.38 : 0.22) * dt));
    const sp = run ? S.stage.runSpeed : S.stage.speed;
    pl.vel.set(axis.x * sp, 0, axis.z * sp);
    pl.mesh.position.addScaledVector(pl.vel, dt).addScaledVector(S.knock, dt);
    S.knock.multiplyScalar(Math.exp(-6 * dt));
    const lim = S.arena.radius - pl.radius;
    if (pl.mesh.position.length() > lim) pl.mesh.position.setLength(lim);
    if (moving) {
      const yaw = Math.atan2(-axis.x, -axis.z);
      let d = yaw - pl.mesh.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      pl.mesh.rotation.y += d * Math.min(1, 12 * dt);
    }
    animateCreature(pl.c, S.t, Math.hypot(pl.vel.x, pl.vel.z) / (S.stage.runSpeed || 6), 0);
    pl.mesh.visible = S.invuln <= 0 || Math.floor(S.invuln * 12) % 2 === 0;
  }

  function wander(a, dt, speed, R) {
    if (a.mesh.position.distanceToSquared(a.target) < 0.6 || rand() < dt * 0.2) randomSpot(a.target);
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
      let sp = a.def.speed * 0.6;
      let v;
      if (d < 2.4 + S.player.scale) { v = dir.subVectors(a.mesh.position, pp).setY(0).normalize(); sp = a.def.speed * 0.85; } else v = wander(a, dt);
      a.mesh.position.addScaledVector(v, sp * dt);
      const lim = S.arena.radius - a.radius;
      if (a.mesh.position.length() > lim) { a.mesh.position.setLength(lim); randomSpot(a.target); }
      face(a, v, dt);
      animateCreature(a.c, S.t, sp / 3, a.phase);
      if (S.mode === 'play' && d < (a.radius + S.player.radius) * 0.95) {
        a.dead = true; a.mesh.visible = false; a.respawn = 1.8;
        S.stagePoints += a.def.points || 1; S.score += (a.def.points || 1) * 10;
        sfx.eat();
        if (S.stage.type === 'forage' && S.stagePoints >= S.stage.evolveAt) evolve();
      }
    }
  }

  function updatePreds(dt) {
    const pp = S.player.mesh.position;
    for (const a of S.preds) {
      const d = a.mesh.position.distanceTo(pp);
      let v; let sp;
      a.rest = Math.max(0, (a.rest || 0) - dt);
      if (d < (a.def.aggro || 8) && S.mode === 'play' && !a.rest) { v = dir.subVectors(pp, a.mesh.position).setY(0).normalize(); sp = a.def.speed; } else { v = wander(a, dt); sp = a.def.speed * 0.4; }
      a.mesh.position.addScaledVector(v, sp * dt);
      const lim = S.arena.radius - a.radius;
      if (a.mesh.position.length() > lim) a.mesh.position.setLength(lim);
      face(a, v, dt);
      animateCreature(a.c, S.t, sp / 4, a.phase);
      // tras morder, el depredador descansa un rato (no persigue)
      if (d < (a.radius + S.player.radius) * 0.85 && S.invuln <= 0 && S.mode === 'play') { hurt(a.mesh.position); a.rest = 2.2; }
    }
    // separación simple entre depredadores
    for (let i = 0; i < S.preds.length; i++) for (let j = i + 1; j < S.preds.length; j++) {
      const A = S.preds[i].mesh.position; const B = S.preds[j].mesh.position;
      const min = S.preds[i].radius + S.preds[j].radius;
      tmp.subVectors(A, B).setY(0); const l = tmp.length();
      if (l > 0 && l < min) { tmp.multiplyScalar((min - l) / (2 * l)); A.add(tmp); B.sub(tmp); }
    }
  }

  function updateEscape(dt) {
    const e = S.stage.escape || {};
    S.escapeLeft -= dt;
    S.meteorClock += dt;
    if (S.meteorClock >= (e.meteorEvery || 0.6)) { S.meteorClock = 0; spawnMeteor(); }
    for (let i = S.meteors.length - 1; i >= 0; i--) {
      const m = S.meteors[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.warnT);
      m.rock.position.set(m.pos.x + (1 - k) * 6, (1 - k) * 22, m.pos.z - (1 - k) * 10);
      m.warn.material.opacity = 0.35 + 0.5 * Math.abs(Math.sin(m.t * 10));
      if (k >= 1) {
        if (S.player.mesh.position.distanceTo(m.pos) < m.r + S.player.radius * 0.6) hurt(m.pos);
        S.shake = Math.max(S.shake, 0.15);
        sfx.rumble();
        world.remove(m.warn, m.rock);
        m.warn.material.dispose();
        S.meteors.splice(i, 1);
      }
    }
    if (S.escapeLeft <= 0 && S.mode === 'play') {
      S.score += 100;
      for (const m of S.meteors) world.remove(m.warn, m.rock);
      S.meteors = [];
      S.mode = 'evolving'; S.evolveT = 0; sfx.evolve(); ui.banner('¡Sobreviviste!', 1500);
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
    if (S.mode === 'title' || !S.player) return;
    if (S.mode === 'play') {
      S.time += dt;
      S.invuln = Math.max(0, S.invuln - dt);
      movePlayer(dt);
      if (S.stage.type === 'escape') updateEscape(dt);
    }
    if (S.mode === 'play' || S.mode === 'card' || S.mode === 'evolving') { updatePrey(dt); updatePreds(dt); }
    if (S.mode === 'evolving') {
      S.evolveT += dt;
      const next = stages[S.stageIndex + 1];
      const to = (next?.scale || S.player.scale * 1.4) * 1.25;
      const k = Math.min(1, S.evolveT / EVOLVE_S);
      const s = S.player.scale + (to - S.player.scale) * (k * k * (3 - 2 * k));
      S.player.mesh.scale.setScalar(s * (1 + 0.08 * Math.sin(S.evolveT * 30) * (1 - k)));
      S.player.mesh.rotation.y += dt * 9 * (1 - k * 0.6);
      S.player.mesh.visible = true;
      if (S.evolveT >= EVOLVE_S + 0.25) nextStage();
    }
    if (S.mode === 'ending') {
      S.player.mesh.rotation.y += dt * 0.8;
      animateCreature(S.player.c, S.t, 0.5, 0);
      updateFx(dt);
    }
    // cámara + sombras
    const p = S.player.mesh.position;
    cam.update(p, dt);
    if (S.shake > 0) { S.shake = Math.max(0, S.shake - dt); camera.position.x += (rand() - 0.5) * S.shake; camera.position.y += (rand() - 0.5) * S.shake; }
    lights.follow(p);
    if (blob && getPreset().blobShadows) blob.update([S.player, ...S.prey, ...S.preds]); else blob?.update([]);
    if (S.mode === 'play' || S.mode === 'evolving') {
      const escape = S.stage.type === 'escape';
      ui.update({
        label: escape ? `¡Aguanta! ${Math.max(0, Math.ceil(S.escapeLeft))} s` : `Puntos ${S.stagePoints} / ${S.stage.evolveAt}`,
        progress: escape ? 1 - S.escapeLeft / (S.stage.escape?.seconds || 1) : S.stagePoints / S.stage.evolveAt,
        lives: S.lives, maxLives: S.maxLives, score: S.score, time: S.time, energy: S.energy
      });
    }
  }

  input.onConfirm(() => ui.close());

  /** Gancho de pruebas / video. */
  const api = {
    state: S,
    start() { titleCard(); },
    skipToStage(i) { ui.close(); S.score = 0; loadStage(Math.max(0, Math.min(stages.length - 1, i))); S.mode = 'play'; ui.showHud(true); },
    showIntro(i) { loadStage(i); introCard(i); },
    addPoints(n) { S.stagePoints += n; if (S.stage?.type === 'forage' && S.stagePoints >= S.stage.evolveAt && S.mode === 'play') evolve(); },
    forceEvolve() { if (S.stage) { S.stagePoints = S.stage.evolveAt; evolve(); } },
    ending() { ending(); },
    setDemo(v) { S.demo = !!v; },
    /** Simula sin dibujar (pruebas de ritmo): avanza `seconds` a 30 Hz, cierra tarjetas y anota tiempos por etapa. */
    simulate(seconds, log = []) {
      for (let k = 0; k < seconds * 30; k++) {
        if (ui.cardOpen()) { log.push({ at: +S.time.toFixed(1), mode: S.mode, stage: S.stageIndex, lives: S.lives }); ui.close(true); }
        update(1 / 30);
      }
      return log;
    }
  };
  return { update, api };
}
