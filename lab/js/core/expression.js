import { centsBetween } from './bend.js';

export const gestures = {
  bend: 'Bend sostenido', release: 'Bend y vuelta', prebend: 'Pre-bend y vuelta',
  stair: 'Bend escalonado', vibrato: 'Vibrato', delayed: 'Vibrato retardado',
  grow: 'Vibrato creciente', combined: 'Bend con vibrato', resolve: 'Bend, vibrato y vuelta',
  preVib: 'Pre-bend con vibrato y vuelta', hammer: 'Hammer-on', pull: 'Pull-off',
  legato: 'Legato ascendente y descendente', trill: 'Trino', slide: 'Slide',
  phrase: 'Bend, vibrato, vuelta y pull-off',
  slideDown: 'Slide descendente', slideVib: 'Slide con vibrato', slideBend: 'Slide y bend',
  hammerOpen: 'Ligado desde el aire', grace: 'Adorno breve', double: 'Dos hammer-ons',
  chain: 'Dos pull-offs', dynamics: 'Dinámica de cuatro ataques', accent: 'Acentos alternos',
  bendPull: 'Bend, vuelta y pull-off', swell: 'Vibrato acelerado',
};

// Un mismo reloj alimenta el audio, el mástil, la guía y los criterios de evaluación.
export function gesturePlan({ kind, amount, bpm, cycles, width, profile, beats = 1 }) {
  const pulse = 60 / bpm;
  const hz = cycles / pulse;
  const top = amount * 100;
  const phases = [];
  let duration = 0;
  function add(name, length, from, to = from, wave = false) {
    const start = duration;
    duration += length * pulse;
    phases.push({ name, start, end: duration, from, to, wave });
  }
  function shake(base) {
    add('Vibrato', Math.max(3, Math.ceil(5 / cycles)), base, base, true);
  }
  const note = (i, c) => add('Nota ' + (i + 1), beats, c);
  if (['dynamics','accent'].includes(kind)) {
    const weights = kind === 'dynamics' ? [.25,.4,.65,1] : [1,.4,1,.4];
    weights.forEach((value,i)=>{note(i,0);phases.at(-1).weight=value;});
  } else if (['hammer','hammerOpen','pull','legato','trill','chain','double'].includes(kind)) {
    const notes = { hammer: [0, top], hammerOpen:[0,top], pull: [top, 0], double:[0,top,top+100], chain:[top+100,top,0], legato: [0, top, top + 100, top, 0], trill: [0, top, 0, top, 0, top, 0, top] };
    notes[kind].forEach((c, i) => note(i, c));
  } else if (kind==='grace') {
    add('Adorno',.25,0);
    add('Destino',beats,top);
  } else if (kind==='slideDown') {
    add('Salida',.5,top);
    add('Desliza',beats,top,0);
    add('Destino',1,0);
  } else if (['vibrato', 'delayed', 'grow','swell'].includes(kind)) {
    if (kind === 'delayed') add('Nota limpia', beats, 0);
    shake(0);
  } else {
    if (!['prebend', 'preVib'].includes(kind)) {
      add('Salida', 0.5, 0);
      if (kind === 'stair') {
        add('Primer paso', beats, 0, top / 2);
        add('Sostén', 1, top / 2);
        add('Segundo paso', beats, top / 2, top);
      } else add(kind.startsWith('slide') ? 'Desliza' : 'Subida', beats, 0, top);
    }
    add('Destino', kind === 'bend' ? 2 : 1, top);
    if (kind==='slideBend') {
      add('Subida',beats,top,top+100);
      add('Sostén',1,top+100);
    }
    if (['combined', 'resolve', 'preVib', 'phrase','slideVib'].includes(kind)) shake(top);
    if (['release', 'prebend', 'resolve', 'preVib', 'phrase','bendPull'].includes(kind)) {
      add('Vuelta', beats, top, 0);
      add('Origen', 1, 0);
    }
    if (kind === 'phrase'||kind==='bendPull') add('Pull-off', 1, -300);
  }
  function at(t) {
    const p = phases.find(x => x.end > t) ?? phases.at(-1);
    const u = Math.max(0, Math.min(1, (t - p.start) / (p.end - p.start)));
    if (!p.wave) return p.from + (p.to - p.from) * u;
    const k = (t - p.start) * hz * (kind==='swell' ? .5+.5*u : 1);
    const shape = profile === 'center' ? Math.sin(2 * Math.PI * k) / 2
      : (profile === 'below' ? -1 : 1) * (1 - Math.cos(2 * Math.PI * k)) / 2;
    return p.from + shape * width * (kind === 'grow' ? u : 1);
  }
  return { phases, at, duration, width, hz, kind, profile };
}

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const pct = (a, q) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
const score = loss => Math.max(0, Math.round(100 - loss));
function waveStats(points, p, plan) {
  const values = points.map(x => x.c);
  const mid = (pct(values, .95) + pct(values, .05)) / 2;
  const crossings = [];
  let ready = false;
  for (const { t, c } of points) {
    if (c < mid - 2) ready = true;
    if (ready && c > mid + 2) { crossings.push(t); ready = false; }
  }
  if (crossings.length < 3) return { score: 0, detail: 'Faltan ciclos completos. Sostén la oscilación.' };
  const periods = crossings.slice(1).map((t, i) => t - crossings[i]);
  const rate = 1 / avg(periods);
  const regular = score(100 * avg(periods.map(n => Math.abs(n * rate - 1))));
  const width = pct(values, .97) - pct(values, .03);
  const shift = plan.profile === 'center' ? 0 : plan.profile === 'above' ? .5 : -.5;
  const offset = mid - p.from - shift * plan.width;
  const loss = Math.abs(rate - plan.hz) * 28 + Math.abs(offset) + Math.abs(width - plan.width) * .65 + (100 - regular) * .5;
  return { score: score(loss), rate, width, regular, detail: rate.toFixed(1) + ' Hz · ' + Math.round(width) + ' ¢ de recorrido · regularidad ' + regular + '% · centro ' + Math.round(offset) + ' ¢ respecto al modelo' };
}

