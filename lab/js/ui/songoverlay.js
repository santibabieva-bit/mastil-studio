/**
 * Anotaciones sobre el vídeo, dibujadas en el mismo lienzo que el fotograma:
 * así lo que se ve es exactamente lo que se exporta.
 */

import { FINGERTIP } from './handtrack.js';

const INK = 'rgba(14, 14, 17, 0.72)';
const PAPER = '#fbf7ef';
const SOFT = 'rgba(251, 247, 239, 0.68)';
const GOLD = '#f5b23a';
const SANS = 'Inter, system-ui, sans-serif';
const MONO = '"JetBrains Mono", monospace';

function card(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = INK;
  g.fill();
  g.strokeStyle = 'rgba(251, 247, 239, 0.14)';
  g.lineWidth = 1;
  g.stroke();
}

function wrapLines(g, text, width, max = 2) {
  const words = String(text).split(/\s+/);
  const lines = [''];
  for (const word of words) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (g.measureText(next).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] = `${lines[max - 1]}…`;
  }
  return lines;
}

const write = (g, text, x, y, font, color = PAPER, align = 'left') => {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(text, x, y);
};

/** Sección y tonalidad, arriba a la izquierda. */
function drawHeading(g, u, f) {
  if (!f.section) return;
  const sub = [f.barLabel, f.keyName, f.position].filter(Boolean).join('  ·  ');
  g.font = `600 ${26 * u}px ${SANS}`;
  const a = g.measureText(f.section).width;
  g.font = `500 ${15 * u}px ${SANS}`;
  const w = Math.max(a, g.measureText(sub).width) + 40 * u;
  card(g, 24 * u, 24 * u, w, 70 * u, 12 * u);
  write(g, f.section, 44 * u, 55 * u, `600 ${26 * u}px ${SANS}`);
  write(g, sub, 44 * u, 80 * u, `500 ${15 * u}px ${SANS}`, SOFT);
  if (f.hard) {
    card(g, 24 * u, 102 * u, 170 * u, 30 * u, 15 * u);
    write(g, '◆ Pasaje difícil', 40 * u, 122 * u, `600 ${14 * u}px ${SANS}`, GOLD);
  }
}

/** Acorde y grado, arriba a la derecha. */
function drawChord(g, u, f, W) {
  if (!f.chord) return;
  g.font = `600 ${38 * u}px ${SANS}`;
  const w = Math.max(g.measureText(f.chord.symbol).width, 130 * u) + 44 * u;
  const x = W - 24 * u - w;
  card(g, x, 24 * u, w, 82 * u, 12 * u);
  write(g, f.chord.symbol, x + w / 2, 66 * u, `600 ${38 * u}px ${SANS}`, PAPER, 'center');
  const below = f.chord.source === 'implícito' ? [f.chord.roman, 'implícito'].filter(Boolean).join(' · ') : f.chord.roman || f.chord.source;
  write(g, below, x + w / 2, 92 * u, `500 ${15 * u}px ${SANS}`, GOLD, 'center');
}

/** Tablatura del compás en curso con la cabeza de lectura. */
function drawMiniTab(g, u, tab, x, y, w) {
  const gap = 15 * u;
  const h = gap * (tab.strings - 1);
  g.strokeStyle = 'rgba(251, 247, 239, 0.3)';
  g.lineWidth = Math.max(1, u);
  for (let s = 0; s < tab.strings; s += 1) {
    g.beginPath();
    g.moveTo(x, y + s * gap);
    g.lineTo(x + w, y + s * gap);
    g.stroke();
  }
  g.textBaseline = 'middle';
  for (const beat of tab.beats) {
    const bx = x + 14 * u + beat.at * (w - 28 * u);
    for (const n of beat.notes) {
      const text = n.dead ? '×' : String(n.f);
      g.font = `700 ${14 * u}px ${MONO}`;
      const tw = g.measureText(text).width + 6 * u;
      g.fillStyle = beat.now ? GOLD : '#232327';
      g.fillRect(bx - tw / 2, y + n.s * gap - 8 * u, tw, 16 * u);
      write(g, text, bx, y + n.s * gap, g.font, beat.now ? '#1a1204' : PAPER, 'center');
    }
  }
  g.textBaseline = 'alphabetic';
  g.fillStyle = GOLD;
  g.fillRect(x + 14 * u + tab.playhead * (w - 28 * u) - u, y - 8 * u, 2 * u, h + 16 * u);
}

