"""Central configuration loader for lord-shorts.

Loads environment variables from the project `.env` file (if present) via
python-dotenv, then exposes validated defaults for every setting the pipeline
needs. Modules should import from here instead of reading os.environ
directly, so behaviour stays identical on Termux/Android and desktop.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - dotenv is a hard requirement
    load_dotenv = None

# Project root is the parent of this file's directory (config/ -> lord-shorts/).
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if load_dotenv is not None:
    load_dotenv(PROJECT_ROOT / ".env")

DEFAULT_MODEL = "gpt-4o-mini"


def _env(name: str, default: str = "") -> str:
    val = os.environ.get(name)
    return val.strip() if val and val.strip() else default


def _env_int(name: str, default: int) -> int:
    raw = _env(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _env_bool(name: str, default: bool = False) -> bool:
    raw = _env(name, "1" if default else "0")
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_list(name: str, default: Optional[list] = None) -> list:
    raw = _env(name)
    if not raw:
        return list(default or [])
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass
class Config:
    project_root: Path = PROJECT_ROOT
    output_dir: Path = PROJECT_ROOT / "output"
    data_dir: Path = PROJECT_ROOT / "data"
    history_file: Path = PROJECT_ROOT / "data" / "history.json"
    log_file: Path = PROJECT_ROOT / "data" / "pipeline.log"

    freellm_api_key: str = field(default_factory=lambda: _env("FREELLM_API_KEY"))
    freellm_api_url: str = field(default_factory=lambda: _env("FREELLM_API_URL"))
    freellm_model: str = field(default_factory=lambda: _env("FREELLM_MODEL", DEFAULT_MODEL))

    fallback_api_key: str = field(default_factory=lambda: _env("FREELLM_FALLBACK_API_KEY"))
    fallback_api_url: str = field(default_factory=lambda: _env("FREELLM_FALLBACK_API_URL"))
    fallback_model: str = field(default_factory=lambda: _env("FREELLM_FALLBACK_MODEL"))

    # ElevenLabs narration (primary TTS). Falls back to edge-tts then gTTS
    # when the key / network is unavailable or quota is exhausted.
    elevenlabs_api_key: str = field(default_factory=lambda: _env("ELEVENLABS_API_KEY"))
    elevenlabs_voice_id: str = field(default_factory=lambda: _env("ELEVENLABS_VOICE_ID"))
    elevenlabs_model_id: str = field(
        default_factory=lambda: _env("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")
    )

    # FORCE_HINDI=1 makes every generated script / caption / title natural
    # conversational Hindi regardless of the input language.
    force_hindi: bool = field(default_factory=lambda: _env_bool("FORCE_HINDI", True))

    default_privacy: str = field(default_factory=lambda: _env("DEFAULT_PRIVACY", "unlisted"))

    youtube_client_secret_file: Path = field(
        default_factory=lambda: Path(
            _env(
                "YOUTUBE_CLIENT_SECRET_FILE",
                str(PROJECT_ROOT / "client_secret.json"),
            )
        ).expanduser()
    )
    youtube_token_file: Path = field(
        default_factory=lambda: Path(
            _env("YOUTUBE_TOKEN_FILE", str(PROJECT_ROOT / "token.json"))
        ).expanduser()
    )
    youtube_scopes: list = field(default_factory=lambda: _env_list(
        "YOUTUBE_SCOPES",
        ["https://www.googleapis.com/auth/youtube.upload"],
    ))

    tz: str = field(default_factory=lambda: _env("TZ", "Asia/Kolkata"))
    schedule_hour: int = field(default_factory=lambda: _env_int("SCHEDULE_HOUR", 18))
    schedule_minute: int = field(default_factory=lambda: _env_int("SCHEDULE_MINUTE", 0))

    video_width: int = field(default_factory=lambda: _env_int("VIDEO_WIDTH", 1080))
    video_height: int = field(default_factory=lambda: _env_int("VIDEO_HEIGHT", 1920))
    video_fps: int = field(default_factory=lambda: _env_int("VIDEO_FPS", 30))
    target_duration: int = field(default_factory=lambda: _env_int("TARGET_DURATION", 35))

    # When BGM_PATH is unset this is Path("") so callers can skip it easily;
    # do NOT expanduser an empty string (that becomes Path("."), which exists).
    bgm_path: Path = field(
        default_factory=lambda: (
            Path(_env("BGM_PATH")).expanduser() if _env("BGM_PATH") else Path("")
        )
    )
    keep_temp: bool = field(default_factory=lambda: _env_bool("KEEP_TEMP"))
    export_dir: Path = field(
        default_factory=lambda: Path(_env("EXPORT_DIR", "~/storage/downloads/LordShorts")).expanduser()
    )

    def ensure_dirs(self) -> None:
        for d in (self.output_dir, self.data_dir):
            d.mkdir(parents=True, exist_ok=True)

    def freellm_ready(self) -> tuple[bool, str]:
        """Return (ok, reason). Reason is an empty string when ok."""
        if not self.freellm_api_key:
            return False, (
                "FREELLM_API_KEY is not set. Add it to your .env (copy .env.example) "
                "or run with --sample to test the pipeline offline."
            )
        if not self.freellm_api_url:
            return False, (
                "FREELLM_API_URL is not set. Point it at an OpenAI-compatible "
                "/chat/completions endpoint, or run with --sample."
            )
        return True, ""

    def freellm_endpoints(self) -> list[tuple[str, str, str]]:
        """Return [(api_url, api_key, model)] for primary + optional fallback."""
        endpoints = [(self.freellm_api_url.rstrip("/"), self.freellm_api_key, self.freellm_model)]
        if self.fallback_api_url:
            endpoints.append(
                (
                    self.fallback_api_url.rstrip("/"),
                    self.fallback_api_key or self.freellm_api_key,
                    self.fallback_model or self.freellm_model,
                )
            )
        return endpoints


_CONFIG: Optional[Config] = None


def get_config() -> Config:
    global _CONFIG
    if _CONFIG is None:
        _CONFIG = Config()
        _CONFIG.ensure_dirs()
    return _CONFIG
