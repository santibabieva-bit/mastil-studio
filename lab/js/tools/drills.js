/**
 * Drills técnicos: biblioteca de ejercicios (púa, legato, manos, tapping…)
 * con escalera de velocidad (sube el tempo sólo con repeticiones limpias),
 * práctica en ráfagas y récords por ejercicio.
 */

import { ROOT_CHOICES, TUNINGS, parseRoot, prettyNote } from '../core/music.js';
import {
  DRILL_GROUPS, DRILL_LIST, buildDrill, drillById, drillVariants, drillTimeline, eventMidi, eventNotes,
} from '../core/drills.js';
import { dateKey } from '../core/practice.js';
import { recordAttempt } from '../core/learning.js';
import { practiceMic } from '../audio/academyMic.js';
import { assessRun } from '../core/runAssessment.js';
import {
  FAIL_REASONS, barCount, bestSeries, burstPlan, diagnoseFailures, fragmentPlan, isPlateau, newLadder, recordClean, submitRep, topRecords,
} from '../core/speed.js';
import { Transport } from '../audio/transport.js';
import { beatsToAlphaTex, eventsToBeats, durationForSub } from '../core/alphatex.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import {
  button, clear, h, segmented, select, slider,
} from '../ui/dom.js';
import { header, playToggle } from './common.js';


