#!/usr/bin/env python3
"""
Sync official 46-faction Infinity N5.3 JSON datasets from the sibling `../infi` repo
without touching localized Global rules, ITS18 missions, or web UI files.
"""

from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent.parent
SRC_REPO = ROOT.parent / "infi"


def main() -> int:
    src_data = SRC_REPO / "data"
    dst_data = ROOT / "data"
    if not (src_data / "factions").is_dir():
        print(f"ERROR: Source faction directory not found at {src_data / 'factions'}", file=sys.stderr)
        return 1

    (dst_data / "factions").mkdir(parents=True, exist_ok=True)
    copied = 0
    for jf in sorted((src_data / "factions").glob("*.json")):
        shutil.copy2(jf, dst_data / "factions" / jf.name)
        copied += 1

    for core_file in ("fp_index.json", "meta.json", "glossary_zh.json"):
        src_f = src_data / core_file
        if src_f.is_file():
            shutil.copy2(src_f, dst_data / core_file)

    print(f"Synced {copied} faction datasets + metadata from {src_data} -> {dst_data}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
