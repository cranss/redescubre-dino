/**
 * Materiales del paisaje (todo Lambert parchado: barato en una GPU chica):
 *  - follaje: color por vértice + viento suave por instancia + luz de contorno (rim) del sol;
 *  - roca: textura CC0 (Poly Haven) triplanar en espacio del objeto (sin UV) + rim;
 *  - terreno: mezcla de 4 capas (roca/arena/tierra/pasto) por pesos por vértice; en Baja, 1 lectura;
 *  - agua: sombreador propio (profundidad → color, reflejo del cielo, brillo del sol, espuma de orilla).
 * Las texturas están en textures/cc0 (512 px, CC0). Cargan en segundo plano: hasta entonces
 * se ve un gris neutro y el color por vértice, sin pantallazo negro.
 */
import * as THREE from 'three';
import { cloudNoiseTexture } from '../../engine/noise.js?v=315faec-music';

// ---------- texturas ----------
const placeholder = new THREE.DataTexture(new Uint8Array([140, 140, 140, 255]), 1, 1, THREE.RGBAFormat);
placeholder.colorSpace = THREE.SRGBColorSpace; placeholder.needsUpdate = true;
const rawCache = new Map();
function loadRaw(name) {
  if (!rawCache.has(name)) {
    rawCache.set(name, new Promise((resolve) => {
      new THREE.TextureLoader().load(`textures/cc0/${name}.jpg`, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4; t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
        // color medio (lineal) para normalizar: el terreno solo toma el DETALLE, el tono lo da el vértice
        const cv = document.createElement('canvas'); cv.width = cv.height = 16;
        const g = cv.getContext('2d'); g.drawImage(t.image, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data; const m = new THREE.Color(0, 0, 0); const c = new THREE.Color();
        for (let i = 0; i < d.length; i += 4) { c.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace); m.r += c.r; m.g += c.g; m.b += c.b; }
        const n = d.length / 4; m.r /= n; m.g /= n; m.b /= n;
        resolve({ tex: t, mean: m });
      }, undefined, () => resolve(null));
    }));
  }
  return rawCache.get(name);
}
/** Asigna a `uTex` (y `uMean`) la textura `name` cuando llegue; mientras tanto, gris neutro. */
export function bindTex(uTex, uMean, name) {
  uTex.value = placeholder;
  if (uMean) uMean.value.set(0.26, 0.26, 0.26); // lineal de gris 140
  loadRaw(name).then((r) => { if (r) { uTex.value = r.tex; if (uMean) uMean.value.copy(r.mean); } });
}

// ---------- efectos compartidos por arena (tiempo, viento, luz de contorno) ----------
export function createFX() {
  const U = { uTime: { value: 0 }, uRimCol: { value: new THREE.Color(0, 0, 0) }, uSunV: { value: new THREE.Vector3(0, 1, 0) } };
  const qInv = new THREE.Quaternion();
  const tmp = new THREE.Color();
  return {
    U,
    update(t, env, camera) {
      U.uTime.value = t;
      if (!env) return;
      tmp.copy(env.light.color).multiplyScalar(Math.min(1, env.light.intensity * 0.3) * (0.55 + 0.45 * (1 - env.night)));
      U.uRimCol.value.copy(tmp);
      if (camera) { qInv.copy(camera.quaternion).invert(); U.uSunV.value.copy(env.light.dir).applyQuaternion(qInv).normalize(); }
    }
  };
}

const rimFrag = (k) => /* glsl */ `
  {
    vec3 vd = normalize(vViewPosition);
    float rim = pow(1.0 - saturate(dot(normal, vd)), 2.6);
    float back = saturate(dot(uSunV, -vd) * 0.5 + 0.5);
    outgoingLight += uRimCol * rim * (0.25 + 0.75 * back) * ${k};
  }
  #include <opaque_fragment>`;
const RIM_FRAG = rimFrag('0.9');
const RIM_FOLIAGE = rimFrag('0.18');

