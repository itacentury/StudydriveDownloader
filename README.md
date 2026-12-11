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

Install it from [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/studydrive-enhancer/). Firefox updates it automatically.

Requires Firefox 140 or newer (Firefox for Android 142 or newer).

If the extension stops working, for example after an update, open `about:addons`, choose Studydrive Enhancer, open the **Permissions and data** tab and turn on every `studydrive.net` entry under **Optional**. On Firefox for Android, open the menu, choose **Extensions** → **Manage extensions** → Studydrive Enhancer → **Permissions** and turn on every `studydrive.net` entry there. Firefox lets you revoke them, and without them the extension does not run on Studydrive.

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
4. Upload the zip in the [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) as a new version of Studydrive Enhancer and choose **On this site**. After Mozilla's review the version is published in the store, and installed copies update through addons.mozilla.org.
5. Upload the same zip as a new version of Studydrive Enhancer in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole). The first upload creates a new item instead; fill in:
   - its store listing
   - the **Privacy practices** tab: permission justifications and data usage. Under data usage tick **Website content**, because the extension reads the viewer's PDF and the document title, and **Web history**, because it stores the id of a visited document and sends it to `www.studydrive.net`. Google requires data handled only on the device to be disclosed as well, so the privacy policy's "does not collect" does not mean that no box applies.
   - the privacy policy URL: `https://github.com/itacentury/StudydriveDownloader/blob/main/PRIVACY.md`
6. Optionally publish a GitHub release for the tag: `gh release create v<version> --generate-notes`

If Mozilla or the Chrome Web Store rejects the version in review, do not re-upload it: AMO refuses a version number it has seen, and both stores must get the same zip for each version. Fix the issue, bump `version` again and start over at step 1 with a new tag.

## Credits

- The download feature is based on the extension by equirinya ([source](https://chrome-stats.com/d/ohkccfdaajijclbgagenjjejkffbmkmo)), extracted from its `.crx` file.
- Capturing the viewer's preview PDF is adapted from phawdk's StudydriveDownload (formerly at `github.com/phawdk/studydrive-download`; the repository and account no longer exist).
