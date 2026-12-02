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

  element('value').maxLength = 200;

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

  const { buildSmartPayload, parseSmartPayload, smartPayloadSummary } = imports.payloads;
  const { planSafePayloadAction } = imports.actions;
  const defaults = {
    url: 'https://github.com/blcklab/omnimatrix',
    email: 'hello@example.org',
    contact: 'Ada Lovelace',
    wifi: 'Demo network',
    geo: '14.5995,120.9842',
  };
  const build = attempt(() => {
    const kind = element('kind').value;
    const value = element('value').value;
    const [latitude, longitude] = value.split(',').map(Number);
    const inputs = {
      url: { kind, url: value },
      email: { kind, address: value, subject: 'OmniMatrix demo' },
      contact: { kind, name: value },
      wifi: { kind, ssid: value, security: 'nopass' },
      geo: { kind, latitude, longitude },
    };
    const bytes = buildSmartPayload(inputs[kind]);
    const symbol = encodeFitting(bytes);
    const recovered = decodeHybridSymbol(symbol).payload;
    const parsed = parseSmartPayload(recovered);
    showSymbol(symbol);
    element('result').textContent = JSON.stringify({ summary: smartPayloadSummary(parsed), action: planSafePayloadAction(parsed) }, null, 2);
    report('Payload parsed. Action has not been executed.');
  });
  listen('kind', 'change', () => {
    element('value').value = defaults[element('kind').value];
    void build();
  });
  listen('build', 'click', build);
  void build();

  return () => lifetime.abort();
}
