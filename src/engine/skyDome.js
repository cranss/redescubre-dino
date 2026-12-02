/**
 * Cielo procedural (una esfera, UN draw call, sin texturas grandes):
 *  - degradé cenit → horizonte (el horizonte se funde con el color de la niebla);
 *  - sol (disco + halo), luna con manchas, estrellas y una nebulosa tenue de noche
 *    (en el espíritu del cielo-nebulosa de Webgeons: ruido horneado una vez en CPU);
 *  - nubes «volumétricas»: capa plana proyectada, 3 lecturas de una textura de
 *    ruido fbm; en Alta se toma una lectura extra hacia el sol para sombrear
 *    el cuerpo de la nube (borde iluminado / panza oscura); en Baja se finge
 *    con el propio ruido.
 * La esfera sigue a la cámara (main.js copia su posición), así el cielo no tiene paralaje.
 */
import * as THREE from 'three';
import { cloudNoiseTexture, nebulaTexture } from './noise.js?v=315faec-music';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uFog;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uMoonDir;
uniform vec3 uCloudLit; uniform vec3 uCloudShade;
uniform float uNight; uniform float uMoonVis; uniform float uTime; uniform float uCover;
uniform sampler2D uCloud; uniform sampler2D uNeb;
varying vec3 vDir;

float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }

// densidad de nube en la capa plana (3 lecturas = 3 «octavas»)
float cloudDens(vec2 uv) {
  float t = uTime * 0.0035;
  vec3 a = texture2D(uCloud, uv * 0.55 + vec2(t, t * 0.35)).rgb;
  float base = a.r * 0.62 + a.g * 0.25;
  vec3 b = texture2D(uCloud, uv * 1.7 + vec2(-t * 1.6, t * 0.5) + a.b * 0.18).rgb;
  base += (b.g - 0.5) * 0.30 + (b.b - 0.5) * 0.14;
  return smoothstep(uCover, uCover + 0.3, base);
}