// ---------- atlas de follaje (fotos recortadas, CC0) ----------
// Se carga SIN premultiplicar el alfa (ImageBitmap): el color «escondido» bajo el alfa 0 se conserva
// y los mipmaps no mezclan negro en los bordes de las hojas (sin halos oscuros).
const atlasCache = {};
function atlasTexture(kind) {
  if (atlasCache[kind]) return atlasCache[kind];
  const url = `textures/foliage/atlas-${kind === 'lo' ? 1024 : 2048}.webp`;
  const t = new THREE.Texture();
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = kind === 'lo' ? 1 : 4; t.generateMipmaps = true;
  t.userData.loaded = false; t.userData.cbs = [];
  const done = (img, flip) => { t.image = img; t.flipY = flip; t.needsUpdate = true; t.userData.loaded = true; t.userData.cbs.splice(0).forEach((f) => f()); };
  const fallback = () => new THREE.TextureLoader().load(url, (tx) => done(tx.image, true), undefined, () => {});
  if (typeof createImageBitmap === 'function') {
    fetch(url).then((r) => r.blob()).then((bl) => createImageBitmap(bl, { premultiplyAlpha: 'none', imageOrientation: 'flipY', colorSpaceConversion: 'none' }))
      .then((bm) => done(bm, false)).catch(fallback);
  } else fallback();
  atlasCache[kind] = t;
  return t;
}

/**
 * Follaje instanciado: partes poligonales (color por vértice + bloque blanco del atlas) y CARTAS de foto
 * (atlas, alfa-test sin blending), doble cara con normales infladas, viento y rim.
 * `tint` = tinte por etapa (se multiplica sobre todo); `low` = atlas de 1024.
 */
export function foliageMaterial(fx, { wind = 1, tint = 0xffffff, low = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, color: tint, alphaTest: 0.42 });
  m.customProgramCacheKey = () => `fol2${wind}`;
  const setLow = (lo) => {
    const t = atlasTexture(lo ? 'lo' : 'hi');
    const apply = () => { if (m.userData.want === t) { m.map = t; m.visible = true; } };
    m.userData.want = t;
    if (t.userData.loaded) apply(); else { t.userData.cbs.push(apply); if (!m.map) m.visible = false; }
  };
  m.userData.setLow = setLow;
  setLow(low);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: fx.U.uTime, uRimCol: fx.U.uRimCol, uSunV: fx.U.uSunV });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float hg = clamp(transformed.y, 0.0, 7.0);
          float amp = (0.035 + 0.03 * hg) * smoothstep(0.02, 0.7, hg) * ${wind.toFixed(2)};
          float ph = uTime * 1.5 + instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.5;
          transformed.x += sin(ph + transformed.y * 0.7) * amp;
          transformed.z += cos(ph * 0.9 + transformed.y * 0.5) * amp * 0.7;
          // aleteo fino de las hojas (cada carta se mueve un poco distinto)
          transformed.y += sin(uTime * 3.1 + position.x * 5.0 + position.z * 4.0) * 0.012 * smoothstep(0.3, 1.5, hg);
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimCol; uniform vec3 uSunV;')
      // las cartas no oscurecen su reverso: la normal ya está «inflada» hacia afuera
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif')
      .replace('#include <opaque_fragment>', RIM_FOLIAGE);
  };
  return m;
}

