#!/usr/bin/env python3
"""Check updates.json, which installed copies read from main as soon as it is merged."""

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).parent
RELEASE_URL = "https://github.com/itacentury/StudydriveDownloader/releases/download"


def main() -> None:
    # A syntax error would stop updates silently, so json.loads failing is the main check
    updates: dict[str, Any] = json.loads((ROOT / "updates.json").read_text(encoding="utf-8"))
    manifest: dict[str, Any] = json.loads(
        (ROOT / "extension" / "manifest.json").read_text(encoding="utf-8")
    )
    addon_id: str = manifest["browser_specific_settings"]["gecko"]["id"]

    errors: list[str] = []
    addons: dict[str, Any] = updates.get("addons", {})
    if list(addons) != [addon_id]:
        errors.append(f"addons must contain exactly {addon_id}, found {list(addons)}")

    # The manifest version is not required here: updates.json gets it only after the release
    seen: set[str] = set()
    for entry in addons.get(addon_id, {}).get("updates", []):
        version: object = entry.get("version")
        if not isinstance(version, str) or not version:
            errors.append(f"entry without a version: {entry}")
            continue
        if version in seen:
            errors.append(f"version {version} is listed twice")
        seen.add(version)
        expected: str = f"{RELEASE_URL}/v{version}/studydrive-enhancer-{version}.xpi"
        if entry.get("update_link") != expected:
            errors.append(f"update_link of {version} must be {expected}")
    if not seen:
        errors.append(f"no updates listed for {addon_id}")

    if errors:
        sys.exit("updates.json is invalid:\n" + "\n".join(f"  {error}" for error in errors))
    print(f"updates.json lists {', '.join(sorted(seen))}")


if __name__ == "__main__":
    main()