void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  // --- degradé ---
  float k = smoothstep(0.0, 0.62, up);
  // en el horizonte el cielo ES el color de la niebla (los cerros lejanos se funden sin costura)
  vec3 base = mix(uFog, uHor, smoothstep(0.0, 0.14, up));
  vec3 col = mix(base, uZen, pow(k, 0.75));
  col = mix(col, uFog, smoothstep(0.02, -0.1, up));

  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
  // resplandor del sol (más ancho y cálido cerca del horizonte)
  vec3 glow = uSunCol * (pow(sd, 6.0) * 0.30 + pow(sd, 40.0) * 0.45) * sunUp;
  col += glow * (1.0 - uNight);
  // disco solar
  float disc = smoothstep(0.9992, 0.9995, sd);
  col = mix(col, uSunCol * 3.0, disc * sunUp * smoothstep(-0.02, 0.03, up));

  // --- estrellas + nebulosa de noche ---
  float nightA = uNight * smoothstep(-0.02, 0.2, up);
  if (nightA > 0.01) {
    vec3 sp = d * 90.0;
    vec3 cell = floor(sp);
    float h = hash31(cell);
    vec3 f = fract(sp) - 0.5;
    float star = step(0.965, h) * smoothstep(0.34, 0.0, length(f));
    star *= 0.6 + 0.4 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);
    vec3 sp2 = d * 38.0;
    float h2 = hash31(floor(sp2) + 7.0);
    float big = step(0.985, h2) * smoothstep(0.3, 0.0, length(fract(sp2) - 0.5));
    float lon = atan(d.z, d.x) / 6.28318 + 0.5;
    float lat = asin(clamp(d.y, -1.0, 1.0)) / 3.14159 + 0.5;
    vec4 neb = texture2D(uNeb, vec2(lon, lat));
    vec3 nebCol = vec3(0.55, 0.45, 0.95) * neb.r * 0.5 + vec3(0.2, 0.55, 0.95) * neb.b * neb.g * 0.4 + vec3(0.95, 0.5, 0.6) * neb.g * neb.r * 0.18;
    col += (vec3(0.85, 0.9, 1.0) * (star * 0.9 + big * 1.4) + nebCol * 0.38) * nightA;
  }

  // --- luna (disco ~2,6° con manchas + halo suave) ---
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.40, 0.50, 0.85) * (pow(md, 60.0) * 0.30 + pow(md, 400.0) * 0.35) * uMoonVis;
  float mdisc = smoothstep(0.99895, 0.99915, md);
  if (mdisc > 0.0) {
    float maria = texture2D(uNeb, vec2(fract(d.x * 22.0 + d.z * 9.0), fract(d.y * 22.0))).g;
    vec3 moon = mix(vec3(0.95, 0.96, 1.0), vec3(0.58, 0.64, 0.80), smoothstep(0.3, 0.8, maria) * 0.85);
    col = mix(col, moon * 1.25, mdisc * uMoonVis);
  }

  // --- cirros finos y altos (solo Alta: una lectura más) ---
  #ifdef CLOUD_LIGHT
  if (up > 0.04) {
    vec2 cuv = d.xz / (up + 0.45) * vec2(0.32, 1.1) + vec2(uTime * 0.0016, 0.0);
    float c = texture2D(uCloud, cuv).g;
    c = smoothstep(0.52, 0.78, c) * 0.34 * smoothstep(0.04, 0.3, up);
    vec3 cirrus = mix(uCloudShade, uCloudLit, 0.8);
    col = mix(col, cirrus, c * (1.0 - uNight * 0.7));
  }
  #endif

  // --- nubes ---
  if (up > 0.0) {
    float inv = 1.0 / (up + 0.16);       // proyección a una capa plana (horizonte comprimido)
    vec2 uv = d.xz * inv * 0.42;
    float dens = cloudDens(uv);
    if (dens > 0.004) {
      #ifdef CLOUD_LIGHT
        // una lectura hacia el sol: si hay más nube entre el punto y el sol, panza oscura
        vec2 toSun = normalize(uSunDir.xz + vec2(0.0001)) * 0.05;
        float dl = cloudDens(uv + toSun);
        float lit = clamp(0.62 + (dens - dl) * 2.8, 0.0, 1.0);
      #else
        float lit = clamp(0.35 + dens * 0.5 + (hash31(vec3(uv * 8.0, 1.0)) - 0.5) * 0.1, 0.0, 1.0);
      #endif
      float thick = smoothstep(0.2, 1.0, dens);
      vec3 cc = mix(uCloudShade, uCloudLit, lit);
      cc = mix(cc, uCloudShade, thick * 0.35);
      // borde plateado hacia el sol / la luna
      cc += uSunCol * pow(sd, 10.0) * (1.0 - thick * 0.8) * 0.55 * (1.0 - uNight) * sunUp;
      cc += vec3(0.5, 0.6, 0.9) * pow(md, 12.0) * (1.0 - thick * 0.6) * 0.35 * uMoonVis;
      // se pierden en el horizonte (niebla) y las estrellas quedan tapadas por la nube densa
      float horizonFade = smoothstep(0.0, 0.24, up);
      col = mix(col, cc, dens * 0.93 * horizonFade);
    }
  }
  // sin tonemapping (toneMapped:false): el color del horizonte coincide EXACTO con el de la niebla
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createSkyDome(preset) {
  const cloudTex = cloudNoiseTexture(256);
  const nebTex = nebulaTexture(256, 128);
  const uniforms = {
    uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
    uNight: { value: 0 }, uMoonVis: { value: 0 }, uTime: { value: 0 }, uCover: { value: 0.38 },
    uCloud: { value: cloudTex }, uNeb: { value: nebTex }
  };
  const make = (light) => new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    defines: light ? { CLOUD_LIGHT: 1 } : {}
  });
  // dos materiales (Alta con sombreado de nubes / Baja barato) que comparten uniforms
  const matHigh = make(true); const matLow = make(false);
  let current = preset?.name === 'low' ? matLow : matHigh;
  return {
    material: () => current,
    uniforms,
    setCover(c) { uniforms.uCover.value = c; },
    setQuality(p) { current = p.name === 'low' ? matLow : matHigh; return current; },
    /** Copia el estado del ciclo día/noche a los uniforms. */
    apply(env, t) {
      const u = uniforms;
      u.uZen.value.copy(env.zen); u.uHor.value.copy(env.hor); u.uFog.value.copy(env.fog);
      u.uSunDir.value.copy(env.sunDir); u.uSunCol.value.copy(env.sunCol); u.uMoonDir.value.copy(env.moonDir);
      u.uCloudLit.value.copy(env.cloudLit); u.uCloudShade.value.copy(env.cloudShade);
      u.uNight.value = env.night; u.uMoonVis.value = env.moonVis; u.uTime.value = t;
    },
    dispose() { cloudTex.dispose(); nebTex.dispose(); matHigh.dispose(); matLow.dispose(); }
  };
}
