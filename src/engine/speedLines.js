/**
 * Líneas de velocidad: rayitas radiales en espacio de pantalla (cuads pegados
 * a la cámara, un solo Mesh, sin texturas). Se ven al correr / aletear.
 * Barato: ~20 cuads (≈40 triángulos), una actualización de buffer por cuadro,
 * y nada si la intensidad es 0.
 */
import * as THREE from 'three';

export function createSpeedLines(camera, { count = 22, reduce = false } = {}) {
  const N = reduce ? 8 : count;
  const D = 2; // distancia delante de la cámara
  const pos = new Float32Array(N * 4 * 3);
  const col = new Float32Array(N * 4 * 4);
  const idx = new Uint16Array(N * 6);
  for (let i = 0; i < N; i++) {
    const v = i * 4;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    // base (cerca del centro) transparente; punta exterior casi opaca
    const c = i * 16;
    col.set([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0.9, 1, 1, 1, 0.9], c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  mesh.visible = false;
  mesh.name = 'speed-lines';
  camera.add(mesh);

  const s = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < N; i++) s.push({ a: rnd() * Math.PI * 2, u: 0.4 + rnd() * 0.8, v: 1.3 + rnd() * 1.4, len: 0.14 + rnd() * 0.2, w: 0.005 + rnd() * 0.008 });
  let k = 0;

  function write() {
    const hh = D * Math.tan((camera.fov * Math.PI) / 360);
    const hw = hh * camera.aspect;
    for (let i = 0; i < N; i++) {
      const q = s[i];
      const ca = Math.cos(q.a); const sa = Math.sin(q.a);
      const u0 = q.u; const u1 = q.u + q.len * (0.6 + k * 0.6);
      const x0 = ca * hw * u0; const y0 = sa * hh * u0;
      const x1 = ca * hw * u1; const y1 = sa * hh * u1;
      // perpendicular en pantalla (con el aspecto, para que el ancho sea parejo)
      const px = -sa * q.w * hh; const py = ca * q.w * hh;
      const o = i * 12;
      pos[o] = x0 - px * 0.2; pos[o + 1] = y0 - py * 0.2; pos[o + 2] = -D;
      pos[o + 3] = x0 + px * 0.2; pos[o + 4] = y0 + py * 0.2; pos[o + 5] = -D;
      pos[o + 6] = x1 + px; pos[o + 7] = y1 + py; pos[o + 8] = -D;
      pos[o + 9] = x1 - px; pos[o + 10] = y1 - py; pos[o + 11] = -D;
    }
    geo.attributes.position.needsUpdate = true;
  }

  return {
    mesh,
    /** `target` 0..1 (0 = apagado). */
    update(dt, target = 0) {
      k += (target - k) * (1 - Math.exp(-9 * Math.min(dt, 0.1)));
      if (k < 0.02 && target <= 0) { mesh.visible = false; return; }
      mesh.visible = true;
      mat.opacity = (reduce ? 0.35 : 0.6) * Math.min(1, k);
      for (let i = 0; i < N; i++) {
        const q = s[i];
        q.u += q.v * (0.7 + k) * dt * 0.55;
        if (q.u > 1.25) { q.u = 0.38 + rnd() * 0.25; q.a = rnd() * Math.PI * 2; q.v = 1.3 + rnd() * 1.4; q.len = 0.14 + rnd() * 0.2; }
      }
      write();
    },
    dispose() { camera.remove(mesh); geo.dispose(); mat.dispose(); }
  };
}
