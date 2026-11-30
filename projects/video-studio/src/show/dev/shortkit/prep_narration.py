#!/usr/bin/env python3
"""Shortkit: prepares the narration files an outside service made, one per shot, for the mix.

    .venv-audio/bin/python src/show/dev/shortkit/prep_narration.py --in <dir> --ids sh1,sh2 --out <dir> --report <file.json>

For each <id>.wav (or .mp3/.m4a/.flac: decoded with ffmpeg) in --in:
  1. mono (the mean of the channels), resampled to 48 kHz (polyphase), the 20 Hz subsonic high-pass of the master step;
  2. brought to the voice step's level, -14 LUFS integrated, through the master step's own gain search and true-peak
     limiter at -1.5 dBTP (src/audio/tools/master_mix.py master_audio), so every shot sits at one level under the bed;
  3. written to --out/<id>.wav (48 kHz mono PCM-16), and measured: length, where it is voiced (the audio engine's
     voice-activity rule, scripts/audio/audiolib/duck.py voice_activity, with pauses from 0.15 s kept), loudness.
The report (JSON) lists every file; makeShort.ts reads it. Exit 0 ok, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(STUDIO / "scripts" / "audio"))
sys.path.insert(0, str(STUDIO / "src" / "audio" / "tools"))

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from scipy.signal import resample_poly  # noqa: E402

from audiolib import duck as aduck  # noqa: E402
import master_mix  # noqa: E402

SR = 48000
TARGET_LUFS = -14.0
CEILING_DBTP = -1.5
EXTS = (".wav", ".flac", ".mp3", ".m4a", ".aac", ".ogg")


def read_any(path: Path) -> tuple[np.ndarray, int]:
    if path.suffix.lower() in (".wav", ".flac"):
        x, sr = sf.read(str(path), always_2d=True, dtype="float64")
        return x.T, sr
    with tempfile.TemporaryDirectory() as td:
        wav = Path(td) / "x.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-c:a", "pcm_f32le", str(wav)], check=True)
        x, sr = sf.read(str(wav), always_2d=True, dtype="float64")
        return x.T, sr


def runs_of(mask: np.ndarray) -> list[list[float]]:
    out = []
    m = np.concatenate([[False], mask, [False]]).astype(np.int8)
    d = np.diff(m)
    for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]):
        out.append([round(a / SR, 3), round(b / SR, 3)])
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--in", dest="inp", required=True)
    ap.add_argument("--ids", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--report", required=True)
    a = ap.parse_args(argv)
    src, dst = Path(a.inp), Path(a.out)
    dst.mkdir(parents=True, exist_ok=True)
    rows = []
    for sid in [s for s in a.ids.split(",") if s]:
        cands = [src / f"{sid}{e}" for e in EXTS if (src / f"{sid}{e}").exists()]
        if not cands:
            print(f"prep: no narration file for {sid} in {src} (looked for {', '.join(sid + e for e in EXTS)})", file=sys.stderr)
            return 2
        x, sr = read_any(cands[0])
        mono = x.mean(axis=0)
        if sr != SR:
            g = math.gcd(int(sr), SR)
            mono = resample_poly(mono, SR // g, int(sr) // g)
        mono = master_mix.subsonic(mono.astype(np.float32))[0]
        in_lufs = master_mix.integrated_lufs(mono)
        if not math.isfinite(in_lufs):
            print(f"prep: {cands[0]} is silent", file=sys.stderr)
            return 2
        out, rep = master_mix.master_audio(mono, TARGET_LUFS, CEILING_DBTP)
        out = np.asarray(out, dtype=np.float32)[0] if np.asarray(out).ndim == 2 else np.asarray(out, dtype=np.float32)
        sf.write(str(dst / f"{sid}.wav"), out, SR, subtype="PCM_16")
        act = aduck.voice_activity(out, SR, min_gap=0.15)
        runs = runs_of(act)
        rows.append({
            "id": sid,
            "source": str(cands[0]),
            "sourceSampleRate": int(sr),
            "sourceChannels": int(x.shape[0]),
            "durationSec": round(out.shape[0] / SR, 4),
            "samples": int(out.shape[0]),
            "inputLufs": round(in_lufs, 2),
            "gainDb": rep["gainDb"],
            "lufs": rep["integratedLufs"],
            "truePeakDbtp": rep["truePeakDbtp"],
            "limiterMaxDb": (rep.get("limiter") or {}).get("maxGainReductionDb"),
            "speech": runs,
            "speechSec": round(sum(b - a for a, b in runs), 3),
        })
        print(f"prep {sid}: {rows[-1]['durationSec']:.2f} s, {len(runs)} speech runs ({rows[-1]['speechSec']:.2f} s), {in_lufs:.1f} -> {rows[-1]['lufs']} LUFS, {rows[-1]['truePeakDbtp']} dBTP")
    Path(a.report).write_text(json.dumps({"targetLufs": TARGET_LUFS, "ceilingDbtp": CEILING_DBTP, "files": rows}, indent=1) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
