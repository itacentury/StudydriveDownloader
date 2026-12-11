# Studydrive Enhancer

Browser extension that makes Studydrive usable again: it brings back the download button and hides ads and premium promotions.

## Features

- Re-enables the download button on document pages
- Falls back to the preview PDF already loaded by the document viewer when the original file is not available
- Hides ads and premium promotions on all Studydrive pages:
  - Embedded feed ads
  - Inline banner ads
  - "Download documents with Premium" promo card
  - "Go Premium" button in the sidebar
  - Fullscreen premium pop-up on document pages

## Installation

### Firefox

Download the signed `.xpi` file from the [latest release](https://github.com/itacentury/StudydriveDownloader/releases/latest) and open it in Firefox. Firefox asks for confirmation; afterwards the extension is installed permanently.

Requires Firefox 140 or newer (Firefox for Android 142 or newer).

### Chrome

Requires Chrome 111 or newer.

1. Clone or download this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.

Chrome then shows the warning "Unrecognized manifest key 'browser_specific_settings'". It is harmless: the key only holds Firefox settings.

## Development

Load the extension temporarily in Firefox:

1. Pack the source files with `uv run build_release.py --dev` (requires [uv](https://docs.astral.sh/uv/)). This creates `studydrive-enhancer-<version>.zip` in the repository root. It packs the tracked files of `extension/` as they are in the working tree, uncommitted edits included. Without `--dev` the script refuses uncommitted changes.
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Select the zip file. After every change, rebuild the zip and reload the extension.

Loading the zip instead of `manifest.json` is needed when Firefox runs as Flatpak or Snap: the sandbox only grants access to the selected file, not to the rest of the folder.

Building the zip requires a git checkout: a "Download ZIP" of the source from GitHub cannot build it.

Check the Python tooling with `uv run ruff format --check && uv run ruff check && uv run mypy`.

The icons in `extension/icons/` are rendered with ImageMagick 7 (`magick`), one for each size listed under `icons` in `manifest.json`. The `RSVG:` prefix requires an ImageMagick built with librsvg (`magick -list format | grep RSVG`); its internal SVG renderer and other delegates produce different pixels. 16 and 32 px are rendered from `docs/icon-small.svg`, whose thicker arrow stays legible at that size. Both SVGs share the gradient and the hexagon, so a change to either has to be made in both files and followed by re-rendering every size. Only the 128 px icon is padded: Chrome expects 96 px of artwork centred on its 128 px canvas, while the smaller sizes fill their canvas like other add-on icons:

```bash
magick -background none -density 384 RSVG:docs/icon-small.svg -resize 16x16 -strip PNG32:extension/icons/icon16.png
magick -background none -density 384 RSVG:docs/icon-small.svg -resize 32x32 -strip PNG32:extension/icons/icon32.png
magick -background none -density 384 RSVG:docs/icon.svg -resize 48x48 -strip PNG32:extension/icons/icon48.png
magick -background none -density 384 RSVG:docs/icon.svg -resize 96x96 -strip PNG32:extension/icons/icon96.png
magick -background none -density 384 RSVG:docs/icon.svg -resize 96x96 -gravity center -extent 128x128 -strip PNG32:extension/icons/icon128.png
```

## Releasing

1. Bump `version` in `extension/manifest.json` and merge the changes into `main`.
2. Tag the release on the up-to-date `main` branch: `git tag v<version>` and `git push origin v<version>`
3. Check out the tag with `git checkout v<version>` and build the zip with `uv run build_release.py`. The script packs the working tree and refuses to run while `extension/` has uncommitted changes or `HEAD` is not tagged `v<version>`. Builds of the same tag are reproducible: byte-identical with the same Python and zlib version.
4. Upload the zip in the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) as a self-distributed ("On your own") version, download the signed `.xpi` and rename it to `studydrive-enhancer-<version>.xpi`.
5. Publish the GitHub release for the tag with the signed `.xpi` attached, so that the [latest release](https://github.com/itacentury/StudydriveDownloader/releases/latest) link points to it: `gh release create v<version> studydrive-enhancer-<version>.xpi --generate-notes`
6. Only after the GitHub release is published, add the version to `updates.json` on `main`, with the release asset's download URL as `update_link`. Never merge it together with the version bump: installed copies check this file through `update_url` in the manifest and update themselves, so every change on `main` goes live immediately, and a link to a missing asset makes their update check fail without notice. Check it with `uv run check_updates.py --online` before pushing; CI runs the same check.
   Give each new entry the manifest's Firefox minimum as `strict_min_version`, so Firefox does not offer the release to a version that cannot install it:
   ```json
   { "version": "<version>", "update_link": "…",
     "browser_specific_settings": { "gecko": { "strict_min_version": "140.0" } } }
   ```

## Credits

- The download feature is based on the extension by equirinya ([source](https://chrome-stats.com/d/ohkccfdaajijclbgagenjjejkffbmkmo)), extracted from its `.crx` file.
- Capturing the viewer's preview PDF is adapted from phawdk's StudydriveDownload (formerly at `github.com/phawdk/studydrive-download`; the repository and account no longer exist).
- The `.xpi` was signed by Mozilla for this fork.
