"""Gallery-based Hindi Shorts renderer.

Turns a script JSON (from script_writer.py) into a finished 1080x1920 .mp4:

  1. Background video: a real clip from ./assets/myth/ or ./assets/memes/
     (mp4/mov). Center-cropped to 9:16, original audio muted, trimmed and
     looped to match the voiceover duration exactly.
  2. Narration: edge-tts Hindi neural voice (hi-IN-MadhurNeural), rate taken
     from the script (dramatic for myth, slower deadpan for meme).
  3. Mode look:
       myth  -> dark cinematic vignette + gold/white centred captions +
                BGM from assets/bgm/myth.mp3 at 12% volume.
       meme  -> subtle dark blur/tint + top header bar
                ("Fact jo dil pe lagega") + yellow/white captions +
                BGM from assets/bgm/meme.mp3 at 15% volume.
  4. Captions: `--captions hindi` (Devanagari via the bundled Noto Sans
     Devanagari font, rendered to transparent PNG strips and overlaid in
     ffmpeg — crisp, no broken boxes) or `--captions hinglish` (romaji
     lines burned in via the ASS filter).
  5. Output: ./output/<name>.mp4 plus a matching ./output/<name>.txt with
     Title / Description / Hashtags. All intermediates live in ./temp/
     (never /tmp on Termux) and are cleaned up after a successful render.

Usage
-----
    python make_short.py --script data/shorts/xxx-myth-abc.json
    python make_short.py --script x.json --mode meme --bg assets/memes/clip.mp4
    python make_short.py --script x.json --captions hinglish --no-bgm
"""

from __future__ import annotations

import argparse
import json
import random
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Optional

_ROOT = str(Path(__file__).resolve().parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from config.config import get_config  # noqa: E402

ROOT = Path(__file__).resolve().parent
TEMP_DIR = ROOT / "temp"
OUT_DIR = ROOT / "output"
ASSETS = {
    "myth": ROOT / "assets" / "myth",
    "meme": ROOT / "assets" / "memes",
}
BGM = {
    "myth": ROOT / "assets" / "bgm" / "myth.mp3",
    "meme": ROOT / "assets" / "bgm" / "meme.mp3",
}
BGM_VOLUME = {"myth": 0.12, "meme": 0.15}
FONT_PATH = ROOT / "data" / "fonts" / "NotoSansDevanagari-VF.ttf"

W, H, FPS = 1080, 1920, 30


# ---------------------------------------------------------------------------
# Narration (edge-tts)
# ---------------------------------------------------------------------------

def make_narration(script: dict, out_path: Path) -> float:
    """Synthesize the voiceover with edge-tts. Returns duration in seconds."""
    import asyncio
    import edge_tts

    text = script.get("narration_script", "").strip() or script.get("topic", "Shorts.")
    voice = script.get("voice", "hi-IN-MadhurNeural")
    rate = script.get("rate", "+0%")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.unlink(missing_ok=True)

    async def _synth() -> None:
        comm = edge_tts.Communicate(text, voice, rate=rate)
        with out_path.open("wb") as fh:
            async for chunk in comm.stream():
                if chunk.get("type") == "audio":
                    fh.write(chunk["data"])

    asyncio.run(_synth())
    dur = probe_duration(out_path)
    if dur <= 0.5:
        raise RuntimeError(f"edge-tts produced no usable audio ({out_path})")
    print(f"[make_short] Narration: {len(text.split())} words -> {dur:.1f}s "
          f"({voice} {rate})")
    return dur


def probe_duration(path: Path) -> float:
    cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration",
           "-of", "default=noprint_wrappers=1:nokey=1", str(path)]
    try:
        return float(subprocess.check_output(
            cmd, stderr=subprocess.DEVNULL).decode().strip())
    except (subprocess.SubprocessError, ValueError, FileNotFoundError):
        return 0.0


# ---------------------------------------------------------------------------
# Timing: word-weighted caption slots
# ---------------------------------------------------------------------------

