/**
 * Arena de cada etapa, por tema (stages.json → arena.theme):
 *   ischigualasto, archipelago, coast, bamboo  Etapas 1–4 (ver arenaScenery.js): terreno por capas, flora, cielo, día/noche, agua, colisiones
 *   (abajo quedan las versiones simples anteriores, que solo usa la escena final)
 *   alluvial    (versión simple anterior de la etapa 1) llanura aluvial: ocre, coníferas, helechos, río y volcanes lejanos (Ischigualasto)
 *   archipelago isla de arena rodeada de laguna turquesa, cícadas, rocas, pterosaurios de fondo (Solnhofen)
 *   coast       playa con mar somero de un lado (zona del Mosasaurus), palmeras (Maastrichtiano)
 *   bamboo      bosque de bambú con claro de cultivo (sudeste asiático, Holoceno)
 * El suelo lleva textura procedural (canvas 512, mipmaps); el decorado va instanciado
 * (pocos draw calls). `arena.minZ` limita al jugador (agua); `arena.update(t)` anima fondo.
 */
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/jsm/utils/BufferGeometryUtils.js?v=315faec-music';
import { buildLandscapeArena, SCENERY_THEMES } from './arenaScenery.js?v=315faec-music';

function groundTexture(hex, rand, repeat = 6) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const base = new THREE.Color(hex);
  g.fillStyle = `#${base.getHexString()}`;
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) {
    const c = base.clone().offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12);
    g.fillStyle = `#${c.getHexString()}`;
    g.globalAlpha = 0.35 + rand() * 0.4;
    const r = 2 + rand() * 9;
    g.beginPath(); g.arc(rand() * N, rand() * N, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function instanced(geo, mat, count, place, shadows) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) { place(d, i); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
  m.castShadow = shadows; m.receiveShadow = false;
  return m;
}

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...extra });
const ringPos = (rand, rMin, rMax) => { const r = rMin + rand() * (rMax - rMin); const t = rand() * Math.PI * 2; return [Math.cos(t) * r, Math.sin(t) * r]; };

function conifer() {
  const parts = [0, 1, 2].map((i) => new THREE.ConeGeometry(1.5 - i * 0.3, 2.4, 7).translate(0, 2.2 + i * 1.4, 0));
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false);
  g.deleteAttribute('uv');
  return g;
}
function palmCrown() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.ConeGeometry(0.13, 1.5, 5).translate(0, 0.75, 0).rotateZ(-(Math.PI / 2 + 0.45)).rotateY((i / 6) * Math.PI * 2);
    parts.push(c.index ? c.toNonIndexed() : c);
  }
  const g = mergeGeometries(parts, false); g.deleteAttribute('uv'); return g;
}

function addVolcano(parent, { x, z, scale = 1, glow = 0.5, color = 0x4a3b36 }) {
  const v = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(14, 16, 18, 1, true), std(color, { roughness: 1, flatShading: true }));
  cone.position.y = 8;
  const lava = new THREE.Mesh(new THREE.CircleGeometry(3.2, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a1a, fog: false }));
  lava.position.y = 15.3; lava.material.color.multiplyScalar(glow * 2);
  v.add(cone, lava);
  v.position.set(x, 0, z); v.scale.setScalar(scale);
  parent.add(v);
  return v;
}

