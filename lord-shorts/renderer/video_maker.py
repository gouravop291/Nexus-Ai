"""Vertical Shorts renderer: 1080x1920 .mp4 with synced captions.

Primary engine is Pillow (frames) + ffmpeg (libx264 + aac muxing). Frames
are piped raw into ffmpeg via stdin, so nothing large touches disk.
moviepy is supported as an optional alternate engine (`--engine moviepy`)
for desktop users who prefer it.

Narration is produced with gTTS. If the network / TTS endpoint is
unreachable, the renderer falls back to a silent track of estimated
duration so the pipeline still produces a playable .mp4.

CLI:
    python renderer/video_maker.py path/to/script.json
    python renderer/video_maker.py script.json --keep-temp --export-downloads
    python renderer/video_maker.py script.json --bgm music.mp3 --engine moviepy
"""

from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFont, ImageFilter

# Make the project root importable when this module is run directly.
_ROOT = str(Path(__file__).resolve().parent.parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from config.config import get_config  # noqa: E402
from renderer import animations  # noqa: E402

W, H = 1080, 1920
FPS = 30

# Safe margins so text stays clear of the YouTube Shorts UI:
#   top:  channel + search overlay   bottom: title/likes/description
#   right: action rail (like/sub/share)
SAFE_TOP = 240
SAFE_BOTTOM = 460
SAFE_RIGHT = 190
SAFE_LEFT = 90

# Rich dark palette pairs (top colour, bottom colour, accent colour).
PALETTES = [
    ((10, 16, 46), (42, 26, 110), (255, 205, 70)),    # navy -> indigo, gold
    ((10, 12, 18), (90, 20, 40), (255, 120, 120)),    # charcoal -> crimson
    ((4, 34, 36), (18, 76, 80), (120, 255, 220)),     # deep teal, cyan
    ((8, 4, 24), (74, 26, 110), (200, 140, 255)),     # black -> violet
    ((16, 20, 32), (60, 40, 20), (255, 170, 90)),     # slate -> amber
    ((24, 8, 28), (90, 26, 74), (255, 150, 200)),     # wine -> magenta
]


_FONT_CACHE: dict[tuple, ImageFont.ImageFont] = {}


def find_font(bold: bool = True, size: int = 96, hindi: bool = True) -> ImageFont.ImageFont:
    """Locate a usable TTF on Termux, Linux, or macOS; fall back to default.

    For Hindi (Devanagari) text we prefer a Devanagari-capable font first —
    the Noto Sans Devanagari variable font bundled in data/fonts/ — so
    matras (vowel signs) and conjuncts render as connected glyphs instead
    of broken tofu boxes. Falls back to DejaVu (which has no Devanagari
    coverage) only when the Noto font is missing.

    Results are cached per (path, size, weight) so the frame loop never
    re-loads TTFs.
    """
    from config.config import get_config
    root_fonts = get_config().data_dir / "fonts"
    noto_bold = root_fonts / "NotoSansDevanagari-VF.ttf"
    candidates = []
    if hindi:
        candidates += [
            str(noto_bold),
            str(root_fonts / "NotoSansDevanagari-Bold.ttf"),
            str(root_fonts / "NotoSansDevanagari-Regular.ttf"),
        ]
    candidates += [
        "/data/data/com.termux/files/usr/share/fonts/TTF/"
        + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
        "/usr/share/fonts/truetype/dejavu/"
        + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
        "/usr/share/fonts/dejavu/"
        + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
        "/usr/share/fonts/dejavu-sans/"
        + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
        "/usr/share/fonts/liberation-sans/LiberationSans-"
        + ("Bold" if bold else "Regular") + ".ttf",
        "/System/Library/Fonts/Supplemental/Arial "
        + ("Bold" if bold else "") + ".ttf",
        "/Library/Fonts/Arial " + ("Bold" if bold else "") + ".ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
    ]
    for path in candidates:
        key = (path, size, bold)
        if key in _FONT_CACHE:
            return _FONT_CACHE[key]
        try:
            font = ImageFont.truetype(path, size)
        except OSError:
            continue
        # Noto variable fonts: pick a heavy weight for captions, a medium
        # one for the header card, via the wght axis.
        try:
            font.set_variation_by_axes([100, 700 if bold else 500])
        except Exception:  # noqa: BLE001 - non-variable fonts have no axes
            pass
        _FONT_CACHE[key] = font
        return font
    print(f"[video_maker] WARNING: no TTF found; using PIL default bitmap "
          f"font (small). Install a Devanagari font for clean Hindi.",
          file=sys.stderr)
    return ImageFont.load_default()


def _gradient(w: int, h: int, top: tuple, bottom: tuple) -> Image.Image:
    """Vertical linear gradient: build a 1px-wide bar, resize to full width.

    Resizing in C (Pillow) is orders of magnitude faster than writing
    every pixel in pure Python, which matters on Termux/Android.
    """
    bar = Image.new("RGB", (1, h))
    px = bar.load()
    tr, tg, tb = top
    br, bg, bb = bottom
    span = max(h - 1, 1)
    for y in range(h):
        f = y / span
        px[0, y] = (
            int(tr + (br - tr) * f),
            int(tg + (bg - tg) * f),
            int(tb + (bb - tb) * f),
        )
    return bar.resize((w, h), Image.BILINEAR)


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font, max_width: int) -> list[str]:
    words = text.split()
    lines, cur = [], ""
    for word in words:
        candidate = f"{cur} {word}".strip()
        if draw.textlength(candidate, font=font) <= max_width:
            cur = candidate
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


