"""Persistent pipeline history.

Stores every generated script and every YouTube upload in `data/history.json`.
Used for two purposes:

1. De-duplication: before generating a new script, the topic is checked against
   recently used topics so repeated/viral-hook content stays fresh.
2. Traceability: `--upload` records the returned videoId, watch URL and
   schedule time, so a human can audit what has gone live.

The file is JSON-lines-friendly: top-level object with a `scripts` and
`uploads` list. All writes are atomic (write to temp + replace) so a crash
mid-write never corrupts the history.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Optional

from config.config import get_config

_LOCK = threading.Lock()


class History:
    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else get_config().history_file
        self.path.parent.mkdir(parents=True, exist_ok=True)

    # -- core load/save ------------------------------------------------------
    def _load(self) -> dict:
        if not self.path.exists():
            return {"scripts": [], "uploads": []}
        try:
            with open(self.path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        except (json.JSONDecodeError, OSError):
            # Corrupt or unreadable: start fresh but keep the broken file
            # for post-mortem instead of overwriting it.
            if self.path.exists():
                backup = self.path.with_suffix(".json.corrupt")
                try:
                    os.replace(self.path, backup)
                except OSError:
                    pass
            return {"scripts": [], "uploads": []}
        data.setdefault("scripts", [])
        data.setdefault("uploads", [])
        return data

    def _save(self, data: dict) -> None:
        fd, tmp_name = tempfile.mkstemp(
            prefix=".history-", suffix=".tmp", dir=str(self.path.parent)
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2, ensure_ascii=False)
            os.replace(tmp_name, self.path)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    # -- topic de-duplication ------------------------------------------------
    def record_topic(
        self,
        *,
        mode: str,
        topic: str,
        hook: str,
        script_id: str,
        source: str = "freellm",
    ) -> None:
        with _LOCK:
            data = self._load()
            data["scripts"].append(
                {
                    "id": script_id,
                    "ts": time.time(),
                    "mode": mode,
                    "topic": topic,
                    "hook": hook,
                    "source": source,
                }
            )
            # Keep the file from growing without bound: last 500 entries.
            data["scripts"] = data["scripts"][-500:]
            self._save(data)

    def recent_topics(self, limit: int = 50) -> list[dict]:
        with _LOCK:
            data = self._load()
            return data["scripts"][-limit:]

    def topic_exists(self, topic: str, window: int = 100) -> bool:
        """True if `topic` (case-insensitive, normalized) was used recently."""
        norm = _normalize_topic(topic)
        recent = self.recent_topics(window)
        return any(_normalize_topic(s.get("topic", "")) == norm for s in recent)

    def topic_is_fresh(self, topic: str, window: int = 100) -> bool:
        return not self.topic_exists(topic, window)

    # -- upload bookkeeping ----------------------------------------------------
    def record_upload(
        self,
        *,
        script_id: str,
        video_file: str,
        video_id: str,
        watch_url: str,
        privacy: str,
        publish_at: Optional[str] = None,
        dry_run: bool = False,
    ) -> None:
        with _LOCK:
            data = self._load()
            data["uploads"].append(
                {
                    "script_id": script_id,
                    "ts": time.time(),
                    "video_file": video_file,
                    "video_id": video_id,
                    "watch_url": watch_url,
                    "privacy": privacy,
                    "publish_at": publish_at,
                    "dry_run": dry_run,
                }
            )
            data["uploads"] = data["uploads"][-500:]
            self._save(data)


def _normalize_topic(topic: str) -> str:
    return " ".join((topic or "").lower().split())


def get_history() -> History:
    return History()
