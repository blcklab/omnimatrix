export function run({ module, imports }) {

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const { encodeHybridSymbol, decodeHybridSymbol, renderHybridSVG } = module;

  function element(name) {
    const node = document.getElementById(`omni-${name}`);
    if (!node) {
      throw new Error(`Missing OmniMatrix element: omni-${name}`);
    }
    return node;
  }

  element('payload').maxLength = 1200;
  element('file').accept = 'image/png,image/jpeg,image/webp';

  function report(message, error = false) {
    if (signal.aborted) return;
    const status = element('status');
    status.textContent = message;
    status.dataset.error = String(error);
  }

  function listen(name, event, callback) {
    element(name).addEventListener(event, callback, { signal });
  }

  function attempt(callback) {
    return async () => {
      try {
        await callback();
      } catch (error) {
        report(`${error.code ? error.code + ': ' : ''}${error.message ?? error}`, true);
      }
    };
  }


  function sameBytes(left, right) {
    return left.length === right.length && left.every((byte, index) => byte === right[index]);
  }

  function encodeFitting(bytes) {
    // Increase geometry only when the library reports insufficient capacity.
    for (const S of [96, 128, 160, 192, 256]) {
      try {
        return encodeHybridSymbol(bytes, { S, palette: 'DENSE_8', ecc: 'MEDIUM' });
      } catch (error) {
        if (error.code !== 'CAPACITY_EXCEEDED') throw error;
      }
    }
    throw new Error('Payload exceeds this example’s size limit.');
  }

  const { rasterizeHybridSymbol, decodeHybridRasterAutomatic } = module;
  const canvas = element('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D is unavailable.');
  let expected = null;
  let ready = false;

  const generate = attempt(() => {
    const bytes = encoder.encode(element('payload').value);
    const symbol = encodeFitting(bytes);
    const { image } = rasterizeHybridSymbol(symbol, 960, 960);
    canvas.width = image.width;
    canvas.height = image.height;
    const rgba = context.createImageData(image.width, image.height);
    for (let i = 0, j = 0; i < image.data.length; i += 3, j += 4) {
      rgba.data.set([image.data[i], image.data[i + 1], image.data[i + 2], 255], j);
    }
    context.putImageData(rgba, 0, 0);
    expected = bytes;
    ready = true;
    element('result').textContent = '';
    report('Generated raster ready. Select Decode pixels.');
  });
  const scan = attempt(() => {
    if (!ready) throw new Error('Generate or import an image first.');
    element('result').textContent = '';
    const { width, height } = canvas;
    const rgba = context.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      data[j] = rgba[i];
      data[j + 1] = rgba[i + 1];
      data[j + 2] = rgba[i + 2];
    }
    const started = performance.now();
    const { decoded } = decodeHybridRasterAutomatic({ width, height, data });
    const verified = expected === null ? null : sameBytes(expected, decoded.payload);
    element('result').textContent = `${decoder.decode(decoded.payload)}\n${decoded.payload.length} bytes · ${(performance.now() - started).toFixed(1)} ms`;
    report(verified === false ? 'Decoded bytes differ from the original.' : 'Optical decoder recovered bytes.', verified === false);
  });
  listen('generate', 'click', generate);
  listen('scan', 'click', scan);
  listen('file', 'change', attempt(async () => {
    const file = element('file').files[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) throw new Error('Image exceeds 12 MiB.');
    const bitmap = await createImageBitmap(file);
    try {
      if (signal.aborted) return;
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      expected = null;
      ready = true;
      element('result').textContent = '';
      report('Local image ready. Select Decode pixels.');
    } finally {
      bitmap.close();
    }
  }));
  void generate();

  return () => lifetime.abort();
}