/** Roca: textura triplanar en espacio del objeto (escala con la instancia), tinte y rim. */
export function rockMaterial(fx, { tex = 'rock_boulder_dry', scale = 0.55, tint = 0xffffff } = {}) {
  const m = new THREE.MeshLambertMaterial({ color: tint });
  const u = { uRockTex: { value: placeholder }, uRockMean: { value: new THREE.Color() }, uTPS: { value: scale } };
  bindTex(u.uRockTex, u.uRockMean, tex);
  m.customProgramCacheKey = () => 'rock';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uRimCol: fx.U.uRimCol, uSunV: fx.U.uSunV });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTPp; varying vec3 vTPn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTPp = position; vTPn = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTPp; varying vec3 vTPn; uniform sampler2D uRockTex; uniform vec3 uRockMean; uniform float uTPS; uniform vec3 uRimCol; uniform vec3 uSunV;')
      .replace('#include <map_fragment>', `
        vec3 an = pow(abs(normalize(vTPn)), vec3(5.0)); an /= (an.x + an.y + an.z);
        vec3 tc = texture2D(uRockTex, vTPp.zy * uTPS).rgb * an.x + texture2D(uRockTex, vTPp.xz * uTPS).rgb * an.y + texture2D(uRockTex, vTPp.xy * uTPS).rgb * an.z;
        diffuseColor.rgb *= clamp(tc / uRockMean, 0.3, 2.2) * 0.62;`)
      .replace('#include <opaque_fragment>', RIM_FRAG);
  };
  m.userData.u = u;
  return m;
}

/**
 * Terreno con capas. `layers` = [roca, arena, tierra, pasto] (nombres de textures/cc0 o null).
 * Pesos por vértice en el atributo `aSplat` (suman 1). `scales` = tamaño de repetición (1/m).
 * Alta: hasta 4 lecturas de textura. Baja: 1 lectura (`lowLayer`).
 */
