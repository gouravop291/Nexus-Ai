"""Narration engine: ElevenLabs (primary) -> edge-tts -> gTTS -> silent.

Designed for Hindi (Devanagari) narration. Order of precedence:

1. ElevenLabs  — best quality. Uses `ELEVENLABS_API_KEY`,
   `ELEVENLABS_VOICE_ID` (accepts a friendly name like "Ayush M" which is
   auto-resolved to a voice_id via GET /v1/voices) and `ELEVENLABS_MODEL_ID`
   (default `eleven_multilingual_v2`, which speaks Hindi). Falls through on
   missing key, HTTP error, or quota exhaustion (429).
2. edge-tts     — free Microsoft neural voices. Picks a Hindi voice
   (`hi-IN-MadhurNeural` for the male "Ayush" feel, or
   `hi-IN-SwaraNeural`). No API key needed; only needs the network.
3. gTTS         — Google's free endpoint, English-only in practice. Used as
   a last network fallback so a silent video is never produced when
   *something* is reachable.
4. Silent       — if none of the above produce audio, writes a silent track
   of estimated length and the pipeline keeps moving.

Every function here returns a dict with `ok`, `engine`, `duration` and, on
failure, `reason`. Callers can log exactly which engine ran.
"""

from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path
from typing import Optional

import sys
import requests

from config.config import get_config

_ELEVEN = "https://api.elevenlabs.io"

# Hindi edge-tts voices, in preference order.
_EDGE_HINDI_VOICES = [
    "hi-IN-MadhurNeural",   # male, closest to an "Ayush M" default
    "hi-IN-SwaraNeural",    # female
]


# ---------------------------------------------------------------------------
# ElevenLabs
# ---------------------------------------------------------------------------

def _resolve_elevenlabs_voice(api_key: str, voice_id_or_name: str) -> Optional[str]:
    """Return a voice_id. If `voice_id_or_name` is already an ElevenLabs
    voice id (starts with `21m00`-style 32 hex chars, or is `alloy`/`peter`/
    `amy`/`elli`/`ada`), return it as-is. Otherwise treat it as a friendly
    name and look it up via GET /v1/voices."""
    if voice_id_or_name in ("alloy", "peter", "amy", "elli", "ada"):
        return voice_id_or_name
    # ElevenLabs voice ids are 20-24 char alphanumeric tokens.
    if 18 <= len(voice_id_or_name) <= 24 and voice_id_or_name.isalnum():
        return voice_id_or_name

    want = voice_id_or_name.strip().lower()
    if not want:
        return None
    resp = requests.get(
        f"{_ELEVEN}/v1/voices",
        headers={"xi-api-key": api_key},
        timeout=30,
    )
    if resp.status_code != 200:
        print(f"[tts] voice lookup HTTP {resp.status_code}: "
              f"{resp.text[:200]}", file=sys.stderr)
        return None
    voices = (resp.json() or {}).get("voices", [])
    # Exact-name match first.
    for v in voices:
        if str(v.get("name", "")).lower() == want:
            return v.get("voice_id")
    # Substring match (e.g. "Ayush M" -> a voice named "Ayush M").
    for v in voices:
        if want in str(v.get("name", "")).lower():
            return v.get("voice_id")
    print(f"[tts] No ElevenLabs voice matches {voice_id_or_name!r}; "
          f"{len(voices)} voices available. Skipping ElevenLabs.",
          file=sys.stderr)
    return None


def _elevenlabs(text: str, out_path: Path) -> dict:
    cfg = get_config()
    api_key = cfg.elevenlabs_api_key
    if not api_key:
        return {"ok": False, "engine": "elevenlabs",
                "reason": "ELEVENLABS_API_KEY not set"}

    voice_id = _resolve_elevenlabs_voice(api_key, cfg.elevenlabs_voice_id)
    if not voice_id:
        return {"ok": False, "engine": "elevenlabs",
                "reason": f"could not resolve voice "
                           f"{cfg.elevenlabs_voice_id!r}"}

    model_id = cfg.elevenlabs_model_id or "eleven_multilingual_v2"
    resp = requests.post(
        f"{_ELEVEN}/v1/text-to-speech/{voice_id}",
        headers={"xi-api-key": api_key, "Content-Type": "application/json"},
        json={
            "text": text,
            "model_id": model_id,
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.75},
            "output_format": "mp3_44khz_128kbps",
        },
        timeout=90,
    )
    if resp.status_code == 429:
        return {"ok": False, "engine": "elevenlabs",
                "reason": "quota/rate limit (HTTP 429)"}
    if resp.status_code != 200:
        return {"ok": False, "engine": "elevenlabs",
                "reason": f"HTTP {resp.status_code}: {resp.text[:200]}"}

    out_path.write_bytes(resp.content)
    dur = _probe_duration(out_path)
    if dur and dur > 0.3:
        return {"ok": True, "engine": "elevenlabs", "duration": dur,
                "voice_id": voice_id, "model_id": model_id}
    return {"ok": False, "engine": "elevenlabs", "reason": "empty audio"}


