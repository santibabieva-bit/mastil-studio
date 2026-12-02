/**
 * Postproceso del 3D (sin dependencias: shaders propios sobre three.js).
 *
 *   escena (HDR, MSAA, con profundidad)
 *     → profundidad de campo con bokeh (sólo Ultra)
 *     → bloom por niveles: lo que brilla (trastes, cuerdas, notas) sangra luz
 *     → mezcla final: tone mapping del renderer, viñeta y grano de película
 *
 * Trabaja con alfa premultiplicado: el fondo del escenario es CSS y se ve a
 * través del lienzo, así que el bloom también se extiende sobre ese fondo.
 */

export const QUALITY_LEVELS = [
  ['auto', 'Auto'], ['ultra', 'Ultra'], ['medium', 'Media'], ['low', 'Baja'],
];

/** Ajustes de cada calidad (pixelRatio máximo, postproceso, sombras). */
export const QUALITY = {
  ultra: { dpr: 2, post: true, dof: true, samples: 4, shadow: 4096, levels: 5 },
  medium: { dpr: 1.5, post: true, dof: false, samples: 4, shadow: 2048, levels: 4 },
  low: { dpr: 1, post: false, dof: false, samples: 0, shadow: 1024, levels: 0 },
};

/** Calidad de partida en «Auto»: Ultra en escritorio, Media en móvil o tableta. */
export function autoQuality(env = globalThis) {
  const coarse = !!env.matchMedia?.('(pointer: coarse)').matches;
  const cores = env.navigator?.hardwareConcurrency ?? 4;
  return coarse || cores < 4 ? 'medium' : 'ultra';
}

/**
 * Baja la calidad si los fotogramas van lentos: media móvil del tiempo de
 * fotograma; tras ~1,5 s por encima del límite, un escalón menos. Nunca sube
 * sola (evita que oscile).
 */
export function createGovernor({ limitMs = 24, patience = 90 } = {}) {
  let avg = 16.7;
  let slow = 0;
  return {
    sample(dt) {
      if (!(dt > 0) || dt > 250) return false; // pestaña en pausa o salto
      avg += (dt - avg) * 0.08;
      slow = avg > limitMs ? slow + 1 : Math.max(0, slow - 2);
      if (slow < patience) return false;
      slow = 0; avg = 16.7;
      return true;
    },
    get avg() { return avg; },
  };
}
export const lowerQuality = (q) => (q === 'ultra' ? 'medium' : 'low');

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT = `uniform sampler2D tMap; uniform float threshold; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tMap, vUv);
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(threshold, threshold + 0.6, l);
  gl_FragColor = vec4(c.rgb * k, c.a * k);
}`;

// Reducción de 13 muestras (como en los motores de juego): suave y sin parpadeo.
const DOWN = `uniform sampler2D tMap; uniform vec2 texel; varying vec2 vUv;
void main(){
  vec2 t = texel;
  vec4 a = texture2D(tMap, vUv + t * vec2(-2.0, 2.0)), b = texture2D(tMap, vUv + t * vec2(0.0, 2.0)), c = texture2D(tMap, vUv + t * vec2(2.0, 2.0));
  vec4 d = texture2D(tMap, vUv + t * vec2(-2.0, 0.0)), e = texture2D(tMap, vUv), f = texture2D(tMap, vUv + t * vec2(2.0, 0.0));
  vec4 g = texture2D(tMap, vUv + t * vec2(-2.0, -2.0)), h = texture2D(tMap, vUv + t * vec2(0.0, -2.0)), i = texture2D(tMap, vUv + t * vec2(2.0, -2.0));
  vec4 j = texture2D(tMap, vUv + t * vec2(-1.0, 1.0)), k = texture2D(tMap, vUv + t * vec2(1.0, 1.0));
  vec4 l = texture2D(tMap, vUv + t * vec2(-1.0, -1.0)), m = texture2D(tMap, vUv + t * vec2(1.0, -1.0));
  gl_FragColor = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
}`;

