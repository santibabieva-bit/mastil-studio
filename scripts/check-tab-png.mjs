// Comprueba las parejas de PNG y alphaTex sin modificar los originales.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as at from '../lab/vendor/alphatab/alphaTab.core.min.mjs';

export function checkTab(tex) {
  const importer = new at.importer.AlphaTexImporter();
  importer.initFromString(tex, new at.Settings());
  const score = importer.readScore();
  const staff = score.tracks[0]?.staves[0];
  if (!staff?.tuning?.length) throw new Error('Falta la afinación');
  const warnings = [];
  let notes = 0;
  for (const bar of staff.bars) {
    const expected = bar.masterBar.calculateDuration();
    for (const voice of bar.voices) {
      if (voice.isEmpty) continue;
      // Las apoyaturas pueden tomar tiempo de reproducción del compás anterior.
      const duration = voice.beats.reduce((ticks, beat) => ticks + beat.displayDuration, 0);
      if (Math.abs(duration - expected) > 1) {
        warnings.push('compás ' + (bar.index + 1) + ' (' + duration + '/' + expected + ' ticks)');
      }
      for (const beat of voice.beats) {
        for (const note of beat.notes) {
          if (note.string < 1 || note.string > staff.tuning.length || note.fret < 0) {
            throw new Error('Posición inválida en el compás ' + (bar.index + 1));
          }
          notes++;
        }
      }
    }
  }
  if (!notes) throw new Error('Tablatura sin notas');
  return { bars: staff.bars.length, notes, warnings };
}

function* images(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* images(path);
    else if (item.isFile() && /\.png$/i.test(item.name)) yield path;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? 'lab/assets/rock-attitude');
  let total = 0, valid = 0, bars = 0, notes = 0, warnings = 0;
  for (const png of images(dir)) {
    total++;
    try {
      const result = checkTab(readFileSync(png.replace(/\.png$/i, '.alphatex'), 'utf8'));
      valid++;
      bars += result.bars;
      notes += result.notes;
      warnings += result.warnings.length;
      if (result.warnings.length) console.warn(relative(dir, png), result.warnings.join(', '));
    } catch (error) {
      console.error(relative(dir, png), error.code === 'ENOENT' ? 'Falta alphaTex' : error.message);
    }
  }
  console.log(`${valid}/${total} PNG con alphaTex · ${bars} compases · ${notes} notas · ${warnings} avisos de duración`);
  if (!total || valid !== total) process.exitCode = 1;
}
