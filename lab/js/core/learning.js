import { dateKey, shiftKey } from './practice.js';

export const JOURNAL = 'academy-history';
const intervals = [0, 1, 3, 7, 14, 30, 60];

export function updateSkill(old, attempt, today = dateKey()) {
  const { score, aided, seconds, source, title, route } = attempt;
  const passed = !aided && score >= 85;
  let stage = old?.stage ?? 0;
  if (!passed) stage = Math.max(0, stage - 1);
  else if (!old || today >= old.due) stage = Math.min(intervals.length - 1, stage + 1);
  const due = !passed ? today : old?.due > today ? old.due : shiftKey(today, intervals[stage]);
  const count = (old?.count ?? 0) + 1;
  return { title, route, source, score, aided, seconds, date: today, due, stage, count,
    hits: (old?.hits ?? 0) + Number(passed), samples: [...(old?.samples ?? []), { score, aided, date: today, seconds }].slice(-10) };
}

export function recordAttempt(storage, attempt) {
  const history = storage.get(JOURNAL, {});
  // El mismo ejercicio conserva su historial al volver desde una URL o una sesión.
  const [tool, params]=attempt.route;
  const key = JSON.stringify([attempt.source,tool,Object.keys(params).sort().map(k=>[k,String(params[k])])]);
  const row = updateSkill(history[key], attempt);
  storage.set(JOURNAL, { ...history, [key]: row });
  return row;
}
export function reviewQueue(history, today = dateKey()) {
  return Object.values(history).filter(r => r.due <= today)
    .sort((a,b) => a.due.localeCompare(b.due) || a.score - b.score || a.count - b.count);
}

export function dailyPlan(history, minutes, today = dateKey()) {
  const pending = reviewQueue(history, today);
  const day = Math.floor(Date.parse(today) / 86400000);
  const defaults = [
    ['Orientación', 'academy', { area:'neck', topic:'intervals', degree:1+day%11 }],
    ['Tríadas', 'academy', { area:'harmony', topic:'inversion', set:day%4, inv:day%3 }],
    ['Escalas', 'academy', { area:'scales', topic:['box','bridge','horizontal','zone'][day%4] }],
    ['Técnica', 'drills', { drill:['escape','sweep-steps','eco-steps','legato'][day%4] }],
    ['Expresión', 'bendlab', { kind:['bend','vibrato','combined','hammer','pull'][day%5] }],
    ['Aplicación', 'academy', { area:'play', topic:['echo','landing','arpeggio'][day%3] }],
  ];
  const used = new Set();
  return defaults.map(([label, tool, params], i) => {
    const row = pending.find(r => !used.has(r) && ((r.route[0] === tool && r.route[1].area === params.area)
      || (params.area==='scales' && r.route[0]==='connections')
      || (tool==='bendlab' && r.route[1].area==='expression')));
    if (row) used.add(row);
    return { id:'academy-'+i, title:row?.title ?? label, tool:row?.route[0] ?? tool, params:row?.route[1] ?? params,
      minutes:Math.floor(minutes/6)+Number(i<minutes%6), why:row?'Repaso pendiente · '+row.source:'Práctica del día' };
  });
}
