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

  element('payload').maxLength = 800;
  element('password').maxLength = 120;
  element('password').autocomplete = 'off';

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

  const { encryptPayload, decryptPayload } = imports.encryption;
  let locked = null;
  let busy = false;
  function task(callback) {
    return attempt(async () => {
      if (busy) return;
      busy = true;
      for (const name of ['encrypt', 'decrypt', 'wrong']) element(name).disabled = true;
      try {
        if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is unavailable in this sandbox.');
        await callback();
      } finally {
        busy = false;
        if (!signal.aborted) for (const name of ['encrypt', 'decrypt', 'wrong']) element(name).disabled = false;
      }
    });
  }
  listen('encrypt', 'click', task(async () => {
    locked = null;
    element('result').textContent = '';
    element('preview').replaceChildren();
    const encrypted = await encryptPayload({ payload: encoder.encode(element('payload').value), password: element('password').value });
    if (signal.aborted) return;
    const symbol = encodeFitting(encrypted);
    locked = decodeHybridSymbol(symbol).payload;
    showSymbol(symbol);
    element('result').textContent = `${locked.length} encrypted bytes. Plaintext is not displayed.`;
    report('Encrypted payload ready.');
  }));
  async function decrypt(password) {
    if (!locked) throw new Error('Encrypt a message first.');
    element('result').textContent = '';
    const plaintext = await decryptPayload(locked, password);
    if (signal.aborted) return;
    element('result').textContent = decoder.decode(plaintext);
    report('Authenticated decryption succeeded.');
  }
  listen('decrypt', 'click', task(() => decrypt(element('password').value)));
  listen('wrong', 'click', task(() => decrypt(element('password').value + '-wrong')));
  report('Select Encrypt and encode to begin.');

  return () => lifetime.abort();
}