function mount(root, ctx) {
  const { engine } = ctx;
  const tuning = TUNINGS.standard.midi;
  const cfg = {
    drill: ctx.params.drill ?? ctx.storage.get('drill-id', 'alt-chromatic'),
    root: ctx.storage.get('drill-root', 'A'),
    startFret: ctx.storage.get('drill-fret', 5),
    variant: 0,
    sub: ctx.storage.get('drill-sub', 2),
    mode: 'ladder',
    cycle: 'burst',
    endurance: 30,
    ladder: null,
    plan: null,
    fragment: null,
    held: null,
    lastFail: false,
    planIdx: 0,
    planLoops: 0,
    bpm: 80,
  };
  cfg.variant = ctx.storage.get(`drill-variant-${cfg.drill}`, 0);
  if (ROOT_CHOICES.includes(ctx.params.root)) cfg.root = ctx.params.root;
  if (Number.isInteger(+ctx.params.startFret) && +ctx.params.startFret >= 1 && +ctx.params.startFret <= 12) cfg.startFret = +ctx.params.startFret;
  if (Number(ctx.params.variant) >= 0 && Number(ctx.params.variant) < drillVariants(drillById(cfg.drill)).length) cfg.variant = Number(ctx.params.variant);
  if ([1,2,3,4].includes(+ctx.params.sub)) cfg.sub = +ctx.params.sub;

  let history = ctx.storage.get('speed-history', {});
  const transport = new Transport(engine, 'drills');
  const mic = practiceMic(ctx);
  const recording = h('div', { class:'stack', 'aria-live':'polite' });
  let measuring = false;
  let built = null;
  let loops = 0;
  ctx.onCleanup(() => transport.stop());

  const tabBox = h('div', { class: 'drill-score' });
  const score = createScore(tabBox, { stave: 'tab', fingers: true, cursor: false, backdrop: () => built?.backdrop });
  ctx.onCleanup(() => score.destroy());
  const info = h('div', { class: 'stack' });
  const ladderBox = h('div', { class: 'stack' });
  const historyBox = h('div', { class: 'stack' });
  const msg = h('div', { class: 'feedback', hidden: true });
  const bpmOut = h('div', { class: 'big-number', style: 'text-align:center' }, '');
  const loopOut = h('div', { class: 'hint', style: 'text-align:center;min-height:1.2em' }, '');
  const play = playToggle({ startLabel: '▶ Empezar', stopLabel: '■ Parar', onStart: () => start(), onStop: () => transport.stop(), size: 'btn-lg' });
  transport.onStop = () => {
    if (cfg.mode === 'burst' && cfg.baseBpm) {
      cfg.bpm = cfg.baseBpm;
      cfg.baseBpm = null;
      bpmOut.textContent = cfg.bpm + ' bpm';
    }
    play.set(false);
    score.seekBeat(0);
    score.clearNeck();
  };

  function rebuild() {
    transport.stop();
    mic.stop();
    clear(recording);
    const rootPc = parseRoot(cfg.root)?.pc ?? 9;
    built = buildDrill(cfg.drill, { tuning, root: rootPc, startFret: cfg.startFret, variant: cfg.variant, quality: 'm' });
    const [lo, hi] = built.drill.tempo;
    if (!cfg.ladder || cfg.ladder.drillId !== cfg.drill) {
      cfg.ladder = { ...newLadder({ start: lo, target: hi, step: 4, reps: 3 }), drillId: cfg.drill };
      cfg.bpm = cfg.ladder.bpm;
    }
    cfg.fragment = null;
    drawTab();
    drawInfo();
    drawLadder();
    drawHistory();
  }

  // Los drills con ritmo escrito (acordes, galopes…) traen su propia rejilla.
  const subNow = () => built?.drill.grid ?? cfg.sub;

  const recordId = () => [cfg.drill, cfg.variant, subNow()].join(':');
  function drawTab() {
    const { duration, tuplet } = durationForSub(subNow());
    score.load(beatsToAlphaTex(eventsToBeats(built.events, { grid: built.drill.grid ?? null }), {
      title: built.drill.title,
      subtitle: 'Drill técnico',
      tempo: cfg.bpm,
      tuning,
      duration,
      tuplet,
      showFingers: true,
    }));
  }

  function drawInfo() {
    clear(info);
    const d = built.drill;
    const controls = [
      h('div', { class: 'field' }, h('label', {}, 'Tonalidad'), select(ROOT_CHOICES.map((r) => ({ value: r, label: prettyNote(r) })), cfg.root, (v) => { cfg.root = v; ctx.storage.set('drill-root', v); rebuild(); })),
      slider({ min: 1, max: 12, value: cfg.startFret, label: 'Traste inicial', format: (v) => `${v}`, onInput: (v) => { cfg.startFret = v; ctx.storage.set('drill-fret', v); rebuild(); } }),
    ];
    const names = drillVariants(d);
    if (names.length) {
      // Cada drill recuerda su variante.
      controls.push(h('div', { class: 'field' }, h('label', {}, d.variants === 24 ? 'Permutación de dedos' : `Variante (${names.length})`), select(names.map((label, i) => ({ value: i, label })), cfg.variant, (v) => { cfg.variant = Number(v); ctx.storage.set(`drill-variant-${d.id}`, cfg.variant); cfg.ladder = null; rebuild(); })));
    }
    if (!d.grid) controls.push(h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Notas por pulso'), segmented([{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4' }], cfg.sub, (v) => { cfg.sub = Number(v); ctx.storage.set('drill-sub', cfg.sub); transport.stop(); cfg.ladder = null; rebuild(); })));
    info.append(
      h('h2', { style: 'margin:0' }, d.title),
      h('p', {}, d.desc),
      h('p', { class: 'hint' }, `💡 ${d.tip}`),
      h('div', { class: 'row' },
        button('Ver en mástil animado', { onClick: () => ctx.go('animneck', { source: 'drill', drill: d.id, variant: cfg.variant, root: cfg.root, fret: cfg.startFret, sub: subNow() }) }),
        button('Grabar con guía', { onClick: () => ctx.go('recorder', { drill: d.id, variant: cfg.variant, root: cfg.root, fret: cfg.startFret, sub: subNow(), bpm: cfg.bpm }) }),
        button('Academia', { onClick: () => ctx.go('academy', { area: 'technique' }) })),
      h('div', { class: 'grid-2' }, ...controls),
    );
  }

  /* ─── Escalera de velocidad ─── */
  function showMsg(text, kind = 'ok') {
    msg.hidden = !text;
    msg.className = `feedback ${kind}`;
    msg.textContent = text;
  }

  function rep(clean, reason = null) {
    if (cfg.fragment) {
      showMsg('Fragmento de práctica. Vuelve al ejercicio completo para registrar el tempo.');
      cfg.askReason = false;
      drawLadder();
      return;
    }
    const l = cfg.ladder;
    const bpmDone = l.bpm;
    cfg.askReason = false;
    cfg.held = null;
    cfg.lastFail = !clean;
    const { ladder, event } = submitRep(l, clean, reason);
    cfg.ladder = { ...ladder, drillId: l.drillId };
    // Con un patrón de fallos repetidos, propone una acción concreta en lugar de seguir a ciegas.
    cfg.diag = clean ? null : diagnoseFailures(cfg.ladder);
    if (!clean || ['up','done'].includes(event)) {
      const variant = drillVariants(built.drill)[cfg.variant] ?? '';
      recordAttempt(ctx.storage, { source: 'Autoevaluación', title: `${built.drill.title} · ${variant} · ${bpmDone} bpm ×${subNow()}`,
        route: ['drills', { drill: cfg.drill, variant: cfg.variant, sub: subNow(), bpm: bpmDone, root: cfg.root, startFret: cfg.startFret }], score: clean ? 100 : 0 });
    }
    let recordMsg = null;
    if (clean) {
      const { history: next, isRecord } = recordClean(history, recordId(), bpmDone, dateKey());
      history = next;
      ctx.storage.set('speed-history', history);
      if (isRecord) recordMsg = `🏆 ¡Récord personal! ${bpmDone} bpm limpios.`;
    }
    const texts = {
      up: `Subes a ${ladder.bpm} bpm.`,
      hold: `Limpia ${ladder.streak}/${ladder.reps}. Una más del mismo tempo.`,
      retry: 'Sin prisa: otra vez al mismo tempo.',
      drop: `Estancado: bajas a ${ladder.bpm} bpm para reconstruir con limpieza.`,
      done: '🎯 ¡Objetivo alcanzado! Sube el objetivo o cambia de ejercicio.',
    };
    if (recordMsg) showMsg(`${recordMsg} ${event === 'up' ? texts.up : ''}`.trim(), 'ok');
    else showMsg(texts[event], event === 'drop' || event === 'retry' ? 'bad' : 'ok');
    // Guardián de calidad: si el Timing Lab mostró que el pulso se degrada a este tempo, no subas.
    const hold = ctx.storage.get('quality-hold', null);
    if (clean && event === 'up' && hold && hold.date === dateKey() && ladder.bpm >= hold.bpm) {
      cfg.held = { text: hold.text, to: ladder.bpm };
      cfg.ladder = { ...cfg.ladder, bpm: bpmDone, streak: 0 };
      showMsg(`Te quedas en ${bpmDone} bpm.`, 'bad');
    }
    cfg.bpm = cfg.ladder.bpm;
    drawLadder();
    drawHistory();
  }

  /** Compases del ejercicio actual (4 pulsos cada uno). */
  const barsNow = () => barCount(drillTimeline(built.events).total, subNow());

  function isolate(failBar) {
    const plan = fragmentPlan({ bars: barsNow(), failBar });
    transport.stop();
    cfg.fragment = plan;
    cfg.bpm = Math.max(30, Math.round(cfg.ladder.bpm * 0.8));
    cfg.lastFail = false;
    drawLadder();
  }

  function leaveFragment() {
    transport.stop();
    cfg.fragment = null;
    cfg.bpm = cfg.ladder.bpm;
    drawLadder();
  }

  function drawLadder() {
    clear(ladderBox);
    const l = cfg.ladder;
    const dots = h('div', { class: 'ladder-dots', role: 'img', 'aria-label': `${l.streak} de ${l.reps} repeticiones limpias` },
      ...Array.from({ length: l.reps }, (_, i) => h('span', { class: `ladder-dot ${i < l.streak ? 'is-on' : ''}` })));
    bpmOut.textContent = `${cfg.bpm} bpm`;
    ladderBox.append(
      h('div', { class: 'segmented-wrap' }, segmented([{ value: 'ladder', label: 'Escalera' }, { value: 'burst', label: 'Series' }, { value: 'free', label: 'Libre' }], cfg.mode, (v) => { transport.stop(); cfg.mode = v; if (v === 'ladder') cfg.bpm = l.bpm; drawLadder(); })),
      bpmOut,
      loopOut,
    );
    if (!built.drill.grid) {
      const n = built.events.length;
      const start = h('input', { type: 'number', min: 1, max: n, value: cfg.fragment?.first ?? 1, style: 'width:5em' });
      const end = h('input', { type: 'number', min: 1, max: n, value: cfg.fragment?.last ?? Math.min(4, n), style: 'width:5em' });
      const attacks = built.events.filter(e=>!['H','P','T'].includes(e.art)).length;
      ladderBox.append(h('p', { class: 'hint' }, (cfg.bpm * subNow() / 60).toFixed(1) + ' notas/s · ' + subNow() + ' por pulso · ' + n + ' notas · ' + attacks + ' ataques sin ligados'),
        h('div', { class: 'row' }, h('label', {}, 'Desde ', start), h('label', {}, 'Hasta ', end),
          button('Aislar notas', { onClick: () => {
            if (!start.value || !end.value || !start.checkValidity() || !end.checkValidity() || +end.value < +start.value) return showMsg('Revisa el intervalo de notas.', 'bad');
            transport.stop();
            cfg.fragment = { first: +start.value, last: +end.value, steps: ['Ensaya el cruce y después amplía el intervalo.'] };
            drawLadder();
          } }), cfg.fragment ? button('Todo el ejercicio', { onClick: leaveFragment }) : null),
        !cfg.fragment ? button('Evaluar una vuelta con micrófono', {onClick:measure}) : null, recording);
    }
    if (cfg.mode === 'ladder') {
      ladderBox.append(
        dots,
        h('p', { class: 'hint', style: 'text-align:center' }, `Objetivo ${l.target} bpm · sube ${l.step} bpm tras ${l.reps} repeticiones limpias seguidas.`),
        h('div', { class: 'row', style: 'justify-content:center' },
          button('✓ Salió limpio', { variant: 'accent', onClick: () => rep(true) }),
          button('✗ Fallé', { variant: 'outline', onClick: () => { cfg.askReason = true; drawLadder(); } }),
        ),
        cfg.askReason ? h('div', { class: 'stack', style: 'align-items:center' },
          h('p', { class: 'hint', style: 'margin:0' }, '¿Qué falló? Así te digo qué hacer.'),
          h('div', { class: 'row', style: 'justify-content:center' },
            ...FAIL_REASONS.map((r) => button(r.label, { variant: 'outline', onClick: () => rep(false, r.id) })),
            button('No sé', { variant: 'ghost', onClick: () => rep(false) }),
          ),
        ) : null,
        msg,
        cfg.held ? h('div', { class: 'feedback bad stack' },
          h('span', {}, cfg.held.text),
          button(`Subir igualmente a ${cfg.held.to} bpm`, { variant: 'outline', onClick: () => { ctx.storage.set('quality-hold', null); cfg.ladder = { ...cfg.ladder, bpm: cfg.held.to }; cfg.bpm = cfg.held.to; cfg.held = null; showMsg(''); drawLadder(); } }),
        ) : null,
        cfg.lastFail && !cfg.fragment && barsNow() >= 2 && barsNow() <= 12 ? h('div', { class: 'stack' },
          h('p', { class: 'hint', style: 'margin:0' }, '¿En qué compás fallaste? Lo aíslo y lo repites en bucle.'),
          h('div', { class: 'row' }, ...Array.from({ length: barsNow() }, (_, i) => button(`Compás ${i + 1}`, { variant: 'ghost', onClick: () => isolate(i + 1) }))),
        ) : null,
        cfg.fragment ? h('div', { class: 'feedback ok stack' },
          h('strong', {}, cfg.fragment.first ? `Notas ${cfg.fragment.first}–${cfg.fragment.last} · sin récord` : `Pasaje aislado: compases ${cfg.fragment.from}–${cfg.fragment.to} (tempo ${cfg.bpm} bpm)`),
          h('ol', { style: 'margin:0;padding-left:20px' }, ...cfg.fragment.steps.map((t) => h('li', {}, t))),
          button('Volver al ejercicio completo', { variant: 'outline', onClick: leaveFragment }),
        ) : null,
        cfg.diag ? h('div', { class: 'feedback bad stack' },
          h('strong', {}, `Patrón: ${cfg.diag.label} (${cfg.diag.count} fallos)`),
          h('span', {}, cfg.diag.text),
          h('div', { class: 'row' },
            button(`Bajar a ${cfg.diag.bpm} bpm`, { variant: 'accent', onClick: () => { cfg.ladder = { ...cfg.ladder, bpm: cfg.diag.bpm, streak: 0, fails: 0, reasons: {} }; cfg.bpm = cfg.diag.bpm; cfg.diag = null; bpmOut.textContent = `${cfg.bpm} bpm`; drawLadder(); } }),
            cfg.diag.drill && cfg.diag.drill !== cfg.drill ? button('Trabajar el drill específico', { variant: 'outline', onClick: () => ctx.go('drills', { drill: cfg.diag.drill }) }) : null,
          ),
        ) : null,
        h('details', {}, h('summary', {}, 'Ajustar la escalera'),
          h('div', { class: 'stack' },
            slider({ min: 30, max: 240, value: l.start, label: 'Inicio', format: (v) => `${v}`, onInput: (v) => { cfg.ladder.start = v; if (cfg.ladder.bpm < v) { cfg.ladder.bpm = v; cfg.bpm = v; bpmOut.textContent = `${v} bpm`; } } }),
            slider({ min: 40, max: 300, value: l.target, label: 'Objetivo', format: (v) => `${v}`, onInput: (v) => { cfg.ladder.target = v; } }),
            slider({ min: 1, max: 12, value: l.step, label: 'Subida', format: (v) => `+${v}`, onInput: (v) => { cfg.ladder.step = v; } }),
            slider({ min: 1, max: 8, value: l.reps, label: 'Repeticiones limpias', format: (v) => `${v}`, onInput: (v) => { cfg.ladder.reps = v; } }),
            button('Reiniciar escalera', { variant: 'ghost', onClick: () => { cfg.ladder = { ...newLadder({ start: l.start, target: l.target, step: l.step, reps: l.reps }), drillId: l.drillId }; cfg.bpm = cfg.ladder.start; showMsg(''); drawLadder(); } }),
          ),
        ),
      );
    } else if (cfg.mode === 'burst') {
      ladderBox.append(
        select([{value:'burst',label:'Ráfagas'},{value:'pyramid',label:'Pirámide'},{value:'endurance',label:'Resistencia'}],cfg.cycle,v=>{
          transport.stop(); cfg.cycle=v; drawLadder();
        },{'aria-label':'Serie'}),
        cfg.cycle==='endurance'?select([10,30,60].map(value=>({value,label:value+' segundos'})),cfg.endurance,v=>{transport.stop();cfg.endurance=+v;},{'aria-label':'Duración'}):null,
        slider({ min: 30, max: 260, value: cfg.bpm, label: 'Tu tempo cómodo', format: (v) => `${v} bpm`, onInput: (v) => { cfg.bpm = v; bpmOut.textContent = `${v} bpm`; } }),
        h('p', { class: 'hint' }, cfg.cycle==='endurance'?'Mantén el pulso hasta el final de la serie.':cfg.cycle==='pyramid'?'Cuatro subidas de 5 bpm y vuelta al inicio.':'Dos pasadas lentas y una rápida. Aísla 4, 8 o 16 notas para practicar ráfagas cortas.'),
      );
    } else {
      ladderBox.append(slider({ min: 30, max: 300, value: cfg.bpm, label: 'Tempo', format: (v) => `${v} bpm`, onInput: (v) => { cfg.bpm = v; bpmOut.textContent = `${v} bpm`; } }));
    }
  }

  async function measure() {
    if(measuring) return;
    transport.stop();
    measuring=true;
    const {events, drill}=built;
    const {bpm, variant, root, startFret}=cfg;
    const sub=subNow();
    const step=60/bpm/sub;
    const time=events.length*step;
    const status=h('strong',{},'Preparando el micrófono…');
    recording.replaceChildren(status,button('Cancelar toma',{onClick:()=>mic.stop()}));
    try {
      let prev=-1;
      const track=await mic.capture(time+.25,t=>{
        if(t<0) { status.textContent='Prepárate… '+Math.ceil(-t);return; }
        const i=Math.floor(t/step);
        if(i!==prev && i<events.length){
          score.seekBeat(i);
          status.textContent='Toca · '+(i+1)+' / '+events.length;
          prev=i;
        }
      },3);
      if(!track) {clear(recording);return;}
      const a=assessRun(mic.recording(),events,tuning,step);
      status.textContent=a.message;
      recording.replaceChildren(status,button('Oír mi toma',{onClick:mic.play}),
        h('p',{class:'hint'},'Estimación monofónica de altura y pulso. No identifica la dirección física de la púa ni el dedo. Usa sonido limpio.'));
      if(a.valid) recordAttempt(ctx.storage,{source:a.reliable?'Micrófono':'Solo altura',title:drill.title+' · '+bpm+' bpm ×'+sub,
        score:a.score,seconds:time,route:['drills',{drill:drill.id,variant,sub,bpm,root,startFret}]});
    } catch {recording.replaceChildren('No he podido medir la toma. Comprueba los permisos y la señal.');}
    finally {measuring=false;score.clearNeck();}
  }

  function drawHistory() {
    clear(historyBox);
    const series = bestSeries(history, recordId());
    const records = topRecords(history, 5);
    const blocks = [h('h2', {}, 'Tus récords')];
    if (series.length) {
      const w = 320;
      const ht = 90;
      const max = Math.max(...series.map((p) => p.bpm), 1);
      const min = Math.min(...series.map((p) => p.bpm));
      const pts = series.map((p, i) => {
        const x = series.length === 1 ? w / 2 : 10 + (i / (series.length - 1)) * (w - 20);
        const y = ht - 10 - ((p.bpm - min) / Math.max(1, max - min)) * (ht - 24);
        return [x, y, p];
      });
      const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      const svg = h('div', { class: 'timeline' });
      svg.innerHTML = `<svg viewBox="0 0 ${w} ${ht}" role="img" aria-label="BPM limpio por día"><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2"/>${pts.map(([x, y, p]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="currentColor"><title>${p.date}: ${p.bpm} bpm</title></circle>`).join('')}</svg>`;
      blocks.push(h('p', { class: 'hint' }, `${built.drill.title}: récord ${history[recordId()].best} bpm (${history[recordId()].bestDate}).`), svg);
      if (isPlateau(history, recordId(), dateKey())) blocks.push(h('p', { class: 'feedback bad' }, 'Llevas más de dos semanas sin batir tu récord. Prueba el modo «Ráfagas» o baja 10 bpm y reconstruye.'));
    } else {
      blocks.push(h('p', { class: 'hint' }, 'Aún no tienes tempos limpios en este ejercicio. Pulsa «Salió limpio» al terminar una repetición sin fallos.'));
    }
    if (records.length) {
      blocks.push(h('div', { class: 'pills' }, ...records.map((r) => h('span', { class: 'pill', title: r.date }, `${drillById(r.id.split(':')[0]).title.split(':')[0]} · ${r.id.includes(':') ? `v${+r.id.split(':')[1] + 1} ×${r.id.split(':')[2]}` : 'anterior'} · ${r.best}`))));
    }
    historyBox.append(...blocks);
  }

  /* ─── Reproducción ─── */
  async function start() {
    if (measuring) mic.stop();
    await engine.ensure();
    const perBeat = subNow();
    const barLen = perBeat * 4;
    // Línea de tiempo en pasos: un evento puede durar varios (acordes, galopes).
    // Se fija el ejercicio que suena: cambiar variante o tonalidad reconstruye
    // `built`, pero esta vuelta sigue con sus notas hasta que se pare.
    const events = built.events;
    const timeline = drillTimeline(events);
    const from = cfg.fragment?.first ? cfg.fragment.first - 1 : cfg.fragment ? (cfg.fragment.from - 1) * barLen : 0;
    const to = cfg.fragment?.last ?? (cfg.fragment ? cfg.fragment.to * barLen : timeline.total);
    const startAt = new Map();
    events.forEach((ev, i) => { const st = timeline.starts[i]; if (st >= from && st < to) startAt.set(st - from, i); });
    const totalSteps = Math.max(1, Math.min(to, timeline.total) - from);
    loops = 0;
    cfg.planIdx = 0;
    cfg.planLoops = 0;
    if (cfg.mode === 'burst') {
      cfg.baseBpm=cfg.bpm;
      cfg.plan = cfg.cycle==='pyramid' ? [0,5,10,15,20,15,10,5,0].map((delta,i)=>({label:'Pirámide '+(i+1)+'/9',bpm:cfg.bpm+delta,bars:1}))
        : cfg.cycle==='endurance' ? [{label:'Resistencia',bpm:cfg.bpm,bars:Infinity}] : burstPlan({ bpm: cfg.bpm, step: 8 });
      cfg.bpm = cfg.plan[0].bpm;
    }
    await transport.start({
      stepSeconds: () => 60 / cfg.bpm / perBeat,
      tick: (step, time) => {
        if (cfg.mode==='burst' && cfg.cycle==='endurance' && step*60/(cfg.bpm*perBeat)>=cfg.endurance) {
          engine.at(time,()=>{transport.stop();loopOut.textContent='Fin de la serie de '+cfg.endurance+' s';});
          return false;
        }
        const i = step % totalSteps;
        if (i === 0 && step > 0) {
          loops += 1;
          if (cfg.mode === 'burst') {
            cfg.planLoops += 1;
            if (cfg.planLoops >= cfg.plan[cfg.planIdx].bars) {
              cfg.planIdx += 1;
              cfg.planLoops = 0;
              if (cfg.planIdx >= cfg.plan.length) { engine.at(time, () => transport.stop()); return false; }
              cfg.bpm = cfg.plan[cfg.planIdx].bpm;
            }
          }
        }
        if (i === 0) {
          const label = cfg.mode === 'burst' ? `${cfg.plan[cfg.planIdx].label} · ${cfg.bpm} bpm` : `Repetición ${loops + 1}`;
          engine.at(time, () => { loopOut.textContent = label; bpmOut.textContent = `${cfg.bpm} bpm`; });
        }
        if (i % perBeat === 0) engine.click(time, { accent: (i / perBeat) % 4 === 0, sound: 'click', vol: 0.5 });
        const idx = startAt.get(i);
        if (idx === undefined) return true; // la nota anterior sigue sonando
        const ev = events[idx];
        const stepSec = 60 / cfg.bpm / perBeat;
        const notes = eventNotes(ev);
        const legato = ev.art === 'H' || ev.art === 'P' || ev.art === 'T';
        // Un acorde con púa se rasguea: de grave a aguda hacia abajo y al revés hacia arriba.
        const order = [...notes].sort((a, b) => (ev.pick === 'U' ? a.s - b.s : b.s - a.s));
        const spread = notes.length > 2 && (ev.pick === 'D' || ev.pick === 'U') ? 0.012 : 0;
        order.forEach((n, k) => {
          const mute = (n.art ?? ev.art) === 'M';
          engine.pluck(eventMidi(tuning, n), time + k * spread, {
            dur: stepSec * (ev.dur ? Math.max(1, ev.dur) * 0.95 : 1.6),
            vel: (legato ? 0.6 : ev.pick === 'D' || ev.pick == null ? 0.85 : 0.72) * (notes.length > 1 ? 0.8 : 1),
            legato,
            mute,
          });
        });
        engine.at(time, () => score.seekBeat(idx));
        return true;
      },
    });
  }

  /* ─── Selector de ejercicio ─── */
  const list = h('div', { class: 'stack' });
  function drawList() {
    clear(list);
    for (const g of DRILL_GROUPS) {
      const items = DRILL_LIST.filter((d) => d.group === g.id);
      list.append(h('div', { class: 'stack' }, h('span', { class: 'legend' }, g.label), ...items.map((d) => {
        const key = d.id === cfg.drill ? recordId() : [d.id,ctx.storage.get('drill-variant-'+d.id,0),d.grid ?? cfg.sub].join(':');
        const b = h('button', { type: 'button', class: `drill-item ${d.id === cfg.drill ? 'is-active' : ''}` }, d.title, history[key] ? h('span', { class: 'pill' }, String(history[key].best)) : null);
        b.addEventListener('click', () => {
          transport.stop();
          cfg.drill = d.id;
          cfg.variant = ctx.storage.get(`drill-variant-${d.id}`, 0);
          cfg.ladder = null;
          showMsg('');
          ctx.storage.set('drill-id', d.id);
          ctx.setParams({ drill: d.id });
          rebuild();
          drawList();
        });
        return b;
      })));
    }
  }

  root.append(
    header('Practicar', 'Drills técnicos', 'Ejercicios de púa, legato, independencia, hybrid, tapping y silenciado. Sube el tempo con la escalera de velocidad, entrena en ráfagas y guarda tus récords.'),
    h('div', { class: 'tool-grid' },
      h('section', { class: 'panel stack' }, h('h2', {}, 'Ejercicios'), list),
      h('div', { class: 'stack' },
        h('section', { class: 'panel stack' }, info, scoreToolbar(score, { playback: false, stave: true }), tabBox,
          h('p', { class: 'hint' }, 'Sobre cada nota: flecha de púa (abajo/arriba), dedo de la mano izquierda (1-4), ligado (arco), tap (T) y palm mute (P.M.). El cursor naranja sigue el ejercicio mientras suena.')),
        h('section', { class: 'panel stack' }, ladderBox, h('div', { class: 'row', style: 'justify-content:center' }, play.el)),
        h('section', { class: 'panel stack' }, historyBox),
      ),
    ),
  );
  rebuild();
  if (+ctx.params.bpm >= 30 && +ctx.params.bpm <= 260) {
    cfg.ladder.bpm = cfg.bpm = +ctx.params.bpm;
    drawLadder();
  }
  drawList();
}

export default {
  id: 'drills',
  title: 'Drills técnicos',
  group: 'practice',
  icon: '⚙',
  summary: 'Púa, legato, independencia, hybrid y tapping con escalera de velocidad y récords.',
  isNew: true,
  mount,
};
