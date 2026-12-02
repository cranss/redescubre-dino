/**
 * Cámara de seguimiento (adaptada de Webgeons ActionCamera, reducida): fija
 * arriba-atrás, se suaviza con el tiempo y se aleja con la escala del jugador.
 */
import * as THREE from 'three';

export function createFollowCamera(camera, { height = 4.6, back = 6.6, lookAhead = 1.6, smooth = 6 } = {}) {
  const goal = new THREE.Vector3();
  const look = new THREE.Vector3();
  let zoom = 1;
  return {
    setZoom(z) { zoom = z; },
    snap(target) { this.update(target, 10); },
    update(target, dt) {
      const k = 1 - Math.exp(-smooth * Math.min(dt, 0.1));
      goal.set(target.x, target.y + height * zoom, target.z + back * zoom);
      camera.position.lerp(goal, k);
      look.set(target.x, target.y + 0.6 * zoom, target.z - lookAhead * zoom);
      camera.lookAt(look);
    }
  };
}
