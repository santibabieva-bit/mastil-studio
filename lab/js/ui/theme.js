/**
 * Temas: el de la página (claro, oscuro o el del sistema) y el de los
 * diagramas del mástil (clásico, neón, madera… y los de la v7: synthwave,
 * cristal, fósforo, plano técnico, neobrutal, mocha, aurora boreal,
 * risografía, escenario, minimal y notas guía).
 * Se guardan para todo el Lab y se aplican como atributos en <html>:
 *   data-theme="light|dark"   data-diagram="classic|night|wood|slate|contrast"
 * Los colores viven en lab.css; aquí solo se elige y se dibuja el selector.
 */

import { palettes, applyPalette, roleColors } from './appearance.js';
export const PAGE_THEMES = [
  { value: 'auto', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

/** Colores de muestra (los de verdad están en lab.css). */
export const DIAGRAM_THEMES = [
  { value: 'auto', label: 'Según la página', swatch: null },
  { value: 'neon', label: 'Neón', swatch: { paper: '#0b0e0d', board: '#0b0e0d', fret: '#eceae4', string: '#d9d6cf', note: '#f6f4ee', text: '#121412', frame: '#3dff6e', root: '#ef4d5a' } },
  { value: 'amber', label: 'Neón ámbar', swatch: { paper: '#0b0e0d', board: '#0b0e0d', fret: '#eceae4', string: '#d9d6cf', note: '#f6f4ee', text: '#121412', frame: '#ffb02e', root: '#ff8a2e' } },
  { value: 'renewed', label: 'Clásico renovado', swatch: { paper: '#fffdf8', board: '#fffdf8', fret: '#cbbfa8', string: '#7d7565', note: '#1c201d', text: '#fff', frame: '#ff7a1a', root: '#e0483d' } },
  { value: 'classic', label: 'Clásico', swatch: { paper: '#fffdf8', board: '#faf7f0', fret: '#b9ad95', string: '#6c6657', note: '#12120f', text: '#fff' } },
  { value: 'night', label: 'Noche', swatch: { paper: '#1b1a19', board: '#1b1a19', fret: '#e9e5dd', string: '#d6d1c7', note: '#f4f1ea', text: '#1b1a18' } },
  { value: 'wood', label: 'Madera', swatch: { paper: '#2a1d15', board: '#4b2f20', fret: '#d8d2c4', string: '#e6dccb', note: '#f6efe0', text: '#2b1a10' } },
  { value: 'slate', label: 'Pizarra', swatch: { paper: '#1e2a36', board: '#243241', fret: '#8fa3b8', string: '#c4d1de', note: '#e6edf4', text: '#142029' } },
  { value: 'contrast', label: 'Alto contraste', swatch: { paper: '#fff', board: '#fff', fret: '#000', string: '#333', note: '#000', text: '#fff' } },
  { value: 'synth', label: 'Synthwave', swatch: { paper: '#1a0633', board: '#0d0518', fret: '#ff7ae0', string: '#d9c9ff', note: '#2bffc6', text: '#12061f', frame: '#ff2bd6', root: '#ff3d7f' } },
  { value: 'glass', label: 'Cristal', swatch: { paper: '#e4eaff', board: '#f6f8fd', fret: '#b4bcd3', string: '#56607f', note: '#3d7bff', text: '#fff', frame: '#ffffff', root: '#ff4f6d' } },
  { value: 'crt', label: 'Fósforo', swatch: { paper: '#031008', board: '#031008', fret: '#1f9c55', string: '#2fd672', note: '#39ff88', text: '#031008', frame: '#39ff88', root: '#ff5a4e' } },
  { value: 'blueprint', label: 'Plano técnico', swatch: { paper: '#0b3a86', board: '#11438f', fret: '#c8d8f5', string: '#dbe9ff', note: '#ffffff', text: '#0b3a86', frame: '#cfe0ff', root: '#ff6b5b' } },
  { value: 'brutal', label: 'Neobrutal', swatch: { paper: '#ffe9b8', board: '#ffffff', fret: '#111', string: '#111', note: '#3ddc84', text: '#111', frame: '#111', root: '#ff5c5c' } },
  { value: 'mocha', label: 'Mocha', swatch: { paper: '#181825', board: '#1e1e2e', fret: '#585b70', string: '#a6adc8', note: '#a6e3a1', text: '#11111b', frame: '#cba6f7', root: '#f38ba8' } },
  { value: 'boreal', label: 'Aurora boreal', swatch: { paper: '#070b16', board: '#0a1020', fret: '#6f86a8', string: '#e0ecff', note: '#4dffb8', text: '#070b16', frame: '#7a5cff', root: '#ff5e7e' } },
  { value: 'riso', label: 'Risografía', swatch: { paper: '#f3ede2', board: '#f7f2e8', fret: '#2b3990', string: '#2b3990', note: '#00a95c', text: '#fff', frame: '#2b3990', root: '#ff48b0' } },
  { value: 'arcade', label: 'Escenario', swatch: { paper: '#1b1240', board: '#1c103a', fret: '#c9c4e8', string: '#5ce1ff', note: '#ffd23f', text: '#120a26', frame: '#5c8dff', root: '#ff5a3c' } },
  { value: 'minimal', label: 'Minimal', swatch: { paper: '#1a1d24', board: '#1a1d24', fret: '#4a4e57', string: '#4a4e57', note: '#4a90e2', text: '#11151c', frame: '#2a2e37', root: '#e0a84a' } },
  { value: 'guide', label: 'Notas guía', swatch: { paper: '#141414', board: '#141414', fret: '#2e2d36', string: '#6a6a6a', note: '#ffa6d8', text: '#141414', frame: '#2a2a2a', root: '#9dd2ff' } },
];

const PAGE_KEY = 'lab:page-theme';
const DIAGRAM_KEY = 'lab:diagram-theme';

const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

export const getPageTheme = () => read(PAGE_KEY, 'auto');
export const getDiagramTheme = () => read(DIAGRAM_KEY, 'auto');

const systemDark = () => !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Tema efectivo: «auto» se resuelve con el sistema (página) o con la página (diagramas). */
export function resolveThemes(page = getPageTheme(), diagram = getDiagramTheme(), dark = systemDark()) {
  const p = page === 'auto' ? (dark ? 'dark' : 'light') : page;
  const d = diagram === 'auto' ? (p === 'dark' ? 'neon' : 'renewed') : diagram;
  return { page: p, diagram: d };
}

export function applyTheme() {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  const { page, diagram } = resolveThemes();
  root.dataset.theme = page;
  root.dataset.diagram = diagram;
  applyPalette(root);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page === 'dark' ? '#161618' : '#f4f4f6');
}

export function setPageTheme(v) { write('lab:palette',''); write(PAGE_KEY, v); applyTheme(); }
export function setDiagramTheme(v) { write(DIAGRAM_KEY, v); applyTheme(); }

/** Sigue al sistema cuando el tema es «Sistema». */
export function watchSystemTheme() {
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
}

/** Mini mástil para la muestra de un tema. */
function swatchSvg(c) {
  if (!c) {
    return '<svg viewBox="0 0 90 44" aria-hidden="true"><rect width="45" height="44" fill="#faf7f0"/><rect x="45" width="45" height="44" fill="#0b0e0d"/><text x="45" y="27" text-anchor="middle" font-size="13" font-weight="700" fill="#df812f">A</text></svg>';
  }
  const lines = [10, 20, 30, 40].map((y) => `<line x1="4" x2="86" y1="${y - 3}" y2="${y - 3}" stroke="${c.string}" stroke-width="1"/>`).join('');
  const frets = [4, 30, 58, 86].map((x) => `<line x1="${x}" x2="${x}" y1="7" y2="37" stroke="${c.fret}" stroke-width="1.6"/>`).join('');
  return `<svg viewBox="0 0 90 44" aria-hidden="true"><rect width="90" height="44" fill="${c.paper}"/><rect x="4" y="7" width="82" height="30" fill="${c.board}"/>${lines}${frets}`
    + `<circle cx="44" cy="17" r="6" fill="${c.note}"/><text x="44" y="20" text-anchor="middle" font-size="8" font-weight="700" fill="${c.text}">C</text>`
    + `<circle cx="72" cy="27" r="6" fill="${c.root ?? '#d84a3e'}"/>`
    + (c.frame ? `<rect x="1" y="1" width="88" height="42" rx="6" fill="none" stroke="${c.frame}" stroke-width="2"/>` : '')
    + '<text x="72" y="30" text-anchor="middle" font-size="8" font-weight="700" fill="#fff">R</text></svg>';
}

/** Botón «Tema» con el menú desplegable (página + diagramas). */
export function themeMenu() {
  const looks = { Studio:['dark','neon','minimal'], Minimal:['light','minimal','flat'], Realistic:['dark','wood','rosewood'] };
  const menu = document.createElement('details');
  menu.className = 'theme-menu';
  menu.innerHTML = '<summary class="btn btn-outline btn-sm" title="Tema de la página y de los diagramas">🎨 Tema</summary><div class="theme-pop" role="group" aria-label="Tema"></div>';
  const pop = menu.querySelector('.theme-pop');
  const draw = () => {
    const page = getPageTheme();
    const diagram = getDiagramTheme();
    const active=read('lab:palette','');
    const accent=document.documentElement.style.getPropertyValue('--studio-accent');
    pop.innerHTML = `
      <div class="field"><span class="legend">Colección · Interfaz y 3D</span>
        <div class="studio-swatches">${Object.entries(palettes).map(([name,[bg,card,a,b]])=>`<button type="button" data-palette-name="${name}" aria-pressed="${active===name}"><i style="background:linear-gradient(115deg,${bg} 32%,${card} 32% 58%,${a} 58% 79%,${b} 79%)"></i>${name}</button>`).join('')}</div>
        ${active && accent? `<label class="studio-tint">Acento de ${active} <input type="color" value="${accent}"><button type="button" data-reset-accent>Restablecer</button></label>`:''}
        <label class="studio-tint"><input type="checkbox" data-intervals-toggle ${read('lab:interval-colors','')==='1'?'checked':''}> Colores por intervalo</label>
        <div class="studio-degrees">${roleColors.map((c,i)=>`<span style="background:${c}">${i+1}</span>`).join('')}</div>
      </div>
      <div class="field"><span class="legend">Aspecto del estudio</span>
        <div class="segmented">${Object.keys(looks).map(name=>`<button type="button" data-look="${name}">${name}</button>`).join('')}</div>
      </div>
      <div class="field"><span class="legend">Página</span>
        <div class="segmented" role="radiogroup">${PAGE_THEMES.map((t) => `<button type="button" role="radio" aria-checked="${t.value === page}" class="${t.value === page ? 'is-active' : ''}" data-page="${t.value}">${t.label}</button>`).join('')}</div>
      </div>
      <div class="field"><span class="legend">Diagramas del mástil</span>
        <div class="theme-swatches">${DIAGRAM_THEMES.map((t) => `<button type="button" class="theme-swatch ${t.value === diagram ? 'is-active' : ''}" aria-pressed="${t.value === diagram}" data-diagram="${t.value}">${swatchSvg(t.swatch)}<span>${t.label}</span></button>`).join('')}</div>
      </div>`;
  };
  pop.addEventListener('input',e=>{
    if(e.target.type==='color') write('lab:accent-'+read('lab:palette',''),e.target.value);
    if(e.target.hasAttribute('data-intervals-toggle')) write('lab:interval-colors',e.target.checked?'1':'0');
    applyTheme();
  });
  pop.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reset-accent')) {
      write('lab:accent-'+read('lab:palette',''),'');
      applyTheme();
    }
    if (b.dataset.look || b.dataset.paletteName) {
      const name=b.dataset.paletteName;
      const page=name==='Nordic'?'light':'dark';
      const [p,d,stage]=name?[page,...palettes[name].slice(4)]:looks[b.dataset.look];
      write('lab:palette',name||'');
      write(PAGE_KEY,p);
      write(DIAGRAM_KEY,d);
      write('lab:stage-look3d-v6',stage);
      write('lab:studio-look',b.dataset.look || (p==='light'?'Minimal':'Studio'));
      applyTheme();
    }
    if (b.dataset.page) setPageTheme(b.dataset.page);
    if (b.dataset.diagram) setDiagramTheme(b.dataset.diagram);
    draw();
  });
  // Se cierra al pulsar fuera.
  document.addEventListener('click', (e) => { if (menu.open && !e.composedPath().includes(menu)) menu.open = false; });
  menu.addEventListener('toggle',()=>{ if(menu.open) draw(); });
  draw();
  return menu;
}