# ---------------------------------------------------------------------------
# Narration (ElevenLabs -> edge-tts -> gTTS -> silent cascade)
# ---------------------------------------------------------------------------

def make_narration(
    script: dict, out_path: Path, target_duration: int
) -> tuple[float, dict]:
    """Generate narration audio via the TTS cascade.

    Returns (duration_seconds, tts_result). The cascade (in renderer/tts.py)
    tries ElevenLabs (Hindi, Ayush M voice) first, then edge-tts Hindi, then
    gTTS, and finally a silent track — so the pipeline never hard-fails.
    """
    from renderer.tts import synth_narration

    text = script.get("narration_script", "").strip()
    if not text:
        text = script.get("topic", "Shorts.")
    est_dur = min(max(len(text.split()) / 9.0, 8.0), 60.0)

    result = synth_narration(text, out_path, target_duration)
    duration = result.get("duration") or est_dur
    script["_tts_engine"] = result.get("engine", "unknown")
    return duration, result


def probe_duration(path: Path) -> float:
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path),
    ]
    try:
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL)
        return float(out.decode().strip())
    except (subprocess.SubprocessError, ValueError, FileNotFoundError):
        return 0.0


def _silent_track(out_path: Path, duration: float) -> float:
    cmd = [
        "ffmpeg", "-y", "-f", "lavfi",
        f"-i", f"anullsrc=r=44100:cl=stereo",
        "-t", f"{duration:.2f}", "-c:a", "libmp3lame", "-q:a", "8",
        str(out_path),
    ]
    try:
        subprocess.run(cmd, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f"[video_maker] Silent narration track of {duration:.1f}s "
              f"written (TTS unavailable).", file=sys.stderr)
    except (subprocess.SubprocessError, FileNotFoundError) as exc:
        print(f"[video_maker] Could not create silent track: {exc}",
              file=sys.stderr)
    return duration


# ---------------------------------------------------------------------------
# Segments: split on-screen lines into timed beats
# ---------------------------------------------------------------------------

@dataclass
class Segment:
    text: str
    start: float
    end: float
    palette_idx: int
    anim_style: str = "kinetic_type"
    motion: str = "zoom_in"
    sfx: str = "whoosh"
    visual_theme: str = ""


def _scene_lists(script: dict, n: int) -> tuple[list, list, list, list]:
    """Fetch the four per-scene arrays, padded/truncated to exactly `n`."""
    def _get(key: str, default: str) -> list:
        v = script.get(key)
        if not isinstance(v, list):
            v = [str(v)] if v not in (None, "") else []
        out = []
        for i in range(n):
            out.append(str(v[i]) if i < len(v) else default)
        return out
    return (_get("anim_style", "kinetic_type"), _get("motion", "zoom_in"),
            _get("sfx", "whoosh"), _get("visual_theme", ""))


