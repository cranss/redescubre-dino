/**
 * Arena de cada etapa: suelo con textura procedural (canvas 512, lineal con
 * mipmaps), decorado instanciado (rocas, helechos, árboles: 3 draw calls) y,
 * si la etapa lo pide, un volcán. Todo se rehace al cambiar de etapa.
 */
import * as THREE from 'three';

function groundTexture(hex, rand) {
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
  tex.repeat.set(6, 6);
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

export function buildArena(stage, preset, rand) {
  const a = stage.arena || {};
  const R = a.radius || 20;
  const group = new THREE.Group();
  group.name = `arena-${stage.id}`;
  const shadows = !!preset.shadows;

  const tex = groundTexture(a.ground || '#8a7a4e', rand);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(R + 30, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = shadows;
  group.add(ground);

  // borde: anillo de rocas grandes (límite visible de la arena)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8b8378, roughness: 1, flatShading: true });
  const ring = Math.ceil(R * 1.1);
  group.add(instanced(rockGeo, rockMat, ring, (d, i) => {
    const t = (i / ring) * Math.PI * 2 + rand() * 0.1;
    const s = 1.2 + rand() * 1.4;
    d.position.set(Math.cos(t) * (R + 1.2), s * 0.45, Math.sin(t) * (R + 1.2));
    d.scale.set(s, s * (0.7 + rand() * 0.5), s);
    d.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  }, shadows));

  // decorado suelto
  const n = Math.round(preset.decor * (R / 22));
  const fernGeo = new THREE.ConeGeometry(0.35, 1, 6);
  const fernMat = new THREE.MeshStandardMaterial({ color: a.volcano ? 0x4a3a2a : 0x3f7d3a, roughness: 0.9 });
  group.add(instanced(fernGeo, fernMat, n, (d) => {
    const r = 3 + rand() * (R + 14); const t = rand() * Math.PI * 2;
    const s = 0.5 + rand() * 0.9;
    d.position.set(Math.cos(t) * r, s * 0.5, Math.sin(t) * r);
    d.scale.setScalar(s);
    d.rotation.set(0, rand() * 6, (rand() - 0.5) * 0.3);
  }, shadows));
  const smallRocks = Math.round(n * 0.4);
  group.add(instanced(rockGeo, rockMat, smallRocks, (d) => {
    const r = 2 + rand() * (R + 12); const t = rand() * Math.PI * 2;
    const s = 0.15 + rand() * 0.35;
    d.position.set(Math.cos(t) * r, s * 0.4, Math.sin(t) * r);
    d.scale.setScalar(s);
    d.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  }, shadows));
  // árboles fuera del anillo (fondo)
  const treeGeo = new THREE.ConeGeometry(1.4, 5, 7).translate(0, 3.2, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: a.volcano ? 0x3a2a22 : 0x2f6a3a, roughness: 0.9 });
  const trees = Math.round(n * 0.35);
  group.add(instanced(treeGeo, treeMat, trees, (d) => {
    const r = R + 4 + rand() * 18; const t = rand() * Math.PI * 2;
    d.position.set(Math.cos(t) * r, 0, Math.sin(t) * r);
    d.scale.setScalar(0.7 + rand() * 0.8);
  }, shadows));

  let volcano = null;
  if (a.volcano) {
    volcano = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(14, 16, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 1, flatShading: true }));
    cone.position.y = 8;
    const lava = new THREE.Mesh(new THREE.CircleGeometry(3.2, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
    lava.position.y = 15.2;
    const glow = new THREE.PointLight(0xff5a1a, 60, 60, 1.6);
    glow.position.y = 18;
    volcano.add(cone, lava, glow);
    volcano.position.set(0, 0, -(R + 16));
    group.add(volcano);
  }
  return { group, radius: R, volcano, dispose() { tex.dispose(); } };
}
