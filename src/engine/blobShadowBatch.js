/**
 * Sombras blob en UN solo draw call (Cranss: sin sombras de calidad alta;
 * «un circulito oscuro como sombra a los pies de avatares, NPC y players»).
 * Un InstancedMesh con una textura radial suave (centro oscuro, borde que se
 * desvanece); cada personaje es una instancia. Sin luces, sin sombras reales.
 * Solo depende de three (se prueba en node).
 * @module blobShadowBatch
 */
import * as THREE from 'three';

/** Alto sobre el piso (evita el parpadeo con el piso; polygonOffset ayuda). */
export const BLOB_Y_OFFSET = 0.03;
export const BLOB_DEFAULT_RADIUS = 0.42;
/** Opacidad en el centro de la mancha. */
export const BLOB_OPACITY = 0.62;
const START_CAPACITY = 24;

let texture = null;

/** Textura radial 64×64: alfa 1 en el centro → 0 en el borde (suave, sin halo). */
export function blobShadowTexture() {
    if (texture) return texture;
    const N = 64;
    const data = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const dx = (x + 0.5) / N * 2 - 1;
            const dy = (y + 0.5) / N * 2 - 1;
            const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
            // núcleo plano y caída suave (smoothstep) hasta el borde
            const t = Math.max(0, Math.min(1, (r - 0.18) / 0.82));
            const a = 1 - t * t * (3 - 2 * t);
            const i = (y * N + x) * 4;
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
            data[i + 3] = Math.round(255 * a * a);
        }
    }
    texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
}

let material = null;

export function blobShadowMaterial() {
    if (material) return material;
    material = new THREE.MeshBasicMaterial({
        color: 0x000000,
        map: blobShadowTexture(),
        transparent: true,
        opacity: BLOB_OPACITY,
        depthWrite: false,
        depthTest: true,
        fog: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });
    material.name = 'blob-shadow';
    material.userData.psxSkip = true;
    material.userData.isBlobShadow = true;
    return material;
}

let geometry = null;

function blobGeometry() {
    if (!geometry) {
        geometry = new THREE.PlaneGeometry(2, 2);
        geometry.rotateX(-Math.PI / 2);
    }
    return geometry;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

/**
 * Lote de manchas. `place(list, count?)` recibe [{x, y(piso), z, radius}] y deja
 * una instancia por entrada; el resto no se dibuja (count).
 */
export function createBlobShadowBatch() {
    const group = new THREE.Group();
    group.name = 'BlobShadows';
    let mesh = null;
    const alloc = (cap) => {
        if (mesh) {
            group.remove(mesh);
            mesh.dispose?.();
        }
        mesh = new THREE.InstancedMesh(blobGeometry(), blobShadowMaterial(), cap);
        mesh.name = 'blob-shadows';
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.renderOrder = 1;
        mesh.matrixAutoUpdate = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.userData.isBlobShadow = true;
        mesh.userData.skipOctree = true;
        mesh.userData.noOcclusion = true;
        mesh.userData.psxSkip = true;
        mesh.userData.cameraIgnore = true;
        group.add(mesh);
    };
    alloc(START_CAPACITY);
    return {
        group,
        get mesh() { return mesh; },
        place(list, count = null) {
            const n = Array.isArray(list) ? Math.min(list.length, count == null ? list.length : count) : 0;
            if (n > mesh.instanceMatrix.count) alloc(Math.max(n, mesh.instanceMatrix.count * 2));
            let k = 0;
            for (let i = 0; i < n; i++) {
                const t = list[i];
                if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) continue;
                const r = Number.isFinite(t.radius) && t.radius > 0 ? t.radius : BLOB_DEFAULT_RADIUS;
                _p.set(t.x, t.y + BLOB_Y_OFFSET, t.z);
                _s.set(r, 1, r);
                _m.compose(_p, _q, _s);
                mesh.setMatrixAt(k, _m);
                k++;
            }
            mesh.count = k;
            mesh.instanceMatrix.needsUpdate = true;
            return k;
        },
    };
}