/** Banda inferior: la nota que suena, cómo tocarla y la tablatura del compás. */
function drawLowerThird(g, u, f, W, H, showTab) {
  const c = f.current;
  if (!c) return;
  const tab = showTab ? f.miniTab : null;
  const w = W - 48 * u;
  const tabW = tab ? Math.min(w * 0.46, 620 * u) : 0;
  const textW = w - tabW - (tab ? 72 * u : 40 * u);
  g.font = `600 ${21 * u}px ${SANS}`;
  const main = wrapLines(g, c.text, textW);
  g.font = `400 ${15 * u}px ${SANS}`;
  const tip = f.tip ? wrapLines(g, f.tip, textW) : [];
  const textH = main.length * 27 * u + tip.length * 20 * u + 28 * u;
  const h = Math.max(textH, tab ? 15 * u * (tab.strings - 1) + 40 * u : 0);
  const y = H - 24 * u - h;
  card(g, 24 * u, y, w, h, 14 * u);
  let line = y + 33 * u;
  for (const text of main) {
    write(g, text, 44 * u, line, `600 ${21 * u}px ${SANS}`);
    line += 27 * u;
  }
  for (const text of tip) {
    write(g, text, 44 * u, line - 2 * u, `400 ${15 * u}px ${SANS}`, SOFT);
    line += 20 * u;
  }
  if (tab) drawMiniTab(g, u, tab, 24 * u + w - tabW - 20 * u, y + (h - 15 * u * (tab.strings - 1)) / 2, tabW);
}

/** Aro sobre la yema que pisa la nota y rótulo unido a él. */
function drawHand(g, u, f, W, H) {
  const hand = f.hand;
  if (!hand) return;
  const fingers = (f.current?.fingers ?? []).filter((n) => FINGERTIP[n.finger] != null);
  if (!fingers.length) return;
  g.save();
  g.globalAlpha = hand.opacity;
  const spots = fingers.map((n) => ({ ...n, x: hand.points[FINGERTIP[n.finger]].x * W, y: hand.points[FINGERTIP[n.finger]].y * H }));
  for (const p of spots) {
    g.beginPath();
    g.arc(p.x, p.y, 17 * u, 0, Math.PI * 2);
    g.strokeStyle = GOLD;
    g.lineWidth = 3 * u;
    g.stroke();
    write(g, String(p.finger), p.x, p.y - 23 * u, `700 ${15 * u}px ${SANS}`, PAPER, 'center');
  }
  // Un solo rótulo, sobre la mano y dentro del cuadro.
  const label = spots.map((p) => p.label).join('   ');
  g.font = `600 ${16 * u}px ${SANS}`;
  const w = g.measureText(label).width + 30 * u;
  const top = Math.min(...hand.points.map((p) => p.y * H));
  const cx = spots.reduce((a, p) => a + p.x, 0) / spots.length;
  const x = Math.max(12 * u, Math.min(W - w - 12 * u, cx - w / 2));
  const y = Math.max(140 * u, top - 70 * u);
  g.beginPath();
  g.moveTo(x + w / 2, y + 34 * u);
  g.lineTo(spots[0].x, spots[0].y - 17 * u);
  g.strokeStyle = 'rgba(245, 178, 58, 0.75)';
  g.lineWidth = 1.5 * u;
  g.stroke();
  card(g, x, y, w, 34 * u, 17 * u);
  write(g, label, x + w / 2, y + 23 * u, g.font = `600 ${16 * u}px ${SANS}`, PAPER, 'center');
  g.restore();
}

/** Nota propia del compás, a la izquierda. */
function drawNote(g, u, f) {
  if (!f.note) return;
  const w = 320 * u;
  g.font = `italic 400 ${17 * u}px ${SANS}`;
  const lines = wrapLines(g, f.note, w - 40 * u, 5);
  card(g, 24 * u, 144 * u, w, lines.length * 23 * u + 26 * u, 12 * u);
  lines.forEach((text, i) => write(g, text, 44 * u, 170 * u + i * 23 * u, `italic 400 ${17 * u}px ${SANS}`));
}

/**
 * @param {CanvasRenderingContext2D} g
 * @param {object} frame datos del instante (ver tools/songanalysis.js)
 * @param {{labels:boolean,hand:boolean,tab:boolean,notes:boolean}} layers
 */
export function drawOverlay(g, W, H, frame, layers) {
  // Medidas pensadas para 720 p; en vídeo vertical manda el ancho.
  const u = Math.min(H / 720, W / 960);
  g.save();
  g.textBaseline = 'alphabetic';
  if (layers.labels) {
    drawHeading(g, u, frame);
    drawChord(g, u, frame, W);
  }
  if (layers.notes) drawNote(g, u, frame);
  if (layers.hand) drawHand(g, u, frame, W, H);
  if (layers.labels || layers.tab) drawLowerThird(g, u, frame, W, H, layers.tab);
  g.restore();
}
