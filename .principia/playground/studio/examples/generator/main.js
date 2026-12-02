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


  function render() {
    const text = element('payload').value;
    const bytes = encoder.encode(text);
    const started = performance.now();
    const symbol = encodeHybridSymbol(bytes, {
      S: Number(element('size').value),
      palette: element('palette').value,
      ecc: element('ecc').value,
      mask: Number(element('mask').value),
    });
    const decoded = decodeHybridSymbol(symbol);
    const verified = sameBytes(bytes, decoded.payload);
    element('svg').value = showSymbol(symbol);
    element('bytes').textContent = String(bytes.length);
    element('capacity').textContent = String(symbol.maximumPayloadBytes);
    element('cells').textContent = String(symbol.layout.dataCount);
    element('usage').max = Math.max(1, symbol.maximumPayloadBytes);
    element('usage').value = bytes.length;
    element('result').textContent = [
      `Recovered: ${decoder.decode(decoded.payload)}`,
      `Logical round trip: ${verified ? 'MATCH' : 'MISMATCH'}`,
      `Encode + decode + SVG: ${(performance.now() - started).toFixed(1)} ms`,
    ].join('\n');
    report(verified ? 'Byte-for-byte verified. Not a camera scan.' : 'Payload mismatch.', !verified);
  }
  const refresh = attempt(() => {
    element('preview').replaceChildren();
    element('svg').value = '';
    element('result').textContent = '';
    for (const name of ['bytes', 'capacity', 'cells']) element(name).textContent = '—';
    element('usage').value = 0;
    render();
  });
  for (const name of ['size', 'palette', 'ecc', 'mask']) listen(name, 'change', refresh);
  listen('payload', 'change', refresh);
  listen('generate', 'click', refresh);
  listen('restore', 'click', () => {
    element('payload').value = 'https://github.com/blcklab/omnimatrix';
    element('size').value = '96';
    element('palette').value = 'DENSE_8';
    element('ecc').value = 'MEDIUM';
    element('mask').value = '1';
    void refresh();
  });
  void refresh();

  return () => lifetime.abort();
}
