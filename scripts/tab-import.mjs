#!/usr/bin/env node
/**
 * Importa carpetas de tablaturas (.gp, .gpx, .gp3/4/5 y .ptb) al Mástil Lab.
 *
 *   node scripts/tab-import.mjs --plan <carpeta> [--out plan.json]
 *       Recorre la carpeta y sus subcarpetas y escribe un plan (JSON) sin tocar nada:
 *       qué carpeta va a qué tema (nuevo o existente), qué archivos son nuevos,
 *       duplicados (mismo SHA-1) o cambiados, y qué .ptb hay que convertir.
 *   node scripts/tab-import.mjs --apply <plan.json>
 *       Aplica un plan revisado: convierte los .ptb, copia a lab/assets/<tema>/,
 *       actualiza lab/js/core/tabcatalog.js, lab/js/tools/manifest.js y .gitignore.
 *
 * Los archivos de la carpeta de origen se leen como datos: nunca se ejecutan ni se modifican.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CONVERT_EXTENSIONS, TAB_EXTENSIONS, isGenericTitle, keyName, labelFromFile, naturalCompare, normalizeName, pickGuitarTrack, slugify } from '../lab/js/core/tabmeta.js';
import { ptbToGp } from './ptb2gp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LAB = join(ROOT, 'lab');
const CATALOG = join(LAB, 'js', 'core', 'tabcatalog.js');
const MANIFEST = join(LAB, 'js', 'tools', 'manifest.js');
const GITIGNORE = join(ROOT, '.gitignore');
const IGNORE_HEADER = '# Ejercicios de Guitar Pro de cursos de pago (solo en local)';

let alphaTab = null;
async function loadAlphaTab() {
  alphaTab ??= await import(pathToFileURL(join(LAB, 'vendor', 'alphatab', 'alphaTab.core.min.mjs')).href);
  return alphaTab;
}

export const sha1 = (bytes) => createHash('sha1').update(bytes).digest('hex');

/** Lee un Guitar Pro (bytes) y devuelve sus metadatos. Lanza si alphaTab no lo entiende. */
export async function readMeta(bytes) {
  const at = await loadAlphaTab();
  const score = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(bytes), new at.Settings());
  const first = score.masterBars[0];
  return {
    title: (score.title ?? '').trim(),
    artist: (score.artist ?? '').trim(),
    tempo: Math.round(score.tempo),
    timeSig: first ? `${first.timeSignatureNumerator}/${first.timeSignatureDenominator}` : '',
    key: first ? keyName(first.keySignature, first.keySignatureType === 1) : '',
    bars: score.masterBars.length,
    tracks: score.tracks.map((t) => t.name || ''),
    track: pickGuitarTrack(score),
  };
}

/** Carga el catálogo actual (módulo ES) sin caché. */
export async function loadCatalog(file = CATALOG) {
  if (!existsSync(file)) return [];
  const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  return structuredClone(mod.TAB_TOPICS ?? []);
}

/** Herramientas del manifiesto (id, título) para detectar temas parecidos que no son secciones de tablatura. */
function manifestTools(file = MANIFEST) {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/\{ id: "([^"]+)", title: "([^"]+)"/g)].map((m) => ({ id: m[1], title: m[2] }));
}

const isTab = (f) => TAB_EXTENSIONS.includes(extname(f).toLowerCase());
const isPtb = (f) => CONVERT_EXTENSIONS.includes(extname(f).toLowerCase());

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

/**
 * ¿El nombre de la carpeta encaja con el tema (id, título o alias)? Con `strict`
 * sólo vale que el nombre contenga entero uno de ellos (una carpeta «Picking» no es
 * «Economy picking»); sin él, también que uno de ellos contenga el nombre.
 */
export function matchesTopic(folderName, topic, { strict = false } = {}) {
  const name = ` ${normalizeName(folderName)} `;
  const keys = [topic.id.replace(/-/g, ' '), topic.title, ...(topic.aliases ?? [])].map(normalizeName).filter(Boolean);
  return keys.some((k) => name.includes(` ${k} `) || (!strict && ` ${k} `.includes(name)));
}