export function buildArena(stage, preset, rand, ctx) {
  // Etapas 1–4: paisaje completo por época (terreno por capas, flora instanciada, cielo, día/noche, agua, colisiones).
  // La escena final (sin cielo ni luces propias) usa la versión simple de abajo.
  if (ctx?.sky && SCENERY_THEMES.includes(stage.arena?.theme)) return buildLandscapeArena(stage.arena.theme, stage, preset, rand, ctx);
  const a = stage.arena || {};
  const theme = a.theme || 'alluvial';
  const R = a.radius || 20;
  const group = new THREE.Group();
  group.name = `arena-${stage.id}`;
  const shadows = !!preset.shadows;
  const disposables = [];
  const updaters = [];
  const out = { group, radius: R, minZ: -Infinity, waterEdge: null, volcano: null, update(t, dt) { for (const u of updaters) u(t, dt); }, dispose() { disposables.forEach((d) => d.dispose?.()); } };

  const tex = groundTexture(a.ground || '#8a7a4e', rand);
  disposables.push(tex);
  const groundR = theme === 'archipelago' ? R + 3.5 : R + 32;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(groundR, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = shadows;
  group.add(ground);

  // agua (laguna / mar / río)
  const waterMat = new THREE.MeshStandardMaterial({ color: a.water?.color || '#3fb6b0', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.88 });
  disposables.push(waterMat);
  if (theme === 'archipelago') {
    const sea = new THREE.Mesh(new THREE.CircleGeometry(160, 40).rotateX(-Math.PI / 2), waterMat);
    sea.position.y = -0.06; group.add(sea);
    const shallow = new THREE.Mesh(new THREE.RingGeometry(groundR - 0.2, groundR + 2.6, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9ee8dc, transparent: true, opacity: 0.55, depthWrite: false }));
    shallow.position.y = -0.03; group.add(shallow);
  } else if (theme === 'coast' && a.water) {
    const edge = a.water.edge;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(220, 120).rotateX(-Math.PI / 2), waterMat);
    sea.position.set(0, 0.04, edge - 60); group.add(sea);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(220, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    foam.position.set(0, 0.06, edge + 0.3); group.add(foam);
    updaters.push((t) => { foam.position.z = edge + 0.3 + Math.sin(t * 1.3) * 0.25; foam.material.opacity = 0.4 + 0.2 * Math.sin(t * 1.3); });
    out.minZ = edge + 1.2; out.waterEdge = edge;
  } else if (theme === 'alluvial') {
    const river = new THREE.Mesh(new THREE.PlaneGeometry(140, 7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5aa3b8', roughness: 0.3, transparent: true, opacity: 0.9 }));
    river.position.set(0, 0.03, -(R + 9)); river.rotation.y = 0.1; group.add(river);
    disposables.push(river.material);
  }
  if (theme === 'bamboo' && a.clearing) {
    const patchTex = groundTexture('#a8b55a', rand, 3);
    disposables.push(patchTex);
    const patch = new THREE.Mesh(new THREE.CircleGeometry(R * 0.55, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: patchTex, roughness: 1 }));
    patch.position.y = 0.012; patch.receiveShadow = shadows; group.add(patch);
    // surcos de cultivo (arroz de secano): hileras de brotes
    const sprout = new THREE.ConeGeometry(0.1, 0.45, 5);
    const rows = 7; const per = 9;
    group.add(instanced(sprout, std(0x9bc24a), rows * per, (d, i) => {
      const r = Math.floor(i / per); const c = i % per;
      d.position.set((c - (per - 1) / 2) * 0.9, 0.22, (r - (rows - 1) / 2) * 1.6 - 1);
      d.scale.setScalar(0.9 + rand() * 0.4);
    }, false));
  }

  // anillo de rocas en el borde (no en el agua)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = std(theme === 'archipelago' ? 0xb5aa94 : 0x8b8378, { roughness: 1, flatShading: true });
  const ring = Math.ceil(R * 1.1);
  const ringPlace = [];
  for (let i = 0; i < ring; i++) {
    const t = (i / ring) * Math.PI * 2 + rand() * 0.1;
    const x = Math.cos(t) * (R + 1.2); const z = Math.sin(t) * (R + 1.2);
    if (out.waterEdge != null && z < out.waterEdge + 2.5) continue;
    ringPlace.push([x, z, 1.2 + rand() * 1.4]);
  }
  group.add(instanced(rockGeo, rockMat, ringPlace.length, (d, i) => {
    const [x, z, s] = ringPlace[i];
    d.position.set(x, s * 0.45, z); d.scale.set(s, s * (0.7 + rand() * 0.5), s); d.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  }, shadows));

  const landOk = (x, z) => out.waterEdge == null || z > out.waterEdge + 2.5;
  const scatter = (count, rMin, rMax, fn) => {
    const pts = [];
    for (let k = 0; k < count * 3 && pts.length < count; k++) { const [x, z] = ringPos(rand, rMin, rMax); if (landOk(x, z)) pts.push([x, z]); }
    return pts;
  };
  const n = Math.round(preset.decor * (R / 22));

  // piedritas
  const small = scatter(Math.round(n * 0.4), 2, R + 8);
  group.add(instanced(rockGeo, rockMat, small.length, (d, i) => {
    const s = 0.15 + rand() * 0.35; d.position.set(small[i][0], s * 0.4, small[i][1]); d.scale.setScalar(s); d.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  }, shadows));

  if (theme === 'alluvial') {
    const ferns = scatter(n, 3, R + 12);
    group.add(instanced(new THREE.ConeGeometry(0.4, 1, 6), std(0x4f8a3e), ferns.length, (d, i) => {
      const s = 0.5 + rand() * 0.9; d.position.set(ferns[i][0], s * 0.5, ferns[i][1]); d.scale.setScalar(s); d.rotation.set(0, rand() * 6, (rand() - 0.5) * 0.3);
    }, shadows));
    const trees = scatter(Math.round(n * 0.4), R + 3, R + 24);
    const cg = conifer();
    disposables.push(cg);
    group.add(instanced(cg, std(0x2f5f3a), trees.length, (d, i) => { d.position.set(trees[i][0], 0, trees[i][1]); d.scale.setScalar(0.8 + rand() * 0.9); d.rotation.y = rand() * 6; }, shadows));
    if (a.farVolcano) out.volcano = addVolcano(group, { x: -34, z: -(R + 34), scale: 1.1, glow: 0.12, color: 0x6a6258 });
  } else if (theme === 'archipelago') {
    const palms = scatter(Math.round(n * 0.2), R * 0.72, R + 2);
    const trunk = new THREE.CylinderGeometry(0.08, 0.14, 2.6, 6).translate(0, 1.3, 0);
    group.add(instanced(trunk, std(0x7a5a3a), palms.length, (d, i) => { d.position.set(palms[i][0], 0, palms[i][1]); d.scale.setScalar(0.8 + rand() * 0.6); d.rotation.set(0, rand() * 6, (rand() - 0.5) * 0.2); d.userData = {}; }, shadows));
    const pc = palmCrown(); disposables.push(pc);
    group.add(instanced(pc, std(0x3c8a46), palms.length, (d, i) => { const s = 0.8 + rand() * 0.6; d.position.set(palms[i][0], 2.6 * s, palms[i][1]); d.scale.setScalar(s); d.rotation.set(0, rand() * 6, 0); }, shadows));
    // islotes lejanos
    group.add(instanced(new THREE.ConeGeometry(4, 3, 7), std(0x6d7f55, { flatShading: true }), 6, (d, i) => {
      const t = (i / 6) * Math.PI * 2 + 0.4; d.position.set(Math.cos(t) * (R + 22 + rand() * 14), 0.5, Math.sin(t) * (R + 22 + rand() * 14)); d.scale.set(1 + rand(), 0.8 + rand() * 0.8, 1 + rand());
    }, false));
    if (a.pterosaurs) {
      const wing = new THREE.ConeGeometry(0.25, 2.2, 4).rotateZ(Math.PI / 2).scale(1, 0.15, 1);
      const pt = instanced(wing, new THREE.MeshBasicMaterial({ color: 0x2c2a30 }), 4, () => {}, false);
      pt.frustumCulled = false; group.add(pt);
      const d = new THREE.Object3D();
      updaters.push((t) => {
        for (let i = 0; i < 4; i++) {
          const ang = t * (0.12 + i * 0.02) + i * 1.7; const rad = R + 6 + i * 4;
          d.position.set(Math.cos(ang) * rad, 11 + i * 1.5 + Math.sin(t * 1.5 + i) * 0.4, Math.sin(ang) * rad);
          d.rotation.set(0, -ang, Math.sin(t * 6 + i) * 0.3); d.updateMatrix(); pt.setMatrixAt(i, d.matrix);
        }
        pt.instanceMatrix.needsUpdate = true;
      });
    }
  } else if (theme === 'coast') {
    const palms = scatter(Math.round(n * 0.2), R * 0.75, R + 8);
    const trunk = new THREE.CylinderGeometry(0.08, 0.14, 2.8, 6).translate(0, 1.4, 0);
    group.add(instanced(trunk, std(0x7a5a3a), palms.length, (d, i) => { d.position.set(palms[i][0], 0, palms[i][1]); d.scale.setScalar(0.8 + rand() * 0.6); d.rotation.set(0, rand() * 6, (rand() - 0.5) * 0.25); }, shadows));
    const pc = palmCrown(); disposables.push(pc);
    group.add(instanced(pc, std(0x4a9150), palms.length, (d, i) => { const s = 0.8 + rand() * 0.6; d.position.set(palms[i][0], 2.8 * s, palms[i][1]); d.scale.setScalar(s); d.rotation.set(0, rand() * 6, 0); }, shadows));
    const ferns = scatter(Math.round(n * 0.6), 4, R + 8);
    group.add(instanced(new THREE.ConeGeometry(0.35, 0.9, 6), std(0x5f9a45), ferns.length, (d, i) => {
      const s = 0.5 + rand() * 0.8; d.position.set(ferns[i][0], s * 0.45, ferns[i][1]); d.scale.setScalar(s); d.rotation.y = rand() * 6;
    }, shadows));
    // conchas / rocas de playa ya cubiertas por las piedritas
  } else if (theme === 'bamboo') {
    const stalks = scatter(Math.round(n * 1.6), R * 0.6, R + 14);
    const stalk = new THREE.CylinderGeometry(0.07, 0.09, 1, 6).translate(0, 0.5, 0);
    group.add(instanced(stalk, std(0x7fae4a), stalks.length, (d, i) => {
      const h = 4 + rand() * 4; d.position.set(stalks[i][0], 0, stalks[i][1]); d.scale.set(1, h, 1); d.rotation.set((rand() - 0.5) * 0.12, 0, (rand() - 0.5) * 0.12);
    }, shadows));
    const leaves = scatter(Math.round(n * 1.2), R * 0.6, R + 14);
    group.add(instanced(new THREE.ConeGeometry(0.5, 1.2, 5), std(0x5d9a3a), leaves.length, (d, i) => {
      const s = 0.8 + rand() * 0.6; d.position.set(leaves[i][0], 3.8 + rand() * 3, leaves[i][1]); d.scale.set(s, s, s); d.rotation.set(Math.PI / 2 + (rand() - 0.5), rand() * 6, 0);
    }, false));
    const grass = scatter(Math.round(n * 0.6), 2, R + 6);
    group.add(instanced(new THREE.ConeGeometry(0.3, 0.7, 5), std(0x6aa33f), grass.length, (d, i) => {
      const s = 0.5 + rand() * 0.7; d.position.set(grass[i][0], s * 0.35, grass[i][1]); d.scale.setScalar(s); d.rotation.y = rand() * 6;
    }, false));
  }

  /** Volcán lejano (brillo de fondo) o protagonista (`prominent`), según settings.kpgCause. */
  out.addVolcano = ({ prominent = false } = {}) => {
    if (out.volcano) group.remove(out.volcano);
    out.volcano = prominent
      ? addVolcano(group, { x: 0, z: -(R + 16), scale: 1, glow: 0.5 })
      : addVolcano(group, { x: -30, z: -(R + 42), scale: 0.9, glow: 0.35 });
    return out.volcano;
  };
  return out;
}
