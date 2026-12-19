"""Local CUDA worker. Input is a server-owned file, never a URL."""
import json
import gc
import math
from pathlib import Path
import sys


def report(**data):
    print(json.dumps(data), flush=True)


ROOT = Path(__file__).resolve().parents[1]
BS = ROOT / "models_bsr/roformer-model-bs-roformer-sw-by-jarredou"


def roformer(mix, guitar, progress):
    import torch
    import yaml
    from audio_separator.separator.uvr_lib_v5.roformer.bs_roformer import BSRoformer
    from audio_separator.separator.uvr_lib_v5.roformer.mel_band_roformer import MelBandRoformer, MaskEstimator

    config = ROOT / "models/config_guitar_becruily.yaml" if guitar else BS / "BS-Rofo-SW-Fixed.yaml"
    weights = ROOT / "models/becruily_guitar.ckpt" if guitar else config.with_suffix(".ckpt")
    cfg = yaml.safe_load(config.read_text().replace("!!python/tuple", ""))
    args = cfg["model"]
    args["multi_stft_resolutions_window_sizes"] = tuple(args["multi_stft_resolutions_window_sizes"])
    model = (MelBandRoformer if guitar else BSRoformer)(**args)
    if guitar:
        # audio-separator 0.48 ignores mlp_expansion_factor in its mask constructor.
        model.mask_estimators[0] = MaskEstimator(
            dim=args["dim"], dim_inputs=model.mask_estimators[0].dim_inputs,
            depth=args["mask_estimator_depth"], mlp_expansion_factor=args["mlp_expansion_factor"])
    model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True), strict=True)
    model.cuda().eval()
    length = mix.shape[-1]
    chunk = cfg.get("audio", cfg["inference"])["chunk_size"]
    hop = chunk // 2
    # Weighted overlap-add with context on both ends, including very short clips.
    window = torch.hann_window(chunk)
    result = torch.zeros(args["num_stems"], 2, length)
    for start in range(-hop, length, hop):
        lo, hi = max(0, start), min(length, start + chunk)
        x = torch.nn.functional.pad(mix[:, lo:hi], (lo - start, start + chunk - hi))
        y = model(x[None].cuda()).cpu().reshape(args["num_stems"], 2, chunk)
        result[..., lo:hi].add_(y[..., lo-start:hi-start] * window[lo-start:hi-start])
        progress((start + hop) / (length + hop))
    names = ["guitar"] if guitar else cfg["training"]["instruments"]
    return dict(zip(names, result))


def deformer_tracks(mix):
    # Import the exact release verified by checkPack without changing the shared venv.
    archive = ROOT / "models/deformer-source.zip"
    sys.path.insert(0, str(archive / "DeFormer-5adac7a7b51dab825457565a207fcfaae3d838cd"))
    from deformer import Separator, load_model
    from deformer.model.blocks import PerSlotReadout
    import torch

    model = load_model(ROOT / "models/deformer_m.pt", device="cuda")
    # Split only independent rows, keeping the complete attention sequence.
    def small_batches(layer, size, axis=0):
        forward = layer.forward

        def batched(x):
            return torch.cat([forward(part) for part in x.split(size, dim=axis)], dim=axis)

        layer.forward = batched

    for block in model.bottleneck.blocks:
        small_batches(block.time_attn, 4)
        small_batches(block.freq_attn, 8)
        small_batches(block.mlp, 1, axis=1)

    # One window per batch. Decode instruments separately to avoid expanding
    # the high-resolution skip connections 12 times on an 8 GB GPU.
    def decode_slots(x, levels, rows_per_item):
        assert x.shape[0] == rows_per_item == model.n_slots
        decoded = []
        for i, slot in enumerate(x.split(1)):
            for fusion, up, (skip, sizes, original) in zip(
                    model.fusions, model.upsamplers, reversed(levels), strict=True):
                readout = up.slots[i] if isinstance(up, PerSlotReadout) else up
                slot = readout(fusion(slot, skip), sizes, original)
            decoded.append(slot)
        return torch.cat(decoded)

    model._decode = decode_slots
    separator = Separator(model, batch_size=1)
    if model.cfg.sample_rate != 44100:
        raise ValueError("Unexpected DeFormer sample rate")
    windows = len(separator._window_starts(mix.shape[-1]))
    done = 0

    def update(*_):
        nonlocal done
        done += 1
        report(progress=7 + int(86 * done / windows))

    hook = model.register_forward_hook(update)
    try:
        stems = dict(zip(model.cfg.sources, separator.separate_tensor(mix), strict=True))
    finally:
        hook.remove()
    stems["guitar"] = stems["ac_guitar"] + stems["e_guitar"]
    return stems