/**
 * Agrupa los archivos de `root` por tema: cada subcarpeta de primer nivel es un tema
 * y sus subcarpetas, grupos. Los archivos sueltos en `root` forman un tema con su nombre.
 * Con `single`, todo es un tema (el de la raíz) y cada subcarpeta, un grupo: así se
 * reimporta un curso que ya es un tema del catálogo.
 */
export function collect(root, { single = false } = {}) {
  const files = walk(root);
  const topics = new Map();
  const ignored = [];
  for (const file of files) {
    if (!isTab(file) && !isPtb(file)) { ignored.push(relative(root, file)); continue; }
    const parts = relative(root, file).split(sep);
    const topicName = single || parts.length === 1 ? basename(root) : parts[0];
    const dirs = single ? parts.slice(0, -1) : parts.slice(1, -1);
    const group = dirs.length ? dirs.join(' · ') : null;
    if (!topics.has(topicName)) topics.set(topicName, []);
    topics.get(topicName).push({ src: file, group });
  }
  return { topics, ignored };
}

/** Crea el plan sin tocar nada. */
export async function buildPlan(root, { catalog, tools, labDir = LAB } = {}) {
  root = resolve(root);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`No existe la carpeta ${root}`);
  catalog ??= await loadCatalog();
  tools ??= manifestTools();
  const known = new Map();
  for (const topic of catalog) for (const item of topic.items) if (item.sha1) known.set(item.sha1, `${topic.id}/${item.id}`);

  // Si la carpeta raíz ya es un tema del catálogo (por id, título o alias), sus
  // subcarpetas son grupos de ese tema y no temas nuevos.
  const rootTopic = catalog.find((t) => matchesTopic(basename(root), t, { strict: true }));
  const { topics, ignored } = collect(root, { single: Boolean(rootTopic) });
  const plan = { root, topics: [], ignored, errors: [] };
  for (const [folderName, entries] of [...topics].sort((a, b) => naturalCompare(a[0], b[0]))) {
    const existing = catalog.find((t) => matchesTopic(folderName, t));
    const similarTool = existing ? null : tools.find((t) => !catalog.some((c) => c.id === t.id) && matchesTopic(folderName, { id: t.id, title: t.title }));
    // Un tema nuevo no puede llevar el id de una herramienta del Lab (p. ej. «licks»):
    // el manifiesto ya tendría esa entrada y la sección no se podría abrir.
    let id = existing?.id ?? slugify(folderName);
    if (!existing && tools.some((t) => t.id === id)) id = `${id}-tabs`;
    const folder = existing?.folder ?? id;
    const topic = {
      source: folderName,
      action: existing ? 'existing' : 'new',
      id,
      folder,
      title: existing?.title ?? folderName.replace(/[_]+/g, ' ').trim(),
      group: existing?.group ?? 'practice',
      icon: existing?.icon ?? '♪',
      summary: existing?.summary ?? '',
      intro: existing?.intro ?? '',
      similarTool: similarTool ? `${similarTool.id} («${similarTool.title}»)` : null,
      aliases: existing?.aliases ?? [normalizeName(folderName)],
      items: [],
    };
    const titles = new Map();
    for (const entry of entries) {
      const bytes = readFileSync(entry.src);
      const hash = sha1(bytes);
      const convert = isPtb(entry.src);
      const base = basename(entry.src, extname(entry.src));
      const destName = convert ? `${base}.gp` : basename(entry.src);
      const item = { src: entry.src, group: entry.group, file: destName, sha1: hash, convert, status: 'new', label: '', meta: null, warnings: [] };
      if (known.has(hash)) { item.status = 'duplicate'; item.duplicateOf = known.get(hash); }
      const dest = join(labDir, 'assets', folder, destName);
      if (item.status === 'new' && existsSync(dest) && !convert && sha1(readFileSync(dest)) !== hash) item.status = 'changed';
      try {
        let gp = bytes;
        if (convert) {
          const out = await ptbToGp(bytes);
          gp = out.bytes;
          item.warnings.push(...out.warnings);
        }
        item.meta = await readMeta(gp);
      } catch (error) {
        item.status = 'error';
        plan.errors.push(`${relative(root, entry.src)}: ${error.message}`);
      }
      if (item.meta?.title) titles.set(item.meta.title, (titles.get(item.meta.title) ?? 0) + 1);
      topic.items.push(item);
    }
    // Título del archivo como etiqueta, salvo que sea genérico o lo compartan varios archivos (título del curso).
    for (const item of topic.items) {
      const t = item.meta?.title ?? '';
      item.label = !isGenericTitle(t) && titles.get(t) === 1 ? t : labelFromFile(item.file);
    }
    topic.items.sort((a, b) => naturalCompare(a.group ?? '', b.group ?? '') || naturalCompare(a.file, b.file));
    plan.topics.push(topic);
  }
  return plan;
}

