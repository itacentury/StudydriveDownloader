#!/usr/bin/env python3
"""Pack the extension folder into a zip for addons.mozilla.org or temporary loading."""

import json
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent
EXTENSION_DIR = ROOT / "extension"


def main() -> None:
    manifest = json.loads((EXTENSION_DIR / "manifest.json").read_text(encoding="utf-8"))
    output = ROOT / f"studydrive-enhancer-{manifest['version']}.zip"

    # Only tracked files, so leftovers like merge backups never end up in the release
    files = sorted(
        ROOT / path
        for path in subprocess.run(
            ["git", "ls-files", "extension"], cwd=ROOT, check=True, capture_output=True, text=True
        ).stdout.splitlines()
    )

    # Archive names are relative to the extension folder, so manifest.json sits at the zip root
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(EXTENSION_DIR).as_posix())

    print(f"Created {output.name}:")
    for path in files:
        print(f"  {path.relative_to(EXTENSION_DIR).as_posix()}")


if __name__ == "__main__":
    main()
