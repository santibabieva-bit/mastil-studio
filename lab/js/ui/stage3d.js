/**
 * Modo Foco en 3D de verdad (WebGL con three.js, copia local en lab/vendor/three).
 *
 * Reconstruye el mástil del SVG como una guitarra: diapasón de palorrosa o ébano
 * con veta, radio curvo, trastes metálicos, cuerdas lisas y entorchadas, marcas
 * de nácar, luces y sombras suaves. Las notas son esferas de cristal que flotan
 * sobre las cuerdas. No hay otra fuente de datos que el propio SVG del mástil:
 * sus posiciones (trastes, cuerdas, marcas) se leen una vez y las notas
 * (`.ab-dot`) se siguen cada fotograma, con sus animaciones incluidas.
 */

const THREE_URL = new URL('../../vendor/three/three.module.js', import.meta.url).href;
const ENV_URL = new URL('../../vendor/three/RoomEnvironment.js', import.meta.url).href;

let lib = null;
async function loadLib() {
  if (!lib) {
    const [THREE, env] = await Promise.all([import(THREE_URL), import(ENV_URL)]);
    lib = { THREE, RoomEnvironment: env.RoomEnvironment };
  }
  return lib;
}

/** Aspectos del 3D real. */
export const LOOKS_3D = [['rosewood', 'Madera premium'], ['ebony', 'Estudio'], ['galaxy', 'Neón']];

const LOOK = {
  rosewood: {
    wood: { base: '#2b130a', dark: '#0d0402', light: '#5a2b17', rough: 0.4, clear: 0.45 },
    side: '#1d0e07', fret: 0xd8dde3, fretRough: 0.24, plain: 0xe8e4da, wound: 0xb3a896, nut: 0xefe6d0,
    env: 0.42, exposure: 0.96, key: [0xffe2bd, 2.7], rim: [0xff9a58, 2.2], fill: [0xffd0a0, 0.18],
    ghost: { color: '#6c5e4e', emissive: '#3a2c20', emissiveI: 0.3, opacity: 0.9 }, glow: 0.55, text: '#e4d3b4', pearl: 0xeee8dc,
  },
  ebony: {
    wood: { base: '#100d0b', dark: '#040302', light: '#282019', rough: 0.34, clear: 0.6 },
    side: '#080605', fret: 0xd4b26a, fretRough: 0.26, plain: 0xdad4c7, wound: 0xa79e8d, nut: 0xe6ddc7,
    env: 0.38, exposure: 1.0, key: [0xffe5c2, 2.3], rim: [0x6fa8ff, 2.4], fill: [0xffc890, 0.22],
    ghost: { color: '#6e6556', emissive: '#40372a', emissiveI: 0.3, opacity: 0.9 }, glow: 0.55, text: '#e0d4bb', pearl: 0xe6e6e6,
  },
  galaxy: {
    wood: { base: '#0a0c14', dark: '#04050a', light: '#1a2036', rough: 0.2, clear: 1 },
    side: '#06070c', fret: 0xcfe4ff, fretRough: 0.14, plain: 0xd6e6ff, wound: 0x8fb6ff, nut: 0xdfe8ff,
    env: 0.45, exposure: 1.2, key: [0xc3d4ff, 2.0], rim: [0xc45bff, 3.6], fill: [0x19d4ff, 1.6],
    ghost: { color: '#16465c', emissive: '#1fd6ff', emissiveI: 0.5, opacity: 0.85 }, glow: 0.95, text: '#bfe9ff', pearl: 0xcfe4ff,
  },
};