def separate(source, output, mode):
    import numpy as np
    import soundfile as sf
    import torch
    from scipy.signal import resample_poly
    from demucs.pretrained import get_model
    from demucs.apply import apply_model

    if not torch.cuda.is_available():
        report(error="CUDA no está disponible. Comprueba el controlador NVIDIA y PyTorch.")
        return 1
    gpu = torch.cuda.get_device_name()
    report(progress=3, gpu=gpu)
    with sf.SoundFile(source) as audio:
        if (audio.channels not in (1, 2) or not 8000 <= audio.samplerate <= 192000
                or not 1 <= audio.frames / audio.samplerate <= 600):
            report(error="Usa audio mono o estéreo de 1 segundo a 10 minutos.")
            return 1
        rate = audio.samplerate
        mix = audio.read(dtype="float32", always_2d=True).T
    if rate != 44100:
        mix = resample_poly(mix, 44100, rate, axis=1)
    mix = torch.from_numpy(np.ascontiguousarray(mix)).expand(2, -1)
    ref = mix.mean(0)
    scale = ref.std()
    if not torch.isfinite(scale) or scale < 1e-7:
        report(error="No se detectó una señal de audio utilizable.")
        return 1
    samples = mix.shape[-1]
    report(progress=6, duration=samples / 44100)
    ensemble = mode == "ensemble"
    variants = {}

    def demucs():
        model = get_model("htdemucs_6s", repo=ROOT / "models").eval()

        def update(event):
            if event["state"] == "start":
                report(progress=7 + int((25 if ensemble else 86) * event["segment_offset"] / samples))

        tracks = apply_model(model, ((mix - ref.mean()) / scale)[None],
                             device="cuda", shifts=1, overlap=0.25, callback=update)[0]
        tracks.mul_(scale).add_(ref.mean() / len(model.sources))
        return dict(zip(model.sources, tracks))

    with torch.inference_mode():
        if mode == "deformer":
            tracks = deformer_tracks(mix)
        if mode == "fast" or ensemble:
            tracks = demucs()
        if mode == "high" or ensemble:
            gc.collect()
            torch.cuda.empty_cache()
            bs = roformer(mix, False, lambda t: report(progress=int(33 + 40*t if ensemble else 7 + 86*t)))
            if ensemble:
                variants["fast"] = tracks["guitar"].clone()
                variants["high"] = bs["guitar"].clone()
                for name in tracks:
                    tracks[name].lerp_(bs[name], 0.5)
            else:
                tracks = bs
            del bs
        if mode == "guitar" or ensemble:
            gc.collect()
            torch.cuda.empty_cache()
            mel = roformer(mix, True, lambda t: report(progress=int(74 + 19*t if ensemble else 7 + 86*t)))
            if ensemble:
                variants["specialist"] = mel["guitar"]
                # Keep the sum of all channels intact when refining the guitar.
                delta = (mel["guitar"] - tracks["guitar"]) / 2
                tracks["guitar"].add_(delta)
                tracks["other"].sub_(delta)
            else:
                tracks = mel
        report(progress=95)
        tracks["backing"] = mix - tracks["guitar"]
        tracks.update(variants)
        peak = max(float(track.abs().max()) for track in tracks.values())
        if not math.isfinite(peak):
            raise ValueError("Non-finite samples")
        gain = 0.99 / max(1.0, peak)
        for name, track in tracks.items():
            sf.write(output / (name + ".wav"), (track * gain).T.numpy(), 44100, subtype="PCM_16")
    report(progress=100, peakMB=round(torch.cuda.max_memory_allocated() / 1048576))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(separate(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]))
    except Exception as exc:
        if "out of memory" in str(exc).lower():
            report(error="Falta memoria de vídeo. Cierra otras aplicaciones que usen la GPU y vuelve a probar.")
        elif type(exc).__name__ == "LibsndfileError":
            report(error="Audio incompatible. Prueba con un MP3, WAV, FLAC u OGG válido.")
        raise