// Ampliación con filtro tienda de 9 muestras, sumada al nivel de encima.
const UP = `uniform sampler2D tSmall; uniform sampler2D tCur; uniform vec2 texel; uniform float radius; varying vec2 vUv;
void main(){
  vec2 t = texel * radius;
  vec4 s = texture2D(tSmall, vUv) * 4.0;
  s += (texture2D(tSmall, vUv + vec2(t.x, 0.0)) + texture2D(tSmall, vUv - vec2(t.x, 0.0)) + texture2D(tSmall, vUv + vec2(0.0, t.y)) + texture2D(tSmall, vUv - vec2(0.0, t.y))) * 2.0;
  s += texture2D(tSmall, vUv + t) + texture2D(tSmall, vUv - t) + texture2D(tSmall, vUv + vec2(t.x, -t.y)) + texture2D(tSmall, vUv + vec2(-t.x, t.y));
  gl_FragColor = s / 16.0 + texture2D(tCur, vUv);
}`;

// Bokeh: disco de 40 muestras en espiral áurea; cada muestra sólo cuenta si su
// propio círculo de confusión llega hasta aquí (no se cuela lo nítido en lo borroso).
const DOF = `#include <packing>
uniform sampler2D tMap; uniform sampler2D tDepth; uniform vec2 texel; uniform float near; uniform float far;
uniform float focus; uniform float range; uniform float maxBlur; varying vec2 vUv;
float coc(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  if (d >= 1.0) return maxBlur;
  float z = -perspectiveDepthToViewZ(d, near, far);
  return clamp(abs(z - focus) / range, 0.0, 1.0) * maxBlur;
}
void main(){
  float c0 = coc(vUv);
  vec4 acc = texture2D(tMap, vUv); float w = 1.0;
  if (c0 > 0.5) {
    for (int i = 1; i < 40; i++) {
      float fi = float(i);
      float r = sqrt(fi / 40.0) * c0;
      float a = fi * 2.39996323;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * texel;
      float cs = coc(uv);
      float k = smoothstep(r - 1.0, r + 0.5, cs);
      acc += texture2D(tMap, uv) * k; w += k;
    }
  }
  gl_FragColor = acc / w;
}`;

const FINAL = `uniform sampler2D tMap; uniform sampler2D tBloom; uniform float bloom; uniform float vignette;
uniform float grain; uniform float time; uniform vec2 aspect; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main(){
  vec4 c = texture2D(tMap, vUv);
  vec4 b = texture2D(tBloom, vUv) * bloom;
  vec3 rgb = c.rgb + b.rgb;
  float a = clamp(c.a + max(b.r, max(b.g, b.b)), 0.0, 1.0);
  gl_FragColor = vec4(rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec2 q = (vUv - 0.5) * aspect;
  gl_FragColor.rgb *= 1.0 - vignette * smoothstep(0.35, 1.05, dot(q, q) * 1.6);
  gl_FragColor.rgb += (hash(vUv * 913.0) - 0.5) * grain * gl_FragColor.a;
}`;