def build_segments(script: dict, total_duration: float) -> list[Segment]:
    lines = [l for l in (script.get("on_screen_lines") or []) if l.strip()]
    if not lines:
        lines = [s for s in script.get("narration_script", "").split(". ") if s]
    if not lines:
        lines = [script.get("topic", "Watch till the end")]

    anims, motions, sfxs, themes = _scene_lists(script, len(lines))

    weights = [max(len(l.split()), 3) for l in lines]
    total_w = sum(weights)
    segments, cursor = [], 0.0
    for i, (line, w) in enumerate(zip(lines, weights)):
        share = (w / total_w) * total_duration
        seg_dur = max(share, 1.6)
        segments.append(Segment(
            text=line,
            start=cursor,
            end=cursor + seg_dur,
            palette_idx=i,
            anim_style=anims[i],
            motion=motions[i],
            sfx=sfxs[i],
            visual_theme=themes[i],
        ))
        cursor += seg_dur
    # Normalize so the last segment ends exactly at total_duration.
    scale = total_duration / cursor if cursor > 0 else 1.0
    cursor = 0.0
    for seg in segments:
        seg.start = cursor
        cursor = cursor + (seg.end - seg.start) * scale
        seg.end = cursor
    return segments


# ---------------------------------------------------------------------------
# Frame drawing
# ---------------------------------------------------------------------------

def _ease_out_cubic(x: float) -> float:
    return 1.0 - (1.0 - x) ** 3


