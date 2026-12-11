#!/usr/bin/env python3
"""Pack the extension folder into a zip for addons.mozilla.org, the Chrome Web Store or temporary
loading."""

import argparse
import json
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).parent
EXTENSION_DIR = ROOT / "extension"
# A fixed timestamp makes builds of the same tag reproducible, byte-identical with the same zlib
ZIP_DATE_TIME = (1980, 1, 1, 0, 0, 0)


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout


def main() -> None:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dev", action="store_true", help="pack uncommitted changes too, for local testing only"
    )
    args: argparse.Namespace = parser.parse_args()

    # The working tree is packed, so uncommitted edits would silently end up in a release
    if not args.dev:
        changes: str = git("status", "--porcelain", "--", "extension")
        if changes:
            sys.exit(
                "extension/ has uncommitted changes, commit them or pass --dev. Untracked files"
                f" are refused too as a safety net, although they would not be packed:\n{changes}"
            )

    manifest: dict[str, Any] = json.loads(
        (EXTENSION_DIR / "manifest.json").read_text(encoding="utf-8")
    )
    version: str = manifest["version"]
    output: Path = ROOT / f"studydrive-enhancer-{version}.zip"

    # Catches a forgotten version bump or a build from the wrong checkout
    if not args.dev and f"v{version}" not in git("tag", "--points-at", "HEAD").split():
        sys.exit(f"HEAD is not tagged v{version}, check out the release tag or pass --dev")

    # Only tracked files, so leftovers like merge backups never end up in the release
    # -z keeps non-ASCII paths unquoted
    tracked: list[str] = git("ls-files", "-z", "extension").split("\0")
    files: list[Path] = []
    for name in tracked:
        if not name:
            continue
        path: Path = ROOT / name
        # With --dev, a tracked file may be deleted in the working tree
        if not path.exists():
            print(f"warning: skipping deleted file {name}", file=sys.stderr)
            continue
        files.append(path)
    files.sort()

    # Without --dev untracked files are refused above; here a new file would silently be missing
    if args.dev:
        untracked: list[str] = git(
            "ls-files", "--others", "--exclude-standard", "-z", "--", "extension"
        ).split("\0")
        for name in untracked:
            if name:
                print(f"warning: not packed, untracked file {name}", file=sys.stderr)

    # Write to a temporary file first, so a failed build never leaves a truncated zip behind
    tmp: Path = output.with_suffix(".zip.tmp")
    try:
        # Archive names are relative to the extension folder, so manifest.json sits at the zip root
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
            for path in files:
                info: zipfile.ZipInfo = zipfile.ZipInfo(
                    path.relative_to(EXTENSION_DIR).as_posix(), ZIP_DATE_TIME
                )
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, path.read_bytes())
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(output)

    print(f"Created {output.name}:")
    for path in files:
        print(f"  {path.relative_to(EXTENSION_DIR).as_posix()}")


if __name__ == "__main__":
    main()
