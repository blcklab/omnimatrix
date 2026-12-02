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

  const { signPayload, verifyTrustedSignedPayload } = imports.signatures;
  let signedBytes = null;
  let trusted = null;
  let busy = false;
  function task(callback) {
    return attempt(async () => {
      if (busy) return;
      busy = true;
      for (const name of ['sign', 'verify', 'unknown']) element(name).disabled = true;
      try {
        if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is unavailable in this sandbox.');
        await callback();
      } finally {
        busy = false;
        if (!signal.aborted) for (const name of ['sign', 'verify', 'unknown']) element(name).disabled = false;
      }
    });
  }
  listen('sign', 'click', task(async () => {
    signedBytes = null;
    trusted = null;
    element('result').textContent = '';
    element('preview').replaceChildren();
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const issuerId = 'omnimatrix-demo';
    const signed = await signPayload({ issuerId, payload: encoder.encode(element('payload').value), privateKey: keys.privateKey });
    if (signal.aborted) return;
    const symbol = encodeFitting(signed);
    signedBytes = decodeHybridSymbol(symbol).payload;
    trusted = new Map([[issuerId, keys.publicKey]]);
    showSymbol(symbol);
    element('result').textContent = `${signedBytes.length} signed bytes. Verify to authenticate.`;
    report('Signature generated with an ephemeral key.');
  }));
  async function verify(keys) {
    if (!signedBytes) throw new Error('Sign a payload first.');
    element('result').textContent = '';
    const result = await verifyTrustedSignedPayload(signedBytes, keys);
    if (signal.aborted) return;
    element('result').textContent = result.status === 'trusted' ? decoder.decode(result.signed.payload) : 'No authenticated content.';
    report(`Verification: ${result.status}`, result.status !== 'trusted');
  }
  listen('verify', 'click', task(() => verify(trusted)));
  listen('unknown', 'click', task(() => verify(new Map())));
  report('Select Sign and encode to begin.');

  return () => lifetime.abort();
}