def _draw_frame(scene, segments: list[Segment], seg_idx: int, t_in_seg: float,
                seg_dur: float, hook_text: str, topic_text: str,
                fallback_bg: Image.Image, w: int, h: int) -> Image.Image:
    """Composite a captioned frame.

    `scene` is a pre-baked `animations.Scene` (style/motion/accent specific);
    its caption-free background is drawn first, then crisp Devanagari captions
    with an active-phrase highlight and the channel chrome are overlaid.
    """
    seg = segments[seg_idx]
    progress = t_in_seg / max(seg_dur, 0.1)
    accent = scene.accent

    # Style-specific animated background (fall back to the plain gradient if a
    # scene's layers failed to bake).
    frame = animations.frame_for_scene(scene, progress, fallback_bg).convert("RGBA")

    draw = ImageDraw.Draw(frame, "RGBA")

    # Fade in/out for text opacity.
    fade = 0.35
    alpha = int(255 * max(0.0, min((t_in_seg / fade), 1.0,
                                   ((seg_dur - t_in_seg) / fade), 1.0)))

    # Header card: topic, top-left, small.
    header_font = find_font(bold=False, size=40)
    topic_lines = _wrap_text(draw, topic_text.upper(), header_font,
                             w - SAFE_LEFT - SAFE_RIGHT - 60)[:2]
    y = SAFE_TOP // 2
    for line in topic_lines:
        draw.text((SAFE_LEFT, y), line, font=header_font,
                  fill=(255, 255, 255, max(alpha // 2, 80)))
        y += 48

    # Hook badge on the very first segment.
    if seg_idx == 0:
        hook_font = find_font(bold=True, size=54)
        hook_lines = _wrap_text(draw, hook_text, hook_font,
                                w - SAFE_LEFT - SAFE_RIGHT)[:2]
        y = SAFE_TOP + 40
        for line in hook_lines:
            tw = draw.textlength(line, font=hook_font)
            draw.rounded_rectangle(
                [SAFE_LEFT - 20, y - 12, SAFE_LEFT - 20 + tw + 40, y + 78],
                radius=18, fill=(*accent, max(alpha, 60)),
            )
            draw.text((SAFE_LEFT, y), line, font=hook_font,
                      fill=(8, 8, 12, 255))
            y += 92

    # --- Main caption card: eased pop-in + slide-up, active phrase accent --
    cap_size = 88
    cap_font = find_font(bold=True, size=cap_size)
    cap_lines = _wrap_text(draw, seg.text, cap_font,
                           w - SAFE_LEFT - SAFE_RIGHT)[:4]
    pop = _ease_out_cubic(min(1.0, t_in_seg / 0.35))
    slide = int(46 * (1 - pop))            # 46px -> 0
    line_h = 150                           # tall enough for Devanagari matras
    block_h = line_h * len(cap_lines)
    cy0 = (h - SAFE_BOTTOM) // 2 - block_h // 2 + slide

    # Which line is "active" at this fraction of the scene drives the
    # highlight sweep across the caption lines.
    active_idx = min(len(cap_lines) - 1, int(progress * len(cap_lines)))

    for i, line in enumerate(cap_lines):
        is_active = (i == active_idx)
        # Per-line pop: each line pops slightly after the previous.
        line_pop = _ease_out_cubic(min(1.0, max(0.0, (t_in_seg - i * 0.05) / 0.3)))
        line_scale = 0.85 + 0.15 * line_pop
        fnt = cap_font
        if line_scale < 0.999:
            fnt = find_font(bold=True, size=max(1, int(cap_size * line_scale)))
        tw = draw.textlength(line, font=fnt)
        cx = (w - tw) // 2
        yy = cy0 + i * line_h

        # Active-line highlight: a tall, low-opacity rounded panel BEHIND the
        # text, sized to fully contain Devanagari matras (which hang well
        # below the baseline), plus a bold underline tick on the left edge.
        if is_active:
            draw.rounded_rectangle(
                [cx - 26, yy - 26, cx + tw + 26, yy + cap_size + 70],
                radius=22, fill=(*accent, 46),
            )
            draw.rounded_rectangle(
                [cx - 26, yy + cap_size + 30, cx - 10, yy + cap_size + 54],
                radius=8, fill=(*accent, 235),
            )
        # Heavy shadow keeps Devanagari crisp over busy art.
        for dx, dy in ((5, 6), (-3, -3), (0, 6)):
            draw.text((cx + dx, yy + dy), line, font=fnt,
                      fill=(0, 0, 0, int(alpha * 0.55)))
        fill = (*accent, alpha) if is_active else (255, 255, 255, alpha)
        draw.text((cx, yy), line, font=fnt, fill=fill)

    # Progress dots at the bottom, above the YouTube like rail.
    dot_y = h - SAFE_BOTTOM + 60
    dot_r = 8
    gap = 26
    total_w = gap * len(segments)
    dx0 = (w - total_w) // 2
    for i in range(len(segments)):
        fill = (*accent, 230) if i <= seg_idx else (255, 255, 255, 55)
        draw.ellipse([dx0 + i * gap - dot_r, dot_y - dot_r,
                      dx0 + i * gap + dot_r, dot_y + dot_r], fill=fill)

    return frame.convert("RGB")


def render_frames_ffmpeg(
    script: dict, segments: list[Segment], total_duration: float,
    narration: Path, bgm: Optional[Path], sfx: Optional[Path],
    out_path: Path, w: int, H_: int, fps: int, keep_temp: bool,
) -> None:
    """Pipe Pillow frames into ffmpeg rawvideo, mux with narration (+BGM +SFX)."""
    # One fallback gradient per palette index (used if a scene bake fails).
    bg_cache = {}
    for idx in range(len(PALETTES)):
        top, bottom, _ = PALETTES[idx]
        bg_cache[idx] = _gradient(w, H_, top, bottom)

    # Bake a style-specific Scene for every on-screen segment. Consecutive
    # scenes vary because each uses its own anim_style + motion + palette.
    scenes = []
    for i, seg in enumerate(segments):
        palette = PALETTES[i % len(PALETTES)]
        scenes.append(animations.build_scene(
            style=seg.anim_style,
            motion=seg.motion,
            palette=palette,
            seed=i * 7919 + 13,   # deterministic, distinct per scene
            w=w,
            h=H_,
        ))

    hook = script.get("hook", "")
    topic = script.get("topic", "")
    total_frames = int(round(total_duration * fps))

    # Audio input plan. Input 0 = rawvideo (frames on stdin), 1 = narration.
    # BGM (looped) and SFX (whoosh bed) are added after as needed.
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{w}x{H_}", "-r", str(fps), "-i", "pipe:0",
        "-i", str(narration),
    ]
    audio_inputs: list[tuple[int, float]] = [(1, 1.0)]  # narration
    next_idx = 2
    if bgm is not None and Path(bgm).is_file():
        cmd += ["-stream_loop", "-1", "-i", str(bgm)]
        audio_inputs.append((next_idx, 0.15))
        next_idx += 1
    if sfx is not None:
        cmd += ["-i", str(sfx)]
        audio_inputs.append((next_idx, 0.08))
        next_idx += 1

    if len(audio_inputs) == 1:
        # Narration only: direct map, no filtergraph needed.
        cmd += ["-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k"]
    else:
        parts = ["[0:v]format=yuv420p[v]"]
        labels = []
        for i, (in_idx, vol) in enumerate(audio_inputs):
            parts.append(f"[{in_idx}:a]volume={vol}[s{i}]")
            labels.append(f"[s{i}]")
        parts.append(
            "".join(labels) +
            f"amix=inputs={len(audio_inputs)}:duration=first:"
            f"normalize=0:dropout_transition=0[a]"
        )
        cmd += ["-filter_complex", ";".join(parts),
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k"]
    cmd += ["-t", f"{total_duration:.2f}", "-movflags", "+faststart",
            str(out_path)]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        for f_idx in range(total_frames):
            t = f_idx / fps
            seg_idx = next(
                (i for i in reversed(range(len(segments)))
                 if t >= segments[i].start),
                len(segments) - 1,
            )
            seg_dur = max(segments[seg_idx].end - segments[seg_idx].start, 0.1)
            scene = scenes[seg_idx]
            fallback = bg_cache[segments[seg_idx].palette_idx % len(PALETTES)]
            frame = _draw_frame(scene, segments, seg_idx,
                                t - segments[seg_idx].start, seg_dur,
                                hook, topic, fallback, w, H_)
            proc.stdin.write(frame.tobytes())
            if f_idx % 90 == 0:
                print(f"\r[video_maker] frame {f_idx}/{total_frames} "
                      f"({100 * f_idx // total_frames}%)",
                      end="", file=sys.stderr, flush=True)
        proc.stdin.close()
    except BrokenPipeError:
        _, err = proc.communicate()
        raise RuntimeError(
            f"ffmpeg died early (broken pipe). stderr: "
            f"{err.decode(errors='replace')[:800]}"
        )
    _, err = proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(
            f"ffmpeg failed (exit {proc.returncode}): "
            f"{err.decode(errors='replace')[:800]}"
        )
    print(f"\r[video_maker] encoded {total_frames} frames -> {out_path}",
          file=sys.stderr, flush=True)
    if not keep_temp:
        print("\n", end="", file=sys.stderr)


def _blend(buf: list, start: int, samples: list, gain: float) -> None:
    total = len(buf)
    for i, s in enumerate(samples):
        idx = start + i
        if idx >= total:
            break
        buf[idx] += s * gain


def _sfx_samples(kind: str, sr: int, rng: random.Random) -> tuple[list, float]:
    """Return (samples, gain) for a subtle transition SFX.

    Kept deliberately short + quiet (mixed at ~0.08) so it reads as a
    'polish' layer under the narration, never a distraction.
    """
    import math

    if kind == "pop":
        n = int(0.08 * sr)
        f0 = 520.0
        out = [math.sin(2 * math.pi * f0 * i / sr) *
               math.exp(-i / (n * 0.18)) for i in range(n)]
        return out, 0.5
    if kind == "boom":
        n = int(0.45 * sr)
        f0 = 82.0
        out = [math.sin(2 * math.pi * f0 * i / sr) *
               math.exp(-i / (n * 0.32)) for i in range(n)]
        return out, 0.7
    if kind == "riser":
        n = int(0.6 * sr)
        out = [math.sin(2 * math.pi * (320 + 700 * i / n) * i / sr) *
               (i / n) ** 1.5 * 0.4 for i in range(n)]
        return out, 0.5
    # whoosh (default): band-pass-ish filtered noise with a fast-rise env.
    n = int(0.22 * sr)
    prev = 0.0
    out = []
    for i in range(n):
        white = rng.uniform(-1.0, 1.0)
        prev = prev * 0.9 + 0.1 * white      # low-pass the white noise
        env = math.sin((i / n) * math.pi) ** 1.5
        out.append(prev * env)
    return out, 0.7


def _build_sfx_wav(segments: list[Segment], total_duration: float,
                   out_wav: Path, sr: int = 44100) -> bool:
    """Render a subtle per-scene transition-SFX bed.

    Each scene's declared ``sfx`` type (whoosh / pop / boom / riser / none)
    is synthesized in pure Python via the stdlib ``wave`` module and blended
    at that scene's start time, so the audio accents match the visual cuts.
    Returns False (writes nothing) when no scene requests a sound.
    """
    import random
    import wave

    total = int(total_duration * sr)
    buf = [0.0] * total
    rng = random.Random(1234)  # deterministic

    any_sfx = False
    for seg in segments:
        kind = (seg.sfx or "whoosh").strip().lower()
        if kind not in ("whoosh", "pop", "boom", "riser"):
            continue
        any_sfx = True
        samples, gain = _sfx_samples(kind, sr, rng)
        _blend(buf, int(seg.start * sr), samples, gain)

    if not any_sfx:
        return False

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    frames = bytearray()
    for sample in buf:
        v = max(-1.0, min(1.0, sample))
        frames += struct.pack("<h", int(v * 32767))
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(bytes(frames))
    return True


def _moviepy_concat(clip_list):
    """Resolve the concatenate_videoclips symbol across moviepy 1.x/2.x."""
    global _CONCAT_SHIM
    if _CONCAT_SHIM is not None:
        return _CONCAT_SHIM(clip_list)
    try:
        from moviepy.editor import concatenate_videoclips as concat
    except ImportError:
        try:
            from moviepy.video.composite_video_clip import concatenate as concat
        except ImportError as exc:
            raise SystemExit(
                f"moviepy is installed but its video API is not importable "
                f"({exc}). Install `moviepy` with matching numpy, or use "
                f"--engine ffmpeg."
            )
    _CONCAT_SHIM = concat
    return concat(clip_list)


_CONCAT_SHIM = None


def render_frames_moviepy(
    script: dict, segments: list[Segment], total_duration: float,
    narration: Path, bgm: Optional[Path], out_path: Path,
    w: int, H_: int, fps: int, keep_temp: bool,
) -> None:
    """Desktop-oriented engine using moviepy (optional dependency)."""
    try:
        import moviepy  # noqa: F401
        try:
            from moviepy.editor import AudioFileClip, ImageClip, CompositeAudioClip, CompositeVideoClip
        except ImportError:
            # moviepy >= 2.0 moved symbols out of the .editor shim.
            from moviepy.audio.io.AudioTools import AudioFileClip
            from moviepy.video.VideoClip import ImageClip
            from moviepy.audio.AudioClip import CompositeAudioClip
            from moviepy.video.composite_video_clip import CompositeVideoClip
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(
            f"moviepy engine unavailable ({exc}). Use the default --engine ffmpeg "
            f"or `pip install moviepy` (and `pkg install python-numpy` on Termux)."
        )

    audio = AudioFileClip(str(narration))
    final_audio = audio
    if bgm and Path(bgm).exists():
        bgm_clip = AudioFileClip(str(bgm)).volumex(0.15)
        if hasattr(bgm_clip, "loop"):
            bgm_clip = bgm_clip.loop(duration=total_duration)
        final_audio = CompositeAudioClip([audio, bgm_clip])

    hook = script.get("hook", "")
    topic = script.get("topic", "")
    clip_list = []
    for i, seg in enumerate(segments):
        dur = max(seg.end - seg.start, 1.6)
        palette = PALETTES[seg.palette_idx % len(PALETTES)]
        static_bg = _gradient(w, H_, *palette[:2])
        scene = animations.build_scene(
            style=seg.anim_style, motion=seg.motion, palette=palette,
            seed=i * 7919 + 13, w=w, h=H_,
        )
        # A moviepy clip is a single static frame: render at mid-progress so
        # the style's signature elements are visible (bars half-filled, etc.).
        seg_frame = _draw_frame(
            scene, segments, i, dur / 2.0, dur, hook, topic, static_bg,
            w, H_,
        )
        clip_list.append(ImageClip(seg_frame, duration=dur))

    video = CompositeVideoClip(_moviepy_concat(clip_list)).set_duration(total_duration)
    video.audio = final_audio

    kwargs = dict(
        fps=fps, codec="libx264", audio_codec="aac",
        preset="veryfast", logger=None,
    )
    # moviepy >= 2.0 removed `audio_bitrate`; keep a portable subset.
    kwargs["temp_audiofile"] = str(out_path.with_suffix(".tmp.m4a"))
    kwargs["remove_temp"] = not keep_temp
    try:
        video.write_videofile(str(out_path), **kwargs)
    except (TypeError, AttributeError) as exc:
        # Older moviepy: temp_audiofile kwarg differs; retry with minimum kwargs.
        kwargs.pop("temp_audiofile", None)
        kwargs.pop("remove_temp", None)
        video.write_videofile(str(out_path), **kwargs)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def render_video(
    script: dict,
    out_path: Optional[Path] = None,
    bgm: Optional[Path] = None,
    keep_temp: bool = False,
    engine: str = "ffmpeg",
    export_downloads: bool = False,
) -> Path:
    """Render `script` (dict) to a 1080x1920 .mp4. Returns the output path."""
    cfg = get_config()
    w, H_ = script.get("video_width", cfg.video_width), \
        script.get("video_height", cfg.video_height)
    w, H_ = int(w), int(H_)
    fps = int(script.get("video_fps", cfg.video_fps))

    workdir = cfg.data_dir / "tmp" / f"{script.get('script_id', uuid.uuid4().hex[:8])}"
    workdir.mkdir(parents=True, exist_ok=True)

    narration_path = workdir / "narration.mp3"
    print(f"[video_maker] Narrating ({script.get('source', 'unknown')})...")
    narration_dur, tts_result = make_narration(
        script, narration_path, cfg.target_duration
    )
    total_duration = narration_dur + 0.4  # small tail for clean audio end

    segments = build_segments(script, total_duration)
    print(f"[video_maker] {len(segments)} caption segments over "
          f"{total_duration:.1f}s")

    # Per-scene transition SFX bed (skipped for the moviepy path).
    sfx_path = None
    style_names = ", ".join(dict.fromkeys(s.anim_style for s in segments))
    print(f"[video_maker] Anim styles: {style_names}")
    if engine == "ffmpeg":
        sfx_candidate = workdir / "sfx.wav"
        if _build_sfx_wav(segments, total_duration, sfx_candidate):
            sfx_path = sfx_candidate
            print(f"[video_maker] Generated per-scene transition SFX bed.")

    out_path = Path(out_path) if out_path else cfg.output_dir / (
        f"short-{time.strftime('%Y%m%d-%H%M%S')}-{script.get('script_id', '')}.mp4"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)

    bgm_path = Path(bgm).expanduser() if bgm else None
    if bgm_path is None and cfg.bgm_path and cfg.bgm_path.is_file():
        bgm_path = cfg.bgm_path
    # A missing / directory BGM must be treated as "no music bed".
    if bgm_path is not None and not Path(bgm_path).is_file():
        print(f"[video_maker] BGM {bgm_path} is not a file; ignoring it.",
              file=sys.stderr)
        bgm_path = None

    print(f"[video_maker] Rendering (engine={engine})...")
    if engine == "moviepy":
        render_frames_moviepy(script, segments, total_duration,
                              narration_path, bgm_path, out_path,
                              w, H_, fps, keep_temp)
    else:
        render_frames_ffmpeg(script, segments, total_duration,
                             narration_path, bgm_path, sfx_path,
                             out_path, w, H_, fps, keep_temp)

    if not keep_temp:
        shutil.rmtree(workdir, ignore_errors=True)

    size_mb = out_path.stat().st_size / 1e6 if out_path.exists() else 0
    print(f"[video_maker] Done: {out_path} ({size_mb:.1f} MB)")

    if export_downloads:
        export = _export_to_downloads(out_path, cfg)
        if export:
            print(f"[video_maker] Exported copy -> {export}")
    return out_path


def _export_to_downloads(out_path: Path, cfg) -> Optional[Path]:
    dest_root = cfg.export_dir
    if dest_root in (Path(""), Path(".")):
        return None
    try:
        dest_root.mkdir(parents=True, exist_ok=True)
        dest = dest_root / out_path.name
        shutil.copy2(out_path, dest)
        return dest
    except OSError as exc:
        print(
            f"[video_maker] Could not export to {dest_root} ({exc}). "
            f"On Android, run `termux-setup-storage` once to grant "
            f"shared-storage access, or pass a valid EXPORT_DIR in .env.",
            file=sys.stderr,
        )
        return None


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("script", help="Path to a script JSON file")
    parser.add_argument("--out", help="Output .mp4 path (default: output/)")
    parser.add_argument("--bgm", help="Local audio bed (mp3/wav) to mix under narration")
    parser.add_argument("--keep-temp", action="store_true",
                        help="Keep intermediate frames/audio in data/tmp/")
    parser.add_argument("--engine", choices=("ffmpeg", "moviepy"), default="ffmpeg")
    parser.add_argument("--export-downloads", action="store_true",
                        help="Also copy the mp4 to the configured EXPORT_DIR")
    args = parser.parse_args(argv)

    with open(args.script, "r", encoding="utf-8") as fh:
        script = json.load(fh)

    render_video(
        script,
        out_path=Path(args.out) if args.out else None,
        bgm=Path(args.bgm) if args.bgm else None,
        keep_temp=args.keep_temp,
        engine=args.engine,
        export_downloads=args.export_downloads,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
