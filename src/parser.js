/**
 * Small natural-language parser for Spanish / English guitar queries.
 * It deliberately errs on the side of being permissive: the UI form remains
 * the source of truth, and the query bar is a shortcut.
 */

import { parseRoot, resolveQuality, getFamily } from './theory.js';

function stripAccents(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// Chord suffixes, longest first so the regex never stops at a prefix.
const SUFFIX_QUALITIES = {
  'm(maj7)': 'minorMajor7',
  minmaj7: 'minorMajor7',
  'm7(b5)': 'halfDiminished7',
  mmaj7: 'minorMajor7',
  m7b5: 'halfDiminished7',
  maj7: 'major7',
  min7: 'minor7',
  dim7: 'diminished7',
  aug7: 'augmented7',
  ma7: 'major7',
  '\u03b47': 'major7',
  '\u00b07': 'diminished7',
  '\u00f87': 'halfDiminished7',
  maj: 'major',
  min: 'minor',
  dim: 'diminished',
  aug: 'augmented',
  m7: 'minor7',
  '\u03b4': 'major7',
  '\u00b0': 'diminished',
  '\u00f8': 'halfDiminished7',
  '+': 'augmented',
  m: 'minor',
  7: 'dominant7',
};

const SUFFIX_PATTERN = Object.keys(SUFFIX_QUALITIES)
  .map((suffix) => suffix.replace(/[()+]/g, '\\$&'))
  .join('|');

const SOLFEGE = 'do|re|mi|fa|sol|la|si';

// Buckets that only make sense as a scale, with or without the word «escala».
const SCALE_ONLY = new Set([
  'harmonicMinor',
  'melodicMinor',
  'pentatonicMajor',
  'pentatonicMinor',
  'blues',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
]);

function normalize(value) {
  // «CM7» is a major seventh: mark it before lowercasing turns it into «m7».
  const text = stripAccents(String(value).replace(/([A-G][#b\u266f\u266d]?)M(?=7)/g, '$1maj'))
    .replaceAll('♯', '#')
    .replaceAll('♭', 'b')
    .toLowerCase()
    .trim();

  // Turn "La bemol" / "Do sostenido" into the same tokens as "Lab" / "Do#".
  const root = '\\b((?:do|re|mi|fa|sol|la|si|[a-g])(?:#|b)?)';
  return text
    .replace(
      /\b(do|re|mi|fa|sol|la|si|[a-g])\s+sostenido\b/g,
      '$1#',
    )
    .replace(
      /\b(do|re|mi|fa|sol|la|si|[a-g])\s+bemol\b/g,
      '$1b',
    )
    .replace(new RegExp(`${root}\\s*(?:-|min|m)7\\s*\\(?b5\\)?`, 'g'), '$1m7b5')
    .replace(new RegExp(`${root}\\s*m\\s*\\(?maj7\\)?(?=\\s|$)`, 'g'), '$1mmaj7');
}

function detectFamily(text) {
  if (/\b(escala|escalas|scale|scales)\b/.test(text)) return 'scale';
  if (/\b(cuatriada|cuatriadas|tetrada|four-note chord)\b/.test(text)) return 'cuatriad';
  if (/\b(triada|triadas|triad|triads|acorde|acordes|chord|chords)\b/.test(text)) return 'triad';
  if (/\b(arpegio|arpegios|arpeggio|arpeggios)\b/.test(text)) return 'arpeggio';
  return null;
}

/**
 * Returns a generic quality bucket, independent of family.
 */
function detectQuality(rawText) {
  const text = normalize(rawText);

  if (/\b(menor\s+armonica|armonica|harmonic\s+minor)\b/.test(text)) {
    return 'harmonicMinor';
  }
  if (/\b(menor\s+melodica|melodica|melodic\s+minor)\b/.test(text)) {
    return 'melodicMinor';
  }
  if (/\b(menor\s+natural|natural\s+minor)\b/.test(text)) {
    return 'minor';
  }
  if (/\b(pentatonica\s+mayor|mayor\s+pentatonica|major\s+pentatonic)\b/.test(text)) {
    return 'pentatonicMajor';
  }
  if (/\b(pentatonica\s+menor|menor\s+pentatonica|minor\s+pentatonic)\b/.test(text)) {
    return 'pentatonicMinor';
  }
  if (/\b(pentatonica|pentatonic)\b/.test(text)) {
    return 'pentatonicMinor';
  }
  if (/\b(blues)\b/.test(text)) {
    return 'blues';
  }
  if (/\b(doric[ao]|dorian)\b/.test(text)) {
    return 'dorian';
  }
  if (/\b(frigi[ao]|phrygian)\b/.test(text)) {
    return 'phrygian';
  }
  if (/\b(lidi[ao]|lydian)\b/.test(text)) {
    return 'lydian';
  }
  if (/\b(mixolidi[ao]|mixolydian)\b/.test(text)) {
    return 'mixolydian';
  }
  if (/\b(locri[ao]|locrian)\b/.test(text)) {
    return 'locrian';
  }
  if (/\b(semidisminuid[oa]|m7b5|half\s+diminished)\b/.test(text)) {
    return 'halfDiminished7';
  }
  if (/\b(menor\s+con\s+septima\s+mayor|menor\s+septima\s+mayor|menor\s+maj7|menor\s+mayor|mmaj7|minmaj7)\b/.test(text)) {
    return 'minorMajor7';
  }
  if (/\b(disminuid[oa]s?|disminuid[oa]s?|diminished|dim7?|°)\b/.test(text)) {
    return /\b(dim7|septima\s+disminuida|septima\s+disminuido)\b/.test(text)
      ? 'diminished7'
      : 'diminished';
  }
  if (/\b(aumentad[oa]s?|augmented|aug7?|\+)\b/.test(text)) {
    return /\b(aug7|septima\s+aumentada)\b/.test(text) ? 'augmented7' : 'augmented';
  }
  if (/\b(septima\s+mayor|mayor\s+septima|major\s+seventh|maj7|ma7|Δ)\b/.test(text)) {
    return 'major7';
  }
  if (/\b(septima\s+menor|menor\s+septima|minor\s+seventh|min7|m7)\b/.test(text)) {
    return 'minor7';
  }
  if (/\b(dominante|dominant|septima|seventh)\b/.test(text)) {
    return 'dominant7';
  }
  if (/\b(menor|minor|min)\b/.test(text) || /\bm\b/.test(text)) {
    return 'minor';
  }
  if (/\b(mayor|major|maj)\b/.test(text)) {
    return 'major';
  }
  return null;
}

function extractRoot(text) {
  // Tried in order: compact symbols (C#m, F#dim7), Spanish solfège, bare letters.
  const patterns = [
    `(?:^|\\s)([a-g])(#|b)?(${SUFFIX_PATTERN})(?=\\s|$)`,
    `\\b(${SOLFEGE})(#|b)?(${SUFFIX_PATTERN})?(?=\\s|$)`,
    '\\b([a-g])(#|b)?(?=\\s|$)',
  ];

  for (const pattern of patterns) {
    const match = text.match(new RegExp(pattern));
    if (!match) continue;
    const name = match[1].length === 1 ? match[1].toUpperCase() : match[1];
    const token = `${name}${match[2] ?? ''}`;
    try {
      return { root: parseRoot(token), suffix: match[3] ?? null, token };
    } catch {
      // Keep trying with the next, more permissive, pattern.
    }
  }

  return null;
}

/** Chords the Studio cannot draw yet (G9, Csus4, Am6, Fadd9…). */
const UNSUPPORTED_CHORD = new RegExp(
  `(?:^|\\s)(?:${SOLFEGE}|[a-g])(?:#|b)?(?:maj|min|m)?(?:6|9|11|13|sus[24]?|add\\d+)(?=\\s|$)`,
);

/** «forma E», «en la posición G»: returns the shape and the text without it. */
function extractShape(text) {
  const pattern = /\b(?:en\s+)?(?:la\s+)?(?:forma|posicion|shape|caged)\s+([caged])m?\b/;
  const match = text.match(pattern);
  return {
    shapeId: match ? match[1].toUpperCase() : 'all',
    rest: text.replace(pattern, ' ').trim(),
  };
}

function mapBucketToQuality(family, bucket) {
  if (!bucket) return null;

  const maps = {
    scale: {
      major: 'major',
      minor: 'naturalMinor',
      harmonicMinor: 'harmonicMinor',
      melodicMinor: 'melodicMinor',
      augmented: 'augmented',
      diminished: 'diminished',
      pentatonicMajor: 'pentatonicMajor',
      pentatonicMinor: 'pentatonicMinor',
      blues: 'blues',
      dorian: 'dorian',
      phrygian: 'phrygian',
      lydian: 'lydian',
      mixolydian: 'mixolydian',
      locrian: 'locrian',
      major7: 'major',
      minor7: 'naturalMinor',
      dominant7: 'major',
      augmented7: 'augmented',
      diminished7: 'diminished',
      halfDiminished7: 'locrian',
      minorMajor7: 'melodicMinor',
    },
    cuatriad: {
      major: 'major7',
      major7: 'major7',
      minor: 'minor7',
      minor7: 'minor7',
      dominant7: 'dominant7',
      halfDiminished7: 'halfDiminished7',
      diminished: 'diminished7',
      diminished7: 'diminished7',
      minorMajor7: 'minorMajor7',
      harmonicMinor: 'minor7',
      melodicMinor: 'minor7',
    },
    triad: {
      major: 'major',
      minor: 'minor',
      harmonicMinor: 'minor',
      melodicMinor: 'minor',
      augmented: 'augmented',
      diminished: 'diminished',
      pentatonicMajor: 'major',
      pentatonicMinor: 'minor',
      blues: 'minor',
      dorian: 'minor',
      phrygian: 'minor',
      lydian: 'major',
      mixolydian: 'major',
      locrian: 'minor',
      major7: 'major',
      minor7: 'minor',
      dominant7: 'major',
      augmented7: 'augmented',
      diminished7: 'diminished',
      halfDiminished7: 'diminished',
      minorMajor7: 'minor',
    },
    arpeggio: {
      major: 'major7',
      minor: 'minor7',
      harmonicMinor: 'minor7',
      melodicMinor: 'minor7',
      augmented: 'augmented7',
      diminished: 'diminished7',
      pentatonicMajor: 'major7',
      pentatonicMinor: 'minor7',
      blues: 'minor7',
      dorian: 'minor7',
      phrygian: 'minor7',
      lydian: 'major7',
      mixolydian: 'major7',
      locrian: 'minor7',
      major7: 'major7',
      minor7: 'minor7',
      dominant7: 'dominant7',
      augmented7: 'augmented7',
      diminished7: 'diminished7',
      halfDiminished7: 'halfDiminished7',
      minorMajor7: 'minorMajor7',
    },
  };

  return maps[family]?.[bucket] ?? null;
}

/**
 * Parse a free-text request. Throws if no note can be found.
 *
 * @param {string} query
 * @param {{family?: string, quality?: string}} defaults
 */
export function parseQuery(query, defaults = {}) {
  const raw = String(query ?? '').trim();
  if (!raw) {
    throw new Error('Escribí una consulta, por ejemplo «Escala A».');
  }

  const { shapeId, rest: normalized } = extractShape(
    // «la escala de Do»: that «la» is an article, not the note A.
    normalize(raw).replace(/\bla\s+(?=(?:escala|triada|cuatriada|forma|posicion)\b)/g, ''),
  );

  if (UNSUPPORTED_CHORD.test(normalized)) {
    throw new Error(
      'Ese acorde todavía no está disponible. Probá tríadas o séptimas: «C#m», «G7», «Dm7b5».',
    );
  }

  const rootMatch = extractRoot(normalized);
  if (!rootMatch) {
    throw new Error(
      'No encontré una nota en la consulta. Probá «Escala A» o «Triada C#m».',
    );
  }

  const explicitFamily = detectFamily(normalized);
  const textQuality = detectQuality(normalized);
  const suffixQuality = SUFFIX_QUALITIES[rootMatch.suffix] ?? null;
  const namesScale = SCALE_ONLY.has(textQuality);

  let family = explicitFamily ?? (namesScale ? 'scale' : defaults.family ?? null);

  if (!family && suffixQuality) {
    family = ['major', 'minor', 'augmented', 'diminished'].includes(suffixQuality)
      ? 'triad'
      : 'arpeggio';
  }

  family = family ?? 'scale';

  const bucket = namesScale && family === 'scale' ? textQuality : suffixQuality ?? textQuality;
  const mappedQuality = mapBucketToQuality(family, bucket);
  if (bucket && !mappedQuality) {
    throw new Error('Esa calidad no está disponible en esa familia. Probá con «Arpegio».');
  }
  const quality = resolveQuality(family, mappedQuality ?? defaults.quality);

  return {
    root: rootMatch.root,
    family: getFamily(family).id,
    quality,
    shapeId,
    familyWasExplicit: Boolean(explicitFamily),
    qualityWasExplicit: Boolean(bucket),
    source: raw,
    suffix: rootMatch.suffix,
  };
}

export { detectFamily, detectQuality };