/* ───────────── texturas procedurales ───────────── */

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Veta de madera: vetas largas a lo largo del mástil (eje horizontal de la imagen). */
function woodCanvas(w, d) {
  const W = 2048;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = rng(7);
  g.fillStyle = w.base;
  g.fillRect(0, 0, W, H);
  // Bandas anchas de tono.
  for (let i = 0; i < 60; i += 1) {
    const y = r() * H;
    const h = 6 + r() * 38;
    const grad = g.createLinearGradient(0, y - h, 0, y + h);
    const col = r() < 0.5 ? w.dark : w.light;
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `${col}${Math.floor(40 + r() * 90).toString(16)}`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, y - h, W, h * 2);
  }
  // Vetas finas, ligeramente onduladas.
  for (let i = 0; i < 700; i += 1) {
    const y0 = r() * H;
    const len = 300 + r() * 1700;
    const x0 = r() * (W - len);
    const amp = 0.4 + r() * 2.2;
    const ph = r() * 6.28;
    g.strokeStyle = r() < 0.55 ? w.dark : w.light;
    g.globalAlpha = 0.05 + r() * 0.2;
    g.lineWidth = 0.4 + r() * 1.7;
    g.beginPath();
    for (let x = 0; x <= len; x += 24) {
      const y = y0 + Math.sin(x * 0.012 + ph) * amp;
      if (x === 0) g.moveTo(x0 + x, y); else g.lineTo(x0 + x, y);
    }
    g.stroke();
  }
  // Poros: puntitos cortos oscuros.
  g.globalAlpha = 0.5;
  g.fillStyle = w.dark;
  for (let i = 0; i < 2200; i += 1) g.fillRect(r() * W, r() * H, 6 + r() * 22, 0.7 + r() * 0.9);
  g.globalAlpha = 1;
  return c;
}

function coilCanvas() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 16;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 16);
  grad.addColorStop(0, '#222');
  grad.addColorStop(0.5, '#fff');
  grad.addColorStop(1, '#222');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 16);
  return c;
}

function glowCanvas() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** Disco de nota para un sprite: aro, relleno, brillo y texto siempre de frente. */
function noteCanvas(text, fill, kind, ghostColor = '#7a6c58') {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const center = S / 2;
  const radius = 100;
  const color = kind === 'ghost' ? ghostColor : fill;
  g.clearRect(0, 0, S, S);
  // Halo exterior suave.
  const halo = g.createRadialGradient(center, center, radius * 0.7, center, center, radius * 1.25);
  halo.addColorStop(0, kind === 'ghost' ? 'rgba(0,0,0,0)' : `${color}55`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, S, S);
  // Cuerpo del disco.
  g.beginPath();
  g.arc(center, center, radius, 0, Math.PI * 2);
  g.fillStyle = kind === 'ghost' ? `${ghostColor}66` : color;
  g.globalAlpha = kind === 'ghost' ? 0.55 : 0.95;
  g.fill();
  g.globalAlpha = 1;
  // Aro.
  g.beginPath();
  g.arc(center, center, radius - 4, 0, Math.PI * 2);
  g.lineWidth = kind === 'ghost' ? 5 : 7;
  g.strokeStyle = kind === 'ghost' ? `${ghostColor}cc` : '#ffffff';
  g.setLineDash(kind === 'next' ? [16, 11] : []);
  g.stroke();
  g.setLineDash([]);
  // Brillo superior.
  const gloss = g.createLinearGradient(0, 26, 0, 150);
  gloss.addColorStop(0, 'rgba(255,255,255,.45)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  g.beginPath();
  g.arc(center, center - 18, radius * 0.62, Math.PI * 0.9, Math.PI * 1.9);
  g.strokeStyle = gloss;
  g.lineWidth = 18;
  g.stroke();
  // Texto.
  g.font = `800 ${text.length > 2 ? 64 : 86}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(3, 8, 16, .55)';
  g.lineWidth = 8;
  g.strokeText(text, center, center + 4);
  g.fillStyle = '#ffffff';
  g.fillText(text, center, center + 4);
  return c;
}

function labelCanvas(text, color, weight = 800) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.font = `${weight} ${text.length > 2 ? 54 : 78}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,.55)';
  g.lineWidth = 9;
  g.strokeText(text, 64, 68);
  g.fillStyle = color;
  g.fillText(text, 64, 68);
  return c;
}

