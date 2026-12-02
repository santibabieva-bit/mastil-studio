/**
 * Lector mínimo de imágenes Radiance .hdr (RGBE), el formato de los HDRI de
 * estudio. Admite el formato plano y el comprimido por líneas (RLE «nuevo»),
 * que es el que usan casi todos los HDRI publicados. Devuelve RGB en coma
 * flotante, lineal, de arriba abajo.
 */

/** @returns {{ width: number, height: number, data: Float32Array }} data = RGB por píxel */
export function parseHDR(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let pos = 0;
  const line = () => {
    let s = '';
    while (pos < bytes.length && bytes[pos] !== 0x0a) s += String.fromCharCode(bytes[pos++]);
    pos += 1;
    return s;
  };
  const magic = line();
  if (!magic.startsWith('#?')) throw new Error('No es un archivo .hdr (Radiance).');
  let format = '';
  for (let l = line(); l !== ''; l = line()) {
    if (pos >= bytes.length) throw new Error('Cabecera .hdr incompleta.');
    if (l.startsWith('FORMAT=')) format = l.slice(7).trim();
  }
  if (format && format !== '32-bit_rle_rgbe') throw new Error(`Formato .hdr no admitido: ${format}`);
  const res = line().trim().match(/^-Y\s+(\d+)\s+\+X\s+(\d+)$/);
  if (!res) throw new Error('Orientación .hdr no admitida (se espera -Y H +X W).');
  const height = Number(res[1]);
  const width = Number(res[2]);
  const rgbe = new Uint8Array(width * height * 4);
  const scan = new Uint8Array(width * 4);

  for (let y = 0; y < height; y += 1) {
    const out = y * width * 4;
    const rle = width >= 8 && width < 0x8000 && bytes[pos] === 2 && bytes[pos + 1] === 2 && !(bytes[pos + 2] & 0x80);
    if (!rle) {
      // Plano (o RLE antiguo sin repeticiones): 4 bytes por píxel.
      if (pos + width * 4 > bytes.length) throw new Error('Datos .hdr truncados.');
      rgbe.set(bytes.subarray(pos, pos + width * 4), out);
      pos += width * 4;
      continue;
    }
    if (((bytes[pos + 2] << 8) | bytes[pos + 3]) !== width) throw new Error('Línea .hdr con ancho erróneo.');
    pos += 4;
    // Cada canal (R, G, B, E) va por separado y comprimido por tramos.
    for (let c = 0; c < 4; c += 1) {
      let x = 0;
      while (x < width) {
        if (pos >= bytes.length) throw new Error('Datos .hdr truncados.');
        let count = bytes[pos++];
        if (count > 128) {
          count -= 128;
          const v = bytes[pos++];
          if (x + count > width) throw new Error('Tramo .hdr fuera de la línea.');
          for (let i = 0; i < count; i += 1) scan[(x++) * 4 + c] = v;
        } else {
          if (count === 0 || x + count > width) throw new Error('Tramo .hdr inválido.');
          for (let i = 0; i < count; i += 1) scan[(x++) * 4 + c] = bytes[pos++];
        }
      }
    }
    rgbe.set(scan, out);
  }

  const data = new Float32Array(width * height * 3);
  for (let i = 0, j = 0; i < rgbe.length; i += 4, j += 3) {
    const e = rgbe[i + 3];
    if (e === 0) continue;
    const f = 2 ** (e - 136); // 2^(e-128) / 256
    data[j] = rgbe[i] * f;
    data[j + 1] = rgbe[i + 1] * f;
    data[j + 2] = rgbe[i + 2] * f;
  }
  return { width, height, data };
}
