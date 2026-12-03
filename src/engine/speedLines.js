/**
 * Líneas de velocidad PEGADAS AL MODELO (espacio de mundo): rayitas que salen
 * del dino y se alejan hacia atrás, contra la dirección en que va. Un solo
 * Mesh con ~20 cuads (≈40 triángulos), un buffer por cuadro, nada si k = 0.
 * Cada raya es un cuad "cinta" orientado a la cámara (billboard sobre su eje).
 */
import * as THREE from 'three';

export function createSpeedLines(scene, camera, { count = 22, reduce = false } = {}) {
  const N = reduce ? 8 : count;
  const pos = new Float32Array(N * 4 * 3);
  const col = new Float32Array(N * 4 * 4);
  const idx = new Uint16Array(N * 6);
  for (let i = 0; i < N; i++) {
    const v = i * 4;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    for (let j = 0; j < 4; j++) col.set([1, 1, 1, 0], i * 16 + j * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  mesh.name = 'speed-lines';
  scene.add(mesh);

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const s = [];
  const reseed = (q, first) => {
    q.p = first ? rnd() : 0;           // 0 = pegada al modelo, 1 = se desvaneció atrás
    q.side = (rnd() - 0.5) * 2;        // lateral (-1..1) × ancho del cuerpo
    q.h = 0.12 + rnd() * 0.85;         // altura relativa al tamaño
    q.len = 0.7 + rnd() * 0.9;
    q.sp = 0.9 + rnd() * 0.8;
  };
  for (let i = 0; i < N; i++) { const q = {}; reseed(q, true); s.push(q); }
  let k = 0;
  const dir = new THREE.Vector3(0, 0, 1);
  const A = new THREE.Vector3(); const B = new THREE.Vector3(); const side = new THREE.Vector3();
  const per = new THREE.Vector3(); const view = new THREE.Vector3(); const up = new THREE.Vector3(0, 1, 0);

  return {
    mesh,
    /**
     * @param {number} target 0..1 (0 = apagado)
     * @param {THREE.Vector3} at posición del dino
     * @param {number} dx dz dirección de avance (no hace falta normalizada)
     * @param {number} size alto/ancho del dino en mundo
     */
    update(dt, target = 0, at = null, dx = 0, dz = 0, size = 1) {
      k += (target - k) * (1 - Math.exp(-9 * Math.min(dt, 0.1)));
      if (!at || (k < 0.02 && target <= 0)) { mesh.visible = false; return; }
      const l = Math.hypot(dx, dz);
      if (l > 0.01) dir.set(dx / l, 0, dz / l);
      mesh.visible = true;
      side.crossVectors(dir, up).normalize();
      const a = (reduce ? 0.5 : 0.95) * Math.min(1, k);
      for (let i = 0; i < N; i++) {
        const q = s[i];
        q.p += dt * q.sp * (0.9 + k * 0.6);
        if (q.p >= 1) reseed(q, false);
        // cabeza: cerca del cuerpo, cola: más atrás (ambas contra la dirección de avance)
        const back = (0.45 + q.p * 1.9) * size;
        A.copy(at).addScaledVector(dir, -back).addScaledVector(side, q.side * 0.55 * size); A.y += q.h * size;
        B.copy(A).addScaledVector(dir, -q.len * size * (0.6 + k * 0.7));
        view.copy(camera.position).sub(A);
        per.crossVectors(dir, view).normalize().multiplyScalar(0.07 * size * (1.2 - q.p * 0.6));
        const o = i * 12;
        pos[o] = A.x - per.x; pos[o + 1] = A.y - per.y; pos[o + 2] = A.z - per.z;
        pos[o + 3] = A.x + per.x; pos[o + 4] = A.y + per.y; pos[o + 5] = A.z + per.z;
        pos[o + 6] = B.x + per.x * 0.2; pos[o + 7] = B.y + per.y * 0.2; pos[o + 8] = B.z + per.z * 0.2;
        pos[o + 9] = B.x - per.x * 0.2; pos[o + 10] = B.y - per.y * 0.2; pos[o + 11] = B.z - per.z * 0.2;
        const fade = Math.sin(Math.min(1, q.p) * Math.PI); // entra y sale suave
        const c = i * 16;
        col[c + 3] = col[c + 7] = a * fade; col[c + 11] = col[c + 15] = 0;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); }
  };
}
