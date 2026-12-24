"""lord-shorts orchestrator: generate -> render -> (upload).

One-shot CLI that drives the full pipeline. By default it generates N
scripts, renders each to a 1080x1920 .mp4 in output/, and stops. Add
`--upload` to also push to YouTube (respecting --privacy / --publish-at),
or `--dry-run` to validate uploads without calling the API.

Examples
--------
    # Generate + render 3 mythology shorts, no upload.
    python main.py --mode mythology --count 3

    # One meme short, upload as unlisted, scheduled 6pm IST.
    python main.py --mode meme --upload \\
        --privacy unlisted --publish-at 2026-12-09T18:00:00+05:30

    # Offline end-to-end test with no API key.
    python main.py --mode mix --sample --dry-run
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from pathlib import Path
from typing import Optional

from config.config import get_config
from generators.script_gen import MODES, generate_script, save_script
from renderer.video_maker import render_video
from uploader.youtube_uploader import upload as youtube_upload

LOG = logging.getLogger("lord-shorts")


def _setup_logging(log_path: Path) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    handlers = [
        logging.StreamHandler(sys.stderr),
        logging.FileHandler(log_path, encoding="utf-8"),
    ]
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=handlers,
    )


def _one_pass(
    args: argparse.Namespace,
    index: int,
    cfg,
    sample: bool,
    topic: Optional[str],
) -> dict:
    """Generate + render (+ upload) one item. Returns a status dict."""
    # 1) Generate the script.
    script = generate_script(
        mode=args.mode,
        topic=topic,
        sample=sample,
    )
    script_path = save_script(script)
    LOG.info("[%d] Script %s saved -> %s",
             index, script.get("script_id"), script_path)

    # 2) Render the video.
    video_path = render_video(
        script,
        keep_temp=args.keep_temp,
        engine=args.engine,
        export_downloads=args.export_downloads,
        bgm=Path(args.bgm).expanduser() if args.bgm else None,
    )
    LOG.info("[%d] Video rendered -> %s", index, video_path)

    result = {
        "index": index,
        "script_id": script.get("script_id"),
        "script": str(script_path),
        "video": str(video_path),
        "mode": script.get("mode"),
        "topic": script.get("topic"),
        "uploaded": False,
    }

    # 3) Optional upload.
    if args.upload:
        privacy = args.privacy or cfg.default_privacy or "unlisted"
        up = youtube_upload(
            video_path,
            title=script.get("youtube_title", "Shorts"),
            description=script.get("youtube_description", ""),
            tags=script.get("tags", []),
            privacy=privacy,
            publish_at=args.publish_at,
            dry_run=args.dry_run,
        )
        result["uploaded"] = up.get("ok", False)
        result["upload"] = up
        if args.dry_run:
            LOG.info("[%d] Dry-run upload passed=%s", index, up.get("ok"))
        else:
            LOG.info("[%d] Upload videoId=%s", index, up.get("videoId"))

    return result


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--mode", choices=MODES, default="mix",
                        help="Content flavour (default: mix).")
    parser.add_argument("--topic",
                        help="Optional topic/prompt seed for this run.")
    parser.add_argument("--count", type=int, default=1,
                        help="How many items to generate+render (default 1).")
    parser.add_argument("--upload", action="store_true",
                        help="Upload each rendered .mp4 to YouTube.")
    parser.add_argument("--privacy",
                        choices=("private", "unlisted", "public"),
                        default=None,
                        help="Upload privacy. Defaults to .env "
                             "DEFAULT_PRIVACY (or unlisted).")
    parser.add_argument("--publish-at",
                        help="ISO-8601 timestamp to schedule a private "
                             "publish (requires --upload, forces "
                             "privacy=private).")
    parser.add_argument("--dry-run", action="store_true",
                        help="Validate the upload (file, metadata, schedule) "
                             "without calling the YouTube API. Implies "
                             "--upload.")
    parser.add_argument("--export-downloads", action="store_true",
                        help="Also copy each .mp4 to the configured EXPORT_DIR.")
    parser.add_argument("--sample", action="store_true",
                        help="Offline mode: use built-in sample scripts, no "
                             "FREELLM API call.")
    parser.add_argument("--engine", choices=("ffmpeg", "moviepy"),
                        default="ffmpeg",
                        help="Renderer backend (default ffmpeg).")
    parser.add_argument("--bgm",
                        help="Optional local music bed to mix under narration.")
    parser.add_argument("--keep-temp", action="store_true",
                        help="Keep intermediate frames/audio in data/tmp/.")
    parser.add_argument("--no-log", action="store_true",
                        help="Skip writing to data/pipeline.log.")
    args = parser.parse_args(argv)

    if args.dry_run:
        args.upload = True

    cfg = get_config()
    if not args.no_log:
        _setup_logging(cfg.log_file)
    else:
        _setup_logging(Path(__file__).resolve().parent / "pipeline.stdout.log")

    LOG.info("=== lord-shorts run: mode=%s count=%d upload=%s dry_run=%s "
             "sample=%s ===", args.mode, args.count, args.upload,
             args.dry_run, args.sample)

    failures = 0
    for i in range(1, args.count + 1):
        try:
            res = _one_pass(args, i, cfg, args.sample, args.topic)
            if not res.get("uploaded", True) and args.upload and not args.dry_run:
                # A non-dry-run upload that failed counts as a soft failure.
                failures += 1
        except SystemExit as exc:
            LOG.error("[%d] System exit: %s", i, exc)
            failures += 1
        except Exception as exc:  # noqa: BLE001 - keep the batch going
            LOG.exception("[%d] Failed: %s", i, exc)
            failures += 1

    LOG.info("=== done: %d ok, %d failed ===",
             args.count - failures, failures)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