/** Resumen legible del plan (una fila por tema). */
export function planTable(plan) {
  const rows = plan.topics.map((t) => {
    const count = (s) => t.items.filter((i) => i.status === s).length;
    const ptb = t.items.filter((i) => i.convert && i.status === 'new').length;
    return `| ${t.source} | ${t.id}${t.similarTool ? ` (parecido a ${t.similarTool})` : ''} | ${t.action === 'new' ? 'nueva' : 'existente'} | ${count('new')} | ${count('duplicate')} | ${count('changed')} | ${ptb} | ${count('error')} |`;
  });
  return [
    '| Carpeta | Tema | Sección | Nuevos | Duplicados | Cambiados | .ptb a convertir | Ilegibles |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    `Ignorados (no son tablaturas): ${plan.ignored.length}`,
    ...plan.errors.map((e) => `⚠ ${e}`),
  ].join('\n');
}

function uniqueId(base, taken) {
  let id = base || 'ej';
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

/** Ordena los ejercicios: grupos en orden de aparición y, dentro, por nombre de archivo natural. */
function sortItems(items) {
  const order = new Map();
  for (const item of items) if (!order.has(item.group ?? '')) order.set(item.group ?? '', order.size);
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => (order.get(a.item.group ?? '') - order.get(b.item.group ?? '')) || naturalCompare(a.item.file ?? '', b.item.file ?? '') || a.i - b.i)
    .map(({ item }) => item);
}

/** Escribe el catálogo como módulo ES. */
export function writeCatalog(topics, file = CATALOG) {
  const body = JSON.stringify(topics, null, 2);
  writeFileSync(file, `/**
 * Catálogo de secciones de tablaturas (Guitar Pro) del Lab. Sólo datos: lo escribe
 * \`node scripts/tab-import.mjs --apply\` (agente recopilador-tabs); edítalo a mano con cuidado.
 * Los archivos viven en lab/assets/<folder>/ y están fuera de git (material de cursos).
 */

export const TAB_TOPICS = ${body};
`);
}

/** Añade la línea del manifiesto de un tema nuevo detrás de la última herramienta de su grupo. */
export function addManifestEntry(text, topic) {
  if (text.includes(`{ id: "${topic.id}",`)) return text;
  const q = (s) => JSON.stringify(s);
  const line = `  { id: ${q(topic.id)}, title: ${q(topic.title)}, group: ${q(topic.group)}, icon: ${q(topic.icon)}, summary: ${q(topic.summary)}, isNew: true, load: () => import('./tabsection.js').then((m) => ({ default: m.makeSection(${q(topic.id)}) })) },`;
  const lines = text.split('\n');
  let at = -1;
  lines.forEach((l, i) => { if (l.includes(`group: "${topic.group}"`)) at = i; });
  if (at < 0) at = lines.findIndex((l) => l.trim() === '];') - 1;
  lines.splice(at + 1, 0, line);
  return lines.join('\n');
}

/** Añade `lab/assets/<folder>/` al bloque de material de pago de .gitignore. */
export function addIgnore(text, folder) {
  const entry = `lab/assets/${folder}/`;
  if (text.split(/\r?\n/).includes(entry)) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = lines.indexOf(IGNORE_HEADER);
  if (at < 0) return `${text.replace(/\s*$/, '')}${eol}${eol}${IGNORE_HEADER}${eol}${entry}${eol}`;
  let end = at + 1;
  while (end < lines.length && lines[end].startsWith('lab/assets/')) end++;
  lines.splice(end, 0, entry);
  return lines.join(eol);
}

