/**
 * Límite del mapa: una pared roja translúcida (anillo en el borde de la arena y,
 * si hay agua, un tramo en la orilla `minZ`) que SOLO se ve cerca del jugador:
 * el alfa baja con la distancia (shader). Dos mallas, un material, sin texturas.
 */
import * as THREE from 'three';

const H = 6; const Y0 = -1.5; const NEAR = 2.5; const FAR = 12;

export function createBoundary(parent, radius, minZ = -Infinity) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uP: { value: new THREE.Vector3(1e5, 0, 1e5) }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uP; uniform float uT;
      void main(){
        float d = distance(vW.xz, uP.xz);
        float near = smoothstep(${FAR.toFixed(1)}, ${NEAR.toFixed(1)}, d);
        if (near <= 0.003) discard;
        float v = clamp((vW.y - (${Y0.toFixed(1)})) / ${H.toFixed(1)}, 0.0, 1.0);
        float fade = (1.0 - v) * (1.0 - v);
        float band = 0.5 + 0.5 * sin((vW.x + vW.z) * 2.2 + vW.y * 1.6 - uT * 1.5);
        float base = smoothstep(0.30, 0.0, v);
        float a = near * (0.22 + 0.45 * fade + 0.25 * band * fade + 0.45 * base);
        gl_FragColor = vec4(mix(vec3(1.0, 0.16, 0.12), vec3(1.0, 0.82, 0.75), base * 0.5), a);
      }`
  });
  const meshes = [];
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, H, 72, 1, true), mat);
  ring.position.y = Y0 + H / 2; meshes.push(ring);
  if (Number.isFinite(minZ)) {
    const w = Math.sqrt(Math.max(0, radius * radius - minZ * minZ)) * 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(4, w), H, 1, 1), mat);
    wall.position.set(0, Y0 + H / 2, minZ); meshes.push(wall);
  }
  for (const m of meshes) { m.frustumCulled = false; m.renderOrder = 4; m.name = 'map-boundary'; m.userData.castPolicy = 'none'; parent.add(m); }
  let t = 0;
  return {
    update(dt, p) { t += dt; mat.uniforms.uT.value = t; if (p) mat.uniforms.uP.value.copy(p); },
    dispose() { for (const m of meshes) { parent.remove(m); m.geometry.dispose(); } mat.dispose(); }
  };
}
