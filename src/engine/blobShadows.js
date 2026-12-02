/**
 * Sombras blob (de Webgeons BlobShadowSystem): un solo InstancedMesh para
 * todos los bichos. `update(list)` recibe objetos con { position, radius }.
 */
import { createBlobShadowBatch } from './blobShadowBatch.js?v=492f8ed-orbit';

export function createBlobShadows(scene) {
  const batch = createBlobShadowBatch();
  scene.add(batch.group);
  const tmp = [];
  return {
    update(actors, groundY = 0) {
      tmp.length = 0;
      for (const a of actors) {
        if (!a || a.dead || !a.mesh?.visible) continue;
        tmp.push({ x: a.mesh.position.x, y: typeof groundY === 'function' ? groundY(a.mesh.position.x, a.mesh.position.z) : groundY, z: a.mesh.position.z, radius: a.radius * 1.1 });
      }
      batch.place(tmp);
    }
  };
}