export function createPost(THREE, renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const fsScene = new THREE.Scene();
  fsScene.add(quad);
  const mat = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
  });
  const M = {
    bright: mat(BRIGHT, { tMap: { value: null }, threshold: { value: 0.9 } }),
    down: mat(DOWN, { tMap: { value: null }, texel: { value: new THREE.Vector2() } }),
    up: mat(UP, { tSmall: { value: null }, tCur: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 1 } }),
    dof: mat(DOF, {
      tMap: { value: null }, tDepth: { value: null }, texel: { value: new THREE.Vector2() },
      near: { value: 1 }, far: { value: 1000 }, focus: { value: 100 }, range: { value: 100 }, maxBlur: { value: 8 },
    }),
    final: mat(FINAL, {
      tMap: { value: null }, tBloom: { value: null }, bloom: { value: 0.6 }, vignette: { value: 0.25 },
      grain: { value: 0.02 }, time: { value: 0 }, aspect: { value: new THREE.Vector2(1, 1) },
    }, { toneMapped: true, transparent: true, premultipliedAlpha: true }),
  };
  const rtOpts = { type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace, depthBuffer: false };
  let scene = null;
  let dof = null;
  let down = [];
  let up = [];
  let size = { w: 0, h: 0, samples: -1, levels: -1 };

  function build(w, h, samples, levels) {
    for (const t of [scene, dof, ...down, ...up]) t?.dispose();
    scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace, samples });
    scene.depthTexture = new THREE.DepthTexture(w, h);
    dof = new THREE.WebGLRenderTarget(w, h, rtOpts);
    down = []; up = [];
    let dw = Math.max(1, w >> 1);
    let dh = Math.max(1, h >> 1);
    for (let i = 0; i < levels; i += 1) {
      down.push(new THREE.WebGLRenderTarget(dw, dh, rtOpts));
      up.push(new THREE.WebGLRenderTarget(dw, dh, rtOpts));
      dw = Math.max(1, dw >> 1); dh = Math.max(1, dh >> 1);
    }
    size = { w, h, samples, levels };
  }

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, cam);
  }

  /**
   * Dibuja `world` con postproceso.
   * o = { quality, bloom, threshold, vignette, grain, focus, range, time, overlay(fn) }
   */
  function render(world, camera, o) {
    const q = QUALITY[o.quality] ?? QUALITY.medium;
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = buf.x; const h = buf.y;
    if (w !== size.w || h !== size.h || q.samples !== size.samples || q.levels !== size.levels) build(w, h, q.samples, q.levels);

    renderer.setRenderTarget(scene);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(world, camera);

    let base = scene.texture;
    if (q.dof) {
      M.dof.uniforms.tMap.value = scene.texture;
      M.dof.uniforms.tDepth.value = scene.depthTexture;
      M.dof.uniforms.texel.value.set(1 / w, 1 / h);
      M.dof.uniforms.near.value = camera.near;
      M.dof.uniforms.far.value = camera.far;
      M.dof.uniforms.focus.value = o.focus;
      M.dof.uniforms.range.value = o.range;
      M.dof.uniforms.maxBlur.value = (o.maxBlur ?? 7) * renderer.getPixelRatio();
      pass(M.dof, dof);
      base = dof.texture;
    }

    // Bloom: umbral → niveles hacia abajo → de vuelta hacia arriba sumando.
    M.bright.uniforms.tMap.value = base;
    M.bright.uniforms.threshold.value = o.threshold ?? 0.9;
    pass(M.bright, down[0]);
    for (let i = 1; i < down.length; i += 1) {
      M.down.uniforms.tMap.value = down[i - 1].texture;
      M.down.uniforms.texel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
      pass(M.down, down[i]);
    }
    let small = down[down.length - 1];
    for (let i = down.length - 2; i >= 0; i -= 1) {
      M.up.uniforms.tSmall.value = small.texture;
      M.up.uniforms.tCur.value = down[i].texture;
      M.up.uniforms.texel.value.set(1 / small.width, 1 / small.height);
      pass(M.up, up[i]);
      small = up[i];
    }

    const f = M.final.uniforms;
    f.tMap.value = base;
    f.tBloom.value = small.texture;
    f.bloom.value = o.bloom ?? 0.6;
    f.vignette.value = o.vignette ?? 0.25;
    f.grain.value = o.grain ?? 0.02;
    f.time.value = (o.time ?? 0) % 100;
    f.aspect.value.set(w / Math.max(w, h), h / Math.max(w, h));
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    pass(M.final, null);
  }

  function dispose() {
    for (const t of [scene, dof, ...down, ...up]) t?.dispose();
    for (const m of Object.values(M)) m.dispose();
    quad.geometry.dispose();
  }

  return { render, dispose };
}
