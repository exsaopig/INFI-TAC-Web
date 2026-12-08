#!/usr/bin/env python3
"""
Sync official 45 playable Infinity N5.3 army JSON datasets from the sibling `../infi` repo
without touching localized Global rules, ITS18 missions, or web UI files.
Automatically filters out non-playable container IDs (e.g. 901 Non-Aligned Armies).
"""

import json
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent.parent
SRC_REPO = ROOT.parent / "infi"
NON_PLAYABLE_IDS = {199, 299, 399, 499, 599, 699, 799, 899, 901, 998, 999, 1099, 1199}


def main() -> int:
    src_data = SRC_REPO / "data"
    dst_data = ROOT / "data"
    if not (src_data / "factions").is_dir():
        print(f"ERROR: Source faction directory not found at {src_data / 'factions'}", file=sys.stderr)
        return 1

    (dst_data / "factions").mkdir(parents=True, exist_ok=True)
    for bad_id in NON_PLAYABLE_IDS:
        stale = dst_data / "factions" / f"{bad_id}.json"
        if stale.exists():
            stale.unlink()

    copied = 0
    for jf in sorted((src_data / "factions").glob("*.json")):
        if jf.stem.isdigit() and int(jf.stem) in NON_PLAYABLE_IDS:
            continue
        shutil.copy2(jf, dst_data / "factions" / jf.name)
        copied += 1

    # Sync glossary directly
    glossary_src = src_data / "glossary_zh.json"
    if glossary_src.is_file():
        shutil.copy2(glossary_src, dst_data / "glossary_zh.json")

    # Sync meta.json while stripping non-playable container IDs
    meta_src = src_data / "meta.json"
    if meta_src.is_file():
        meta = json.loads(meta_src.read_text(encoding="utf-8"))
        meta["factions"] = [f for f in meta.get("factions", []) if f.get("id") not in NON_PLAYABLE_IDS]
        if isinstance(meta.get("sourceNote"), str):
            meta["sourceNote"] = meta["sourceNote"].replace("46 playable", f"{len(meta['factions'])} playable")
        (dst_data / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Sync fp_index.json while stripping non-playable container IDs
    fp_src = src_data / "fp_index.json"
    if fp_src.is_file():
        fp_idx = json.loads(fp_src.read_text(encoding="utf-8"))
        cleaned_fp = {}
        for k, fids in fp_idx.items():
            kept = [fid for fid in fids if fid not in NON_PLAYABLE_IDS]
            if kept:
                cleaned_fp[k] = kept
        (dst_data / "fp_index.json").write_text(json.dumps(cleaned_fp, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Synced {copied} playable army datasets + metadata from {src_data} -> {dst_data}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
