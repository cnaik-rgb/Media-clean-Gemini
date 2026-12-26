# MEDIA CLEANER — Photo Studio v2

Private, 100% client-side photo studio that removes corner star marks and strips AI content metadata (C2PA, JUMBF, XMP, IPTC DigitalSourceType, EXIF, GPS) directly in your browser. Zero backend, zero uploads, zero external dependencies.

## Package Structure

```text
MEDIA-CLEANER-PHOTO/
├── index.html                 Multi-file website entry point (for hosting or local server)
├── MEDIA-CLEANER-PHOTO.html   Complete standalone single-file offline HTML version
├── css/
│   └── styles.css             Animated obsidian/light responsive UI stylesheet
├── js/
│   ├── patterns.js            Exact binary pattern opacity maps (WM_B64, BIG_B64)
│   ├── algo_engine.js         Exact inverse-alpha unblending + optional soft-glow inpaint & drag-box erase
│   ├── metadata_cleaner.js    Binary JPEG/PNG/WebP AI-metadata scanner & post-clean verifier
│   └── photo_app.js           UI controller, animations, split/zoom/box/copy/download/report
├── assets/
│   └── icon.svg               Vector app icon & favicon
├── manifest.webmanifest       Web app manifest (homescreen install metadata)
├── LICENSE.txt                Preserved MIT open-source license notices
└── README.md                  This documentation
```

## How to Use

- **Offline / Single file:** Open `MEDIA-CLEANER-PHOTO.html` directly in Chrome, Safari, Edge, or Android Chrome.
- **Website Hosting:** Upload all files in this folder (`index.html`, `css/`, `js/`, `assets/`, `manifest.webmanifest`) to Netlify, Vercel, GitHub Pages, Cloudflare Pages, or any static host.
- **Local preview server (optional):** Run `python3 -m http.server 8080` inside this folder and open `http://localhost:8080`.

## Key Features

- **Exact Star Removal:** Preserves the original inverse-alpha pixel reconstruction algorithm for small & large Gemini star marks, with optional soft-glow fallback and manual **Tap / Drag-Box `Set Target`**.
- **AI Tracking & Metadata Stripper + Verifier:** Scans raw JPEG (`APP0–APP15`, `COM`), PNG (`caBX`, `tEXt`, `zTXt`, `iTXt`, `eXIf`, `tIME`, `pHYs`, `iCCP`), and WebP (`EXIF`, `XMP `, `C2PA`, `ICCP`) metadata before cleaning, strips all container metadata via pixel-only canvas re-encoding, and re-scans the output Blob to verify `0 AI tags left`.
- **Interactive Preview:** Draggable Split Slider, Before / After tabs, Hold Original button, Corner Zoom (`1x / 2x / 4x`), and Before-vs-After Metadata Inspector modal.
- **Privacy & Export Controls:** Lossless PNG (default), JPG 95%, WebP 95%, Copy to Clipboard, neutral camera filename (`IMG_YYYYMMDD_HHMMSS.ext`), optional subtle grain (`0–3%`, default `0%`), and direct individual/batch downloads (no forced ZIP).

## Important Technical Note

Removing file/container metadata (`C2PA`, `JUMBF`, `IPTC DigitalSourceType`, `trainedAlgorithmicMedia`, `XMP`, `EXIF`, `GPS`) clears the tags commonly checked by Instagram, Facebook, Threads, X/Twitter, TikTok, and LinkedIn for AI Info labels. Invisible pixel-frequency cryptographic watermarks (such as Google SynthID) are **not** claimed removed.
