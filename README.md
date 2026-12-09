# Studydrive Enhancer

Browser extension that makes Studydrive usable again: it brings back the download button and hides ads and premium promotions.

## Features

- Re-enables the download button on document pages
- Falls back to the preview PDF already loaded by the document viewer when the original file is not available
- Hides ads and premium promotions on all Studydrive pages:
  - Embedded feed ads
  - "Download documents with Premium" promo card
  - "Go Premium" button in the sidebar
  - Fullscreen premium pop-up on document pages

## Installation

### Firefox

Download the signed `.xpi` file from the [latest release](https://github.com/itacentury/StudydriveDownloader/releases/latest) and open it in Firefox. Firefox asks for confirmation; afterwards the extension is installed permanently.

### Chrome

1. Clone or download this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

## Development

Load the extension temporarily in Firefox:

1. Pack the source files:
   `zip -r studydrive.zip manifest.json download_button.js preview_capture.js spinner.css hide_ads.css icons`
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Select the zip file. After every change, rebuild the zip and reload the extension.

Loading the zip instead of `manifest.json` is needed when Firefox runs as Flatpak or Snap: the sandbox only grants access to the selected file, not to the rest of the folder.

## Credits

- The download feature is based on the extension by equirinya ([source](https://chrome-stats.com/d/ohkccfdaajijclbgagenjjejkffbmkmo)), extracted from its `.crx` file.
- Capturing the viewer's preview PDF is adapted from phawdk's StudydriveDownload ([source](https://github.com/phawdk/studydrive-download)).
- The `.xpi` was signed by Mozilla for this fork.