/* ───────────── geometría del SVG ───────────── */

function readGeometry(svg) {
  const num = (e, a) => Number(e.getAttribute(a));
  const board = svg.querySelector('rect[fill="#faf7f0"]');
  if (!board) return null;
  const x0 = num(board, 'x');
  const z0 = num(board, 'y');
  const w = num(board, 'width');
  const d = num(board, 'height');
  const strings = [...svg.querySelectorAll('[data-string]')].map((p) => {
    const m = /M\s*([-\d.]+)[ ,]+([-\d.]+)\s*L\s*([-\d.]+)/.exec(p.getAttribute('d') ?? '');
    return m ? { i: Number(p.dataset.string), x1: Number(m[1]), z: Number(m[2]), x2: Number(m[3]), sw: Number(p.getAttribute('stroke-width')) || 2 } : null;
  }).filter(Boolean);
  const frets = [...svg.querySelectorAll('line[stroke="#b9ad95"]')].map((l) => num(l, 'x1'));
  const markers = [...svg.querySelectorAll('circle[fill="#e4d9c3"]')].map((c) => ({ x: num(c, 'cx'), z: num(c, 'cy'), r: num(c, 'r') }));
  const texts = [...svg.querySelectorAll(':scope > text')].map((t) => ({ x: num(t, 'x'), z: num(t, 'y'), s: t.textContent.trim(), name: t.getAttribute('font-weight') === '700' }));
  return { x0, z0, w, d, strings, frets, markers, texts };
}

/* ───────────── escena ───────────── */

