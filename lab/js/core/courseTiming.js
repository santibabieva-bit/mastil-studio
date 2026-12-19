import { buildTimeline, extractSong, playbackBars } from './songmodel.js';

/** Pickup guarda las notas en TAB y a veces añade un pentagrama vacío. */
export function preparePickupScore(score, at) {
  const staves = score.tracks[0]?.staves;
  const tab = staves?.[0];
  if (!tab?.showTablature || tab.showStandardNotation) return;
  const extra = staves[1];
  if (extra) {
    if (staves.length !== 2 || extra.showTablature ||
        extra.bars.some(b => b.voices.some(v => v.beats.some(beat => beat.notes.length)))) return;
    staves.pop();
  }
  tab.showStandardNotation = true;
  tab.displayTranspositionPitch = -12;
  for (const bar of tab.bars) bar.clef = at.model.Clef.G2;
}

/** Mapa de la toma. El índice de compás es el escrito, incluso al volver atrás. */
export function recordingEvents(timeline, anchors) {
  const bars = new Map();
  for (const bar of timeline.bars) if (!bars.has(bar.bar)) bars.set(bar.bar, bar);
  // El curso también marca la frontera posterior al último compás.
  bars.set(timeline.bars.length, {t:timeline.duration,end:timeline.duration});
  const points = anchors.filter(a => bars.has(a[2])).sort((a,b) => a[1]-b[1]);
  const events = [];
  for (let i=0; i<points.length; i++) {
    const [,time,index] = points[i];
    const next = points[i+1];
    const start = bars.get(index).t;
    const end = next && next[2]>index ? bars.get(next[2]).t : bars.get(index).end;
    const span = (end-start)/1000;
    if (span<=0) continue;
    const gap = next ? next[1]-time : span;
    // Un salto atrás empieza otra vuelta. No alargar un compás durante una explicación.
    const duration = gap > span*2 ? span : gap;
    if (duration<=0) continue;
    for (const e of timeline.events) {
      if (e.t<start || e.t>=end || e.pass!==1) continue;
      const at = ms => time + duration*(ms-start)/(end-start);
      events.push({beat:e.beat, t:at(e.t), end:at(Math.min(e.end,end))});
    }
  }
  return events;
}

export function courseTiming({at,score,track}) {
  const song = extractSong(score,track);
  const playback = playbackBars(at,score);
  const played = buildTimeline(song,playback);
  // Para las marcas originales necesitamos una sola pasada en orden de escritura.
  const written = score.masterBars.map((bar,i) => ({
    bar:i, start:bar.start, end:bar.start+bar.calculateDuration(),
    tempos:[{tick:bar.start,tempo:song.bars[i].tempo}],
  }));
  return {
    written:buildTimeline(song,written),
    manual:played.events.map(e=>({beat:e.beat,t:e.t/1000,end:e.end/1000})),
  };
}
