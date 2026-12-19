/** Graba (interfaz, micrófono, Cubase o MIDI) lo que tocas sobre un patrón y enseña el grado de acierto. */

import { openBridgeInput, openDeviceInput } from '../audio/bassinput.js';
import { listenMidi } from '../audio/midiin.js';
import { assessBass, assessmentAdvice, expectedNotes, hearNotes } from '../core/bassassess.js';
import { noteName } from '../core/basspractice.js';
import { QUARTER_TICKS } from '../core/songmodel.js';
import { h, select } from './dom.js';

/**
 * @param {object} o { engine, storage, pattern, bpm: () => number, scoreKey, beforeStart, onResult(result) }
 * @returns {{el:HTMLElement, stop:() => void}}
 */
export function createEvaluator(o) {
  const { engine, storage, pattern } = o;
  const prefs = { source: 'mic', reps: 2, latency: 40, latencyCubase: 0, device: '', ...storage.get('bass-eval', {}) };
  const save = () => storage.set('bass-eval', prefs);
  const best = () => storage.get('bass-scores', {})[o.scoreKey];

  let run = null;
  let serial = 0;

  const button = h('button', { type: 'button', class: 'btn btn-accent' }, '🎙 Evaluarme');
  const status = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Toca el patrón con el bajo: mido la nota, el momento y la duración. Usa auriculares para que el micrófono no oiga el metrónomo.');
  const report = h('div', { class: 'bass-report', hidden: true });
  const record = h('span', { class: 'hint' });
  const showBest = () => { record.textContent = best() == null ? '' : `Mejor marca: ${best()} %`; };
  showBest();

  const latency = h('input', { type: 'number', min: -100, max: 400, step: 5, value: prefs.latency, class: 'bass-latency', 'aria-label': 'Latencia en milisegundos' });
  // Cada entrada tiene su propio retraso.
  const latencyKey = () => (prefs.source === 'cubase' ? 'latencyCubase' : 'latency');
  latency.addEventListener('change', () => { prefs[latencyKey()] = Number(latency.value) || 0; save(); });

  const openInput = () => (prefs.source === 'cubase' ? openBridgeInput(engine) : openDeviceInput(engine, prefs.device));
  const inputError = (error) => (prefs.source === 'cubase'
    ? `No llega el puente de Cubase (${error.message}). Arranca audiolab_wasapi_bridge.py y vuelve a probar.`
    : 'No puedo usar esa entrada. Permítela en el navegador y comprueba que está conectada.');

  const devices = h('select', { 'aria-label': 'Dispositivo de entrada' });
  devices.addEventListener('change', () => { prefs.device = devices.value; save(); });
  async function listDevices() {
    const found = (await navigator.mediaDevices?.enumerateDevices?.() ?? [])
      .filter((d) => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId));
    devices.replaceChildren(h('option', { value: '' }, 'Entrada predeterminada'),
      // Sin permiso todavía el navegador no da los nombres.
      ...found.filter((d) => d.label).map((d) => h('option', { value: d.deviceId }, d.label)));
    devices.value = found.some((d) => d.deviceId === prefs.device) ? prefs.device : '';
  }

  const meter = h('meter', { min: 0, max: 0.25, value: 0, class: 'bass-meter', hidden: true });
  const test = h('button', { type: 'button', class: 'btn btn-outline' }, 'Probar señal');
  let testing = null;
  function endTest() {
    if (!testing) return;
    clearInterval(testing.timer);
    testing.input?.close();
    testing = null;
    meter.hidden = true;
    test.textContent = 'Probar señal';
  }
  test.addEventListener('click', async () => {
    if (testing) { endTest(); return; }
    if (run) return;
    o.beforeStart?.();
    const mine = {};
    testing = mine;
    test.textContent = 'Terminar prueba';
    try {
      const input = await openInput();
      if (testing !== mine) { input.close(); return; }
      mine.input = input;
      await listDevices();
      meter.hidden = false;
      let peak = 0;
      mine.timer = setInterval(() => {
        const value = input.level();
        peak = Math.max(peak, value);
        meter.value = value;
        status.textContent = `${input.name || 'Entrada'}: ${peak > 0.008 ? 'llega señal' : 'sin señal todavía, toca una cuerda'}.`;
      }, 80);
    } catch (error) {
      console.warn(error);
      if (testing === mine) { endTest(); status.textContent = inputError(error); }
    }
  });

  const hint = h('p', { class: 'hint' });
  const applySource = () => {
    devices.hidden = prefs.source !== 'mic';
    test.hidden = prefs.source === 'midi';
    latency.value = prefs[latencyKey()];
    hint.hidden = prefs.source !== 'cubase';
    hint.textContent = 'Con Cubase: arranca antes «python audiolab_wasapi_bridge.py» y activa la monitorización de tu pista de bajo. El puente capta la salida de Windows, así que Cubase debe sonar por un dispositivo WASAPI (no en ASIO exclusivo); usa --device para elegirlo.';
  };

  function stop(message) {
    serial += 1;
    endTest();
    if (!run) return;
    const { timers, close } = run;
    run = null;
    timers.forEach(clearTimeout);
    close();
    engine.clearQueue();
    button.textContent = '🎙 Evaluarme';
    button.setAttribute('aria-pressed', 'false');
    if (message) status.textContent = message;
  }

  function show(result) {
    const bar = (label, value) => h('div', { class: 'bass-stat' }, h('strong', {}, value == null ? '—' : `${value} %`), h('span', {}, label));
    const advice = assessmentAdvice(result, noteName);
    const offset = Math.round(result.offset * 1000);
    const adjust = h('button', { type: 'button', class: 'btn btn-outline btn-sm' }, 'Tomarlo como latencia de mi equipo');
    adjust.addEventListener('click', () => {
      prefs[latencyKey()] += offset;
      latency.value = prefs[latencyKey()];
      save();
      adjust.remove();
      status.textContent = `Latencia ajustada a ${prefs[latencyKey()]} ms. Vuelve a evaluarte.`;
    });
    report.replaceChildren(...[
      h('div', { class: 'bass-stats' }, bar('Total', result.total), bar('Notas', result.pitch), bar('Ritmo', result.timing), bar('Duración', result.length)),
      Math.abs(offset) >= 30
        ? h('p', { class: 'hint' }, `De media entras ${Math.abs(offset)} ms ${offset > 0 ? 'tarde' : 'pronto'}. Si crees que vas a tiempo, es retraso del equipo. `, adjust)
        : null,
      advice.length
        ? h('ul', {}, ...advice.slice(0, 12).map((t) => h('li', {}, t)), advice.length > 12 ? h('li', {}, `…y ${advice.length - 12} más.`) : null)
        : h('p', {}, '¡Limpio! Sube un poco la velocidad.'),
    ].filter(Boolean));
    report.hidden = false;
  }

  async function start() {
    endTest();
    const me = ++serial;
    o.beforeStart?.();
    button.textContent = '■ Cancelar';
    button.setAttribute('aria-pressed', 'true');
    report.hidden = true;
    const bpm = o.bpm();
    const beat = 60 / bpm;
    let release = () => {};
    let recorder = null;
    const midiEvents = [];
    try {
      await engine.ensure();
      if (prefs.source === 'midi') {
        release = await listenMidi({ onNote: (midi, on) => midiEvents.push({ midi, on, time: engine.time }) });
      } else {
        recorder = await openInput();
        release = () => recorder.close();
      }
    } catch (error) {
      console.warn(error);
      release();
      if (me === serial) {
        button.textContent = '🎙 Evaluarme';
        button.setAttribute('aria-pressed', 'false');
        status.textContent = prefs.source === 'midi' ? `No hay entrada MIDI: ${error.message}` : inputError(error);
      }
      return;
    }
    if (me !== serial) { release(); return; }

    const expected = expectedNotes(pattern, { bpm, reps: prefs.reps });
    const patternSeconds = (pattern.length / QUARTER_TICKS) * beat;
    const length = patternSeconds * prefs.reps;
    const countIn = 4 * beat;
    recorder?.start();
    const t0 = engine.time + 0.25 + countIn;
    for (let i = 0; i < 4; i += 1) engine.click(t0 - countIn + i * beat, { accent: i === 0, sound: 'wood' });
    for (let rep = 0; rep < prefs.reps; rep += 1) {
      for (const bar of pattern.barStarts) {
        for (let i = 0; i < bar.num; i += 1) {
          const at = t0 + rep * patternSeconds + (bar.at / QUARTER_TICKS + i * (4 / bar.den)) * beat;
          engine.click(at, { accent: i === 0, sound: 'hat', vol: 0.5 });
        }
      }
    }
    const after = (seconds, fn) => setTimeout(fn, Math.max(0, (seconds - engine.time) * 1000));
    const timers = [
      after(t0 - countIn, () => { status.textContent = 'Cuenta de cuatro…'; }),
      after(t0 - 0.1, () => { status.textContent = `Toca ahora: ${prefs.reps} ${prefs.reps === 1 ? 'vez' : 'veces'}.`; }),
      after(t0 + length + 0.5, () => finish()),
    ];
    run = { timers, close: release };

    function finish() {
      let heard;
      if (recorder) {
        const take = recorder.stop();
        heard = hearNotes(take.samples, take.sampleRate).map((n) => ({ ...n, t: take.toContextTime(n.t) - t0 }));
      } else {
        heard = midiEvents.filter((e) => e.on).map((e) => {
          const off = midiEvents.find((x) => !x.on && x.midi === e.midi && x.time >= e.time);
          return { t: e.time - t0, dur: (off?.time ?? engine.time) - e.time, midi: e.midi };
        });
      }
      stop();
      // Lo tocado durante la cuenta no cuenta.
      heard = heard.filter((n) => n.t > -0.2 && n.t < length + 0.2);
      if (!heard.length) {
        status.textContent = 'No he oído ninguna nota. Sube el volumen de entrada o acerca el micrófono.';
        return;
      }
      const result = assessBass(expected, heard, { latency: prefs.source === 'midi' ? 0 : prefs[latencyKey()] / 1000 });
      const all = storage.get('bass-scores', {});
      storage.set('bass-scores', { ...all, [o.scoreKey]: Math.max(all[o.scoreKey] ?? 0, result.total) });
      showBest();
      show(result);
      status.textContent = `Resultado a ${Math.round(bpm)} ppm.`;
      o.onResult?.(result);
    }
  }

  button.addEventListener('click', () => (button.getAttribute('aria-pressed') === 'true' ? stop('Cancelado.') : start()));

  const el = h('div', { class: 'bass-eval stack' },
    h('h3', {}, 'Comprueba cómo lo tocas'),
    h('div', { class: 'row' },
      button,
      select([{ value: 'mic', label: 'Interfaz o micrófono' }, { value: 'cubase', label: 'Cubase (puente)' }, { value: 'midi', label: 'MIDI' }], prefs.source, (v) => { stop(); prefs.source = v; save(); applySource(); }, { 'aria-label': 'Entrada' }),
      devices,
      test,
      meter,
      select([1, 2, 4].map((n) => ({ value: n, label: `${n} ${n === 1 ? 'vuelta' : 'vueltas'}` })), prefs.reps, (v) => { prefs.reps = Number(v); save(); }, { 'aria-label': 'Vueltas' }),
      h('label', { class: 'hint' }, 'Latencia (ms) ', latency),
      record),
    hint,
    status,
    report,
  );

  applySource();
  listDevices().catch(() => {});

  return { el, stop: () => stop() };
}