def slot_times(lines: list[str], total_duration: float) -> list[tuple[float, float]]:
    """Word-weighted start/end for each caption line, filling the timeline."""
    if not lines:
        return [(0.0, total_duration)]
    weights = [max(len(l.split()), 2) for l in lines]
    total_w = sum(weights)
    slots, cursor = [], 0.0
    for wgt in weights:
        d = max(wgt / total_w * total_duration, 1.2)
        slots.append((cursor, cursor + d))
        cursor += d
    scale = total_duration / cursor
    slots = [(s * scale, e * scale) for s, e in slots]
    slots[-1] = (slots[-1][0], total_duration)
    return slots


# ---------------------------------------------------------------------------
# Devanagari caption PNGs (transparent strips, overlaid in ffmpeg)
# ---------------------------------------------------------------------------

def render_caption_pngs(lines: list[str], mode: str, out_dir: Path
                       ) -> list[Path]:
    """One transparent 1080-wide PNG per caption line, gold (myth) or
    yellow (meme) with a heavy shadow, Devanagari-safe via the bundled Noto
    Sans Devanagari variable font."""
    from PIL import Image, ImageDraw, ImageFont

    out_dir.mkdir(parents=True, exist_ok=True)
    accent = (255, 205, 70) if mode == "myth" else (255, 225, 0)

    font_path = FONT_PATH
    if not font_path.is_file():
        print("[make_short] WARNING: Devanagari font missing; caption "
              "rendering may show boxes.", file=sys.stderr)
        font_path = Path("/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf")

    def _font(sz: int) -> ImageFont.FreeTypeFont:
        f = ImageFont.truetype(str(font_path), sz)
        try:
            f.set_variation_by_axes([100, 700])
        except Exception:  # noqa: BLE001
            pass
        return f

    paths = []
    for line in lines:
        text = str(line).strip()
        f = _font(72)
        # wrap to ~860px
        words, cur, out = text.split(), "", []
        for w in words:
            cand = f"{cur} {w}".strip()
            if f.getlength(cand) <= 860:
                cur = cand
            else:
                if cur:
                    out.append(cur)
                cur = w
        if cur:
            out.append(cur)

        pad_x, line_h, pad_y = 24, 96, 18
        cw = max(f.getlength(s) for s in out) + pad_x * 2
        ch = line_h * len(out) + pad_y * 2
        img = Image.new("RGBA", (int(cw), int(ch)), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        for i, s in enumerate(out):
            x = (int(cw) - f.getlength(s)) / 2
            y = pad_y + i * line_h
            for dx, dy in ((4, 5), (-3, -2), (0, 6)):
                d.text((x + dx, y + dy), s, font=f, fill=(0, 0, 0, 200))
            d.text((x, y), s, font=f, fill=(*accent, 255))
        p = out_dir / f"cap_{len(paths):02d}.png"
        img.save(p)
        paths.append(p)
    return paths


def render_header_png(mode: str, out_dir: Path) -> Optional[Path]:
    """Top header bar PNG for meme mode: 'Fact jo dil pe lagega'."""
    if mode != "meme":
        return None
    from PIL import Image, ImageDraw, ImageFont

    font_path = FONT_PATH if FONT_PATH.is_file() else \
        Path("/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf")
    f = ImageFont.truetype(str(font_path), 56)
    try:
        f.set_variation_by_axes([100, 700])
    except Exception:  # noqa: BLE001
        pass

    text = "Fact jo dil pe lagega"
    tw = f.getlength(text)
    pad = 28
    img = Image.new("RGBA", (int(tw + pad * 2), int(56 + pad * 2)),
                    (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, img.width - 1, img.height - 1], radius=26,
                        fill=(10, 10, 16, 190))
    d.text(((img.width - tw) / 2, pad - 4), text, font=f,
           fill=(255, 225, 0, 255))
    out_dir.mkdir(parents=True, exist_ok=True)
    p = out_dir / "header.png"
    img.save(p)
    return p


# ---------------------------------------------------------------------------
# ASS captions (Hinglish mode)
# ---------------------------------------------------------------------------

CAPTION_COLORS = {"myth": "&H0046CDFF", "meme": "&H0000EBFFFF"}


def write_ass(lines: list[str], slots: list, mode: str, out_path: Path) -> None:
    """Hinglish (romaji) captions as an ASS file, burned in via libass."""
    accent = CAPTION_COLORS.get(mode, "&H0046CDFF")
    # Myth: centred block; meme: lower-centre under the header bar.
    align = 8 if mode == "myth" else 5
    style = (
        "Style: Cap,DejaVu Sans,82,{accent},&H40000000,&H66000000,&H00000000,"
        "1,-1,0,0,100,100,0,0,2,DejaVu Sans,0,0,0,0,0,0,0,0,0"
    ).format(accent=accent)
    body = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {W}",
        f"PlayResY: {H}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, "
        "Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, "
        "MarginV, Encoding",
        style,
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, "
        "Effect, Text",
    ]
    for (start, end), line in zip(slots, lines):
        text = "\\N".join(_ass_wrap(line))
        body.append(
            f"Dialogue: 0,{_ass_ts(start)},{_ass_ts(end)},Cap,,0,0,0,,{text}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(body), encoding="utf-8")


def _ass_ts(sec: float) -> str:
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def _ass_wrap(line: str, max_len: int = 16) -> list[str]:
    words, cur, out = line.split(), "", []
    for w in words:
        cand = f"{cur} {w}".strip()
        if len(cand) <= max_len:
            cur = cand
        else:
            if cur:
                out.append(cur)
            cur = w
    if cur:
        out.append(cur)
    return out or [line]


# ---------------------------------------------------------------------------
# ffmpeg
# ---------------------------------------------------------------------------

def pick_bg(mode: str, bg: Optional[str], rng: random.Random) -> Path:
    """Resolve the background clip: explicit path, else random asset, else
    a procedural dark gradient so the pipeline never blocks."""
    if bg:
        p = Path(bg).expanduser()
        if p.is_file():
            return p
        raise FileNotFoundError(f"background video not found: {p}")
    d = ASSETS[mode]
    if d.is_dir():
        clips = [p for p in d.iterdir()
                 if p.suffix.lower() in (".mp4", ".mov", ".m4v", ".mkv")]
        if clips:
            return rng.choice(clips)
    return Path("")  # procedural fallback

def _bg_filter(mode: str, procedural: bool) -> str:
    if procedural:
        return (f"color=c=0x0b0f2e:s={W}x{H}:r={FPS}:d=9999[bgsrc];"
                f"[bgsrc]vignette=PI/4,eq=brightness=-0.05:saturation=0.8[bg]")
    crop = (f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,"
            f"crop={W}:{H},setsar=1,fps={FPS}")
    if mode == "myth":
        # dark cinematic vignette
        return crop + ",eq=brightness=-0.07:saturation=0.92,vignette=PI/4.2[bg]"
    # meme: subtle dark blur/tint
    return crop + ",gblur=sigma=4,colorbalance=rs=-0.12:gs=-0.04:bs=0.10[bg]"

def build_ffmpeg(
    mode: str, bg: Path, narration: Path, bgm: Optional[Path],
    caps: list[Path], slots: list, total_dur: float, out_path: Path,
    workdir: Path, header: Optional[Path], ass_path: Optional[Path],
) -> list[str]:
    """Assemble the ffmpeg command: centre-cropped/looped background, mode
    look (vignette or blur), header bar, caption overlays or burned ASS
    captions, and narration (+BGM) mix. All intermediates stream in memory
    via -filter_complex so nothing large touches disk."""
    procedural = not bg.is_file()

    # ---- register inputs, tracking each one's index ----
    idx: dict[str, int] = {}
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    n_in = 0
    if not procedural:
        cmd += ["-stream_loop", "-1", "-i", str(bg)]
        idx["bg"] = n_in; n_in += 1
    cmd += ["-i", str(narration)]
    idx["nar"] = n_in; n_in += 1
    if bgm is not None and bgm.is_file():
        cmd += ["-stream_loop", "-1", "-i", str(bgm)]
        idx["bgm"] = n_in; n_in += 1
    for p in caps:
        cmd += ["-i", str(p)]
        idx.setdefault("caps", [])
        idx["caps"].append(n_in); n_in += 1
    if header is not None:
        cmd += ["-i", str(header)]
        idx["hdr"] = n_in; n_in += 1

    parts: list[str] = []

    # ---- background -> [bg] ----
    if procedural:
        parts.append(_bg_filter(mode, True).split(";")[-1])
    else:
        parts.append(_bg_filter(mode, False))
    vlabel = "bg"

    # ---- header bar (meme): static image on top, centred ----
    if header is not None:
        h = idx["hdr"]
        parts.append(
            f"[{h}:v]setpts=PTS-STARTPTS[h];"
            f"[{vlabel}][h]overlay=x=(W-w)/2:y=200:enable='gte(t\\,0.4)'"
            f"[{vlabel}h]")
        vlabel = f"{vlabel}h"

    # ---- hinglish ASS burn-in (the ass filter takes a filename, no -i) ----
    if ass_path is not None:
        esc = str(ass_path).replace("\\", "\\\\").replace(":", "\\:")
        parts.append(f"[{vlabel}]ass={esc}[{vlabel}a]")
        vlabel = f"{vlabel}a"

    # ---- hindi Devanagari caption overlays (time-windowed) ----
    for i, cidx in enumerate(idx.get("caps", [])):
        s, e = slots[i]
        parts.append(
            f"[{cidx}:v]setpts=PTS-STARTPTS[c{i}];"
            f"[{vlabel}][c{i}]overlay=x=(W-w)/2:eval=frame:"
            f"y='(H-h)/2':enable='between(t\\,{s:.2f}\\,{e:.2f})'[{vlabel}c]")
        vlabel = f"{vlabel}c"

    # ---- audio: narration + optional BGM ----
    parts.append(f"[{idx['nar']}:a]apad[an]")
    mix = ["[an]"]
    if "bgm" in idx:
        vol = BGM_VOLUME.get(mode, 0.12)
        parts.append(f"[{idx['bgm']}:a]volume={vol}[b]")
        mix.append("[b]")
    parts.append("".join(mix) +
                 f"amix=inputs={len(mix)}:duration=first:normalize=0[a]")

    filt = ";".join(parts)
    cmd += ["-filter_complex", filt,
            "-map", f"[{vlabel}]", "-map", "[a]",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
            "-pix_fmt", "yuv420p", "-r", str(FPS),
            "-c:a", "aac", "-b:a", "160k",
            "-t", f"{total_dur:.2f}", "-movflags", "+faststart",
            str(out_path)]
    return cmd


# ---------------------------------------------------------------------------
# Public entrypoint
# ---------------------------------------------------------------------------

def _export(out_mp4: Path, out_txt: Path) -> Optional[Path]:
    """Copy the finished short to the phone's shared Downloads so it shows
    up in the Gallery/file manager."""
    export_dir = getattr(get_config(), "export_dir", None)
    if not export_dir or str(export_dir) in ("", "."):
        print("[make_short] No EXPORT_DIR set; staying in ./output/ only.",
              file=sys.stderr)
        return None
    try:
        export_dir.mkdir(parents=True, exist_ok=True)
        dest = export_dir / out_mp4.name
        shutil.copy2(out_mp4, dest)
        shutil.copy2(out_txt, export_dir / out_txt.name)
        print(f"[make_short] Exported to phone: {dest}", file=sys.stderr)
        return dest
    except OSError as exc:
        print(f"[make_short] Export to {export_dir} failed ({exc}). "
              f"Run `termux-setup-storage` once to grant shared-storage "
              f"access. Video kept in ./output/.", file=sys.stderr)
        return None


def make_short(
    script: dict,
    mode: Optional[str] = None,
    bg: Optional[str] = None,
    captions: str = "hindi",
    use_bgm: bool = True,
    keep_temp: bool = False,
    out_name: Optional[str] = None,
    seed: Optional[int] = None,
) -> tuple[Path, Path]:
    """Render one finished short. Returns (mp4_path, txt_path)."""
    mode = mode or script.get("mode", "myth")
    rng = random.Random(seed if seed is not None
                        else uuid.uuid4().int % (2**32))

    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    workdir = TEMP_DIR / f"short-{script.get('script_id', uuid.uuid4().hex[:8])}"
    workdir.mkdir(parents=True, exist_ok=True)

    try:
        # 1) narration
        nar_path = workdir / "narration.mp3"
        nar_dur = make_narration(script, nar_path)
        total_dur = nar_dur + 0.4

        lines = [str(l).strip() for l in
                 (script.get("on_screen_lines") or []) if str(l).strip()]
        if captions == "hinglish":
            hi = script.get("on_screen_lines_hinglish") or []
            lines = [str(hi[i]) if i < len(hi) and str(hi[i]).strip()
                     else l for i, l in enumerate(lines)]
        if not lines:
            lines = [script.get("topic", "watch")]
        slots = slot_times(lines, total_dur)

        # 2) background
        bg_path = pick_bg(mode, bg, rng)
        if not bg_path.is_file():
            print(f"[make_short] No background clip in {ASSETS[mode]}; "
                  f"using procedural gradient (add clips via import_gallery.py).",
                  file=sys.stderr)

        # 3) captions
        ass_path: Optional[Path] = None
        cap_pngs: list[Path] = []
        header: Optional[Path] = None
        if captions == "hindi":
            cap_pngs = render_caption_pngs(lines, mode, workdir / "caps")
            header = render_header_png(mode, workdir)
        else:
            ass_path = workdir / "captions.ass"
            write_ass(lines, slots, mode, ass_path)
            header = render_header_png(mode, workdir)

        # 4) bgm
        bgm_path: Optional[Path] = None
        if use_bgm:
            bgm_path = BGM[mode]
            if not bgm_path.is_file():
                print(f"[make_short] BGM {bgm_path.name} missing; rendering "
                      f"without music bed (drop an mp3 into assets/bgm/).",
                      file=sys.stderr)
                bgm_path = None

        # 5) encode
        name = out_name or f"{mode}-{time.strftime('%Y%m%d-%H%M%S')}-" \
            f"{script.get('script_id', uuid.uuid4().hex[:6])}"
        name = re.sub(r"[^\w.\-]+", "_", name).strip("_")
        out_mp4 = OUT_DIR / f"{name}.mp4"

        cmd = build_ffmpeg(mode, bg_path, nar_path, bgm_path, cap_pngs, slots,
                           total_dur, out_mp4, workdir, header, ass_path)
        print(f"[make_short] Encoding {name} ({mode}, {captions} captions, "
              f"{total_dur:.1f}s)...")
        proc = subprocess.run(cmd, stdout=subprocess.DEVNULL,
                              stderr=subprocess.PIPE)
        if proc.returncode != 0:
            raise RuntimeError(
                f"ffmpeg failed ({proc.returncode}):\n"
                f"{proc.stderr.decode(errors='replace')[-1200:]}")

        # 6) sidecar .txt (Title / Description / Hashtags)
        out_txt = out_mp4.with_suffix(".txt")
        out_txt.write_text(
            f"Title: {script.get('youtube_title', name)}\n\n"
            f"Description:\n{script.get('youtube_description', '').strip()}\n\n"
            f"Hashtags: {' '.join(script.get('hashtags', []))}\n",
            encoding="utf-8")

        size_mb = out_mp4.stat().st_size / 1e6
        print(f"[make_short] Done: {out_mp4} ({size_mb:.1f} MB) + {out_txt.name}")
        _export(out_mp4, out_txt)
        return out_mp4, out_txt
    finally:
        if not keep_temp:
            shutil.rmtree(workdir, ignore_errors=True)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--script", required=True,
                    help="Script JSON produced by script_writer.py")
    ap.add_argument("--mode", choices=("myth", "meme"),
                    help="Override the script's mode (affects look + BGM)")
    ap.add_argument("--bg", help="Background video file (default: random from "
                                 "assets/myth/ or assets/memes/, gradient if empty)")
    ap.add_argument("--captions", choices=("hindi", "hinglish"), default="hindi",
                    help="hindi = Devanagari captions, hinglish = romaji captions")
    ap.add_argument("--no-bgm", action="store_true",
                    help="Skip the music bed")
    ap.add_argument("--keep-temp", action="store_true")
    ap.add_argument("--out-name", help="Output base name (without extension)")
    ap.add_argument("--seed", type=int, help="Background-clip RNG seed")
    args = ap.parse_args(argv)

    with open(args.script, encoding="utf-8") as fh:
        script = json.load(fh)

    make_short(
        script,
        mode=args.mode,
        bg=args.bg,
        captions=args.captions,
        use_bgm=not args.no_bgm,
        keep_temp=args.keep_temp,
        out_name=args.out_name,
        seed=args.seed,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
