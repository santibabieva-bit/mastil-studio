/**
 * Registro de herramientas del Lab: metadatos ligeros y carga diferida.
 * El manifiesto se genera desde los módulos (`lab/js/tools/manifest.js`) para
 * que Inicio no tenga que importar las 42 herramientas de golpe.
 */

import { MANIFEST } from './manifest.js';

export const GROUPS = [
  { id: 'neck', label: 'Aprender el mástil' },
  { id: 'practice', label: 'Practicar' },
  { id: 'play', label: 'Tocar y escribir' },
  { id: 'ears', label: 'Oído y afinación' },
  { id: 'ref', label: 'Referencia' },
];

export const TOOLS = MANIFEST;

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

/** Carga el módulo de una herramienta (con caché del import dinámico). */
export function loadTool(id) {
  const def = TOOL_BY_ID[id];
  return def ? def.load() : Promise.reject(new Error(`Herramienta desconocida: ${id}`));
}
