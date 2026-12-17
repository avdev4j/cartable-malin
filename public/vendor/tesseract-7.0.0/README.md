# Tesseract.js (lecture de photos / photo text recognition)

Used by the guide to scan a page for a reading mission. Everything runs in the browser: the photo never leaves the device.

| File | Source | License |
|---|---|---|
| `tesseract.esm.min.js`, `worker.min.js` | npm `tesseract.js` 7.0.0 (`dist/`) | Apache-2.0 (`LICENSE-tesseract.js`) |
| `tesseract-core-lstm.wasm.js`, `tesseract-core-simd-lstm.wasm.js` | npm `tesseract.js-core` 7.0.0 | Apache-2.0 (`LICENSE-tesseract.js-core`) |
| `lang/fra.traineddata.gz`, `lang/eng.traineddata.gz` | npm `@tesseract.js-data/fra` and `@tesseract.js-data/eng` 1.0.0 (`4.0.0_best_int`), from tesseract-ocr/tessdata | Apache-2.0 |

To update: install the new versions with npm, copy the same files here into a folder named after the new version, and change `OCR_BASE` in `public/js/ocr.js`.
