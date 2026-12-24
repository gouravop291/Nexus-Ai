"""YouTube Data API v3 scheduled uploader.

Uses OAuth 2.0 installed-client flow via `google-auth-oauthlib` with a
local `client_secret*.json` and a persisted `token.json` that auto-refreshes.
Every upload is recorded in `data/history.json` so the pipeline can audit
what has been published or scheduled.

CLI
---
    python uploader/youtube_uploader.py video.mp4 \\
        --title "My Short" --description "..." --tags "shorts,facts" \\
        --privacy private --publish-at 2026-12-09T18:00:00+05:30

    # Dry run: validates metadata + file + schedule, no API call.
    python uploader/youtube_uploader.py video.mp4 --dry-run

Privacy default: if neither --privacy nor a .env DEFAULT_PRIVACY is set,
this module falls back to `unlisted` (safer than `public`).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

# Make the project root importable when this module is run directly.
_ROOT = str(Path(__file__).resolve().parent.parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from config.config import get_config  # noqa: E402
from config.history import get_history  # noqa: E402


# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------

def _load_credentials() -> Optional[object]:
    """Return a refreshed `google.oauth2.credentials.Credentials` object."""
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    cfg = get_config()
    token_file: Path = cfg.youtube_token_file

    creds: Optional[Credentials] = None
    if token_file.exists():
        try:
            with open(token_file, "r", encoding="utf-8") as fh:
                creds = Credentials.from_authorized_json(
                    json.load(fh), scopes=cfg.youtube_scopes
                )
        except (json.JSONDecodeError, ValueError) as exc:
            print(f"[youtube] token.json unreadable ({exc}); will re-auth.",
                  file=sys.stderr)
            creds = None

    if creds and creds.valid:
        return creds

    # Try refreshing; if the refresh token is gone, fall through to re-auth.
    if creds and creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            with open(token_file, "w", encoding="utf-8") as fh:
                fh.write(creds.to_json())
            return creds
        except Exception as exc:  # noqa: BLE001
            print(f"[youtube] refresh failed ({exc}); will re-auth.",
                  file=sys.stderr)

    secret_file: Path = cfg.youtube_client_secret_file
    if not secret_file.exists():
        raise SystemExit(
            f"[youtube] Missing client secret file at {secret_file}. "
            f"Download one from the Google Cloud Console "
            f"(OAuth 2.0 Client ID -> 'Desktop client') and set "
            f"YOUTUBE_CLIENT_SECRET_FILE in .env."
        )

    from google_auth_oauthlib.flow import InstalledAppFlow
    with open(secret_file, "r", encoding="utf-8") as fh:
        secret = json.load(fh)
    flow = InstalledAppFlow.from_client_config(secret, cfg.youtube_scopes)
    creds = flow.run_local_server(port=0)  # non-interactive-friendly
    token_file.parent.mkdir(parents=True, exist_ok=True)
    with open(token_file, "w", encoding="utf-8") as fh:
        fh.write(creds.to_json())
    print(f"[youtube] Saved new token to {token_file}", file=sys.stderr)
    return creds


# ---------------------------------------------------------------------------
# Metadata validation (used by --dry-run and before upload)
# ---------------------------------------------------------------------------

def validate_metadata(video_path: Path, title: str,
                      description: str,
                      tags: list[str],
                      privacy: str,
                      publish_at: Optional[str]) -> list[str]:
    """Return a list of human-readable validation notes (empty = clean)."""
    notes = []
    if not video_path.exists() or not video_path.is_file():
        notes.append(f"Video file missing: {video_path}")
    else:
        size_mb = video_path.stat().st_size / 1e6
        if size_mb > 25:
            notes.append(
                f"Video is {size_mb:.1f} MB. YouTube Shorts limit is 25s; "
                f"long files are fine for regular uploads but not Shorts."
            )
        if size_mb > 255:
            notes.append(
                "Video exceeds the 255 MB free-tier upload size cap."
            )
    if not (title and title.strip()):
        notes.append("Title is empty.")
    elif len(title) > 100:
        notes.append(f"Title is {len(title)} chars (YouTube cap is 100).")
    if description and len(description) > 5000:
        notes.append(f"Description is {len(description)} chars (cap 5000).")
    if tags and len(tags) > 30:
        notes.append(f"{len(tags)} tags; YouTube caps at 30.")
    for tag in tags or []:
        if len(tag) > 30:
            notes.append(f"Tag {tag!r} exceeds the 30-char limit.")
    if privacy not in ("private", "unlisted", "public"):
        notes.append(f"privacy must be private|unlisted|public, got {privacy!r}")
    if publish_at:
        try:
            dt = _parse_iso8601(publish_at)
            if dt.timestamp() < _now_utc().timestamp():
                notes.append(
                    f"--publish-at {publish_at} is in the past; YouTube will "
                    f"either reject it or publish immediately. "
                    f"Use a future UTC time."
                )
        except ValueError as exc:
            notes.append(f"--publish-at is not a valid ISO-8601 timestamp: {exc}")
    return notes


def _parse_iso8601(value: str) -> datetime:
    """Parse a datetime with an explicit or implicit UTC offset."""
    # datetime.fromisoformat pre-3.11 does not accept a 'Z' suffix.
    norm = value.replace("Z", "+00:00")
    return datetime.fromisoformat(norm)


def _now_utc() -> datetime:
    from datetime import timezone
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Upload
# ---------------------------------------------------------------------------

def _build_snippet(title: str, description: str, tags: list[str]) -> dict:
    snip = {
        "title": title,
        "categoryId": "22",  # People & Blogs, the closest generic fit.
    }
    if description:
        snip["description"] = description
    if tags:
        # YouTube Data API takes the list as a comma-joined string.
        snip["tags"] = [t for t in tags if t][:30]
    return snip


def _build_status(privacy: str,
                  publish_at: Optional[str]) -> dict:
    status = {"privacyStatus": privacy}
    if privacy == "private" and publish_at:
        status["publishAt"] = publish_at
    elif publish_at and privacy != "private":
        print(
            "[youtube] WARNING: YouTube only honours publishAt with "
            "privacyStatus=private. Setting privacy to private.",
            file=sys.stderr,
        )
        status["privacyStatus"] = "private"
        status["publishAt"] = publish_at
    return status


def _quota_check():
    """Print a friendly reminder that every upload costs 1600 units
    (videos.insert)."""
    print("[youtube] NOTE: each videos.insert consumes 1600 units of daily "
          "quota (default 10,000/day = ~6 uploads).", file=sys.stderr)


def upload(
    video_path: Path,
    *,
    title: str,
    description: str = "",
    tags: Optional[list[str]] = None,
    privacy: str = "unlisted",
    publish_at: Optional[str] = None,
    dry_run: bool = False,
) -> dict:
    """Upload or dry-run. Returns a dict with status + metadata."""
    tags = tags or []
    notes = validate_metadata(
        video_path, title, description, tags, privacy, publish_at
    )
    fatal = [n for n in notes if "missing" in n.lower()]

    if dry_run:
        _quota_check()
        result = {
            "dry_run": True,
            "notes": notes,
            "ok": not fatal,
            "privacy": privacy,
            "publish_at": publish_at,
            "title": title,
        }
        print(f"[youtube] DRY RUN passed" if result["ok"]
              else f"[youtube] DRY RUN failed:", file=sys.stderr)
        for note in notes:
            print(f"  - {note}", file=sys.stderr)
        return result

    if fatal:
        for note in fatal:
            print(f"[youtube] BLOCKING: {note}", file=sys.stderr)
        raise SystemExit(1)

    _quota_check()
    creds = _load_credentials()
    import googleapiclient.discovery
    import googleapiclient.http

    youtube = googleapiclient.discovery.build(
        "youtube", "v3",
        credentials=creds,
        cache_discovery=False,
    )

    body = {
        "snippet": _build_snippet(title, description, tags),
        "status": _build_status(privacy, publish_at),
    }
    media = googleapiclient.http.MediaFileUpload(
        str(video_path), chunksize=-1, resumable=True
    )

    print(f"[youtube] Uploading {video_path.name} "
          f"(privacy={privacy}, publishAt={publish_at or 'immediate'})...")
    request = youtube().videos().insert(
        part="snippet,status", body=body, media_body=media,
        maxUploadSize=255 * 1024 * 1024,
    )
    response = request.execute()

    history = get_history()
    history.record_upload(
        script_id=video_path.stem.split("-")[-1] if "-" in video_path.stem
                   else video_path.stem,
        video_file=str(video_path),
        video_id=response.get("id", ""),
        watch_url=f"https://www.youtube.com/watch?v={response.get('id', '')}",
        privacy=privacy,
        publish_at=publish_at,
    )
    print(f"[youtube] Uploaded. videoId={response.get('id')} "
          f"privacy={privacy} publishAt={publish_at or 'now'}")
    return {
        "dry_run": False,
        "ok": True,
        "videoId": response.get("id", ""),
        "watchUrl": f"https://www.youtube.com/watch?v={response.get('id', '')}",
        "privacy": privacy,
        "publish_at": publish_at,
        "notes": notes,
    }


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", help="Path to the .mp4 to upload")
    parser.add_argument("--title", required=True)
    parser.add_argument("--description", default="")
    parser.add_argument("--tags", default="",
                        help="Comma-separated tags (max 30, 30 chars each)")
    parser.add_argument("--privacy",
                        choices=("private", "unlisted", "public"),
                        default=None,
                        help="Defaults to .env DEFAULT_PRIVACY or unlisted.")
    parser.add_argument("--publish-at",
                        help="ISO-8601 UTC timestamp, e.g. "
                             "2026-12-09T18:00:00+00:00")
    parser.add_argument("--dry-run", action="store_true",
                        help="Validate without uploading")
    args = parser.parse_args(argv)

    cfg = get_config()
    privacy = args.privacy or cfg.default_privacy or "unlisted"
    tags = [t.strip() for t in args.tags.split(",") if t.strip()]
    result = upload(
        Path(args.video).expanduser(),
        title=args.title,
        description=args.description,
        tags=tags,
        privacy=privacy,
        publish_at=args.publish_at,
        dry_run=args.dry_run,
    )
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