export function terrainMaterial({ layers, scales = [0.22, 0.28, 0.25, 0.3], low = false, lowLayer = 0, detail = 0.85 }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const u = { uDetail: { value: detail }, uS: { value: new THREE.Vector4(...scales) } };
  const use = low ? [lowLayer] : layers.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
  for (const i of use) { u[`uT${i}`] = { value: placeholder }; u[`uM${i}`] = { value: new THREE.Color() }; bindTex(u[`uT${i}`], u[`uM${i}`], layers[i]); }
  m.customProgramCacheKey = () => `ter${low ? 'L' + lowLayer : 'H' + use.join('')}`;
  const decl = use.map((i) => `uniform sampler2D uT${i}; uniform vec3 uM${i};`).join('\n');
  const sc = ['x', 'y', 'z', 'w'];
  let body;
  if (low) {
    const i = lowLayer;
    body = `vec3 det = texture2D(uT${i}, vWP.xz * uS.${sc[i]}).rgb / uM${i};`;
  } else {
    const rockUV = use.includes(0) ? `vec2 uvR = (abs(wn.x) > max(abs(wn.z), wn.y)) ? vWP.zy : ((abs(wn.z) > wn.y) ? vWP.xy : vWP.xz);` : '';
    body = `vec3 wn = normalize(vWN); ${rockUV}\n vec3 det = vec3(0.0);\n` + use.map((i) => `det += (texture2D(uT${i}, ${i === 0 ? 'uvR' : 'vWP.xz'} * uS.${sc[i]}).rgb / uM${i}) * vSplat.${sc[i]};`).join('\n')
      + `\n float wsum = ${use.map((i) => `vSplat.${sc[i]}`).join(' + ')}; det = det / max(wsum, 0.001);`;
  }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSplat; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat; vWP = position; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSplat; varying vec3 vWP; varying vec3 vWN; uniform float uDetail; uniform vec4 uS;\n${decl}`)
      .replace('#include <map_fragment>', `${body}\n diffuseColor.rgb *= mix(vec3(1.0), clamp(det, 0.4, 2.0), uDetail);`);
  };
  return m;
}

// ---------- agua ----------
export function createWater({ field, radius = 160, rings = 64, segs = 96, level = 0, shallow = '#6fd6c9', deep = '#127c98', foam = 0.9, alpha = 0.92, level0 = null }) {
  const nv = (rings + 1) * (segs + 1);
  const pos = new Float32Array(nv * 3); const dep = new Float32Array(nv);
  let vi = 0;
  for (let k = 0; k <= rings; k++) {
    const r = radius * (k / rings) ** 1.7;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2; const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      pos[vi * 3] = x; pos[vi * 3 + 1] = level; pos[vi * 3 + 2] = z;
      dep[vi] = level - field.heightAt(x, z);
      vi++;
    }
  }
  const idx = new Uint32Array(rings * segs * 6); let ii = 0;
  for (let k = 0; k < rings; k++) for (let s = 0; s < segs; s++) {
    const a = k * (segs + 1) + s; const b = a + segs + 1;
    idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = b; idx[ii++] = a + 1; idx[ii++] = b + 1; idx[ii++] = b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const noiseTex = cloudNoiseTexture(128, 0x77a1);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) },
    uHor: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uAmb: { value: 1 }, uSunUp: { value: 1 }, uFoam: { value: foam }, uAlpha: { value: alpha }, uNoise: { value: noiseTex }
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aDepth; varying float vDepth; varying vec3 vWP;
      #include <fog_pars_vertex>
      void main() {
        vDepth = aDepth; vWP = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uHor; uniform vec3 uZen; uniform vec3 uSunCol; uniform vec3 uSunDir;
      uniform float uAmb; uniform float uSunUp; uniform float uFoam; uniform float uAlpha; uniform sampler2D uNoise;
      varying float vDepth; varying vec3 vWP;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWP.xz * 0.30;
        vec3 n1 = texture2D(uNoise, p + vec2(uTime * 0.018, uTime * 0.011)).rgb;
        vec3 n2 = texture2D(uNoise, p * 2.7 - vec2(uTime * 0.03, -uTime * 0.021)).rgb;
        vec3 N = normalize(vec3((n1.g - 0.5) * 0.55 + (n2.b - 0.5) * 0.4, 1.0, (n1.b - 0.5) * 0.55 + (n2.g - 0.5) * 0.4));
        vec3 V = normalize(cameraPosition - vWP);
        float fres = 0.05 + 0.8 * pow(1.0 - max(dot(N, V), 0.0), 3.5);
        float d = clamp(vDepth * 0.5, 0.0, 1.0);
        vec3 body = mix(uShallow, uDeep, pow(d, 0.65)) * uAmb;
        vec3 sky = mix(uHor, uZen, 0.45);
        vec3 col = mix(body, sky, fres);
        vec3 H = normalize(uSunDir + V);
        col += uSunCol * (pow(max(dot(N, H), 0.0), 260.0) * 1.6 + pow(max(dot(N, H), 0.0), 40.0) * 0.12) * uSunUp;
        // espuma de orilla: franja animada donde el agua es muy somera
        float w = vDepth + (n1.r - 0.5) * 0.35 + sin(uTime * 1.2 + vWP.x * 0.5 + vWP.z * 0.3) * 0.07;
        float foam = (1.0 - smoothstep(0.02, 0.32, w)) * smoothstep(-0.25, 0.0, w) * uFoam;
        float foam2 = (1.0 - smoothstep(0.3, 0.5, abs(w - 0.62 - sin(uTime * 0.8) * 0.12))) * 0.35 * uFoam * step(0.02, vDepth);
        col = mix(col, vec3(0.95, 0.98, 0.97) * (0.35 + 0.65 * uAmb), clamp(foam + foam2 * (n2.r), 0.0, 0.9));
        float a = mix(0.28, uAlpha, smoothstep(0.0, 0.9, vDepth));
        a = max(a, foam);
        gl_FragColor = vec4(col, a * step(-0.15, vDepth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'water'; mesh.frustumCulled = false; mesh.renderOrder = 1;
  mesh.userData.castPolicy = 'none';
  return {
    mesh,
    apply(env, t) {
      const u = uniforms;
      u.uTime.value = t; u.uHor.value.copy(env.hor); u.uZen.value.copy(env.zen);
      u.uSunCol.value.copy(env.light.color); u.uSunDir.value.copy(env.light.dir);
      u.uAmb.value = 0.16 + 0.84 * (1 - env.night); u.uSunUp.value = Math.min(1, env.light.intensity * 0.5);
    },
    dispose() { geo.dispose(); mat.dispose(); noiseTex.dispose(); }
  };
}
