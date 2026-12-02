/**
 * Bichos de greybox con primitivas, una malla por bicho (geometría fusionada
 * con colores por vértice → un draw call cada uno). Formas: dino, bug,
 * critter, chicken. Si el modelo de la etapa trae `glb`, se carga ese archivo
 * (Tripo) y la primitiva queda de respaldo mientras llega o si falla.
 */
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/jsm/utils/BufferGeometryUtils.js';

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
  chicken: () => [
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
    ['E', sphere(0.04, 1, 1, 1, 0.11, 1.2, -0.52, 8, 6)]
  ]
};

function shapeGeometry(shape, color, opts = {}) {
  const key = `${shape}|${color}|${opts.feathers ? 1 : 0}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const base = new THREE.Color(color);
  const accent = base.clone().offsetHSL(0, -0.05, -0.16).getHex();
  const pal = { B: base.getHex(), A: accent, E: 0x1a1410, R: 0xd8352a, Y: 0xf2b134 };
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
        const { GLTFLoader } = await import('../../vendor/jsm/loaders/GLTFLoader.js');
        gltfLoader = new GLTFLoader();
      }
      const gltf = await gltfLoader.loadAsync(url);
      return gltf.scene;
    })());
  }
  return glbCache.get(url);
}

/**
 * @param {{shape?:string,color?:string,feathers?:boolean,glb?:string,glbScale?:number,glbYaw?:number}} model
 * @param {number} scale
 * @param {{shadows?:boolean}} o
 */
export function createCreature(model = {}, scale = 1, { shadows = false } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = new THREE.Mesh(shapeGeometry(model.shape || 'bug', model.color || '#cccccc', model), material());
  mesh.castShadow = shadows;
  body.add(mesh);
  root.scale.setScalar(scale);
  if (model.glb) {
    loadGlb(model.glb).then((src) => {
      const clone = src.clone(true);
      clone.traverse((o) => { if (o.isMesh) { o.castShadow = shadows; } });
      clone.scale.setScalar(model.glbScale || 1);
      clone.rotation.y = model.glbYaw || 0;
      body.remove(mesh);
      body.add(clone);
    }).catch((err) => console.warn('[dino] GLB', model.glb, err));
  }
  return { root, body };
}

/** Animación procedural barata (sin rig): rebote al caminar y bamboleo. */
export function animateCreature(c, t, speed01, phase = 0) {
  const s = Math.min(1, speed01);
  const f = 9 + 5 * s;
  c.body.position.y = Math.abs(Math.sin(t * f + phase)) * 0.09 * s;
  c.body.rotation.z = Math.sin(t * f + phase) * 0.09 * s;
  c.body.rotation.x = -0.06 * s;
}
