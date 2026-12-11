# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Studydrive Enhancer is a Manifest V3 browser extension (`extension/`) that brings back Studydrive's
download button and hides ads and premium promotions. It ships for Firefox as a signed,
self-distributed `.xpi` and loads unpacked in Chrome. The extension is plain JS/CSS with no build
step, no dependencies and no tests. The Python in the repository root is release tooling only.

## Code Style

See @docs/code-style.md for code style and convention rules (applies on every machine).

## Commands

Python tooling runs through `uv` (Python 3.11+, stdlib only):

```bash
uv sync                                                    # create .venv with ruff + mypy
uv run ruff format --check && uv run ruff check && uv run mypy   # check the Python tooling
uv run build_release.py --dev                              # zip for local testing
uv run check_updates.py [--online]                         # validate updates.json (and its links)
```

The `python` workflow runs the same ruff and mypy checks in CI. Nothing checks the JS/CSS
automatically. Verify an extension change by loading it: build the zip
with `--dev` and load it through `about:debugging` in Firefox (see README _Development_; the zip
instead of `manifest.json` is needed under Flatpak/Snap), or load `extension/` unpacked in Chrome.

`build_release.py` packs only the **tracked** files of `extension/`, as they are in the working
tree. Without `--dev` it refuses uncommitted changes in `extension/` and a `HEAD` that is not
tagged `v<manifest version>`. Builds of a tag are reproducible (fixed zip timestamps), so do not
add anything time- or machine-dependent to the archive.

## Architecture

All three content scripts in `manifest.json` run at `document_start` on every
`www.studydrive.net` page, not only document pages: Studydrive is a single-page app, and
client-side navigation into a document injects nothing. For the same reason any per-document
state is keyed on `location.pathname` (`initPath`, `capturedPath` in `download_button.js`), and
a result started for one path must never be applied to another.

- **`preview_capture.js`** runs in the page's **MAIN world**. It wraps `window.fetch` and
  `XMLHttpRequest.prototype.open` to copy the PDF that Studydrive's own viewer loads from
  `/file-preview`, and posts it with `window.postMessage`
  (`source: "studydrive-enhancer-preview"`, plus the page path).
- **`download_button.js`** runs in the isolated world. A capture-phase click listener on `window`
  intercepts clicks on buttons matching `[data-specific-auth-trigger="download"]` and downloads
  through the API; a `MutationObserver` only adds the spinner and loads the document early. Never
  replace or move those buttons: Studydrive's framework still owns them.
  When the original file is not available, it falls back to the captured preview PDF. Because any
  page script can post the same message, the receiver re-checks it (sender is `window`, path
  matches, PDF magic bytes, a PDF of another size cancels the capture). Keep those checks. The two
  worlds cannot share code, which is why `startsWithPdf()` exists in both files. Do not rely on the order in
  which the browser injects the two scripts.
- **`hide_ads.css`** hides elements by Studydrive's own markup. When the site changes, these
  selectors silently stop matching.

## Releases and updates

The release steps live in the README (_Releasing_); do not duplicate them here. Invariants:

- Installed Firefox copies poll `updates.json` on **`main`** through `update_url` in the manifest,
  so every change to it goes live as soon as it is merged. `check_updates.py` validates it and
  the `check-updates` workflow runs the same check with `--online`, which also
  requests every `update_link`.
- An `update_link` must point to the GitHub release asset
  `v<version>/studydrive-enhancer-<version>.xpi`; `check_updates.py` enforces this exact form.
- Never change the gecko `id` in `manifest.json`: updates and the signature are tied to it.
- Bump `version` in `manifest.json` for every release; `updates.json` gets the version only after
  the signed `.xpi` is published, never in the same merge. An empty `updates` list is valid.
