# OmniMatrix Optical Studio

The playground targets `@blcklab/omnimatrix@0.1.0-alpha.22` with native ESM modules. All examples use the actual library; the preview does not substitute a mock encoder.

- Optical Studio: symbol size, palette, ECC, mask, logical verification and SVG source.
- Palette Laboratory: compare real capacities at fixed geometry.
- Optical Decode Laboratory: generated raster and local image decoding (no camera access).
- Smart Payload Workshop: typed payloads and display-only action plans.
- File Envelope Laboratory: recover file bytes and metadata.
- Transfer Observatory: chunk collection, out-of-order assembly and integrity checks.
- Encryption Laboratory: password encryption and authenticated decryption.
- Signature Laboratory: ephemeral ES256 key, trusted and unknown issuer checks.

The logical round trip is not an optical scan. The raster laboratory tests RGB pixels; neither proves real-camera performance. The format is experimental and not QR-compatible. Cryptographic labs and transfers need Web Crypto in the sandbox. No real secrets should be entered. No external assets, actions, camera permissions or sandbox policy changes are required.

## Verify before publishing

```sh
node scripts/verify-principia-omnimatrix.mjs
CHECK_DIR=$(mktemp -d)
npm install --prefix "$CHECK_DIR" --no-save --ignore-scripts @blcklab/omnimatrix@0.1.0-alpha.22
node scripts/verify-principia-omnimatrix.mjs "$CHECK_DIR/node_modules/@blcklab/omnimatrix"
```

Open each example in Principia and exercise the controls. Confirm the generated raster can be decoded, collect the transfer in reverse, verify signatures with both trusted and empty key maps, and test correct and incorrect decryption passwords. The browser environment may impose additional limits; report errors rather than disable its restrictions.

For a portfolio screenshot, open Optical Studio at S=96, DENSE_8, MEDIUM, and expand the preview. The multicolor symbol is intentionally rendered unmodified on white to preserve its optical structure.