export function evaluateGesture(plan, track, base) {
  const voiced = track.filter(x => Number.isFinite(x.freq) && x.freq > 0);
  const origin = voiced[0]?.t ?? 0;
  const points = voiced.map(x => ({ ...x, t: x.t - origin, c: centsBetween(x.freq, base) }));
  const rows = plan.phases.map((p,index) => {
    const d = p.end - p.start;
    const slice = points.filter(x => x.t >= p.start && x.t < p.end);
    if (slice.length < 3 || slice.at(-1).t - slice[0].t < d * .55 || slice.length < d * 17) {
      return { name: p.name, score: 0, missing: true, detail: 'Señal insuficiente' };
    }
    if (p.wave && !['grow','swell'].includes(plan.kind)) return { name: p.name, ...waveStats(slice, p, plan) };
    const central = slice.filter(x => x.t >= p.start + d * .12 && x.t <= p.end - d * .1);
    const errors = (central.length ? central : slice).map(x => x.c - plan.at(x.t));
    const err = avg(errors.map(Math.abs));
    const bias = Math.round(avg(errors));
    const level = pct(slice.map(x => x.level ?? 0), .5);
    const row = { name: p.name, level, weight:p.weight, score: score(err * 1.8), detail: 'Desvío medio absoluto ' + Math.round(err) + ' ¢ · ' + (bias > 0 ? '+' : '') + bias + ' ¢ de sesgo' };
    if (p.from !== p.to) {
      const direction=Math.sign(p.to-p.from);
      const peak=Math.max(0,...slice.map(x=>direction*(x.c-p.to)));
      const hit=slice.find(x=>Math.abs(x.c-p.to)<=Math.min(20,Math.abs(p.to-p.from)*.25));
      row.detail+=' · exceso '+Math.round(peak)+' ¢';
      if(hit) row.detail+=' · llegada en '+Math.round(1000*(hit.t-p.start))+' ms';
    } else if (index && plan.phases[index-1].to!==p.from) {
      const hit=points.find(x=>x.t>=p.start-d*.35 && x.t<p.end && Math.abs(x.c-p.from)<35);
      if(hit) {
        row.lag=Math.round(1000*(hit.t-p.start));
        row.detail+=' · entrada '+(row.lag>0?'+':'')+row.lag+' ms';
        row.score=Math.min(row.score,score(Math.max(0,Math.abs(row.lag)-35)*.3));
      }
    }
    return row;
  });
  const levels = rows.filter(r => r.level > 0);
  if (levels.length && ['hammer','hammerOpen','pull','legato','trill','double','chain','dynamics','accent'].includes(plan.kind)) {
    for (const r of levels) {
      const db = 20 * Math.log10(r.level / levels[0].level);
      r.detail += ' · ' + db.toFixed(1) + ' dB frente al ataque';
      const desired = r.weight ? 20 * Math.log10(r.weight/levels[0].weight) : 0;
      r.score = Math.min(r.score, score(Math.max(0, Math.abs(db-desired) - 3) * 6));
    }
  }
  const worst = rows.reduce((a,b) => a.score <= b.score ? a : b);
  return { rows, points, valid: !rows.some(r => r.missing), worst,
    score: Math.round(.55 * avg(rows.map(r => r.score)) + .45 * worst.score) };
}
