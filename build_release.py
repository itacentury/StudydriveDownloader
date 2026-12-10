#!/usr/bin/env python3
"""Pack the extension folder into a zip for addons.mozilla.org or temporary loading."""

import argparse
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent
EXTENSION_DIR = ROOT / "extension"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dev", action="store_true", help="pack uncommitted changes too, for local testing only"
    )
    args = parser.parse_args()

    # The working tree is packed, so uncommitted edits would silently end up in a release
    if not args.dev:
        changes = subprocess.run(
            ["git", "status", "--porcelain", "--", "extension"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        if changes:
            sys.exit(f"extension/ has uncommitted changes, commit them or pass --dev:\n{changes}")

    manifest = json.loads((EXTENSION_DIR / "manifest.json").read_text(encoding="utf-8"))
    output = ROOT / f"studydrive-enhancer-{manifest['version']}.zip"

    # Only tracked files, so leftovers like merge backups never end up in the release
    # -z keeps non-ASCII paths unquoted
    files = sorted(
        ROOT / path
        for path in subprocess.run(
            ["git", "ls-files", "-z", "extension"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.split("\0")
        if path
    )

    # Write to a temporary file first, so a failed build never leaves a truncated zip behind
    tmp = output.with_suffix(".zip.tmp")
    try:
        # Archive names are relative to the extension folder, so manifest.json sits at the zip root
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
            for path in files:
                archive.write(path, path.relative_to(EXTENSION_DIR).as_posix())
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(output)

    print(f"Created {output.name}:")
    for path in files:
        print(f"  {path.relative_to(EXTENSION_DIR).as_posix()}")


if __name__ == "__main__":
    main()
