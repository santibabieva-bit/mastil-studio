/**
 * Escritor mínimo de Power Tab 1.7 (.ptb) para las pruebas del conversor: genera
 * archivos sintéticos con la misma serialización MFC que lee `scripts/ptb2gp.mjs`.
 */

class Writer {
  constructor() {
    this.out = [];
    this.classes = new Map();
  }

  u8(x) { this.out.push(x & 0xff); }
  u16(x) { this.u8(x); this.u8(x >>> 8); }
  u32(x) { this.u16(x & 0xffff); this.u16(x >>> 16); }
  bytes(list) { for (const b of list) this.u8(b); }

  str(s = '') {
    const bytes = [...s].map((c) => c.charCodeAt(0) & 0xff);
    if (bytes.length < 0xff) this.u8(bytes.length);
    else { this.u8(0xff); this.u16(bytes.length); }
    this.bytes(bytes);
  }

  list(className, items, writeItem) {
    this.u16(items.length);
    if (!items.length) return;
    if (this.classes.has(className)) this.u16(0x8000 | this.classes.get(className));
    else {
      this.classes.set(className, this.classes.size + 1);
      this.u16(0xffff);
      this.u16(1);
      this.u16(className.length);
      this.bytes([...className].map((c) => c.charCodeAt(0)));
    }
    items.forEach((item, i) => {
      if (i > 0) this.u16(0x8000 | this.classes.get(className));
      writeItem(item);
    });
  }

  smallList(values = []) {
    this.u8(values.length);
    for (const v of values) this.u32(v);
  }
}

/** Datos de compás: tipo de barra (0 normal, 3 inicio de repetición, 4 fin) y nº de repeticiones. */
export const barData = (type, count = 0) => (type << 5) | (count & 0x1f);
/** Compás en el byte alto: (tiempos-1)·8 + log2(figura). */
export const timeData = (num, den) => (((num - 1) << 3) | Math.log2(den)) << 24;
/** Datos de posición: duración en el byte alto más las marcas. */
export const posData = (duration, flags = 0) => ((duration << 24) | flags) >>> 0;
/** Byte de nota: cuerda (0 = la más aguda) en los 3 bits altos y traste en los 5 bajos. */
export const noteData = (string, fret) => (string << 5) | fret;

function writeBarline(w, bar) {
  w.u8(bar.position ?? 0);
  w.u8(bar.data ?? 0);
  w.u8(bar.key ?? 0);
  w.u32(bar.time ?? timeData(4, 4));
  w.u8(0);
  w.u8(0);
  w.str('');
}

function writeScore(w, sc = {}) {
  w.list('CGuitar', sc.guitars ?? [], (g) => {
    w.u8(g.number ?? 0);
    w.str(g.name ?? '');
    w.u8(g.program ?? 25);
    w.u8(g.volume ?? 104);
    w.u8(g.pan ?? 64);
    w.bytes([0, 0, 0, 0]);
    w.u8(g.capo ?? 0);
    w.str(g.tuningName ?? '');
    w.u8(0);
    const t = g.tuning ?? [64, 59, 55, 50, 45, 40];
    w.u8(t.length);
    w.bytes(t);
  });
  w.list('CChordDiagram', [], () => {});
  w.list('CFloatingText', [], () => {});
  w.list('CGuitarIn', sc.guitarIns ?? [], (g) => { w.u16(g.system ?? 0); w.u8(g.staff ?? 0); w.u8(g.position ?? 0); w.u16((g.guitars ?? 1) << 8); });
  w.list('CTempoMarker', sc.tempos ?? [], (t) => { w.u16(t.system ?? 0); w.u8(t.position ?? 0); w.u16(t.bpm); w.u16(t.flags ?? 0); w.str(''); });
  w.list('CDynamic', [], () => {});
  w.list('CAlternateEnding', sc.endings ?? [], (e) => { w.u16(e.system ?? 0); w.u8(e.position ?? 0); w.u32((e.numbers ?? 1) << 16); });
  w.list('CSystem', sc.systems ?? [], (sys) => {
    w.bytes(new Array(16).fill(0));
    w.u8(sys.endBar ?? 0);
    w.bytes([0, 0, 0, 0]);
    writeBarline(w, sys.startBar ?? {});
    w.list('CDirection', [], () => {});
    w.list('CChordText', [], () => {});
    w.list('CRhythmSlash', [], () => {});
    w.list('CStaff', sys.staves ?? [], (st) => {
      w.bytes([0, 0, 0, 0, 0]);
      for (const voice of [st.voices?.[0] ?? [], st.voices?.[1] ?? []]) {
        w.list('CPosition', voice, (p) => {
          w.u8(p.position);
          w.u16(p.beaming ?? 0);
          w.u32(p.data);
          w.smallList(p.complex);
          w.list('CNote', p.notes ?? [], (n) => { w.u8(n.stringData); w.u16(n.flags ?? 0); w.smallList(n.complex); });
        });
      }
    });
    w.list('CMusicBar', sys.barlines ?? [], (b) => writeBarline(w, b));
  });
}

/** Devuelve los bytes de un .ptb con la información y las partituras dadas. */
export function writePtb({ version = 4, title = '', artist = '', guitar = {}, bass = {} } = {}) {
  const w = new Writer();
  w.bytes([...'ptab'].map((c) => c.charCodeAt(0)));
  w.u16(version);
  w.u8(0); // canción
  w.u8(0);
  w.str(title);
  w.str(artist);
  w.u8(1); // vídeo: álbum y directo
  w.str('');
  w.u8(0);
  w.u8(1); // sin autor de música/letra
  for (let i = 0; i < 7; i++) w.str('');
  writeScore(w, guitar);
  writeScore(w, bass);
  return new Uint8Array(w.out);
}
