/**
 * Modo Foco en 3D de verdad (WebGL con three.js, copia local en lab/vendor/three).
 *
 * Reconstruye el mástil del SVG como una guitarra: diapasón de palorrosa o ébano
 * con veta, radio curvo, trastes metálicos, cuerdas lisas y entorchadas, marcas
 * de nácar, luces y sombras suaves. Las notas son esferas brillantes (con volumen,
 * sombra y letra) apoyadas sobre su cuerda. No hay otra fuente de datos que el propio SVG del mástil:
 * sus posiciones (trastes, cuerdas, marcas) se leen una vez y las notas
 * (`.ab-dot`) se siguen cada fotograma, con sus animaciones incluidas.
 */

const THREE_URL = new URL('../../vendor/three/three.module.js', import.meta.url).href;
const ENV_URL = new URL('../../vendor/three/RoomEnvironment.js', import.meta.url).href;
const POST_URL = new URL('./stage3dpost.js', import.meta.url).href;
const HDR_URL = new URL('./hdr.js', import.meta.url).href;
/** Fotos de estudio y maderas escaneadas (Poly Haven, CC0). */
const HDRI_FILE = new URL('../../assets/hdri/studio_small_09_1k.hdr', import.meta.url).href;
const PBR_DIR = new URL('../../assets/pbr/', import.meta.url).href;
/**
 * Maderas reales: `set` = archivos `<set>_diff/nor_gl/rough_1k.jpg`; `tint`
 * multiplica el color (el nogal claro teñido da un ébano creíble); `rotate`
 * gira la veta para que corra a lo largo del mástil; `tiles` = repeticiones
 * a lo ancho del diapasón.
 */
const PBR_WOOD = {
  rosewood: { set: 'rosewood_veneer1', tint: 0x9a8078, rotate: true, tiles: 1.1, rough: 0.85, normal: 0.7 },
  ebony: { set: 'black_walnut_veneer_01', tint: 0x2c2622, tiles: 1.6, rough: 0.8, normal: 0.9 },
  cinema: { set: 'dark_wood', tint: 0x6f625c, tiles: 1.2, rough: 0.75, normal: 0.8 },
  minimal: { set: 'dark_wood', tint: 0x7a6158, tiles: 1.2, rough: 0.7, normal: 0.8 },
  mocha: { set: 'black_walnut_veneer_01', tint: 0x3a3548, tiles: 1.6, rough: 0.85, normal: 0.7 },
  pearls: { set: 'black_walnut_veneer_01', tint: 0x2b2b2e, tiles: 1.6, rough: 0.7, normal: 0.9 },
  arcade: { set: 'black_walnut_veneer_01', tint: 0x40347a, tiles: 1.3, rough: 0.6, normal: 0.9 },
};

let lib = null;
async function loadLib() {
  if (!lib) {
    const [THREE, env, post, hdr] = await Promise.all([import(THREE_URL), import(ENV_URL), import(POST_URL), import(HDR_URL)]);
    lib = { THREE, RoomEnvironment: env.RoomEnvironment, post, parseHDR: hdr.parseHDR };
  }
  return lib;
}

/** Aspectos del 3D real. */
export const LOOKS_3D = [
  ['neon','Neon · Cian y magenta'],
  ['cyberpunk', 'B1 · Cyberpunk'], ['tron', 'B2 · Tron'], ['obsidian', 'B3 · Obsidian'],
  ['aurora', 'B4 · Aurora'], ['amber', 'B5 · Amber Luxury'], ['holographic', 'B6 · Holographic'],
  ['rosewood', 'Madera premium'], ['ebony', 'Estudio'], ['galaxy', 'Neón'], ['flat', 'Plano claro'], ['cinema', 'Cine'],
  ['minimal', 'Minimal · cristal'], ['arcade', 'Escenario'], ['synth', 'Synthwave'], ['glass', 'Cristal'],
  ['crt', 'Fósforo'], ['blueprint', 'Plano técnico'], ['brutal', 'Neobrutal'], ['mocha', 'Mocha'],
  ['boreal', 'Aurora boreal'], ['riso', 'Risografía'], ['pearls', 'Perlas de estudio'],
];

// cam: elev/yaw en grados, fov, fit (cuánto sobra a los lados), dof = desenfoque de fondo.
const CAM = { elev: 58, yaw: 0, fov: 38, fit: 1.04 };

const LOOK = {
  rosewood: {
    wood: { base: '#4b2212', dark: '#1a0a04', light: '#8a4524', rough: 0.3, clear: 0.6, ccr: 0.25, grain: 1 },
    side: '#2a1209', fret: 0xe6e9ed, fretEm: [0x000000, 0], fretRough: 0.2, plain: 0xefe3c4, wound: 0xc89a58, nut: 0xefe6d0,
    strEm: [0x000000, 0, 0x000000, 0],
    env: 0.42, exposure: 0.96, key: [0xffe2bd, 2.7], rim: [0xff9a58, 2.2], fill: [0xffd0a0, 0.18], fog: 0x090604,
    ghost: { color: '#6c5e4e', emissive: '#3a2c20', emissiveI: 0.3, opacity: 0.9 }, glow: 0.35, noteEm: 0.18, text: '#e4d3b4', pearl: 0xeee8dc,
    cam: CAM,
  },
  ebony: {
    wood: { base: '#121316', dark: '#050607', light: '#24272c', rough: 0.5, clear: 0.2, ccr: 0.5, grain: 0.25 },
    side: '#0a0b0d', fret: 0xcfd4da, fretEm: [0x000000, 0], fretRough: 0.22, plain: 0xeceef0, wound: 0xc3c8cf, nut: 0xe6e8ea,
    strEm: [0x000000, 0, 0x000000, 0],
    env: 0.34, exposure: 1.0, key: [0xf2f5ff, 2.0], rim: [0x8fb4ff, 1.6], fill: [0xdfe6f5, 0.2], fog: 0x0a0c10,
    ghost: { color: '#6e7480', emissive: '#30343c', emissiveI: 0.3, opacity: 0.9 }, glow: 0.3, noteEm: 0.12, text: '#d5dae3', pearl: 0xdfe3e8,
    cam: CAM,
  },
  galaxy: {
    wood: { base: '#05070e', dark: '#020308', light: '#10172a', rough: 0.5, clear: 0.55, ccr: 0.55, grain: 0.3 },
    side: '#04050a', fret: 0x35e6ff, fretGrad: ['#35e6ff', '#d16bff'], fretEm: [0x35e6ff, 1.5], fretRough: 0.16, plain: 0xd6f4ff, wound: 0xe3b8ff, nut: 0xdfe8ff,
    strEm: [0x2fd0ff, 1.2, 0xc45bff, 0.9],
    env: 0.22, exposure: 1.15, key: [0xc3d4ff, 0.9], rim: [0xc45bff, 3.2], fill: [0x19d4ff, 1.4], fog: 0x050612,
    ghost: { color: '#16465c', emissive: '#1fd6ff', emissiveI: 0.5, opacity: 0.85 }, glow: 0.9, noteEm: 0.5, text: '#9fe6ff', pearl: 0xbfeaff,
    cam: CAM,
  },
  flat: {
    wood: { base: '#dfe5ee', dark: '#b9c3d3', light: '#f3f6fb', rough: 0.85, clear: 0, ccr: 0.8, grain: 0.0 },
    side: '#aab4c4', fret: 0x6d7a90, fretEm: [0x000000, 0], fretRough: 0.5, plain: 0x44506a, wound: 0x44506a, nut: 0xffffff,
    strEm: [0x000000, 0, 0x000000, 0],
    env: 0.9, exposure: 1.0, key: [0xffffff, 1.2], rim: [0xcfe0ff, 0.6], fill: [0xffffff, 0.2], fog: 0xe9eef6,
    ghost: { color: '#9aa6bb', emissive: '#c8d2e4', emissiveI: 0.2, opacity: 0.9 }, glow: 0.0, noteEm: 0.0, text: '#33405a', pearl: 0x9aa6bb,
    cam: { elev: 60, yaw: 0, fov: 30, fit: 1.04 },
  },
  cinema: {
    wood: { base: '#18202a', dark: '#05070a', light: '#36424f', rough: 0.36, clear: 0.7, ccr: 0.25, grain: 0.6 },
    side: '#0a0e13', fret: 0xe6c7a0, fretEm: [0x000000, 0], fretRough: 0.2, plain: 0xefe9dc, wound: 0xb6ac98, nut: 0xece3cc,
    strEm: [0x000000, 0, 0x000000, 0],
    env: 0.3, exposure: 0.95, key: [0xffd9ae, 3.4], rim: [0x4f8bd8, 3.0], fill: [0xffc890, 0.12], fog: 0x070a10,
    ghost: { color: '#6e6556', emissive: '#40372a', emissiveI: 0.3, opacity: 0.9 }, glow: 0.7, noteEm: 0.22, text: '#e0d4bb', pearl: 0xe6e6e6,
    cam: { elev: 46, yaw: 0, fov: 52, fit: 1.0 },
  },
};

// Paletas del mismo mástil: no modifican la afinación ni los colores musicales.
const NEON_CAM = { elev: 59, yaw: 0, fov: 32, fit: 1.13 };
function neonLook(a, b, dark, light, options = {}) {
  const { glow = 0.42, emission = 0.22, gold = false, iridescence = 0 } = options;
  return {
    wood: { base: dark, dark: '#020304', light, rough: 0.74, clear: 0.035, ccr: 0.7, grain: 0.85 },
    side: dark, fret: gold ? 0xb99050 : 0xaab5c5, fretGrad: [a, b], fretEm: [a, emission * 0.12], fretRough: 0.17,
    plain: gold ? 0xbca778 : 0xaab8c8, wound: gold ? 0xa88d59 : 0x8795a7, nut: 0x999ca4,
    strEm: [0xffffff, 0.025, 0xd7e3ff, 0.018], env: 0.48, exposure: 0.88,
    key: [0xdce9ff, 0.85], rim: [b, 1.35], fill: [a, 0.25], fog: 0x05070c,
    ghost: LOOK.ebony.ghost, glow, noteEm: 0.16, text: '#e5edf8', pearl: 0x626e79,
    cam: NEON_CAM, neon: true, edgeColors: [a, b], iridescence,
  };
}
Object.assign(LOOK, {
  cyberpunk: neonLook('#12d9ff', '#e338ff', '#090b14', '#242038', { glow: 0.50, emission: 0.32 }),
  neon: {...neonLook('#24f7ff','#ff31cd','#06081b','#152341',{glow:1,emission:.63}),
    glassNotes:true,bloom:.52,cam:{elev:66,yaw:0,fov:33,fit:1.11},
    roles:{'#d84a3e':'#ff48ce','#3f8f5a':'#42ffca','#df812f':'#26dfff','#3b73c9':'#bc98ff','#2b2a26':'#44e9ff','#12120f':'#44e9ff'}},
  tron: neonLook('#00afff', '#b9ecff', '#060d17', '#172b40', { glow: 0.36, emission: 0.30 }),
  obsidian: neonLook('#17c8c0', '#7da8b5', '#080d10', '#202c30', { glow: 0.24, emission: 0.15 }),
  aurora: neonLook('#7259ff', '#24f5bc', '#0a0c1a', '#25243b', { glow: 0.46, emission: 0.27 }),
  amber: neonLook('#ffae35', '#ffe2a6', '#100d09', '#332619', { glow: 0.30, emission: 0.18, gold: true }),
  holographic: neonLook('#75c8ff', '#b36bff', '#0c1020', '#252e45', { glow: 0.48, emission: 0.26, iridescence: 0.38 }),
});

