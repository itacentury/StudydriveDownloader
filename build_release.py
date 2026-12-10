#!/usr/bin/env python3
"""Pack the extension folder into a zip for addons.mozilla.org or temporary loading."""

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent
EXTENSION_DIR = ROOT / "extension"


def main() -> None:
    manifest = json.loads((EXTENSION_DIR / "manifest.json").read_text(encoding="utf-8"))
    output = ROOT / f"studydrive-enhancer-{manifest['version']}.zip"

    files = sorted(
        path
        for path in EXTENSION_DIR.rglob("*")
        if path.is_file()
        and not any(part.startswith(".") for part in path.relative_to(EXTENSION_DIR).parts)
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
