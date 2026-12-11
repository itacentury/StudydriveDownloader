#!/usr/bin/env python3
"""Check updates.json, which installed copies read from main as soon as it is merged."""

import argparse
import http.client
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).parent
RELEASE_URL = "https://github.com/itacentury/StudydriveDownloader/releases/download"
TIMEOUT_SECONDS = 30


def missing_asset(url: str) -> str | None:
    """Return why the release asset at url cannot be downloaded, or None if it can."""
    # GitHub redirects to a signed URL that refuses HEAD (401), so download a single byte instead
    request: urllib.request.Request = urllib.request.Request(url, headers={"Range": "bytes=0-0"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS):
            return None
    except urllib.error.HTTPError as error:
        return f"HTTP {error.code}"
    except urllib.error.URLError as error:
        return str(error.reason) or "URLError"
    # Errors while reading the response are not wrapped in URLError, e.g. a timeout,
    # ConnectionResetError or RemoteDisconnected
    except OSError as error:
        return str(error) or type(error).__name__
    # Nor are protocol errors from a broken server or proxy
    except http.client.HTTPException as error:
        return f"{type(error).__name__}: {error}" if str(error) else type(error).__name__


def parse_version(text: object) -> tuple[int, ...] | None:
    """Return the numeric parts of a version like 140.0, or None if text is not one."""
    if not isinstance(text, str) or not re.fullmatch(r"\d+(\.\d+)*", text):
        return None
    return tuple(int(part) for part in text.split("."))


def padded(parts: tuple[int, ...], length: int) -> tuple[int, ...]:
    """Return parts padded with zeros to length, so 140.0.0 compares equal to 140.0."""
    return parts + (0,) * (length - len(parts))


def min_version_error(
    version: str,
    min_version: object,
    manifest_version: str,
    manifest_min: str,
    manifest_min_parts: tuple[int, ...],
) -> str | None:
    """Return why the strict_min_version of an update entry is wrong, or None if it is fine."""
    min_parts: tuple[int, ...] | None = parse_version(min_version)
    if min_parts is None:
        return (
            f"strict_min_version of {version} must be a version like {manifest_min}, "
            f"found {min_version!r}"
        )
    length: int = max(len(min_parts), len(manifest_min_parts))
    entry_min: tuple[int, ...] = padded(min_parts, length)
    required_min: tuple[int, ...] = padded(manifest_min_parts, length)
    # A minimum that is too low makes Firefox offer the release to versions that cannot install
    # it, and they retry on every update check. Only the entry of the manifest's own version can
    # be held to its minimum: an older release may have required less, so the current manifest
    # is only an upper bound for the others. This assumes strict_min_version never decreases
    # between releases.
    if version == manifest_version and entry_min < required_min:
        return f"strict_min_version of {version} must be at least the manifest's {manifest_min}"
    if entry_min > required_min:
        return f"strict_min_version of {version} must not exceed the manifest's {manifest_min}"
    return None


def entry_min_version(entry: dict[str, object]) -> object:
    """Return the gecko strict_min_version of an update entry, or None if it has none."""
    settings: object = entry.get("browser_specific_settings")
    if not isinstance(settings, dict):
        return None
    gecko: object = settings.get("gecko")
    if not isinstance(gecko, dict):
        return None
    return gecko.get("strict_min_version")


def update_entries(updates: object, addon_id: str) -> tuple[list[object], str | None]:
    """Return the update entries of addon_id, or why updates.json does not have the right shape."""
    if not isinstance(updates, dict):
        return [], "the top level must be an object"
    addons: object = updates.get("addons", {})
    if not isinstance(addons, dict):
        return [], "addons must be an object"
    if list(addons) != [addon_id]:
        return [], f"addons must contain exactly {addon_id}, found {list(addons)}"
    addon: object = addons[addon_id]
    if not isinstance(addon, dict):
        return [], f"addons.{addon_id} must be an object"
    entries: object = addon.get("updates", [])
    if not isinstance(entries, list):
        return [], f"addons.{addon_id}.updates must be a list"
    return entries, None


def main() -> None:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--online",
        action="store_true",
        help="also check that every update_link can be downloaded, as installed copies will",
    )
    args: argparse.Namespace = parser.parse_args()

    # A syntax error would stop updates silently, so json.loads failing is the main check
    updates: object = json.loads((ROOT / "updates.json").read_text(encoding="utf-8"))
    manifest: dict[str, Any] = json.loads(
        (ROOT / "extension" / "manifest.json").read_text(encoding="utf-8")
    )
    addon_id: str = manifest["browser_specific_settings"]["gecko"]["id"]
    manifest_min: str = manifest["browser_specific_settings"]["gecko"]["strict_min_version"]
    manifest_min_parts: tuple[int, ...] | None = parse_version(manifest_min)
    if manifest_min_parts is None:
        sys.exit(f"the manifest's strict_min_version is not a version: {manifest_min!r}")

    errors: list[str] = []
    entries: list[object]
    shape_error: str | None
    entries, shape_error = update_entries(updates, addon_id)
    if shape_error is not None:
        errors.append(shape_error)

    # The manifest version is not required here: updates.json gets it only after the release
    seen: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            errors.append(f"entry must be an object: {entry!r}")
            continue
        version: object = entry.get("version")
        if not isinstance(version, str) or not version:
            errors.append(f"entry without a version: {entry}")
            continue
        if version in seen:
            errors.append(f"version {version} is listed twice")
        seen.add(version)
        min_error: str | None = min_version_error(
            version, entry_min_version(entry), manifest["version"], manifest_min, manifest_min_parts
        )
        if min_error is not None:
            errors.append(min_error)
        expected: str = f"{RELEASE_URL}/v{version}/studydrive-enhancer-{version}.xpi"
        if entry.get("update_link") != expected:
            errors.append(f"update_link of {version} must be {expected}")
            continue
        # A missing asset makes the update check of every installed copy fail without notice
        if args.online:
            reason: str | None = missing_asset(expected)
            if reason is not None:
                errors.append(f"update_link of {version} cannot be downloaded: {reason}")

    if errors:
        sys.exit("updates.json is invalid:\n" + "\n".join(f"  {error}" for error in errors))
    # An empty list is valid: the first release is added only after its .xpi is published
    print(f"updates.json lists {', '.join(sorted(seen)) or 'no versions'}")


if __name__ == "__main__":
    main()
