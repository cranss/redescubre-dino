/**
 * Renderer (adaptado de Webgeons RendererManager): ACES + sRGB, pixelRatio
 * con tope (2 en high), sombras reales solo en high, cielo degradé + niebla.
 */
import * as THREE from 'three';

export function createRenderer(container, preset) {
  const renderer = new THREE.WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance', alpha: false });
  renderer.shadowMap.enabled = !!preset.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  renderer.domElement.className = 'game-canvas';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, preset.far);
  const resize = () => {
    const w = container.clientWidth || innerWidth;
    const h = container.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.maxPixelRatio));
    renderer.setSize(w, h, true);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  return { renderer, scene, camera, resize };
}

/**
 * Hemisférica suave + una direccional. En 'high' la direccional da sombra real
 * (un mapa de 1024 que sigue al jugador); en 'low' no (se usa la sombra blob).
 */
export function addLights(scene, preset) {
  const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b5a3e, 1.2);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.1);
  const offset = new THREE.Vector3(9, 16, 7);
  const def = { hemiI: hemi.intensity, hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), sunI: sun.intensity, sunCol: sun.color.clone(), offset: offset.clone() };
  sun.position.copy(offset);
  scene.add(hemi, sun, sun.target);
  if (preset.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    const c = sun.shadow.camera;
    c.left = -16; c.right = 16; c.top = 16; c.bottom = -16; c.near = 1; c.far = 50;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
  }
  return {
    hemi,
    sun,
    /** La caja de sombra sigue al jugador (pocos texels, siempre nítida cerca). */
    follow(p) { sun.position.set(p.x + offset.x, (p.y || 0) + offset.y, p.z + offset.z); sun.target.position.set(p.x, p.y || 0, p.z); },
    /** Ciclo día/noche (etapa 1): dirección, color e intensidad del sol/luna y de la luz ambiente. */
    setEnvironment({ dir, color, intensity, hemiSky, hemiGround, hemiI }) {
      offset.copy(dir).multiplyScalar(24);
      sun.color.copy(color); sun.intensity = intensity;
      hemi.color.copy(hemiSky); hemi.groundColor.copy(hemiGround); hemi.intensity = hemiI;
    },
    /** Vuelve a la iluminación fija de las otras etapas. */
    resetEnvironment() {
      offset.copy(def.offset);
      sun.color.copy(def.sunCol); sun.intensity = def.sunI;
      hemi.color.copy(def.hemiSky); hemi.groundColor.copy(def.hemiGround); hemi.intensity = def.hemiI;
    }
  };
}

/**
 * Cielo degradé (una esfera, shader de 2 colores) + niebla del mismo tono del
 * horizonte. Barato: un draw call, sin texturas.
 */
export function createSky(scene, { top = '#6fb4e8', horizon = '#f4dcb4', fog = [20, 65], radius = 80 } = {}) {
  const uniforms = { top: { value: new THREE.Color(top) }, horizon: { value: new THREE.Color(horizon) } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying float vH; void main(){ vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top;\nuniform vec3 horizon;\nvarying float vH;\nvoid main(){\n  float t = smoothstep(-0.05, 0.6, vH);\n  gl_FragColor = vec4(mix(horizon, top, t), 1.0);\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}'
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.95, 24, 12), mat);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.Fog(new THREE.Color(horizon), fog[0], fog[1]);
  const simpleMat = mat;
  return {
    mesh: sky,
    /** Cielo procedural (etapa 1): `domeMat` reemplaza el degradé simple; null lo restaura. */
    useDome(domeMat) { sky.material = domeMat || simpleMat; this.dome = !!domeMat; },
    dome: false,
    onSet: null,
    set(topHex, horizonHex) {
      uniforms.top.value.set(topHex);
      uniforms.horizon.value.set(horizonHex);
      if (!this.dome) scene.fog.color.set(horizonHex);
      else this.onSet?.(topHex, horizonHex); // con el domo, la arena mezcla estos colores (p. ej. el asteroide)
    }
  };
}
