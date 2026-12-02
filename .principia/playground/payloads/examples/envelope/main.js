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

  element('name').maxLength = 80;
  element('payload').maxLength = 1000;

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

  function showSymbol(symbol, target = 'preview') {
    // Render only library-generated SVG as an inert image, not executable markup.
    const svg = renderHybridSVG(symbol, 960);
    const image = document.createElement('img');
    image.alt = 'Generated OmniMatrix optical symbol';
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    element(target).replaceChildren(image);
    return svg;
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

  const { packBinaryEnvelope, unpackBinaryEnvelope } = imports.envelopes;
  const pack = attempt(() => {
    const data = encoder.encode(element('payload').value);
    const packed = packBinaryEnvelope({
      kind: 'file',
      filename: element('name').value,
      mediaType: 'text/plain',
      data,
    });
    const symbol = encodeFitting(packed);
    const file = unpackBinaryEnvelope(decodeHybridSymbol(symbol).payload);
    showSymbol(symbol);
    const verified = sameBytes(data, file.data);
    element('result').textContent = JSON.stringify({ filename: file.filename, mediaType: file.mediaType, bytes: file.data.length, envelopeBytes: packed.length, text: decoder.decode(file.data), verified }, null, 2);
    report(verified ? 'File bytes recovered with metadata.' : 'File bytes mismatch.', !verified);
  });
  listen('pack', 'click', pack);
  void pack();

  return () => lifetime.abort();
}
