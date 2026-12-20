#!/usr/bin/env python3
"""Generate a browser-readable manifest for every non-hidden file in assets/."""
from pathlib import Path
import json
import mimetypes

root = Path(__file__).resolve().parents[1]
assets = root / "assets"
entries = []
if assets.exists():
    for path in sorted(p for p in assets.rglob("*") if p.is_file()):
        relative = path.relative_to(root).as_posix()
        if any(part.startswith(".") for part in Path(relative).parts):
            continue
        entries.append({
            "name": path.name,
            "path": relative,
            "type": mimetypes.guess_type(path.name)[0] or "application/octet-stream",
        })
(root / "brochure-manifest.json").write_text(
    json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print(f"Generated brochure-manifest.json with {len(entries)} asset(s)")