/** Aplica un plan revisado. Devuelve un resumen de lo hecho. */
export async function applyPlan(plan, { catalogFile = CATALOG, manifestFile = MANIFEST, gitignoreFile = GITIGNORE, labDir = LAB } = {}) {
  const catalog = await loadCatalog(catalogFile);
  let manifest = readFileSync(manifestFile, 'utf8');
  let gitignore = readFileSync(gitignoreFile, 'utf8');
  const done = [];
  for (const t of plan.topics) {
    // El plan se edita a mano: nada de rutas fuera de lab/assets/<tema>/.
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.folder ?? '') || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id ?? '')) throw new Error(`id o carpeta no válidos en el plan: «${t.id}» / «${t.folder}» (usa kebab-case)`);
    for (const item of t.items) if (/[\\/]|^\.\.?$/.test(item.file ?? '')) throw new Error(`nombre de archivo no válido en el plan: «${item.file}»`);
    const todo = t.items.filter((i) => i.status === 'new' || (i.status === 'changed' && i.overwrite === true));
    if (!todo.length) continue;
    let topic = catalog.find((c) => c.id === t.id);
    if (!topic) {
      if (!t.summary?.trim() || !t.intro?.trim()) throw new Error(`El tema nuevo «${t.id}» necesita resumen e introducción en el plan`);
      if (manifest.includes(`{ id: "${t.id}",`)) throw new Error(`El id «${t.id}» ya es una herramienta del Lab; elige otro en el plan`);
      const aliases = [...new Set((t.aliases ?? []).map(normalizeName).filter(Boolean))];
      topic = { id: t.id, title: t.title, group: t.group, icon: t.icon, summary: t.summary.trim(), intro: t.intro.trim(), folder: t.folder, ...(aliases.length ? { aliases } : {}), items: [] };
      catalog.push(topic);
      manifest = addManifestEntry(manifest, topic);
    }
    gitignore = addIgnore(gitignore, topic.folder);
    const dir = join(labDir, 'assets', topic.folder);
    mkdirSync(dir, { recursive: true });
    const taken = new Set(topic.items.map((i) => i.id));
    for (const item of todo) {
      let bytes = readFileSync(item.src);
      if (item.convert) bytes = (await ptbToGp(bytes)).bytes;
      writeFileSync(join(dir, item.file), bytes);
      const meta = item.meta ?? await readMeta(bytes);
      const entry = {
        label: item.label, file: `./assets/${topic.folder}/${item.file}`, sha1: item.sha1,
        tempo: meta.tempo, timeSig: meta.timeSig, key: meta.key, bars: meta.bars, tracks: meta.tracks,
        ...(item.convert ? { from: basename(item.src) } : {}),
        ...(item.group ? { group: item.group } : {}),
      };
      const old = topic.items.findIndex((i) => i.file === entry.file);
      if (old >= 0) topic.items[old] = { ...topic.items[old], ...entry };
      else topic.items.push({ id: uniqueId(slugify(basename(item.file, extname(item.file))), taken), n: 0, ...entry });
      done.push(`${topic.id}: ${item.file}`);
    }
    topic.items = sortItems(topic.items);
    let next = Math.max(0, ...topic.items.map((i) => i.n || 0));
    for (const item of topic.items) if (!item.n) item.n = ++next;
  }
  writeCatalog(catalog, catalogFile);
  writeFileSync(manifestFile, manifest);
  writeFileSync(gitignoreFile, gitignore);
  return done;
}

async function main(argv) {
  const [mode, target] = argv;
  const outIdx = argv.indexOf('--out');
  if (mode === '--plan' && target) {
    const plan = await buildPlan(target);
    const out = outIdx > 0 ? argv[outIdx + 1] : null;
    const json = JSON.stringify(plan, null, 2);
    if (out) writeFileSync(out, json); else process.stdout.write(`${json}\n`);
    process.stderr.write(`${planTable(plan)}\n`);
  } else if (mode === '--apply' && target) {
    const plan = JSON.parse(readFileSync(target, 'utf8'));
    const done = await applyPlan(plan);
    process.stdout.write(`${done.length} ejercicios añadidos\n${done.map((d) => `  ${d}`).join('\n')}\n`);
  } else {
    process.stderr.write('Uso: node scripts/tab-import.mjs --plan <carpeta> [--out plan.json] | --apply <plan.json>\n');
    process.exitCode = 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