# ---------------------------------------------------------------------------
# edge-tts
# ---------------------------------------------------------------------------

def _edge_tts(text: str, out_path: Path) -> dict:
    """Write an edge-tts mp3 using a Hindi neural voice. Returns a dict."""
    try:
        import asyncio
        import edge_tts
    except ImportError:
        return {"ok": False, "engine": "edge-tts",
                "reason": "edge-tts not installed (pip install edge-tts)"}

    voice = _EDGE_HINDI_VOICES[0]
    try:
        async def _synth() -> None:
            communicate = edge_tts.Communicate(text, voice)
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio":
                    out_path.open("ab").write(chunk["data"])
        asyncio.run(_synth())
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "engine": "edge-tts",
                "reason": f"{exc}"}

    dur = _probe_duration(out_path)
    if dur and dur > 0.3:
        return {"ok": True, "engine": "edge-tts", "duration": dur,
                "voice": voice}
    return {"ok": False, "engine": "edge-tts", "reason": "empty audio"}


# ---------------------------------------------------------------------------
# gTTS (English-ish fallback; used only when no Hindi TTS is reachable)
# ---------------------------------------------------------------------------

def _gtts(text: str, out_path: Path) -> dict:
    try:
        from gtts import gTTS
    except ImportError:
        return {"ok": False, "engine": "gTTS", "reason": "gTTS not installed"}
    try:
        gTTS(text=text, lang="en").save(str(out_path))
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "engine": "gTTS", "reason": f"{exc}"}
    dur = _probe_duration(out_path)
    if dur and dur > 0.3:
        return {"ok": True, "engine": "gTTS", "duration": dur}
    return {"ok": False, "engine": "gTTS", "reason": "empty audio"}


# ---------------------------------------------------------------------------
# Probe / silent helpers
# ---------------------------------------------------------------------------

def _probe_duration(path: Path) -> float:
    cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration",
           "-of", "default=noprint_wrappers=1:nokey=1", str(path)]
    try:
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL)
        return float(out.decode().strip())
    except (subprocess.SubprocessError, ValueError, FileNotFoundError):
        return 0.0


def silent_track(out_path: Path, duration: float) -> dict:
    cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i",
           "anullsrc=r=44100:cl=stereo",
           "-t", f"{duration:.2f}", "-c:a", "libmp3lame", "-q:a", "8",
           str(out_path)]
    try:
        subprocess.run(cmd, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"ok": True, "engine": "silent", "duration": duration}
    except (subprocess.SubprocessError, FileNotFoundError) as exc:
        return {"ok": False, "engine": "silent", "reason": str(exc)}


# ---------------------------------------------------------------------------
# Public entrypoint
# ---------------------------------------------------------------------------

def synth_narration(text: str, out_path: Path,
                    target_duration: int = 35) -> dict:
    """Run the TTS cascade for `text` into `out_path`.

    Returns a dict:
        ok          bool
        engine      "elevenlabs" | "edge-tts" | "gTTS" | "silent"
        duration    float (seconds of real audio, or estimated when silent)
        voice_id / voice / reason    (engine-specific details)
    """
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if out_path.exists():
        out_path.unlink()

    text = (text or "").strip() or "Shorts."
    est_dur = min(max(len(text.split()) / 9.0, 8.0), 60.0)

    # 1) ElevenLabs
    r = _elevenlabs(text, out_path)
    if r["ok"]:
        print(f"[tts] ElevenLabs ok ({r.get('voice_id')} / "
              f"{r.get('model_id')}), {r['duration']:.1f}s")
        return r
    print(f"[tts] ElevenLabs failed ({r.get('reason')}); trying edge-tts.")

    # 2) edge-tts
    r = _edge_tts(text, out_path)
    if r["ok"]:
        print(f"[tts] edge-tts ok ({r.get('voice')}), {r['duration']:.1f}s")
        return r
    print(f"[tts] edge-tts failed ({r.get('reason')}); trying gTTS.")

    # 3) gTTS
    r = _gtts(text, out_path)
    if r["ok"]:
        print(f"[tts] gTTS ok, {r['duration']:.1f}s")
        return r
    print(f"[tts] gTTS failed ({r.get('reason')}); falling back to silent "
          f"track.")

    # 4) Silent
    return silent_track(out_path, est_dur)
