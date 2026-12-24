"""Copy background clips from the phone's shared storage into the assets
folders the renderer uses.

Scans:
    ~/storage/shared/Download   (~/storage/shared/Movies)
    ~/storage/shared/DCIM
and copies .mp4/.mov/.mkv files you name (or a listing preview of all of
them, with --list) into ./assets/myth/ or ./assets/memes/.

Run `termux-setup-storage` once before the first use.

Usage
-----
    # preview what's available
    python import_gallery.py --list

    # copy a clip by name (or part of it) into the myth folder
    python import_gallery.py "sunset" --dest myth

    # copy a specific file, keep the original name
    python import_gallery.py "/storage/emulated/0/Download/karna.mp4" --dest memes

    # copy EVERYTHING found into the meme folder
    python import_gallery.py --all --dest memes
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent
DESTS = {"myth": ROOT / "assets" / "myth", "memes": ROOT / "assets" / "memes"}
EXTS = (".mp4", ".mov", ".m4v", ".mkv")

def _shared_dirs() -> list[Path]:
    home = Path.home()
    cands = [
        home / "storage" / "shared" / "Download",
        home / "storage" / "shared" / "Movies",
        home / "storage" / "shared" / "DCIM",
        Path("/sdcard/Download"),
        Path("/sdcard/Movies"),
        Path("/sdcard/DCIM"),
    ]
    return [p for p in cands if p.is_dir()]


def _scan() -> list[Path]:
    out: list[Path] = []
    for d in _shared_dirs():
        for p in d.rglob("*"):
            if p.suffix.lower() in EXTS and p.is_file():
                out.append(p)
    return out


def main(argv: Optional[list[str]] = None) -> int:
    global Optional
    ap = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("names", nargs="*",
                    help="File names (or parts of names) to copy, "
                         "or a full path to one file")
    ap.add_argument("--dest", choices=("myth", "memes"), default="myth")
    ap.add_argument("--list", action="store_true",
                    help="Just list candidate files and exit")
    ap.add_argument("--all", action="store_true",
                    help="Copy every found file (with no `names`)")
    args = ap.parse_args(argv)

    files = _scan()
    if not files:
        print("No video files found. Check paths:\n" +
              "\n".join(f"  {d}" for d in _shared_dirs()) +
              "\nRun `termux-setup-storage` and try again.", file=sys.stderr)
        if args.list:
            return 0
        return 1

    if args.list:
        print(f"{len(files)} candidate clip(s):")
        for p in files:
            print(f"  {p}")
        return 0

    wanted = [n for n in args.names] if args.names and not args.all else None
    dest = DESTS[args.dest]
    dest.mkdir(parents=True, exist_ok=True)

    picked: list[Path] = []
    if args.all:
        picked = files
    elif wanted:
        for name in wanted:
            # 1) exact / path
            direct = Path(name)
            if direct.is_file():
                picked.append(direct)
                continue
            # 2) substring match on file name
            matches = [p for p in files if name.lower() in p.name.lower()]
            if matches:
                picked.extend(matches)
            else:
                print(f"  no match for {name!r} — skipping", file=sys.stderr)

    if not picked:
        print("Nothing to copy. Re-run with --list to see candidates.",
              file=sys.stderr)
        return 1

    for src in picked:
        dst = dest / src.name
        shutil.copy2(src, dst)
        print(f"  {src}  ->  {dst}")
    print(f"\n{len(picked)} clip(s) in {dest}/. Now:\n"
          f"  python make_short.py --script <script.json> --mode "
          f"{'myth' if dest.name == 'myth' else 'meme'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