LOOK.flat.light = true;

/* ── Aspectos v7: los mismos temas que los diagramas 2D (theme.js / lab.css) ──
 * `roles` traduce los colores musicales del SVG (tónica, 3.ª, 5.ª, 7.ª, nota
 * neutra) a la paleta del tema; `glassNotes` usa el cristal lacado del híbrido
 * sobre el mástil real; `light` es un aspecto de fondo claro; `grid`, la rejilla. */
const roles = (r, t, f, s, n) => ({ '#d84a3e': r, '#3f8f5a': t, '#df812f': f, '#3b73c9': s, '#2b2a26': n, '#12120f': n });
const solidLook = (o) => ({
  strEm: [0x000000, 0, 0x000000, 0], fretEm: [0x000000, 0], fretRough: 0.22,
  ghost: LOOK.ebony.ghost, cam: CAM, glassNotes: true, ...o,
});
Object.assign(LOOK, {
  minimal: solidLook({
    wood: { base: '#2a201b', dark: '#0e0a08', light: '#463630', rough: 0.55, clear: 0.35, ccr: 0.3, grain: 0.9 },
    side: '#120d0b', fret: 0xd9dde3, fretRough: 0.12, plain: 0xd3d6db, wound: 0xb9b2a6, nut: 0xe6e2d8,
    env: 0.6, exposure: 1.0, key: [0xfff1de, 2.4], rim: [0x5d8dff, 2.2], fill: [0xffb36b, 0.3], fog: 0x07080b,
    glow: 1.15, noteEm: 0.2, text: '#e6e8ec', pearl: 0x3a2f2a, glassNotes: true,
    roles: roles('#f0a840', '#4fc08d', '#ef6f6c', '#3d8bff', '#3d8bff'),
  }),
  // Foto de estudio: ébano, cámara baja en diagonal y perlas lacadas (`glassBody`: más cuerpo de color).
  pearls: solidLook({
    wood: { base: '#17181a', dark: '#060607', light: '#2b2d31', rough: 0.5, clear: 0.3, ccr: 0.4, grain: 0.8 },
    side: '#0a0a0b', fret: 0xdde2e8, fretRough: 0.12, plain: 0xe2e5ea, wound: 0xb9bcc2, nut: 0xe9dcc0,
    env: 0.5, exposure: 1.0, key: [0xf4f7ff, 2.3], rim: [0x9dbcf0, 0.7], fill: [0xdfe8ff, 0.22], fog: 0x06080d,
    glow: 0.7, noteEm: 0.2, text: '#dfe6f2', pearl: 0xc9cdd2, glassBody: 0.6,
    cam: { elev: 52, yaw: -22, fov: 38, fit: 1.12 }, noteScale: 0.84, dofRange: 1,
    roles: roles('#1684ff', '#ff9a1f', '#4fc41c', '#e8323c', '#25b5d6'),
  }),
  arcade: { ...neonLook('#3ad6ff', '#b04dff', '#160d30', '#3a2560', { glow: 0.75, emission: 0.42 }),
    wood: { base: '#1d1238', dark: '#07040f', light: '#3d2a6b', rough: 0.6, clear: 0.2, ccr: 0.5, grain: 1.4 },
    strEm: [0x9fe8ff, 0.35, 0xd0b0ff, 0.3], text: '#e8e4ff', glassNotes: true,
    roles: roles('#ff5a3c', '#3dffa0', '#ffd23f', '#2fc8ff', '#eef0ff') },
  synth: { ...neonLook('#ff2bd6', '#00e5ff', '#0d0518', '#2a1240', { glow: 0.55, emission: 0.35 }),
    grid: true, text: '#f0d9ff', roles: roles('#ff3d7f', '#2bffc6', '#ffb547', '#4d9dff', '#f7eaff') },
  crt: { ...neonLook('#39ff88', '#1fd16b', '#020603', '#0b2a17', { glow: 0.5, emission: 0.3 }),
    text: '#8dffb9', roles: roles('#ff5a4e', '#39ff88', '#ffc23d', '#4fc3ff', '#39ff88') },
  boreal: { ...neonLook('#4dffb8', '#7a5cff', '#070b16', '#18223a', { glow: 0.48, emission: 0.28, iridescence: 0.2 }),
    roles: roles('#ff5e7e', '#4dffb8', '#ffb86b', '#6ba8ff', '#eaf3ff') },
  glass: solidLook({
    wood: { base: '#e9edf7', dark: '#c9d2ea', light: '#ffffff', rough: 0.25, clear: 1, ccr: 0.05, grain: 0 },
    side: '#c9d2ea', fret: 0x8a94b3, fretRough: 0.15, plain: 0x56607f, wound: 0x6a7392, nut: 0xffffff,
    env: 1.0, exposure: 1.05, key: [0xffffff, 1.4], rim: [0xffc6e0, 1.0], fill: [0xa8c0ff, 0.35], fog: 0xeef1f8,
    ghost: LOOK.flat.ghost, glow: 0.25, noteEm: 0.08, text: '#2a3560', pearl: 0xd5dbeb, light: true, glassNotes: true,
    cam: LOOK.flat.cam, roles: roles('#ff4f6d', '#16b07a', '#ff9f1c', '#3d7bff', '#2a3560'),
  }),
  blueprint: solidLook({
    wood: { base: '#0f4c9c', dark: '#0a3479', light: '#1a5fb8', rough: 0.9, clear: 0, ccr: 0.8, grain: 0 },
    side: '#082a63', fret: 0xe8f0ff, plain: 0xdbe9ff, wound: 0xa9c6f5, nut: 0xffffff,
    env: 0.5, exposure: 1.0, key: [0xffffff, 1.6], rim: [0x9ad0ff, 1.2], fill: [0xbcd4ff, 0.25], fog: 0x0a3479,
    glow: 0.3, noteEm: 0.12, text: '#cfe0ff', pearl: 0x2a5aa8,
    roles: roles('#ff6b5b', '#7dffb0', '#ffd166', '#9ad0ff', '#ffffff'),
  }),
  brutal: solidLook({
    wood: { base: '#fffaf0', dark: '#f1e6cf', light: '#ffffff', rough: 0.95, clear: 0, ccr: 0.8, grain: 0 },
    side: '#111111', fret: 0x111111, fretRough: 0.8, plain: 0x111111, wound: 0x222222, nut: 0x111111,
    env: 0.9, exposure: 1.0, key: [0xffffff, 1.3], rim: [0xffffff, 0.4], fill: [0xffffff, 0.2], fog: 0x9fd8ff,
    ghost: LOOK.flat.ghost, glow: 0, noteEm: 0, text: '#111111', pearl: 0x111111, light: true,
    cam: LOOK.flat.cam, roles: roles('#ff5c5c', '#3ddc84', '#ffb020', '#5b8cff', '#111111'),
  }),
  mocha: solidLook({
    wood: { base: '#1e1e2e', dark: '#11111b', light: '#313244', rough: 0.6, clear: 0.3, ccr: 0.4, grain: 0.2 },
    side: '#11111b', fret: 0x9399b2, plain: 0xcdd6f4, wound: 0xa6adc8, nut: 0xcdd6f4,
    env: 0.4, exposure: 1.0, key: [0xf5e0dc, 1.8], rim: [0xcba6f7, 2.0], fill: [0x89b4fa, 0.2], fog: 0x11111b,
    glow: 0.35, noteEm: 0.15, text: '#cdd6f4', pearl: 0x45475a,
    roles: roles('#f38ba8', '#a6e3a1', '#fab387', '#89b4fa', '#cdd6f4'),
  }),
  riso: solidLook({
    wood: { base: '#f3ede2', dark: '#e3d8c4', light: '#fbf8f1', rough: 0.95, clear: 0, ccr: 0.8, grain: 0.15 },
    side: '#2b3990', fret: 0x2b3990, fretRough: 0.7, plain: 0x2b3990, wound: 0x2b3990, nut: 0x2b3990,
    env: 0.8, exposure: 1.0, key: [0xfff6e8, 1.3], rim: [0xff48b0, 0.6], fill: [0xffffff, 0.2], fog: 0xe9e1d2,
    ghost: LOOK.flat.ghost, glow: 0.1, noteEm: 0.05, text: '#2b3990', pearl: 0xff48b0, light: true,
    cam: LOOK.flat.cam, roles: roles('#ff48b0', '#00a95c', '#ffb511', '#0078bf', '#2b3990'),
  }),
});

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
function woodCanvas(w) {
  const W = 4096;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = rng(7);
  g.fillStyle = w.base;
  g.fillRect(0, 0, W, H);
  if(w.weave) {
    const tile=document.createElement('canvas');
    tile.width=tile.height=32;
    const ctx=tile.getContext('2d');
    for(let i=0;i<4;i++) for(let j=0;j<4;j++){
      const across=(i+j)%4<2;
      const grad=ctx.createLinearGradient(0,0,across?0:8,across?8:0);
      grad.addColorStop(0,'#080d13'); grad.addColorStop(.4,across?'#333d4b':'#1c2330'); grad.addColorStop(1,'#0c1016');
      ctx.save();ctx.translate(i*8,j*8);ctx.fillStyle=grad;ctx.fillRect(0,0,8,8);ctx.restore();
    }
    g.rotate(Math.PI/4);g.fillStyle=g.createPattern(tile,'repeat');g.fillRect(-W,-W,W*3,W*3);
    return c;
  }
  if(w.flame) {
    for(let y=0;y<H;y+=2) for(let x=0;x<W;x+=6) {
      const wave=Math.sin(x*.053+Math.sin(y*.009+x*.004)*2+Math.sin(y*.028)*.35);
      g.fillStyle=wave>0?'#fff5cd':'#5f2d10';g.globalAlpha=Math.abs(wave)*.22;g.fillRect(x,y,6,2);
    }
    g.globalAlpha=1;
  }
  // Bandas anchas de tono.
  for (let i = 0; i < 60; i += 1) {
    const y = r() * H;
    const h = 6 + r() * 38;
    const grad = g.createLinearGradient(0, y - h, 0, y + h);
    const col = r() < 0.5 ? w.dark : w.light;
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `${col}${Math.floor((40 + r() * 90) * (w.grain ?? 1) + 2).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, y - h, W, h * 2);
  }
  // Vetas finas, ligeramente onduladas.
  for (let i = 0; i < 1100; i += 1) {
    const y0 = r() * H;
    const len = 300 + r() * 1700;
    const x0 = r() * (W - len);
    const amp = 1.2 + r() * 9.0;
    const ph = r() * 6.28;
    g.strokeStyle = r() < 0.55 ? w.dark : w.light;
    g.globalAlpha = (0.06 + r() * 0.20) * (w.grain ?? 1);
    g.lineWidth = 0.5 + r() * 2.8;
    g.beginPath();
    for (let x = 0; x <= len; x += 24) {
      const y = y0 + Math.sin(x * 0.012 + ph) * amp;
      if (x === 0) g.moveTo(x0 + x, y); else g.lineTo(x0 + x, y);
    }
    g.stroke();
  }
  // Poros: puntitos cortos oscuros.
  g.globalAlpha = 0.5 * (w.grain ?? 1);
  g.fillStyle = w.dark;
  for (let i = 0; i < 14000; i += 1) g.fillRect(r() * W, r() * H, 6 + r() * 22, 0.7 + r() * 0.9);
  g.globalAlpha = 1;
  return c;
}

// V5: correlated anisotropic grain, rather than disconnected painted lines.
function ebonyMaps() {
  const W=2048,H=512,r=rng(5291);
  function field(nx,ny) {
    const a=Float32Array.from({length:(nx+1)*(ny+1)},()=>r());
    return (u,v)=>{ const x=Math.max(0,Math.min(nx-0.0001,u*nx)),y=Math.max(0,Math.min(ny-0.0001,v*ny));
      const i=Math.floor(x),j=Math.floor(y); let f=x-i,g=y-j; f=f*f*(3-2*f);g=g*g*(3-2*g);
      const k=j*(nx+1)+i;return (a[k]*(1-f)+a[k+1]*f)*(1-g)+(a[k+nx+1]*(1-f)+a[k+nx+2]*f)*g; };
  }
  const broad=field(8,31), warp=field(12,13), grain=field(38,260), pores=field(180,420), fine=field(512,512);
  const maps=Array.from({length:3},()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c;});
  const ctx=maps.map(c=>c.getContext('2d'));const im=ctx.map(g=>g.createImageData(W,H));
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const u=x/(W-1),v=y/(H-1),q=v+.012*(warp(u,v)-.5)+.003*Math.sin(u*19+v*9);
    const b=broad(u,q),f=grain(u,q),p=pores(u,q),n=fine(u,v);
    const pit=Math.max(0,(.33-p)*3.5)*Math.max(0,(.65-f)*1.8);
    const h=.5+.24*(f-.5)+.12*(n-.5)-.27*pit;
    const c=Math.max(14,Math.min(96,35+36*b+22*(f-.5)+9*(n-.5)-27*pit));
    const rough=150+45*b+35*pit;const k=(y*W+x)*4;
    im[0].data.set([c*1.08,c*.94,c*.80,255],k);
    im[1].data.set([h*255,h*255,h*255,255],k);
    im[2].data.set([rough,rough,rough,255],k);
  }
  ctx.forEach((g,i)=>g.putImageData(im[i],0,0));return maps;
}

function grainRelief() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512;
  const g = c.getContext('2d'); const r = rng(918);
  g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  for (let i=0;i<11000;i++) {
    const x=r()*c.width, y=r()*c.height, len=8+r()*140;
    g.strokeStyle = r()<0.65 ? 'rgba(0,0,0,.24)' : 'rgba(255,255,255,.18)';
    g.lineWidth=.25+r()*1.1; g.beginPath(); g.moveTo(x,y); g.quadraticCurveTo(x+len*.5,y+(r()-.5)*3,x+len,y+(r()-.5)*2); g.stroke();
  }
  return c;
}
function contactCanvas() {
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'); const d=g.createRadialGradient(64,64,3,64,64,64);
  d.addColorStop(0,'rgba(0,0,0,.88)'); d.addColorStop(.38,'rgba(0,0,0,.53)'); d.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=d; g.fillRect(0,0,128,128); return c;
}

function coilCanvas() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 16;
  const g = c.getContext('2d');
  // Una vuelta de hilo por circunferencia, continua en la costura UV.
  c.width=64;c.height=64;
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const phase=((x+y)%64)/32-1;
    const shade=Math.round(24+226*Math.sqrt(1-phase*phase));
    g.fillStyle='rgb('+shade+','+shade+','+shade+')';
    g.fillRect(x,y,1,1);
  }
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

function labelCanvas(text, color, weight = 800, glow = '') {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.font = `${weight} ${text.length > 2 ? 54 : 78}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (glow) {
    // Nota de cristal: letra blanca encendida, con halo de su color (como la canica).
    g.fillStyle = glow;
    g.shadowColor = glow; g.shadowBlur = 9; g.fillText(text, 64, 68);
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 4;
    g.fillStyle = color; g.fillText(text, 64, 68);
    g.shadowBlur = 0;
    return c;
  }
  g.strokeStyle = 'rgba(0,0,0,.55)';
  g.lineWidth = 9;
  g.strokeText(text, 64, 68);
  g.fillStyle = color;
  g.fillText(text, 64, 68);
  return c;
}

/** Nota de la forma siguiente: aro discontinuo y su nombre, para tumbarlo sobre el diapasón. */
function nextRingCanvas(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2);
  g.globalAlpha = 0.28; g.fillStyle = color; g.fill(); g.globalAlpha = 1;
  g.shadowColor = color; g.shadowBlur = 18;
  g.setLineDash([28, 16]); g.lineWidth = 20; g.strokeStyle = color; g.stroke();
  g.setLineDash([]); g.shadowBlur = 0;
  g.font = `800 ${text.length > 2 ? 84 : 112}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.6)';
  g.strokeText(text, 128, 136);
  g.fillStyle = color; g.fillText(text, 128, 136);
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
    return m ? { i: Number(p.dataset.string), x1: Number(m[1]), z: Number(m[2]), x2: Number(m[3]), sw: Number(p.getAttribute('stroke-width')) || 2, path: p } : null;
  }).filter(Boolean).sort((a, b) => a.i - b.i);
  const frets = [...svg.querySelectorAll('line[stroke="#b9ad95"]')].map((l) => num(l, 'x1'));
  const markers = [...svg.querySelectorAll('circle[fill="#e4d9c3"]')].map((c) => ({ x: num(c, 'cx'), z: num(c, 'cy'), r: num(c, 'r') }));
  const texts = [...svg.querySelectorAll(':scope > text')].map((t) => ({ x: num(t, 'x'), z: num(t, 'y'), s: t.textContent.trim(), name: t.getAttribute('font-weight') === '700' }));
  return { x0, z0, w, d, strings, frets, markers, texts };
}

/* ───────────── escena ───────────── */

import { settings } from './stageDesign.js';
import { roleColors } from './appearance.js';
import { voiceOverlay } from './voiceOverlay.js';
export async function createStage3D({ svg, host, look = 'minimal', quality = 'auto', onQuality = null, design }) {
  let opts=settings(design);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const { THREE, RoomEnvironment, post: P, parseHDR } = await loadLib();
  const geo = readGeometry(svg);
  if (!geo || geo.strings.length !== 6) throw new Error('El mástil 3D requiere seis cuerdas SVG válidas.');
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('Este navegador no tiene WebGL.');

  const canvas = document.createElement('canvas');
  canvas.className = 'stage-gl';
  host.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  // Un poco de niebla al fondo: separa el mástil del vacío y da profundidad.
  scene.fog = new THREE.FogExp2(0x090604, 0.00022);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const roomTarget = pmrem.fromScene(room, 0.04);
  room.dispose?.();
  let envMap = roomTarget.texture;
  scene.environment = envMap;
  // HDRI de estudio real: llega en segundo plano y sustituye al estudio
  // sintético en cuanto está listo (reflejos de verdad en trastes y cuerdas).
  let hdriTarget = null;
  let disposed = false;
  const hdriReady = fetch(HDRI_FILE).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HDRI ${r.status}`)))).then((buf) => {
    if (disposed) return;
    const { width, height, data } = parseHDR(buf);
    const half = new Uint16Array(width * height * 4);
    for (let i = 0, j = 0; j < data.length; i += 4, j += 3) {
      half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[j], 60000));
      half[i + 1] = THREE.DataUtils.toHalfFloat(Math.min(data[j + 1], 60000));
      half[i + 2] = THREE.DataUtils.toHalfFloat(Math.min(data[j + 2], 60000));
      half[i + 3] = 0x3c00; // 1.0
    }
    const tex = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.flipY = true;
    tex.needsUpdate = true;
    hdriTarget = pmrem.fromEquirectangular(tex);
    tex.dispose();
    envMap = hdriTarget.texture;
    if (!studioTarget) scene.environment = envMap;
  }).catch((err) => console.warn('HDRI de estudio no disponible; uso el estudio sintético.', err));

  // Maderas escaneadas: se cargan la primera vez que un aspecto las pide.
  const pbrCache = new Map();
  const texLoader = new THREE.TextureLoader();
  // Devuelve el juego sólo cuando sus tres mapas han cargado (si falta alguno,
  // p. ej. sin conexión, el aspecto se queda con su madera procedural).
  function pbrSet(name) {
    if (!pbrCache.has(name)) {
      let settle;
      const entry = { loaded: 0, failed: false, ready: new Promise((r) => { settle = r; }) };
      const done = () => {
        entry.loaded += 1;
        if (entry.loaded === 3) settle();
        if (entry.loaded === 3 && !disposed && (opts.material==='Original'?PBR_WOOD[look]:materials[opts.material])?.set === name) applyLook(look);
      };
      const fail = (err) => { entry.failed = true; settle(); console.warn(`Madera ${name} no disponible; uso la procedural.`, err); };
      const load = (map, srgb) => {
        const t = texLoader.load(`${PBR_DIR}${name}_${map}_1k.jpg`, done, undefined, fail);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return track(t);
      };
      Object.assign(entry, { map: load('diff', true), normal: load('nor_gl', false), rough: load('rough', false) });
      pbrCache.set(name, entry);
    }
    const e = pbrCache.get(name);
    return e.loaded === 3 && !e.failed ? e : null;
  }
  // Controlled studio softboxes: reflected strips rather than a uniformly white room.
  let studioTarget = null;
  function studioEnvironment(a,b) {
    const studio = new THREE.Scene();
    studio.background = new THREE.Color(0x25282d);
    const panels = [];
    function panel(w,h,x,y,z,color,intensity) {
      const mat = new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(intensity),side:THREE.DoubleSide,toneMapped:false});
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);
      mesh.position.set(x,y,z); mesh.lookAt(0,0,0); studio.add(mesh); panels.push(mesh);
    }
    panel(9,2.4,-2,6,2,0xfff3e5,4.2);
    panel(7,3,1,5,4,0xe6f0ff,1.8);
    panel(8,.7,1,3,-5,b,3.3);
    panel(8,.6,-1,2,5,a,3.0);
    panel(2,3,-5,2,-1,0xc9d9ff,1.7);
    panel(1,4,5,1,1,0xffffff,1.2);
    const target=pmrem.fromScene(studio,0.025);
    for(const m of panels){m.geometry.dispose();m.material.dispose();}
    return target;
  }
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
  const world = new THREE.Group();
  scene.add(world);

  const cx = geo.x0 + geo.w / 2;
  const cz = geo.z0 + geo.d / 2;
  const R = 1050;
  const sag = (z) => { const dz = Math.min(Math.abs(z - cz), R * 0.9); return Math.sqrt(R * R - dz * dz) - R; };
  // La madera empieza en la cejuela: no hay trozo de pala por delante.
  const left = geo.x0 - 3.2;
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
  const reliefTex = track(new THREE.CanvasTexture(grainRelief()));
  reliefTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ebonyTextures = ebonyMaps().map((c,i)=>{const t=track(new THREE.CanvasTexture(c));if(i===0)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;});
  const contactTex = track(new THREE.CanvasTexture(contactCanvas()));
  const glowTex = track(new THREE.CanvasTexture(glowCanvas()));
  const labelCache = new Map();

  const ambient = new THREE.HemisphereLight(0xe4eaff,0x514031,0.0); scene.add(ambient);
  const lights = {
    key: new THREE.DirectionalLight(0xffffff, 1),
    rim: new THREE.DirectionalLight(0xffffff, 1),
    fill: new THREE.PointLight(0xffffff, 1, 0, 1.2),
    accent: new THREE.DirectionalLight(0xffffff, 0),
  };
  lights.key.position.set(cx - 260, 620, cz + 420);
  lights.key.target.position.set(cx, 0, cz);
  lights.key.castShadow = true;
  lights.key.shadow.mapSize.set(4096, 4096);
  Object.assign(lights.key.shadow.camera, { left: -boardW / 2 - 40, right: boardW / 2 + 40, top: 230, bottom: -230, near: 50, far: 1600 });
  lights.key.shadow.camera.updateProjectionMatrix();
  lights.key.shadow.camera.position.copy(lights.key.position);
  lights.key.shadow.bias = -0.0004;
  lights.key.shadow.normalBias = 0.16;
  lights.key.shadow.radius = 4;
  lights.rim.position.set(cx + 420, 260, cz - 520);
  lights.rim.target.position.set(cx, 0, cz);
  lights.fill.position.set(cx - 120, 140, cz + 360);
  lights.accent.position.set(cx - 220, 95, cz + 450);
  lights.accent.target.position.set(cx, 0, cz);
  world.add(lights.key, lights.key.target, lights.rim, lights.rim.target, lights.fill, lights.accent, lights.accent.target);

  /* ── cuerpo del mástil ── */
  const fingerboard = new THREE.Mesh(curvedPlane(left, right, geo.z0 - 4, geo.z0 + geo.d + 4, 0, 1, 56), new THREE.MeshPhysicalMaterial());
  fingerboard.receiveShadow = true;
  world.add(fingerboard);
  const outline = new THREE.Shape();
  const hw = boardW/2-2, hd=(geo.d+8)/2-2, br=3;
  outline.moveTo(-hw+br,-hd); outline.lineTo(hw-br,-hd); outline.quadraticCurveTo(hw,-hd,hw,-hd+br);
  outline.lineTo(hw,hd-br); outline.quadraticCurveTo(hw,hd,hw-br,hd); outline.lineTo(-hw+br,hd);
  outline.quadraticCurveTo(-hw,hd,-hw,hd-br); outline.lineTo(-hw,-hd+br); outline.quadraticCurveTo(-hw,-hd,-hw+br,-hd);
  const bodyGeo = track(new THREE.ExtrudeGeometry(outline,{depth:22,bevelEnabled:true,bevelThickness:2,bevelSize:2,bevelSegments:4,steps:1,curveSegments:8}));
  bodyGeo.rotateX(-Math.PI/2);
  const sideBox = new THREE.Mesh(bodyGeo, new THREE.MeshPhysicalMaterial({roughness:.48,clearcoat:.22}));
  sideBox.position.set((left + right) / 2, -24 + sag(geo.z0 - 4) - 0.4, cz);
  sideBox.receiveShadow = true;
  // Continuous curved shoulder joining the radiused top to the body.
  const shoulderPos=[], shoulderUv=[], shoulderIndices=[];
  for(let j=0;j<=64;j++){
    const z=geo.z0-4+(geo.d+8)*j/64;
    for(const x of [left,right]){shoulderPos.push(x,sag(z)-.12,z,x,sag(geo.z0-4)-10,z);shoulderUv.push(j/64,1,j/64,0);}
    if(j<64){const k=j*4;shoulderIndices.push(k,k+1,k+4,k+1,k+5,k+4,k+2,k+6,k+3,k+3,k+6,k+7);}
  }
  const shoulderGeo=track(new THREE.BufferGeometry());shoulderGeo.setAttribute('position',new THREE.Float32BufferAttribute(shoulderPos,3));shoulderGeo.setAttribute('uv',new THREE.Float32BufferAttribute(shoulderUv,2));shoulderGeo.setIndex(shoulderIndices);shoulderGeo.computeVertexNormals();
  const shoulder=new THREE.Mesh(shoulderGeo,sideBox.material);sideBox.material.side=THREE.DoubleSide;world.add(shoulder);
  world.add(sideBox);

  // Acentos en las caras laterales, por debajo de las seis cuerdas.
  const edges = [-1, 1].map(sign => {
    const z = sign < 0 ? geo.z0 - 4 : geo.z0 + geo.d + 4;
    const mat = track(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.65 }));
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(boardW, 2.4, 0.8)), mat);
    mesh.position.set(cx + (right + left - 2 * cx) / 2, sag(z) - 6, z + sign * 0.5);
    world.add(mesh);
    return mesh;
  });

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
  const fretMeshes = [];
  const fretLen = geo.d + 6;
  const fretGeo = track(new THREE.CapsuleGeometry(2.15, fretLen-4.3, 6, 24, 56));
  fretGeo.rotateX(Math.PI / 2);
  {
    const p = fretGeo.attributes.position;
    for (let i = 0; i < p.count; i += 1) p.setY(i, p.getY(i) * 0.62 + sag(cz + p.getZ(i)) + 0.50);
    fretGeo.computeVertexNormals();
  }
  const fretMat = new THREE.MeshPhysicalMaterial({ metalness: 1, clearcoat: .35, clearcoatRoughness: .12 });
  const fretMats = [];
  for (const x of geo.frets) {
    const fm = fretMat.clone();
    fretMats.push(fm);
    const m = new THREE.Mesh(fretGeo, fm);
    m.position.set(x, 0, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    world.add(m); fretMeshes.push(m);
  }
  // Cejuela.
  const nutMat = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.4 });
  const nutShape=new THREE.Shape();nutShape.moveTo(-3.2,-2.5);nutShape.lineTo(3.2,-2.5);nutShape.lineTo(3.2,2.2);nutShape.quadraticCurveTo(3.2,4.7,.8,4.8);nutShape.lineTo(-1.5,4.8);nutShape.quadraticCurveTo(-3.2,4.7,-3.2,2.2);nutShape.closePath();
  const nutGeo=track(new THREE.ExtrudeGeometry(nutShape,{depth:geo.d+6,steps:56,bevelEnabled:true,bevelThickness:.55,bevelSize:.55,bevelSegments:3}));nutGeo.translate(0,0,-(geo.d+6)/2);
  const np=nutGeo.attributes.position;for(let i=0;i<np.count;i++)np.setY(i,np.getY(i)+sag(cz+np.getZ(i)));nutGeo.computeVertexNormals();
  const nut = new THREE.Mesh(nutGeo,nutMat);
  nut.position.set(geo.x0, 1.2, cz);
  nut.castShadow = true;
  world.add(nut);

  /* ── marcas de nácar ── */
  const pearlMat = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, iridescence: 0.55, iridescenceIOR: 1.4 });
  const sideMarker=track(new THREE.CylinderGeometry(2.3,2.3,1.2,24));
  const sideZ=geo.z0+geo.d+4;
  for (const m of geo.markers) {
    const sideDot=new THREE.Mesh(sideMarker,pearlMat);
    sideDot.rotation.x=Math.PI/2;
    sideDot.position.set(m.x+Math.sign(m.z-cz)*5,sag(sideZ)-13,sideZ);
    world.add(sideDot);
    const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(m.r * 0.62, m.r * 0.62, 1.1, 40)), pearlMat);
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
    const radius = 0.85 + s.sw * 0.38;
    const x1 = Math.min(s.x1, geo.x0);
    const len = s.x2 + 24 - x1;
    const gm = track(new THREE.CylinderGeometry(radius, radius, len, 16, 48));
    gm.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(gm, wound ? woundMat : plainMat);
    mesh.position.set(x1 + len / 2, sag(s.z) + 3.1 + radius * 0.2, s.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { wound, len, radius, s, original: gm, signature: null, bent: false };
    mesh.userData.rest=gm.attributes.position.array.slice();
    world.add(mesh);
    stringMeshes.push(mesh);
  }


  // El SVG conserva la animación original de bends. Sólo reconstruimos una
  // cuerda si su trazado cambia; el resto de fotogramas reutilizan su malla.
  function stringZAt(s, x) {
    const path = s.path;
    if (!path.getAttribute('d')?.includes('Q')) return s.z;
    const total = path.getTotalLength();
    const ascending = path.getPointAtLength(total).x >= path.getPointAtLength(0).x;
    let lo = 0, hi = total;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      if ((path.getPointAtLength(mid).x < x) === ascending) lo = mid; else hi = mid;
    }
    return path.getPointAtLength((lo + hi) / 2).y;
  }
  function attack({detail:{s,x}}) {
    const mesh=stringMeshes.find(m=>m.userData.s.i===s);
    if(mesh && opts.vibration && !reduced.matches) mesh.userData.attack={x,time:performance.now()};
  }
  svg.addEventListener('string-attack',attack);
  // Púa de demostración en la cuerda activa. El arco representa el escape
  // necesario al cruzar, sin atribuir esa trayectoria a la mano del alumno.
  const pickShape = new THREE.Shape();
  pickShape.moveTo(0,0);
  pickShape.bezierCurveTo(-.12,.03,-.52,.68,-.34,.83);
  pickShape.quadraticCurveTo(0,1.05,.34,.83);
  pickShape.bezierCurveTo(.52,.68,.12,.03,0,0);
  const pick = new THREE.Mesh(track(new THREE.ExtrudeGeometry(pickShape, {
    depth:.052,bevelThickness:.018,bevelSize:.02,bevelSegments:3,
  })), track(new THREE.MeshPhysicalMaterial({color:0xf38b26,roughness:.27,clearcoat:.65})));
  pick.visible=false;
  pick.castShadow=true;
  world.add(pick);
  let stroke=null;
  function showStroke({detail}) {
    stroke=detail && ['D','U'].includes(detail.pick) ? {...detail,time:performance.now()} : null;
  }
  svg.addEventListener('academy-stroke',showStroke);
  function syncStroke(now) {
    const str=stroke && geo.strings[stroke.s];
    if (!str || now-stroke.time>stroke.ms+140) {pick.visible=false;return;}
    const u=reduced.matches ? .5 : Math.min(1,Math.max(0,(now-stroke.time)/stroke.ms));
    const dir=stroke.pick==='D'?-1:1;
    const crossing=stroke.nextString!=null && stroke.nextString!==stroke.s;
    const escape=crossing && stroke.nextPick && stroke.pick!==stroke.nextPick;
    const z=str.z+dir*spacing*(u-.3)*.84;
    const lift=escape?Math.max(0,(u-.32)/.68)*spacing*.4:0;
    const x=Math.min(right-12,Math.max(left+24,(stroke.x??cx)+spacing*1.7));
    pick.position.set(x,sag(z)+2.4+lift,z);
    pick.rotation.set(-dir*.26,.4,dir*(.18-u*.26));
    pick.visible=true;
  }
  const paths=voiceOverlay(svg,host,camera,THREE,sag);
  function vibrate(mesh,d) {
    const age=(performance.now()-d.attack.time)/1000;
    const attr=d.original.attributes.position;
    attr.array.set(d.rest);
    if(age>.65 || !opts.vibration || reduced.matches) d.attack=null;
    else {
      const amp=2.6*Math.exp(-6*age)*Math.sin(2*Math.PI*age*10);
      const start=d.attack.x, end=mesh.position.x+d.len/2;
      for(let i=0;i<attr.count;i++) {
        const u=(mesh.position.x+attr.getX(i)-start)/Math.max(1,end-start);
        if(u>0) attr.setZ(i,attr.getZ(i)+amp*Math.sin(Math.PI*u));
      }
    }
    attr.needsUpdate=true;
  }
  function syncStrings() {
    for (const mesh of stringMeshes) {
      const d = mesh.userData;
      if(d.attack) vibrate(mesh,d);
      const signature = d.s.path.getAttribute('d');
      if (signature === d.signature) continue;
      d.signature = signature;
      if (d.bent) mesh.geometry.dispose();
      d.bent = signature?.includes('Q') ?? false;
      if (!d.bent) { mesh.geometry = d.original; continue; }
      const path = d.s.path;
      const total = path.getTotalLength();
      const points = [];
      for (let i = 0; i <= 160; i++) {
        const p = path.getPointAtLength(total * i / 160);
        points.push(new THREE.Vector3(p.x - mesh.position.x, sag(p.y) + 3.1 + d.radius * 0.2 - mesh.position.y, p.y - mesh.position.z));
      }
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 160, d.radius, 12, false);
    }
  }

  /* ── etiquetas fijas: números de traste y nombres de cuerda ── */
  const staticLabels = [];
  function labelTex(text, color, weight, glow = '') {
    const key = `${text}|${color}|${weight}|${glow}`;
    let tex = labelCache.get(key);
    if (!tex) { tex = track(new THREE.CanvasTexture(labelCanvas(text, color, weight, glow))); tex.colorSpace = THREE.SRGBColorSpace; labelCache.set(key, tex); }
    return tex;
  }
  function ringTex(text, color) {
    const key = `ring|${text}|${color}`;
    let tex = labelCache.get(key);
    if (!tex) { tex = track(new THREE.CanvasTexture(nextRingCanvas(text, color))); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); labelCache.set(key, tex); }
    return tex;
  }
  function labelSprite(text, color, weight) {
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(text, color, weight), transparent: true, depthWrite: false }));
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
      const xa = Math.max(x, left);
      const xb = Math.min(x + w, right);
      if (xb > xa) {
        const mesh = new THREE.Mesh(curvedPlane(xa, xb, zz, zz + h, 0.9, 1, 40), zoneMat);
        mesh.renderOrder = 1;
        zoneGroup.add(mesh);
      }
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

  /* ── notas: esferas brillantes apoyadas en la cuerda, con la letra siempre de frente ── */
  const spacing = geo.strings.length > 1 ? Math.abs(geo.strings[1].z - geo.strings[0].z) : 24;
  pick.scale.setScalar(spacing*1.35);
  // Mano fantasma opcional. Tres falanges por dedo, con el apoyo sobre la
  // curva de la cuerda y las articulaciones orientadas hacia el borde agudo.
  const handMaterial=track(new THREE.MeshPhysicalMaterial({
    color:0x97baff,roughness:.36,transparent:true,opacity:.43,depthWrite:false,
  }));
  const activeMaterial=track(handMaterial.clone());
  activeMaterial.color.set(0xffbb60);
  activeMaterial.opacity=.64;
  const phalanx=track(new THREE.CapsuleGeometry(.29,.64,6,12));
  const palmShape=track(new THREE.SphereGeometry(1,24,16));
  const palm=new THREE.Mesh(palmShape,handMaterial);
  palm.visible=false;
  world.add(palm);
  const axis=new THREE.Vector3(0,1,0);
  const delta=new THREE.Vector3();
  const fingers=Array.from({length:4},()=>({
    tip:new THREE.Vector3(),target:new THREE.Vector3(),pressed:false,seen:false,
    bones:Array.from({length:3},()=>{
      const m=new THREE.Mesh(phalanx,handMaterial);
      world.add(m);
      m.visible=false;
      return m;
    }),
  }));
  let prevHand=0;
  function syncHand(now) {
    const points=svg.querySelectorAll('[data-layer="fingers"] [data-tip-x]:not(.is-leaving)');
    const blend=reduced.matches?1:1-Math.exp(-Math.max(0,now-prevHand)/32);
    prevHand=now;
    for (const f of fingers) f.seen=false;
    let mid=0,count=0;
    for (const g of points) {
      const index=Number(g.querySelector('text').textContent)-1;
      const f=fingers[index], s=geo.strings[Number(g.dataset.s)];
      if (!f || !s) continue;
      const x=Number(g.dataset.tipX);
      const z=stringZAt(s,x);
      f.seen=true;
      f.pressed=g.dataset.pressed==='1';
      f.target.set(x-spacing*.16,sag(z)+3.5+spacing*(f.pressed ? .27 : .84),z);
      if (!f.bones[0].visible) f.tip.copy(f.target);
      else f.tip.lerp(f.target,blend);
      mid+=f.tip.x-(index-1.5)*spacing*.88;
      count++;
    }
    palm.visible=count>1;
    mid/=Math.max(1,count);
    const edge=geo.z0-spacing*.88;
    palm.position.set(mid,-spacing*.38,edge-spacing*.53);
    palm.scale.set(spacing*2.15,spacing*.67,spacing*1.2);
    for (const [i,f] of fingers.entries()) {
      for (const bone of f.bones) bone.visible=f.seen;
      if(!f.seen) continue;
      const base=mid+(i-1.5)*spacing*.9;
      const reach=f.tip.z-edge;
      const arch=spacing*(i===3 ? .9 : 1.15);
      const joints=[f.tip,
        new THREE.Vector3(f.tip.x, f.tip.y+arch, f.tip.z-reach*.12),
        new THREE.Vector3((base+f.tip.x)*.5,arch*1.45,edge+reach*.49),
        new THREE.Vector3(base,0,edge)];
      f.bones.forEach((bone,j)=>{
        const a=joints[j],b=joints[j+1];
        delta.subVectors(b,a);
        const diameter=spacing*(.8+j*.09)*(i===3 ? .85 : 1);
        bone.scale.set(diameter,(delta.length()+diameter*.43)/1.22,diameter);
        bone.position.copy(a).lerp(b,.5);
        bone.quaternion.setFromUnitVectors(axis,delta.normalize());
        bone.material=f.pressed&&j===0?activeMaterial:handMaterial;
      });
    }
  }
  const dots = new Map();
  const glowMats = new Map();
  const contactGeo = track(new THREE.PlaneGeometry(1,1));
  const noteGeo = track(new THREE.SphereGeometry(1, 44, 30));
  function glowMat(color) {
    if (!glowMats.has(color)) {
      glowMats.set(color, track(new THREE.SpriteMaterial({
        map: glowTex, color, transparent: true, depthWrite: false, depthTest: true,
        blending: THREE.AdditiveBlending, opacity: 0.4,
      })));
    }
    return glowMats.get(color);
  }
  // A view-space optical lacquer shader: coloured body, softbox reflections,
  // crisp Fresnel highlights and a bright coloured rim. Geometry remains a real sphere.
  /**
   * Canica de cristal: cuerpo translúcido teñido, núcleo que brilla desde
   * dentro, borde de Fresnel muy saturado, cáustica en la parte de abajo y un
   * destello blanco nítido arriba a la izquierda (como la foto de referencia).
   */
  function glassMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: { tint: {value:new THREE.Color('#ffffff')}, light: {value:0} },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main(){vec4 p=modelViewMatrix*vec4(position,1.0);vN=normalize(normalMatrix*normal);vV=-p.xyz;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `uniform vec3 tint; uniform float light; varying vec3 vN; varying vec3 vV;
        void main(){
          vec3 n=normalize(vN), v=normalize(vV); float nv=clamp(dot(n,v),0.0,1.0);
          vec3 hue=max(tint,vec3(.004));
          float fres=pow(1.0-nv,3.0);
          // Cuerpo: cristal teñido, oscuro y profundo en el centro.
          // Sobre fondo claro, el cristal necesita más cuerpo de color para leerse.
          vec3 c=hue*mix(.05*(1.0-n.y*.5),.62,light);
          // Núcleo luminoso: la luz entra por arriba y se concentra dentro.
          float core=pow(nv,2.2);
          c+=hue*core*.30;
          // Cáustica: luz refractada que se enciende en la mitad baja, opuesta al foco.
          float caus=pow(max(dot(n,normalize(vec3(.35,-.8,.5))),0.0),2.5);
          c+=mix(hue,vec3(1.0),.12)*caus*1.6;
          // Borde: anillo de color muy vivo y un fino filo claro.
          c+=hue*fres*2.6+mix(hue,vec3(1.0),.55)*pow(1.0-nv,9.0)*.9;
          // Destello principal (ventana de estudio) y punto de luz arriba a la izquierda.
          vec3 r=reflect(-v,n);
          float pin=pow(max(dot(r,normalize(vec3(-.42,.62,.66))),0.0),120.0);
          vec2 wUV=vec2((r.x+.42)/.26,(r.y-.58)/.15);
          float win=exp(-dot(wUV,wUV))*smoothstep(.0,.3,r.z);
          float sheen=pow(max(dot(r,normalize(vec3(-.3,.5,.8))),0.0),18.0);
          c+=vec3(1.0)*(pin*2.2+win*.95)+mix(hue,vec3(1.0),.6)*sheen*.22;
          // Reflejo tenue del suelo en el borde inferior.
          c+=vec3(.9,.7,.5)*smoothstep(.2,-.9,n.y)*fres*.12;
          c=c/(vec3(1.0)+c*.12);
          float a=clamp(mix(.66,.93,light)+fres*.34+core*.06+pin+win*.4,0.0,1.0);
          gl_FragColor=vec4(c,a);
          #include <colorspace_fragment>
        }`,
      transparent:true, toneMapped:false, fog:false,
    });
  }
  function makeDot() {
    const group = new THREE.Group();
    const sphere = new THREE.Mesh(noteGeo, new THREE.MeshPhysicalMaterial({
      roughness: 0.19, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.12, ior: 1.48,
    }));
    sphere.castShadow = true;
    sphere.renderOrder = 4;
    group.add(sphere);
    const contact = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({map:contactTex,transparent:true,depthWrite:false,depthTest:false,polygonOffset:true,polygonOffsetFactor:-1}));
    contact.renderOrder=1; contact.rotation.x=-Math.PI/2; world.add(contact); contact.visible=false;
    const spill = new THREE.Mesh(contactGeo,new THREE.MeshBasicMaterial({map:glowTex,color:0xffffff,transparent:true,opacity:.12,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2}));
    // Sin prueba de profundidad: el diapasón es curvo y el charco de luz se cortaba en sus aristas.
    spill.renderOrder=2; spill.rotation.x=-Math.PI/2; world.add(spill); spill.visible=false;
    const glow = new THREE.Sprite(glowMat('#ffffff'));
    glow.renderOrder = 5;
    group.add(glow);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
    label.renderOrder = 7;
    label.layers.set(1); // se dibuja encima, nítida, después del postproceso
    group.add(label);
    world.add(group);
    // Forma siguiente: tumbada sobre la madera, nunca tapa a las notas que suenan.
    const ring = new THREE.Mesh(contactGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    ring.rotation.x = -Math.PI / 2 + 0.75; ring.renderOrder = 3; ring.visible = false; world.add(ring);
    return { group, sphere, physical:sphere.material, glass:glassMaterial(), glow, label, contact, spill, ring, key: '', ringKey: '' };
  }
  const hideDot = (o) => { o.group.visible = false; o.contact.visible = false; o.spill.visible = false; o.ring.visible = false; };

  function syncDots(L, t) {
    const live = new Set();
    for (const g of svg.querySelectorAll('.ab-dot')) {
      const layer = g.parentElement?.dataset?.layer;
      const cs = getComputedStyle(g);
      const opacity = Number.parseFloat(cs.opacity);
      let o = dots.get(g);
      if (!(opacity > 0.03)) { if (o) hideDot(o); continue; }
      const circle = g.querySelector('.note-dot');
      if (!circle) continue;
      const tr = cs.transform && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform) : null;
      if (!tr) continue;
      if (!o) { o = makeDot(); dots.set(g, o); }
      live.add(g);
      const rawFill = circle.getAttribute('fill');
      const svgFill = rawFill && rawFill !== 'none' ? rawFill : (g.querySelector('.ab-pie path')?.getAttribute('fill') || '#ffffff');
      const stroke=circle.getAttribute('stroke')?.toLowerCase();
      const raw=svgFill.toLowerCase();
      const role=intervalInk[raw]?raw:intervalInk[stroke]?stroke:raw;
      const degreeColor=roleColors[Number(g.dataset.degree)-1];
      const fill=(opts.intervals && (degreeColor||intervalInk[role])) || L.roles?.[role] || role;
      const dashed = (circle.getAttribute('stroke-dasharray') || 'none') !== 'none';
      const rAttr = Number.parseFloat(getComputedStyle(circle).r) || Number(circle.getAttribute('r')) || 12;
      const context=layer==='preview' && g.hasAttribute('data-ahead');
      const kind = context?'next':layer === 'backdrop' || layer === 'preview' ? 'ghost' : dashed ? 'next' : 'note';
      const text = g.querySelector('text')?.textContent ?? '';
      // Los fantasmas de fondo no se dibujan en 3D (se amontonaban en
      // perspectiva). La forma siguiente sí, pero como aro plano sobre la
      // madera y con menos énfasis: se lee sin tapar las notas que suenan.
      if (kind === 'ghost') { hideDot(o); continue; }
      if (kind==='next' && !opts.anticipate && !context) {hideDot(o);continue;}
      const key = `${fill}|${text}|${look}`;
      const R = opts.size/100*(L.glassNotes ? (L.noteScale ?? 1) * Math.min(spacing*.44,Math.max(spacing*.36,rAttr*.88)) : Math.min(spacing * 0.34, Math.max(spacing * 0.25, rAttr * 0.68)));
      const x = tr.m41;
      const string = stringMeshes.find(m => m.userData.s.i === Number(g.dataset.s));
      const z = string ? stringZAt(string.userData.s, x) : tr.m42;
      const radius = string?.userData.radius ?? 1.5;
      if (kind === 'next') {
        o.group.visible = false; o.contact.visible = false; o.spill.visible = false;
        const rawStroke = (circle.getAttribute('stroke') || '#df812f').toLowerCase();
        const color = context?(L.light?'#193461':'#e0efff'):L.roles?.[rawStroke] ?? (rawStroke === '#fffdf8' ? fill : rawStroke);
        const ringKey = `${color}|${text}`;
        if (o.ringKey !== ringKey) { o.ringKey = ringKey; o.ring.material.map = ringTex(text, color); o.ring.material.needsUpdate = true; }
        o.ring.visible = true;
        o.ring.position.set(x, sag(z) + radius + R * 0.9, z);
        const diameter=R*(context && +g.dataset.ahead>0?2.05:2.7);
        o.ring.scale.set(diameter, diameter, 1);
        o.ring.material.opacity = Math.min(1, opacity) * 0.92;
        continue;
      }
      o.ring.visible = false;
      const pulse = reduced.matches?1:0.98 + 0.02 * Math.sin(t * 2.4);
      o.group.visible = true;
      // La esfera descansa sobre su cuerda (no flota): así cae bajo su traste y su cuerda.
      o.group.position.set(x, sag(z) + 3.1 + radius * 1.2 + R * pulse, z);
      // Al aire (antes de la cejuela) no hay madera que reciba sombra ni luz.
      const onWood = x >= left;
      o.contact.visible = onWood && !!(L.neon || L.glassNotes);
      o.contact.position.set(x,sag(z)+0.35,z); o.contact.scale.set(R*3.1,R*2.7,1);
      o.contact.material.opacity = opacity*.95;
      o.spill.visible=onWood && !!(L.neon || L.glassNotes);
      o.spill.position.set(x,sag(z)+0.5,z);
      o.spill.scale.set(R*(L.glassNotes?5.6:5),R*(L.glassNotes?4.2:3.5),1);
      o.spill.material.color.set(fill);
      o.spill.material.opacity=opacity*(look==='neon'?.16:L.glassNotes ? (L.light ? .12 : .42) : look==='cyberpunk' ? .26 : .16);
      if (o.key !== key) {
        o.key = key;
        o.sphere.material=o.physical;
        o.sphere.material.color.set(fill);
        if (L.neon) { const hsl = {}; o.sphere.material.color.getHSL(hsl); o.sphere.material.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.2 + 0.12), Math.min(hsl.l, 0.48)); }
        o.sphere.material.roughness = L.neon ? 0.26 : 0.2;
        o.sphere.material.clearcoat = L.neon ? 0.65 : 1;
        o.sphere.material.metalness = L.neon ? 0.18 : 0.08;
        o.sphere.material.envMapIntensity = L.neon ? 0.75 : 1;
        o.sphere.material.emissive.copy(o.sphere.material.color);
        o.sphere.material.emissiveIntensity = look==='cyberpunk' ? .19 : L.neon ? 0.065 : L.noteEm;
        if(look==='cyberpunk'){o.sphere.material.roughness=.16;o.sphere.material.metalness=.02;o.sphere.material.clearcoat=1;o.sphere.material.clearcoatRoughness=.19;o.sphere.material.envMapIntensity=1.1;}
        o.sphere.material.iridescence = L.iridescence ?? 0;
        if(opts.marker==='Metal') {o.physical.metalness=.83;o.physical.roughness=.24;}
        if(opts.marker==='Perla') {o.physical.iridescence=.85;o.physical.color.lerp(new THREE.Color('#ffffff'),.32);}
        if(opts.marker==='Holograma') o.physical.emissiveIntensity=.9;
        o.physical.wireframe=opts.marker==='Holograma';
        o.physical.transparent=opts.marker==='Holograma';
        o.physical.opacity=opts.marker==='Holograma' ? .24 : 1;
        o.physical.needsUpdate=true;
        o.label.material.map = labelTex(text, '#ffffff', 800, L.glassNotes && !L.light && look!=='neon' ? fill : '');
        o.label.material.needsUpdate = true;
        o.glow.material = glowMat(fill);
        if(L.glassNotes){o.glass.uniforms.tint.value.set(fill);o.glass.uniforms.light.value=L.glassBody??(L.light?1:0);o.sphere.material=o.glass;}
      }
      
      const flat=['Metal','Minimal','Halo','Dedo'].includes(opts.marker);
      o.sphere.scale.set(R*pulse,R*(flat ? .24 : pulse),R*pulse);
      o.group.position.y+=flat?-R*.68:opts.marker==='Holograma'?R*.5:0;
      o.sphere.visible=opts.marker!=='Halo';
      if(opts.marker==='Halo') {
        o.ring.visible=true;
        o.ring.material.map=ringTex('',fill);
        o.ringKey='';
        o.ring.position.copy(o.group.position);o.ring.scale.setScalar(R*2.7);o.ring.material.opacity=opacity;
      }
      if(opts.marker==='Dedo') o.sphere.scale.z*=1.24;
      o.label.scale.set(R * 1.45*labelScale, R * 1.45*labelScale, 1);
      o.label.position.set(0, L.glassNotes ? 0 : R * 0.08, 0);
      o.label.material.opacity = opacity;
      o.glow.material.opacity = opts.marker==='Minimal'?0:L.glow * (L.glassNotes ? .26 : .43) * opacity * pulse * opts.bloom/100;
      const gs = R * 3.2 * pulse;
      o.glow.scale.set(gs, gs, 1);
    }
    for (const [g, o] of dots) {
      if (!live.has(g)) {
        if (!g.isConnected) {
          world.remove(o.group); world.remove(o.contact); world.remove(o.spill); world.remove(o.ring); o.spill.material.dispose(); o.contact.material.dispose(); o.ring.material.dispose();
          o.physical.dispose(); o.glass.dispose();
          o.label.material.dispose();
          dots.delete(g);
        } else hideDot(o);
      }
    }
  }

  /* ── aplicar un aspecto ── */
  LOOK.cyberpunk.cam={elev:66,yaw:0,fov:32,fit:1.13};
  let L = LOOK[look] ?? LOOK.minimal;
  const intervalInk={'#d84a3e':'#ffcf54','#3f8f5a':'#ff9156','#df812f':'#6eaaff','#3b73c9':'#ff85c6'};
  const labelScale=Number(document.documentElement.style.getPropertyValue('--note-size'))||1;
  const materials={
    'Ébano':PBR_WOOD.ebony,'Palisandro':PBR_WOOD.rosewood,
    'Nogal':{...PBR_WOOD.mocha,tint:0xd9a777},
    'Arce tostado':{...PBR_WOOD.minimal,tint:0xffbc74,rough:.56},
  };
  const generated={
    'Arce flameado':{base:'#d89755',light:'#fff0af',dark:'#653114',rough:.48,clear:.6,flame:true},
    'Carbono':{base:'#0a1015',dark:'#040507',light:'#384255',rough:.33,clear:.71,weave:true},
  };
  function applyLook(name) {
    look = LOOK[name] ? name : 'minimal';
    L = {...LOOK[look]};
    if(opts.marker!=='Original') L.glassNotes=opts.marker==='Cristal';
    L.wood=generated[opts.material]??L.wood;
    woodTex?.dispose();
    woodTex = new THREE.CanvasTexture(woodCanvas(L.wood));
    woodTex.colorSpace = THREE.SRGBColorSpace;
    woodTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const fb = fingerboard.material;
    const photo=look==='cyberpunk' && opts.material==='Original';
    fb.map = photo ? ebonyTextures[0] : woodTex;
    fb.roughnessMap=photo ? ebonyTextures[2] : null;
    fb.bumpMap = photo ? ebonyTextures[1] : L.neon ? reliefTex : woodTex;
    fb.bumpScale = photo ? 0.95 : (L.neon ? 0.42 : 1.6) * (L.wood.grain ?? 1);
    fb.envMapIntensity = L.neon ? 0.24 : 1;
    fb.roughness = L.wood.rough;
    fb.clearcoat = L.wood.clear;
    fb.clearcoatRoughness = L.wood.ccr ?? 0.35;
    fb.color.set(photo ? 0xffffff : L.neon ? 0x929292 : 0xffffff);
    if(photo){fb.roughness=.92;fb.clearcoat=.08;fb.envMapIntensity=.8;}
    ambient.intensity=photo ? .52 : 0;
    fb.normalMap = null;
    const real = !photo && (opts.material==='Original'?PBR_WOOD[look]:materials[opts.material]);
    const t = real ? pbrSet(real.set) : null;
    if (t) {
      // Veta a lo largo del mástil y texel cuadrado: largo/ancho del diapasón.
      const ratio = (right - left) / Math.max(1, geo.d + 8);
      for (const tex of [t.map, t.normal, t.rough]) {
        tex.center.set(0.5, 0.5);
        tex.rotation = real.rotate ? Math.PI / 2 : 0;
        tex.repeat.set(ratio * real.tiles, real.tiles);
      }
      fb.map = t.map; fb.normalMap = t.normal; fb.roughnessMap = t.rough; fb.bumpMap = null;
      fb.normalScale.set(real.normal, real.normal);
      fb.roughness = real.rough;
      fb.color.set(real.tint);
      fb.envMapIntensity = 1;
    }
    fb.needsUpdate = true;
    sideBox.material.color.set(L.side);
    sideBox.material.roughness = photo ? .68 : .5;
    if(photo)sideBox.material.color.set(0x29221e);

    const c2 = new THREE.Color();
    fretMats.forEach((m, k) => {
      const f = k / Math.max(1, fretMats.length - 1);
      m.color.set(L.fret);
      m.emissive.set(L.fretEm[0]); m.emissiveIntensity = L.fretEm[1];
      m.roughness = L.fretRough;
      m.envMapIntensity = L.neon ? 1.1 : 1;
      if (L.fretGrad) { const tint = new THREE.Color(L.fretGrad[0]).lerp(c2.set(L.fretGrad[1]), f); m.color.lerp(tint, L.neon ? 0.08 : 1); m.emissive.copy(tint); }
    });
    scene.fog.color.set(L.fog);
    scene.fog.density = L.neon ? 0.00006 : look === 'cinema' ? 0.0011 : L.light ? 0.00008 : 0.00022;
    nutMat.color.set(photo ? 0xe6d9bb : L.nut);
    nutMat.roughness=photo ? .31 : .4;
    pearlMat.color.set(({'Nácar':0xe9e6d9,'Abulón':0x58dac2,'Marfil':0xffe6ba})[opts.inlay]??(photo ? 0xa8aaa6 : L.pearl));
    pearlMat.iridescence=opts.inlay==='Abulón'?1:opts.inlay==='Marfil'?0:.55;
    pearlMat.visible=opts.inlay!=='Sin marcas';
    plainMat.color.set(L.plain);
    woundMat.color.set(L.wound);
    if (look === 'galaxy' || L.neon) {
      plainMat.emissive.set(L.strEm[0]); plainMat.emissiveIntensity = L.strEm[1];
      woundMat.emissive.set(L.strEm[2]); woundMat.emissiveIntensity = L.strEm[3];
      stars.visible = look === 'galaxy';
      grid.visible = look === 'galaxy' || !!L.grid;
    } else if (look === 'ebony') {
      stars.visible = false;
      grid.visible = false;
      plainMat.emissive.set(0x000000); plainMat.emissiveIntensity = 0;
      woundMat.emissive.set(0x000000); woundMat.emissiveIntensity = 0;
    } else if (look === 'flat') {
      plainMat.emissive.set(0x000000); plainMat.emissiveIntensity = 0;
      woundMat.emissive.set(0x000000); woundMat.emissiveIntensity = 0;
      stars.visible = false;
      grid.visible = false;
    } else if (look === 'cinema') {
      plainMat.emissive.set(0x000000); plainMat.emissiveIntensity = 0;
      woundMat.emissive.set(0x000000); woundMat.emissiveIntensity = 0;
      stars.visible = false;
      grid.visible = false;
    } else {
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
    woundMat.bumpScale = 0.65;
    coilTex.repeat.set(1, 480);
    woundMat.needsUpdate = true;
    zoneMat.opacity = look === 'galaxy' ? 0.14 : L.light ? 0.18 : 0.09;
    zoneMat.blending = L.light ? THREE.NormalBlending : THREE.AdditiveBlending;
    zoneMat.color.set(L.light ? 0x3d7bff : 0xffffff);
    zoneMat.needsUpdate = true;
    const oldStudio=studioTarget;
    studioTarget=L.neon ? studioEnvironment(...L.edgeColors) : null;
    scene.environment=studioTarget?.texture ?? envMap;
    oldStudio?.dispose();
    scene.environmentIntensity = L.env;
    for (let i = 0; i < edges.length; i++) { edges[i].visible = !!L.neon; if (L.neon) edges[i].material.color.set(L.edgeColors[i]); }
    lights.accent.color.set(L.neon ? L.edgeColors[0] : 0xffffff);
    lights.accent.intensity = L.neon ? 0.55 : 0;
    plainMat.envMapIntensity = L.neon ? 0.95 : 1;
    woundMat.envMapIntensity = L.neon ? 0.85 : 1;
    pearlMat.envMapIntensity = L.neon ? 0.45 : 1;
    if(photo){
      for(const m of fretMats){m.color.set(0xc5c8cb);m.emissiveIntensity=0;m.roughness=.22;m.envMapIntensity=1.35;}
      plainMat.color.set(0xc1c5cb);woundMat.color.set(0xa6a7a5);
      plainMat.emissiveIntensity=0;woundMat.emissiveIntensity=0;
      plainMat.envMapIntensity=1.3;woundMat.envMapIntensity=1.18;
      for(const edge of edges)edge.material.opacity=.35;
    }else for(const edge of edges)edge.material.opacity=.65;
    for (const mat of fretMats) if(opts.frets!=='Original'){
      mat.color.set({'Acero':0xe0e6f4,'Latón':0xe6b04f,'Titanio':0x788796}[opts.frets]);
      mat.roughness=opts.frets==='Titanio'?.36:.15;
      mat.emissiveIntensity=0;
    }
    lights.key.color.set(photo ? 0xfff1de : L.key[0]); lights.key.intensity = photo ? 2.15 : L.key[1];
    lights.rim.color.set(L.rim[0]); lights.rim.intensity = photo ? 1.7 : L.rim[1];
    lights.fill.color.set(L.fill[0]); lights.fill.intensity = L.fill[1] * 9000;
    if(opts.light==='Cálida') lights.key.color.set(0xffcb96);
    if(opts.light==='Fría') lights.key.color.set(0xc3deff);
    if(opts.light==='Contraluz') {lights.key.intensity*=.64;lights.rim.intensity*=1.9;}
    adjustLight();
    // Etiquetas fijas con el color del aspecto.
    for (const s of staticLabels) {
      if (s.sprite) { world.remove(s.sprite); s.sprite.material.dispose(); }
      const t = s.t;
      s.sprite = labelSprite(t.s, L.text, t.name ? 700 : 600);
      const size = t.name ? 17 : 14;
      s.sprite.scale.set(size, size, 1);
      s.sprite.position.set(t.name ? t.x - 4 : t.x, t.name ? sag(t.z) + 5 : -1, t.name ? t.z : t.z + 8);
      s.sprite.material.opacity = t.name ? 0.9 : 0.78;
      s.sprite.visible = true;
      s.sprite.layers.set(1);
      world.add(s.sprite);
    }
    for (const o of dots.values()) o.key = '';
    zoneSig = '';
  }
  function adjustLight() {
    renderer.toneMappingExposure=(look==='cyberpunk'?1.02:L.exposure)*opts.brightness/100;
    scene.environmentIntensity=L.env*opts.reflection/100;
  }
  function configure(values) {
    const prev=opts;
    opts=settings(values);
    if(['material','marker','frets','inlay','light'].some(k=>prev[k]!==opts[k])) applyLook(look);
    else adjustLight();
  }
  applyLook(look);

  /* ── cámara: vista de guitarrista casi frontal y elevada (cejuela a la izquierda,
        cuerda aguda al fondo), con la perspectiva propia de cada aspecto ── */
  let focusDist = 500;
  const views={
    Guitarrista:{elev:49,yaw:-9,fov:37,fit:1.13},
    Profesor:{elev:68,yaw:180,fov:32,fit:1.1},
    Cenital:{elev:89.99,yaw:0,fov:24,fit:1.05},
    Macro:{elev:57,yaw:12,fov:30,fit:1.12},
    Cine:{elev:40,yaw:14,fov:34,fit:1.18},
    Seguimiento:{elev:69,yaw:0,fov:32,fit:1.1},
  };
  let aim=cx, span=boardW, previousTime=0;
  function frame(t = 0) {
    const C = views[opts.camera] ?? L.cam ?? CAM;
    const vb = svg.viewBox.baseVal;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    camera.fov = C.fov;
    camera.updateProjectionMatrix();
    let vx = vb?.width > 0 ? vb.x + vb.width / 2 : cx;
    const vz = vb?.height > 0 ? vb.y + vb.height / 2 : cz;
    // Ancho a encuadrar: el mástil entero a zoom 100 %; el zoom del modo Foco lo acerca.
    let vw = Math.min(boardW + 73, Math.max((vb?.width || geo.w) * 1.05, 330));
    if(opts.camera==='Seguimiento'||opts.camera==='Macro'){
      const xs=[];
      for(const [g,o] of dots) {
        if(!['notes','preview','fx'].includes(g.parentElement?.dataset.layer))continue;
        if(o.group.visible) xs.push(o.group.position.x);
        if(o.ring.visible && opts.anticipate && opts.camera==='Seguimiento') xs.push(o.ring.position.x);
      }
      if(xs.length) {
        const lo=Math.min(...xs),hi=Math.max(...xs);
        vx=(lo+hi)/2;
        vw=opts.camera==='Macro'?Math.min(vw,490):Math.max(480,hi-lo+185);
      } else if(opts.camera==='Macro') vw=Math.min(vw,490);
      const blend=reduced.matches?1:1-Math.exp(-7*Math.max(0,t-previousTime));
      aim+=(vx-aim)*blend;
      span+=(vw-span)*blend;
      vx=aim;
      vw=Math.max(span,(geo.d+65)*camera.aspect);
    }else{aim=vx;span=vw;}
    previousTime=t;
    const tan = Math.tan((C.fov * Math.PI) / 360);
    const dist = (vw * C.fit) / (2 * camera.aspect * tan);
    const el = (C.elev * Math.PI) / 180;
    const yaw = ((C.yaw+(opts.camera==='Cine'&&!reduced.matches?Math.sin(t*.25)*10:0)) * Math.PI) / 180;
    const horiz = dist * Math.cos(el);
    camera.position.set(
      vx + horiz * Math.sin(yaw),
      dist * Math.sin(el),
      vz + horiz * Math.cos(yaw),
    );
    camera.lookAt(vx, 0, vz);
    focusDist = Math.hypot(camera.position.x - vx, camera.position.y, camera.position.z - vz);
  }

  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
  }

  /* ── calidad: Auto (baja sola si va lenta), Ultra, Media, Baja ── */
  const post = P.createPost(THREE, renderer);
  const governor = P.createGovernor();
  let level = 'medium';
  function applyQuality(q) {
    quality = P.QUALITY_LEVELS.some(([id]) => id === q) ? q : 'auto';
    setLevel(quality === 'auto' ? P.autoQuality() : quality);
  }
  function setLevel(l) {
    level = P.QUALITY[l] ? l : 'medium';
    const Q = P.QUALITY[level];
    renderer.setPixelRatio(Math.min(Q.dpr, globalThis.devicePixelRatio || 1));
    if (lights.key.shadow.mapSize.x !== Q.shadow) {
      lights.key.shadow.mapSize.set(Q.shadow, Q.shadow);
      lights.key.shadow.map?.dispose();
      lights.key.shadow.map = null;
    }
    resize();
    onQuality?.({ quality, level });
  }

  function draw(t) {
    const Q = P.QUALITY[level];
    if (!Q.post) {
      camera.layers.enableAll();
      renderer.render(scene, camera);
      return;
    }
    camera.layers.set(0);
    post.render(scene, camera, {
      quality: level, time: t, focus: focusDist, range: focusDist * (L.dofRange ?? 0.45), maxBlur: 5*opts.depth/100,
      // Sólo los brillos de verdad (notas, reflejos fuertes) sangran luz.
      bloom: (L.bloom ?? (L.light ? 0.08 : L.neon ? 0.35 : 0.22))*opts.bloom/100,
      threshold: L.light ? 2.6 : L.neon ? 1.15 : 3.2,
      vignette: L.light ? 0.1 : 0.26,
      grain: L.light ? 0.012 : 0.02,
    });
    // Etiquetas encima, nítidas y sin volver a calcular sombras.
    camera.layers.set(1);
    const autoClear = renderer.autoClear;
    const autoShadow = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = autoShadow;
    camera.layers.enableAll();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let raf = 0;
  let running = false;
  const t0 = performance.now();
  let last = 0;
  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (document.hidden) { last = 0; return; }
    if (quality === 'auto' && last && level !== 'low' && governor.sample(now - last)) setLevel(P.lowerQuality(level));
    last = now;
    const t = (now - t0) / 1000;
    syncZones();
    syncStrings();
    syncStroke(now);
    syncHand(now);
    syncDots(L, t);
    frame(t);
    draw(t);
    paths.draw(opts.voices);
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
    svg.removeEventListener('string-attack',attack);
    svg.removeEventListener('academy-stroke',showStroke);
    paths.dispose();
    stop();
    ro.disconnect();
    woodTex?.dispose();
    for (const m of stringMeshes) if (m.userData.bent) m.geometry.dispose();
    for (const d of disposables) d.dispose?.();
    for (const o of dots.values()) { o.physical.dispose(); o.glass.dispose(); o.label.material.dispose(); o.contact.material.dispose(); o.spill.material.dispose(); o.ring.material.dispose(); }
    for (const s of staticLabels) s.sprite?.material.dispose();
    studioTarget?.dispose();
    disposed = true;
    hdriTarget?.dispose();
    post.dispose();
    roomTarget.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvas.remove();
  }

  applyQuality(quality);
  start();
  // No se enseña nada a medio hacer: se espera al HDRI, a la madera escaneada
  // del aspecto y a un par de fotogramas ya dibujados (shaders compilados).
  // Si algo tarda demasiado, se muestra igualmente con lo que haya.
  const selectedWood=opts.material==='Original'?PBR_WOOD[look]:materials[opts.material];
  const woodReady = pbrCache.get(selectedWood?.set)?.ready;
  await Promise.race([Promise.all([hdriReady, woodReady]), new Promise((r) => setTimeout(r, 4000))]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return {
    start, stop, dispose, configure, setLook: applyLook, get look() { return look; }, canvas,
    setQuality: applyQuality, get quality() { return quality; }, get level() { return level; },
  };
}
