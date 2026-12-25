![AssetInspector — Oncilla Digital Archive, illustrative cover](docs/brand/cover.jpg)

# AssetInspector

**[Open the app online →](https://oncillaa.github.io/apps/assetinspector/)** · [Downloads](https://github.com/Oncillaa/assetinspector/releases) · [All 15 portable tools](https://github.com/Oncillaa/oncilla-offline-studio/releases/tag/v1.1.0)

[Русский README](README.ru.md) · [MIT license](LICENSE)


**A local image catalogue and texture/UI asset inspector for game developers and designers.** Select PNG, JPEG or WebP files from your device; inspect actual decoded pixels, tag and filter the library, then export a technical report or a visual contact sheet. No uploads, installation dependencies or server-side processing.

![Actual desktop screenshot](docs/desktop.png)

<details>
<summary>Mobile interface (Russian)</summary>
<img src="docs/mobile.png" width="390" alt="AssetInspector on a 390px mobile Chromium viewport, Russian interface">
</details>

## Start

With Node.js 20+ installed:

```sh
npm start
```

Open [http://127.0.0.1:8791](http://127.0.0.1:8791/). There is no package-install step. The small static server binds only to loopback; the app can also run on a static HTTPS host. A six-image original demo gives you something to inspect immediately.

1. Choose **Add images** (multiple files), or drop files into the library area. A successful first real import replaces the starter demo; later imports add to the library.
2. Use a filename/tag search and format, alpha, geometry or tag filters. Click a file for a visual preview and a precise breakdown.
3. Enter a manual tag such as `UI`, `Texture` or `Review` and click **Save**.
4. Tick images to include in the exports. **Select visible** only adds the currently filtered images to your selection; **Deselect** clears the entire selection. Filtering does not silently remove already-selected assets.
5. Export **Report JSON** or **Contact sheet PNG**.

The language button switches RU/EN and preserves that preference. **Save offline** optionally installs the static app shell for later offline reopens, when HTTPS/localhost and browser storage are available. The analysis and tags stay in the tab, not in persistent storage.

## What it checks

| Field | Meaning |
| --- | --- |
| Dimensions | Width and height of the actual browser-decoded image, in pixels (including supported browser orientation handling). |
| POT / NPOT | Both axes are exact powers of two, or at least one is not. An informational texture-sizing check, not a universal error. |
| Opaque | Every decoded alpha value is 255. This is pixel analysis, not a claim about whether the source has an alpha *channel*. |
| Binary alpha | Only 0 and 255 alpha values, with some transparent pixels. |
| Partial alpha | At least one alpha value is between 1 and 254. |
| Clear | Every decoded pixel has zero alpha. |
| Visible area | Percentage of pixels with alpha greater than zero, including partially transparent pixels. |
| Content bounds | Top-left `x,y,width,height` of the smallest rectangle covering alpha-positive pixels; empty images have no bounds. |
| Touches edge | Visible pixels reach a canvas edge. Informational; a fully filled texture can legitimately touch every edge. |

Images are re-read by the browser's image decoder after a strict format/container and size preflight. Only previews (at most 280 px on the longest axis) and computed metadata are retained when analysis completes. No EXIF/GPS/IPTC fields or raw pixel arrays are saved in reports.

## Exports

- `assetinspector-report.json` contains schema `assetinspector.report.v1`, aggregate counts, selected filenames (normalized basenames), size, image type, tag and computed statistics. Filename and tag may reveal information you typed, so share reports only when appropriate.
- `assetinspector-contact.png` is a labeled visual catalogue in library order. It uses scaled thumbnails on a checkerboard and dark background, **not** a lossless atlas or compressed replacement of the original images. It includes the selected filenames, dimensions, format, geometry/alpha status and fitted tags.

[View a real contact-sheet export from the original sample assets](docs/contact-sheet.png).

## Bounds and privacy

- Static PNG, standard JPEG and WebP; actual file bytes are checked, not just the extension or MIME label. APNG and animated WebP are not supported. Strict container checks can reject malformed or unusual files.
- Up to 48 images in the library, 12 MiB per file, 96 MiB of file bytes per import, dimensions up to 4,096 px on each axis and no more than 8,388,608 decoded pixels per image.
- Files are analysed sequentially to bound simultaneous work. There is no raw image storage or network upload. Contact-sheet dimensions are bounded and visual previews have a size limit.
- No account, telemetry, external fonts or third-party scripts. Runtime network activity is limited to serving the static app (and its optional offline cache). The language preference is the only persistent user preference. The cache's allowlist contains **only** app files.
- Original files are never modified. Tags and analysed results reset when the tab reloads or closes; export before leaving. The PNG/JPEG/WebP decoder and colour handling depend on the browser.

## Development

```sh
npm test                        # dependency-free core tests
python -m pip install playwright
python -m playwright install chromium
python test/browser.py          # integration test using a real Chromium
python test/browser.py --screenshots
```

Set `CHROMIUM` to an existing executable to avoid a second browser download. The browser test generates its own PNG/JPEG/WebP fixtures, imports them through the file picker, verifies decoded pixel alpha and bounds, tag/filters and selection, inspects JSON and PNG exports, and exercises offline reload and RU/EN touch UI at 320–390 px. The mobile screenshots are from emulation, not a physical phone.

### Static deployment

Copy only these runtime files, retaining the relative structure:

```
index.html  style.css  app.mjs  core.mjs  png.mjs  limits.mjs  demo.mjs  i18n.mjs
manifest.webmanifest  sw.js
assets/icon.svg  assets/install-192.png  assets/install-512.png
```

Deploy in a dedicated subdirectory. Bump the cache version in `sw.js` on each runtime release; the service worker only caches static assets in its own scope. Rebuild install icons with `node scripts/build-icons.mjs`.

[MIT](LICENSE) © Oncilla Lab contributors.
