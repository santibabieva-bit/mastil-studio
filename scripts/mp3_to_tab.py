"""
Prototipo: MP3 -> tablatura de guitarra (alphaTex + MIDI).

Pipeline:  [Demucs: aislar guitarra/bajo] -> Basic Pitch (notas) -> librosa (tempo/pulso)
           -> cuantización a rejilla de semicorcheas -> asignación cuerda/traste (DP)
           -> alphaTex (se abre en alphaTab / el Lab) + .mid

Instalación (usa un venv con Python 3.10-3.12; 3.14/3.15 aún no tienen ruedas de TF/torch):
    py -3.11 -m venv .venv-tab && .venv-tab\\Scripts\\activate
    pip install librosa basic-pitch
    pip install demucs            # opcional, para --stem

Uso:
    python scripts/mp3_to_tab.py cancion.mp3
    python scripts/mp3_to_tab.py cancion.mp3 --stem guitar --tuning drop-d
    python scripts/mp3_to_tab.py cancion.mp3 --start 30 --end 60 --bpm 120

Es un punto de partida: con mezclas completas y guitarra distorsionada el resultado
necesita revisión manual. Lo mejor: --stem guitar (o bass) y un fragmento corto.
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# MIDI de cuerdas de grave a aguda
TUNINGS = {
    "standard": [40, 45, 50, 55, 59, 64],
    "drop-d": [38, 45, 50, 55, 59, 64],
    "half-down": [39, 44, 49, 54, 58, 63],
    "bass": [28, 33, 38, 43],
}
MAX_FRET = 22
UNITS_PER_BAR = 16  # 4/4 en semicorcheas


def note_name(m):
    return f"{NAMES[m % 12]}{m // 12 - 1}"


# ---------------------------------------------------------------- 1. separar
def separate(path, stem):
    """Demucs 6 stems: devuelve la ruta al stem pedido (guitar, bass, piano, vocals...)."""
    out = Path(tempfile.mkdtemp(prefix="demucs_"))
    cmd = [sys.executable, "-m", "demucs", "-n", "htdemucs_6s", "-o", str(out), str(path)]
    print("Separando con Demucs (tarda un rato)...")
    subprocess.run(cmd, check=True)
    found = list(out.rglob(f"{stem}.wav"))
    if not found:
        sys.exit(f"Demucs no generó el stem '{stem}'")
    return found[0]


def trim(path, start, end):
    """Recorta el fragmento con ffmpeg para no procesar la canción entera."""
    out = Path(tempfile.mkdtemp(prefix="trim_")) / "clip.wav"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-ss", str(start), "-i", str(path)]
    if end is not None:
        cmd += ["-t", str(end - start)]
    cmd += ["-ac", "1", "-ar", "22050", str(out)]
    subprocess.run(cmd, check=True)
    return out


# ---------------------------------------------------------------- 2. notas
def detect_notes(path, start, end):
    from basic_pitch.inference import predict
    from basic_pitch import ICASSP_2022_MODEL_PATH

    _, midi, events = predict(str(path), ICASSP_2022_MODEL_PATH)
    notes = [(s, e, int(p), float(a)) for s, e, p, a, _ in events]
    notes = [n for n in notes if n[0] >= start and (end is None or n[0] < end)]
    notes = [(s - start, e - start, p, a) for s, e, p, a in notes]
    return notes, midi


# ---------------------------------------------------------------- 3. pulso
def detect_beats(path, start, end, bpm=None):
    import librosa

    y, sr = librosa.load(str(path), sr=22050, offset=start,
                         duration=None if end is None else end - start)
    tempo, frames = librosa.beat.beat_track(y=y, sr=sr, start_bpm=bpm or 110,
                                            tightness=100)
    tempo = float(np.atleast_1d(tempo)[0])
    times = librosa.frames_to_time(frames, sr=sr)
    if bpm:
        tempo = bpm
    # Pulso constante: ajusta fase con la mediana de los beats, tempo fijo.
    period = 60.0 / tempo
    phase = float(np.median(times % period)) if len(times) else 0.0
    return tempo, phase


# ---------------------------------------------------------------- 4. cuantizar
def quantize(notes, tempo, phase):
    unit = 60.0 / tempo / 4  # duración de una semicorchea
    q = []
    for s, e, p, a in notes:
        on = int(round((s - phase) / unit))
        off = int(round((e - phase) / unit))
        if on < 0:
            continue
        q.append((on, max(1, off - on), p, a))
    # Une notas del mismo tono que caen en la misma celda.
    by_on = {}
    for on, ln, p, a in q:
        by_on.setdefault(on, {})
        if p not in by_on[on] or by_on[on][p][0] < ln:
            by_on[on][p] = (ln, a)
    return {on: sorted((p, v[0]) for p, v in d.items()) for on, d in by_on.items()}


# ---------------------------------------------------------------- 5. cuerda/traste
def candidates(pitches, tuning, max_notes=6):
    """Posibles digitaciones de un acorde: ventanas de 5 trastes."""
    pitches = sorted(set(pitches))[-max_notes:]
    result = {}
    for pos in range(0, MAX_FRET - 3):
        lo, hi = (0 if pos == 0 else pos), pos + 4
        used, assign, ok = set(), [], True
        for p in reversed(pitches):  # de aguda a grave
            best = None
            for si in reversed(range(len(tuning))):
                f = p - tuning[si]
                if si in used or f < 0 or f > MAX_FRET:
                    continue
                if f == 0 or lo <= f <= hi:
                    best = (si, f)
                    break
            if best is None:
                ok = False
                break
            used.add(best[0])
            assign.append((p, best[0], best[1]))
        if ok:
            fretted = [f for _, _, f in assign if f > 0]
            center = sum(fretted) / len(fretted) if fretted else 0
            key = tuple(sorted((s, f) for _, s, f in assign))
            result[key] = (center, assign)
    return list(result.values())


def assign_frets(events, tuning):
    """Viterbi: minimiza el movimiento de mano entre acordes consecutivos."""
    ons = sorted(events)
    layers = []
    for on in ons:
        c = candidates([p for p, _ in events[on]], tuning)
        layers.append(c)
    keep = [i for i, c in enumerate(layers) if c]
    ons = [ons[i] for i in keep]
    layers = [layers[i] for i in keep]
    if not ons:
        return {}
    cost = [[0.0] * len(layers[0])]
    back = [[-1] * len(layers[0])]
    for i in range(1, len(layers)):
        row, brow = [], []
        for center, assign in layers[i]:
            opts = [cost[i - 1][j] + abs(center - layers[i - 1][j][0])
                    + 0.15 * center  # prefiere posiciones bajas
                    for j in range(len(layers[i - 1]))]
            j = int(np.argmin(opts))
            row.append(opts[j])
            brow.append(j)
        cost.append(row)
        back.append(brow)
    k = int(np.argmin(cost[-1]))
    path = [0] * len(layers)
    for i in range(len(layers) - 1, -1, -1):
        path[i] = k
        k = back[i][k] if i else 0
    return {ons[i]: layers[i][path[i]][1] for i in range(len(ons))}


# ---------------------------------------------------------------- 6. alphaTex
# unidades de semicorchea -> (duración alphaTab, con puntillo)
PIECES = [(16, 1, False), (12, 2, True), (8, 2, False), (6, 4, True),
          (4, 4, False), (3, 8, True), (2, 8, False), (1, 16, False)]


def split_units(n):
    out = []
    while n > 0:
        for u, d, dot in PIECES:
            if u <= n:
                out.append((u, d, dot))
                n -= u
                break
    return out


def token(body, d, dot):
    fx = "{d}" if dot else ""
    return f":{d} {body}{fx}"


def to_alphatex(events, fretted, events_len, tempo, tuning, title, instrument):
    ons = sorted(fretted)
    total = (max(ons) // UNITS_PER_BAR + 1) * UNITS_PER_BAR if ons else UNITS_PER_BAR
    out, pos = [], 0

    def emit(units, body):
        nonlocal pos
        # no cruza barra de compás: parte en trozos
        while units > 0:
            room = UNITS_PER_BAR - (pos % UNITS_PER_BAR)
            take = min(units, room)
            first = True
            for u, d, dot in split_units(take):
                out.append(token(body if first else "r", d, dot))
                first = False
            pos += take
            units -= take
            if pos % UNITS_PER_BAR == 0:
                out.append("|")

    for i, on in enumerate(ons):
        if on > pos:
            emit(on - pos, "r")
        nxt = ons[i + 1] if i + 1 < len(ons) else total
        gap = nxt - on
        length = min(gap, max(events[on][0][1], 1) if events.get(on) else gap)
        length = gap if gap - length < 2 else length  # legato salvo silencios claros
        body = "(" + " ".join(f"{f}.{len(tuning) - s}" for _, s, f in fretted[on]) + ")"
        if len(fretted[on]) == 1:
            body = body[1:-1]
        emit(length, body)
        if gap > length:
            emit(gap - length, "r")
    tun = " ".join(note_name(m) for m in reversed(tuning))
    head = [f'\\title "{title}"', f"\\tempo {round(tempo)}",
            f"\\instrument {instrument}", f"\\tuning {tun}", ".", "\\ts 4 4"]
    return "\n".join(head) + "\n" + " ".join(out).rstrip(" |") + "\n"


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description="MP3 -> tab (prototipo)")
    ap.add_argument("audio")
    ap.add_argument("--stem", choices=["guitar", "bass", "piano", "vocals", "other"],
                    help="aislar este instrumento con Demucs antes de transcribir")
    ap.add_argument("--tuning", default="standard", choices=TUNINGS)
    ap.add_argument("--start", type=float, default=0.0, help="segundo inicial")
    ap.add_argument("--end", type=float, help="segundo final")
    ap.add_argument("--bpm", type=float, help="fuerza el tempo si la detección falla")
    ap.add_argument("-o", "--out", help="prefijo de salida")
    a = ap.parse_args()

    src = Path(a.audio)
    audio = separate(src, a.stem) if a.stem else src
    tuning = TUNINGS["bass" if a.stem == "bass" else a.tuning]

    if a.start or a.end:
        audio = trim(audio, a.start, a.end)
        a.start, a.end = 0.0, None

    print("Detectando notas...")
    notes, midi = detect_notes(audio, a.start, a.end)
    print(f"  {len(notes)} notas")
    print("Detectando pulso...")
    tempo, phase = detect_beats(audio, a.start, a.end, a.bpm)
    print(f"  tempo ~{tempo:.1f} bpm")

    events = quantize(notes, tempo, phase)
    fretted = assign_frets(events, tuning)
    tex = to_alphatex(events, fretted, len(events), tempo, tuning, src.stem,
                      33 if a.stem == "bass" else 27)

    prefix = Path(a.out) if a.out else src.with_suffix("")
    prefix.with_suffix(".atex").write_text(tex, encoding="utf-8")
    midi.write(str(prefix.with_suffix(".mid")))
    print(f"Listo: {prefix}.atex  y  {prefix}.mid")


if __name__ == "__main__":
    main()
