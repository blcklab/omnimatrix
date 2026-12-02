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


  const compare = attempt(() => {
    const bytes = encoder.encode(element('payload').value);
    const results = [];
    for (const [palette, target] of [['RELIABLE_4', 'reliable'], ['DENSE_8', 'dense']]) {
      const symbol = encodeHybridSymbol(bytes, { S: 96, palette, ecc: element('ecc').value });
      showSymbol(symbol, target);
      const decoded = decodeHybridSymbol(symbol);
      results.push(`${palette}: ${symbol.maximumPayloadBytes} bytes capacity; ${sameBytes(bytes, decoded.payload) ? 'match' : 'mismatch'}`);
    }
    element('result').textContent = results.join('\n');
    report('Profiles compared at the same geometry.');
  });
  listen('compare', 'click', compare);
  listen('ecc', 'change', compare);
  void compare();

  return () => lifetime.abort();
}
