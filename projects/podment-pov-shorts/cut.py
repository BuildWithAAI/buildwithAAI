#!/usr/bin/env python3
"""Render a local Podment POV + gameplay draft using Python 3 and FFmpeg."""
import argparse
import json
import math
from pathlib import Path
import shutil
import subprocess
import tempfile

def run(args):
    return subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE).stdout

def probe(path):
    return json.loads(run(["ffprobe", "-v", "error", "-show_streams",
                           "-show_format", "-of", "json", str(path)]))

def segment(source, dest, start, length):
    streams = probe(source)["streams"]
    video = next((s for s in streams if s["codec_type"] == "video" and
                  not s.get("disposition", {}).get("attached_pic")), None)
    if video is None:
        raise ValueError(f"No video stream in {source.name}")
    audio = next((s for s in streams if s["codec_type"] == "audio"), None)
    args = ["ffmpeg", "-nostdin", "-v", "error", "-ss", str(start), "-i", str(source)]
    if not audio:
        args += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
    args += ["-map", f"0:{video['index']}", "-map", f"0:{audio['index']}" if audio else "1:a:0",
             "-map_metadata", "-1", "-map_chapters", "-1", "-t", str(length),
             "-vf", "scale=w='trunc(min(1080,1920*dar)/2)*2':h='trunc(min(1920,1080/dar)/2)*2',setsar=1,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p",
             "-af", "aresample=48000:first_pts=0,apad", "-ac", "2", "-c:a", "aac", "-b:a", "160k",
             "-c:v", "libx264", "-crf", "20", "-preset", "veryfast",
             "-threads", "4", "-movflags", "+faststart", str(dest)]
    run(args)
    info = probe(dest)
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if not v or abs(float(v.get("duration", 0)) - length) > 0.09:
        raise ValueError(f"{source.name}: selected range is outside available video; shorten it or choose a new start.")

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pov", type=Path, required=True)
    p.add_argument("--gameplay", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--pov-start", type=float, default=0)
    p.add_argument("--pov-length", type=float, default=2)
    p.add_argument("--game-start", type=float, required=True)
    p.add_argument("--game-length", type=float, default=16)
    p.add_argument("--hook", default="Drop Tombstone now or wait?")
    p.add_argument("--hook-seconds", type=float, default=2)
    a = p.parse_args()
    if not all(shutil.which(x) for x in ("ffmpeg", "ffprobe")):
        p.error("Install FFmpeg 7.1+ with libx264 and put ffmpeg and ffprobe on PATH.")
    nums = [a.pov_start, a.game_start, a.pov_length, a.game_length, a.hook_seconds]
    if not all(map(math.isfinite, nums)) or min(nums[:2]) < 0 or min(nums[2:]) < 0.25:
        p.error("Starts must be nonnegative and durations must be finite and at least 0.25 seconds.")
    if a.pov_length + a.game_length > 180 or a.hook_seconds > a.pov_length + a.game_length:
        p.error("Max total draft is 180 seconds; caption must fit the draft.")
    if not a.hook.strip() or len(a.hook) > 100 or any(ord(c) < 32 for c in a.hook):
        p.error("Use one line of caption text, 1–100 characters.")
    a.output = a.output.resolve()
    if a.output.suffix.lower() != ".mp4":
        p.error("Output must end in .mp4.")
    srt = a.output.with_suffix(".srt")
    if a.output.exists() or srt.exists():
        p.error("Output MP4 or SRT already exists; choose a new name.")
    try:
        pov, game = a.pov.resolve(strict=True), a.gameplay.resolve(strict=True)
        a.output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=a.output.parent) as td:
            td = Path(td)
            segment(pov, td / "pov.mp4", a.pov_start, a.pov_length)
            segment(game, td / "game.mp4", a.game_start, a.game_length)
            (td / "join.txt").write_text("file 'pov.mp4'\nfile 'game.mp4'\n")
            run(["ffmpeg", "-nostdin", "-v", "error", "-f", "concat", "-safe", "1",
                 "-i", str(td / "join.txt"), "-map", "0:v:0", "-map", "0:a:0",
                 "-c", "copy", "-movflags", "+faststart", str(td / "short.mp4")])
            run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(td / "short.mp4"),
                 "-f", "null", "-"])
            t = round(a.hook_seconds * 1000)
            minutes, rest = divmod(t, 60000)
            sec, ms = divmod(rest, 1000)
            with srt.open("x", encoding="utf-8") as f:
                f.write(f"1\n00:00:00,000 --> 00:{minutes:02d}:{sec:02d},{ms:03d}\n{a.hook}\n\n")
            try:
                with a.output.open("xb") as dest:
                    with (td / "short.mp4").open("rb") as src:
                        shutil.copyfileobj(src, dest)
            except Exception:
                srt.unlink()
                raise
    except (ValueError, OSError, subprocess.CalledProcessError, KeyError) as e:
        p.exit(1, f"Could not render: {getattr(e, 'stderr', None) or e}\n")
    print(f"Review locally: {a.output}\nOptional hook caption: {srt}")

if __name__ == "__main__":
    main()
