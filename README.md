# Studydrive Enhancer

Browser extension that makes Studydrive usable again: it brings back the download button and hides ads and premium promotions.

## Features

- Re-enables the download button on document pages
- Hides ads and premium promotions on all Studydrive pages:
  - Embedded feed ads
  - "Download documents with Premium" promo card
  - "Go Premium" button in the sidebar
  - Fullscreen premium pop-up on document pages

## Installation

### Firefox

Install the signed `.xpi` file. Firefox asks for confirmation; afterwards the extension is installed permanently.

### Chrome

Install the `.crx` file.

## Development

Load the extension temporarily in Firefox:

1. Pack the source files:
   `zip -r studydrive.zip manifest.json download_button.js spinner.css hide_ads.css icons`
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Select the zip file. After every change, rebuild the zip and reload the extension.

Loading the zip instead of `manifest.json` is needed when Firefox runs as Flatpak or Snap: the sandbox only grants access to the selected file, not to the rest of the folder.

## Credits

- The download feature is based on the extension by equirinya, extracted from its `.crx` file.
- The `.xpi` was signed by Mozilla for this fork.
