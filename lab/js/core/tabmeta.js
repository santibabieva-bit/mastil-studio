/**
 * Utilidades compartidas por el visor de secciones de tablatura y el script de
 * importación (`scripts/tab-import.mjs`): elegir la pista de guitarra, nombrar
 * la tonalidad, ordenar como un humano y limpiar etiquetas. Sin DOM: corre en Node.
 */

/** Extensiones que el Lab sabe abrir (alphaTab) y las que se convierten antes (.ptb). */
export const TAB_EXTENSIONS = ['.gp', '.gpx', '.gp3', '.gp4', '.gp5', '.musicxml'];
export const CONVERT_EXTENSIONS = ['.ptb'];

const SHARP_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const FLAT_KEYS = ['C', 'F', 'B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭'];
const SHARP_MINOR = ['A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const FLAT_MINOR = ['A', 'D', 'G', 'C', 'F', 'B♭', 'E♭', 'A♭'];

/** Nombre de la tonalidad a partir de la armadura (-7…7) y el tipo (0 mayor, 1 menor). */
export function keyName(accidentals = 0, minor = false) {
  const n = Math.max(-7, Math.min(7, Math.trunc(Number(accidentals) || 0)));
  if (minor) return `${n >= 0 ? SHARP_MINOR[n] : FLAT_MINOR[-n]}m`;
  return n >= 0 ? SHARP_KEYS[n] : FLAT_KEYS[-n];
}

const isBassProgram = (p) => p >= 32 && p <= 39;
const isGuitarProgram = (p) => p >= 24 && p <= 31;

/**
 * Índice de la pista que se enseña: la primera de guitarra (programa MIDI 24-31),
 * si no la primera con cuerdas que no sea bajo ni batería, y si no la 0.
 */
export function pickGuitarTrack(score) {
  const tracks = score?.tracks ?? [];
  const info = tracks.map((t, i) => {
    const staff = t.staves?.[0];
    const program = t.playbackInfo?.program ?? -1;
    const strings = staff?.tuning?.length ?? staff?.stringTuning?.tunings?.length ?? 0;
    const drums = Boolean(staff?.isPercussion);
    const bass = isBassProgram(program) || /\b(bass|bajo)\b/i.test(t.name ?? '');
    return { i, program, strings, drums, bass };
  });
  const guitar = info.find((t) => !t.drums && !t.bass && t.strings > 0 && isGuitarProgram(t.program));
  if (guitar) return guitar.i;
  const strung = info.find((t) => !t.drums && !t.bass && t.strings > 0);
  return strung ? strung.i : 0;
}

/** ¿Es una pista de guitarra (para el selector de pistas)? */
export function isGuitarTrack(track) {
  const staff = track?.staves?.[0];
  const program = track?.playbackInfo?.program ?? -1;
  return !staff?.isPercussion && !isBassProgram(program) && !/\b(bass|bajo)\b/i.test(track?.name ?? '');
}

/** Compara como un humano: «ex2» antes que «ex10». */
export function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });
}

/** Quita tildes y pasa a minúsculas con espacios simples. */
export function normalizeName(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Id en kebab-case sin tildes («Sweep Picking» → «sweep-picking»). */
export function slugify(text) {
  return normalizeName(text).replace(/ /g, '-') || 'tema';
}

/** Etiqueta legible a partir del nombre de archivo («ex01» → «Ejercicio 1», «alt_picking-3» → «Alt picking 3»). */
export function labelFromFile(base) {
  const clean = String(base).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const numbered = clean.match(/^(?:ex|exercise|example|ejercicio|ejemplo|ej)\s*0*(\d+)$/i);
  if (numbered) return `Ejercicio ${Number(numbered[1])}`;
  return clean ? clean[0].toUpperCase() + clean.slice(1) : String(base);
}

/** Títulos que no sirven como etiqueta de un ejercicio. */
export function isGenericTitle(title) {
  const t = normalizeName(title);
  return !t || /^(untitled|sin titulo|new song|nueva cancion|track \d+|pista \d+|song|cancion)$/.test(t);
}