export async function createStage3D({ svg, host, look = 'rosewood' }) {
  const { THREE, RoomEnvironment } = await loadLib();
  const geo = readGeometry(svg);
  if (!geo || !geo.strings.length) throw new Error('El mástil no tiene la estructura esperada.');
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('Este navegador no tiene WebGL.');

  const canvas = document.createElement('canvas');
  canvas.className = 'stage-gl';
  host.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  // Un poco de niebla al fondo: separa el mástil del vacío y da profundidad.
  scene.fog = new THREE.FogExp2(0x090604, 0.00022);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envMap;
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
  const world = new THREE.Group();
  scene.add(world);

  const cx = geo.x0 + geo.w / 2;
  const cz = geo.z0 + geo.d / 2;
  const R = 1050;
  const sag = (z) => { const dz = Math.min(Math.abs(z - cz), R * 0.9); return Math.sqrt(R * R - dz * dz) - R; };
  const left = geo.x0 - 56;
  const right = geo.x0 + geo.w + 30;
  const boardW = right - left;

  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  /** Plano con la curvatura del radio del diapasón, a una altura `lift` sobre él. */
  function curvedPlane(xa, xb, za, zb, lift, segX = 1, segZ = 56) {
    const g = new THREE.PlaneGeometry(xb - xa, zb - za, segX, segZ);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const z = (za + zb) / 2 + p.getZ(i);
      p.setX(i, (xa + xb) / 2 + p.getX(i));
      p.setZ(i, z);
      p.setY(i, sag(z) + lift);
    }
    g.computeVertexNormals();
    return track(g);
  }

  // Materiales que dependen del aspecto.
  const mats = {};
  let woodTex = null;
  let coilTex = null;
  const glowTex = track(new THREE.CanvasTexture(glowCanvas()));
  const labelCache = new Map();

  const lights = {
    key: new THREE.DirectionalLight(0xffffff, 1),
    rim: new THREE.DirectionalLight(0xffffff, 1),
    fill: new THREE.PointLight(0xffffff, 1, 0, 1.2),
  };
  lights.key.position.set(cx - 260, 620, cz + 420);
  lights.key.target.position.set(cx, 0, cz);
  lights.key.castShadow = true;
  lights.key.shadow.mapSize.set(2048, 2048);
  Object.assign(lights.key.shadow.camera, { left: -boardW / 2 - 40, right: boardW / 2 + 40, top: 230, bottom: -230, near: 50, far: 1600 });
  lights.key.shadow.camera.position.copy(lights.key.position);
  lights.key.shadow.bias = -0.0004;
  lights.key.shadow.normalBias = 0.6;
  lights.key.shadow.radius = 4;
  lights.rim.position.set(cx + 420, 260, cz - 520);
  lights.rim.target.position.set(cx, 0, cz);
  lights.fill.position.set(cx - 120, 140, cz + 360);
  world.add(lights.key, lights.key.target, lights.rim, lights.rim.target, lights.fill);

  /* ── cuerpo del mástil ── */
  const fingerboard = new THREE.Mesh(curvedPlane(left, right, geo.z0 - 4, geo.z0 + geo.d + 4, 0, 1, 56), new THREE.MeshPhysicalMaterial());
  fingerboard.receiveShadow = true;
  world.add(fingerboard);
  const sideBox = new THREE.Mesh(track(new THREE.BoxGeometry(boardW, 26, geo.d + 8)), new THREE.MeshStandardMaterial());
  sideBox.position.set((left + right) / 2, -13 + sag(geo.z0 - 4) - 0.4, cz);
  sideBox.receiveShadow = true;
  world.add(sideBox);

  // Cantos luminosos: en Galaxia son el neón de la etapa; en madera, un filo cálido.
  const edgeMatL = track(new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.3, emissiveIntensity: 0.4 }));
  const edgeMatR = track(edgeMatL.clone());
  const edgeGlowMatL = track(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  const edgeGlowMatR = track(edgeGlowMatL.clone());
  for (const [mat, z] of [[edgeMatL, geo.z0 - 1.2], [edgeMatR, geo.z0 + geo.d + 1.2]]) {
    const edge = new THREE.Mesh(track(new THREE.BoxGeometry(boardW, 2.4, 3)), mat);
    edge.position.set((left + right) / 2, 1.8, z);
    world.add(edge);
  }
  const edgeGlowL = new THREE.Mesh(track(new THREE.PlaneGeometry(boardW, 34)), edgeGlowMatL);
  edgeGlowL.rotation.x = -Math.PI / 2;
  edgeGlowL.position.set((left + right) / 2, 2.2, geo.z0 - 2);
  world.add(edgeGlowL);
  const edgeGlowR = new THREE.Mesh(track(new THREE.PlaneGeometry(boardW, 34)), edgeGlowMatR);
  edgeGlowR.rotation.x = -Math.PI / 2;
  edgeGlowR.position.set((left + right) / 2, 2.2, geo.z0 + geo.d + 2);
  world.add(edgeGlowR);

  // Polvo estelar: sólo aparece en Galaxia, detrás del mástil.
  const starCount = 900;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    starPos[i * 3] = geo.x0 - 900 + Math.random() * (geo.w + 1800);
    starPos[i * 3 + 1] = 160 + Math.random() * 1500;
    starPos[i * 3 + 2] = cz - 1400 + Math.random() * 2800;
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = track(new THREE.PointsMaterial({
    map: glowTex, color: 0xa9d4ff, size: 4.2, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  const stars = new THREE.Points(starGeo, starMat);
  world.add(stars);

  // Suelo de escenario: una rejilla tenue que ancla el mástil en el espacio.
  const grid = new THREE.GridHelper(3200, 64, 0x2b7fa0, 0x123448);
  grid.position.y = -60;
  grid.material.transparent = true;
  grid.material.opacity = 0.16;
  track(grid.geometry); track(grid.material);
  world.add(grid);

  /* ── trastes ── */
  const fretLen = geo.d + 6;
  const fretGeo = track(new THREE.CylinderGeometry(1.15, 1.15, fretLen, 14, 56));
  fretGeo.rotateX(Math.PI / 2);
  {
    const p = fretGeo.attributes.position;
    for (let i = 0; i < p.count; i += 1) p.setY(i, p.getY(i) + sag(cz + p.getZ(i)) + 0.1);
    fretGeo.computeVertexNormals();
  }
  const fretMat = new THREE.MeshStandardMaterial({ metalness: 1 });
  for (const x of geo.frets) {
    const m = new THREE.Mesh(fretGeo, fretMat);
    m.position.set(x, 0, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    world.add(m);
  }
  // Cejuela.
  const nutMat = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.4 });
  const nut = new THREE.Mesh(track(new THREE.BoxGeometry(5, 7, geo.d + 6)), nutMat);
  nut.position.set(geo.x0, 1.2, cz);
  nut.castShadow = true;
  world.add(nut);

  /* ── marcas de nácar ── */
  const pearlMat = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, iridescence: 0.55, iridescenceIOR: 1.4 });
  for (const m of geo.markers) {
    const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(m.r * 0.78, m.r * 0.78, 1.1, 40)), pearlMat);
    disc.position.set(m.x, sag(m.z) + 0.05, m.z);
    disc.receiveShadow = true;
    world.add(disc);
  }

  /* ── cuerdas ── */
  const stringMeshes = [];
  const plainMat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.2 });
  const woundMat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.38 });
  for (const s of geo.strings) {
    const wound = s.i >= Math.ceil(geo.strings.length / 2);
    const radius = 0.55 + s.sw * 0.24;
    const x1 = Math.min(s.x1, geo.x0);
    const len = s.x2 + 24 - x1;
    const gm = track(new THREE.CylinderGeometry(radius, radius, len, 16, 1));
    gm.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(gm, wound ? woundMat : plainMat);
    mesh.position.set(x1 + len / 2, sag(s.z) + 3.1 + radius * 0.2, s.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { wound, len, radius };
    world.add(mesh);
    stringMeshes.push(mesh);
  }

  /* ── etiquetas fijas: números de traste y nombres de cuerda ── */
  const staticLabels = [];
  function labelSprite(text, color, weight) {
    const key = `${text}|${color}|${weight}`;
    let tex = labelCache.get(key);
    if (!tex) { tex = track(new THREE.CanvasTexture(labelCanvas(text, color, weight))); tex.colorSpace = THREE.SRGBColorSpace; labelCache.set(key, tex); }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    return sp;
  }
  for (const t of geo.texts) {
    if (!t.s) continue;
    staticLabels.push({ t, sprite: null });
  }

  /* ── zonas (Forma C…) ── */
  const zoneGroup = new THREE.Group();
  world.add(zoneGroup);
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending });
  let zoneSig = '';
  const zoneLabels = [];
  function syncZones() {
    const zones = [...svg.querySelectorAll('[data-layer="zones"] .ab-zone')];
    const sig = zones.map((z) => `${z.getAttribute('x')}|${z.getAttribute('width')}|${z.nextElementSibling?.textContent ?? ''}`).join(';');
    if (sig === zoneSig) return;
    zoneSig = sig;
    for (const m of [...zoneGroup.children]) { zoneGroup.remove(m); if (m.geometry) m.geometry.dispose(); }
    zoneLabels.length = 0;
    for (const z of zones) {
      const x = Number(z.getAttribute('x'));
      const w = Number(z.getAttribute('width'));
      const zz = Number(z.getAttribute('y'));
      const h = Number(z.getAttribute('height'));
      const geom = curvedPlane(Math.max(x, left), Math.min(x + w, right), zz, zz + h, 0.9, 1, 40);
      const mesh = new THREE.Mesh(geom, zoneMat);
      mesh.renderOrder = 1;
      zoneGroup.add(mesh);
      const label = z.nextElementSibling?.tagName === 'text' ? z.nextElementSibling.textContent : '';
      if (label) {
        const sp = labelSprite(label, '#ffffff', 700);
        sp.scale.set(30, 30, 1);
        sp.position.set(x + w / 2, 10, zz - 10);
        zoneGroup.add(sp);
        zoneLabels.push(sp);
      }
    }
  }

  /* ── notas como discos luminosos que miran siempre a la cámara ── */
  const dots = new Map();
  const glowMats = new Map();
  const noteTex = new Map();
  function glowMat(color) {
    if (!glowMats.has(color)) {
      glowMats.set(color, track(new THREE.SpriteMaterial({
        map: glowTex, color, transparent: true, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, opacity: 0.4,
      })));
    }
    return glowMats.get(color);
  }
  function noteTexture(text, fill, kind, L) {
    const key = `${text}|${fill}|${kind}|${L.ghost.color}`;
    if (noteTex.has(key)) return noteTex.get(key);
    const tex = track(new THREE.CanvasTexture(noteCanvas(text, fill, kind, L.ghost.color)));
    tex.colorSpace = THREE.SRGBColorSpace;
    noteTex.set(key, tex);
    return tex;
  }
  function makeDot() {
    const group = new THREE.Group();
    const disc = new THREE.Sprite(new THREE.SpriteMaterial({
      transparent: true, depthWrite: false, depthTest: false,
    }));
    disc.renderOrder = 6;
    group.add(disc);
    const glow = new THREE.Sprite(glowMat('#ffffff'));
    glow.renderOrder = 5;
    group.add(glow);
    world.add(group);
    return { group, disc, glow, key: '' };
  }

  function syncDots(L, t) {
    const live = new Set();
    for (const g of svg.querySelectorAll('.ab-dot')) {
      const layer = g.parentElement?.dataset?.layer;
      const cs = getComputedStyle(g);
      const opacity = Number.parseFloat(cs.opacity);
      let o = dots.get(g);
      if (!(opacity > 0.03)) { if (o) o.group.visible = false; continue; }
      const circle = g.querySelector('.note-dot');
      if (!circle) continue;
      const tr = cs.transform && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null;
      if (!tr) continue;
      if (!o) { o = makeDot(); dots.set(g, o); }
      live.add(g);
      const fill = circle.getAttribute('fill') || '#ffffff';
      const dashed = (circle.getAttribute('stroke-dasharray') || 'none') !== 'none';
      const rAttr = Number.parseFloat(getComputedStyle(circle).r) || Number(circle.getAttribute('r')) || 12;
      const kind = layer === 'backdrop' || layer === 'preview' ? 'ghost' : dashed ? 'next' : 'note';
      const text = g.querySelector('text')?.textContent ?? '';
      const key = `${kind}|${fill}|${text}|${L.ghost.color}`;
      const rad = rAttr * (kind === 'note' ? 1.18 : 1);
      const x = tr.m41;
      const z = tr.m42;
      // En 3D sólo las notas que suenan: los fantasmas y las siguientes se
      // amontonaban en perspectiva y tapaban las que importan.
      if (kind !== 'note') { o.group.visible = false; continue; }
      const lift = kind === 'ghost' ? 1.3 : 2.1;
      o.group.visible = true;
      o.group.position.set(x, sag(z) + 3.6 + rad * lift, z);
      if (o.key !== key) {
        o.key = key;
        const tex = noteTexture(kind === 'ghost' ? '' : text, fill, kind, L);
        o.disc.material.map = tex;
        o.disc.material.needsUpdate = true;
        o.glow.material = glowMat(kind === 'ghost' ? L.ghost.emissive : kind === 'next' ? '#f0a35a' : fill);
        o.glow.userData = kind === 'ghost'
          ? { base: look === 'galaxy' ? 0.16 : 0.02, size: 2.2 }
          : kind === 'next'
            ? { base: 0.2, size: 2.6 }
            : { base: L.glow * 1.6, size: 3.8 };
        o.disc.material.opacity = kind === 'ghost' ? 0.22 : 1;
      }
      const pulse = kind === 'note' ? 0.9 + 0.1 * Math.sin(t * 2.4) : 1;
      const size = rad * 1.7 * pulse;
      o.disc.scale.set(size, size, 1);
      o.glow.material.opacity = (o.glow.userData.base ?? 0.3) * opacity * pulse;
      const gs = rad * (o.glow.userData.size ?? 3.2) * pulse;
      o.glow.scale.set(gs, gs, 1);
      o.disc.material.opacity = (kind === 'ghost' ? 0.22 : 1) * opacity;
    }
    for (const [g, o] of dots) {
      if (!live.has(g)) {
        if (!g.isConnected) {
          world.remove(o.group);
          o.disc.material.dispose();
          dots.delete(g);
        } else o.group.visible = false;
      }
    }
  }

  /* ── aplicar un aspecto ── */
  let L = LOOK[look] ?? LOOK.rosewood;
  function applyLook(name) {
    look = LOOK[name] ? name : 'rosewood';
    L = LOOK[look];
    woodTex?.dispose();
    woodTex = new THREE.CanvasTexture(woodCanvas(L.wood));
    woodTex.colorSpace = THREE.SRGBColorSpace;
    woodTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const fb = fingerboard.material;
    fb.map = woodTex;
    fb.bumpMap = woodTex;
    fb.bumpScale = 1.6;
    fb.roughness = L.wood.rough;
    fb.clearcoat = L.wood.clear;
    fb.clearcoatRoughness = 0.35;
    fb.color.set(0xffffff);
    fb.needsUpdate = true;
    sideBox.material.color.set(L.side);
    sideBox.material.roughness = 0.5;

    fretMat.color.set(L.fret);
    fretMat.roughness = L.fretRough;
    nutMat.color.set(L.nut);
    pearlMat.color.set(L.pearl);
    plainMat.color.set(L.plain);
    woundMat.color.set(L.wound);
    if (look === 'galaxy') {
      edgeMatL.color.set(0x0b3944); edgeMatL.emissive.set(0x35e6ff); edgeMatL.emissiveIntensity = 1.5;
      edgeMatR.color.set(0x34124a); edgeMatR.emissive.set(0xd16bff); edgeMatR.emissiveIntensity = 1.5;
      edgeGlowMatL.color.set(0x35e6ff); edgeGlowMatL.opacity = 0.28;
      edgeGlowMatR.color.set(0xd16bff); edgeGlowMatR.opacity = 0.28;
      plainMat.emissive.set(0x1b6f8a); plainMat.emissiveIntensity = 0.5;
      woundMat.emissive.set(0x15506a); woundMat.emissiveIntensity = 0.35;
      stars.visible = true;
      grid.visible = true;
    } else if (look === 'ebony') {
      edgeGlowMatL.color.set(0xffd38a); edgeGlowMatL.opacity = 0.16;
      edgeGlowMatR.color.set(0x6fa8ff); edgeGlowMatR.opacity = 0.16;
      stars.visible = false;
      grid.visible = false;
      edgeMatL.color.set(0x3b2b12); edgeMatL.emissive.set(0xd9a85c); edgeMatL.emissiveIntensity = 0.7;
      edgeMatR.color.set(0x1c2430); edgeMatR.emissive.set(0x6fa8ff); edgeMatR.emissiveIntensity = 0.6;
      plainMat.emissive.set(0x000000); plainMat.emissiveIntensity = 0;
      woundMat.emissive.set(0x000000); woundMat.emissiveIntensity = 0;
    } else {
      edgeMatL.color.set(0x3a1d0f); edgeMatL.emissive.set(0xff9a58); edgeMatL.emissiveIntensity = 0.35;
      edgeMatR.color.set(0x3a1d0f); edgeMatR.emissive.set(0xff9a58); edgeMatR.emissiveIntensity = 0.35;
      edgeGlowMatL.color.set(0xff9a58); edgeGlowMatL.opacity = 0.12;
      edgeGlowMatR.color.set(0xff9a58); edgeGlowMatR.opacity = 0.12;
      plainMat.emissive.set(0x000000); plainMat.emissiveIntensity = 0;
      woundMat.emissive.set(0x000000); woundMat.emissiveIntensity = 0;
      stars.visible = false;
      grid.visible = false;
    }
    if (!coilTex) {
      coilTex = track(new THREE.CanvasTexture(coilCanvas()));
      coilTex.wrapS = THREE.RepeatWrapping;
      coilTex.wrapT = THREE.RepeatWrapping;
    }
    woundMat.bumpMap = coilTex;
    woundMat.bumpScale = 1.4;
    coilTex.repeat.set(1, 220);
    woundMat.needsUpdate = true;
    zoneMat.opacity = look === 'galaxy' ? 0.14 : 0.09;
    scene.environmentIntensity = L.env;
    renderer.toneMappingExposure = L.exposure;
    lights.key.color.set(L.key[0]); lights.key.intensity = L.key[1];
    lights.rim.color.set(L.rim[0]); lights.rim.intensity = L.rim[1];
    lights.fill.color.set(L.fill[0]); lights.fill.intensity = L.fill[1] * 9000;
    // Etiquetas fijas con el color del aspecto.
    for (const s of staticLabels) {
      if (s.sprite) { world.remove(s.sprite); s.sprite.material.dispose(); }
      const t = s.t;
      s.sprite = labelSprite(t.s, L.text, t.name ? 700 : 600);
      const size = t.name ? 20 : 24;
      s.sprite.scale.set(size, size, 1);
      s.sprite.position.set(t.x, t.name ? sag(t.z) + 4 : -2, t.name ? t.z : t.z + 10);
      s.sprite.material.opacity = t.name ? 0.7 : 0.62;
      s.sprite.visible = !t.name; // los nombres de cuerda se amontonan en perspectiva
      world.add(s.sprite);
    }
    for (const o of dots.values()) o.key = '';
    zoneSig = '';
  }
  applyLook(look);

  /* ── cámara según el encuadre (zoom y paneo) del modo Foco ── */
  const ELEV = 34;
  const YAW = 42;
  const FOV = 35;
  function frame(t = 0) {
    const vb = svg.viewBox.baseVal;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    camera.fov = FOV;
    camera.updateProjectionMatrix();
    const vx = vb?.width > 0 ? vb.x + vb.width / 2 : cx;
    const vz = vb?.height > 0 ? vb.y + vb.height / 2 : cz;
    // Vista 3/4 de guitarrista: cuerpo a la derecha, pala al fondo, cámara
    // elevada y ligeramente lateral. Ni lupa ni panel: profundidad legible.
    const vw = Math.min(geo.w + 80, Math.max((vb?.width || geo.w) * 1.15, 470));
    const tan = Math.tan((FOV * Math.PI) / 360);
    const dist = (vw * 1.1) / (2 * camera.aspect * tan);
    const el = (ELEV * Math.PI) / 180;
    const yaw = (YAW * Math.PI) / 180;
    const horiz = dist * Math.cos(el);
    camera.position.set(
      vx + horiz * Math.sin(yaw) + Math.cos(t * 0.27) * 3,
      dist * Math.sin(el) + Math.sin(t * 0.35) * 3,
      vz + horiz * Math.cos(yaw),
    );
    camera.lookAt(vx, 0, vz);
  }

  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let raf = 0;
  let running = false;
  const t0 = performance.now();
  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const t = (now - t0) / 1000;
    frame(t);
    syncZones();
    syncDots(L, t);
    renderer.render(scene, camera);
  }
  function start() {
    if (running) return;
    running = true;
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  function dispose() {
    stop();
    ro.disconnect();
    woodTex?.dispose();
    for (const d of disposables) d.dispose?.();
    for (const o of dots.values()) { o.sphere.material.dispose(); o.label.material.dispose(); }
    for (const s of staticLabels) s.sprite?.material.dispose();
    envMap.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvas.remove();
  }

  start();
  return { start, stop, dispose, setLook: applyLook, get look() { return look; }, canvas };
}
