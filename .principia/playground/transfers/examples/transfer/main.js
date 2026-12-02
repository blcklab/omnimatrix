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

  element('payload').maxLength = 2400;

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

  const { createTransferChunks, TransferCollector } = imports.transfers;
  let chunks = [];
  let collector = null;
  let original = null;
  let index = 0;
  let busy = false;

  function display() {
    if (!chunks.length) return;
    showSymbol(encodeFitting(chunks[index]));
    element('part').textContent = `Symbol ${index + 1} / ${chunks.length} · ${chunks[index].length} framed bytes`;
  }
  function lock(value) {
    busy = value;
    for (const name of ['split', 'prev', 'next', 'collect', 'reverse']) element(name).disabled = value;
  }
  async function add(part) {
    const recovered = decodeHybridSymbol(encodeFitting(chunks[part])).payload;
    const result = await collector.add(recovered);
    if (signal.aborted) return;
    element('progress').max = result.progress.total;
    element('progress').value = result.progress.received;
    element('progress-text').textContent = `${result.progress.received} / ${result.progress.total}`;
    if (result.status === 'complete') {
      const verified = sameBytes(original, result.payload);
      element('result').textContent = decoder.decode(result.payload);
      report(verified ? 'Complete transfer · SHA-256 and byte match.' : 'Recovered bytes mismatch.', !verified);
    } else {
      report(`Collector status: ${result.status}`);
    }
  }
  function task(callback) {
    return attempt(async () => {
      if (busy) return;
      lock(true);
      try { await callback(); } finally { if (!signal.aborted) lock(false); }
    });
  }
  listen('split', 'click', task(async () => {
    if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is unavailable in this sandbox.');
    const bytes = encoder.encode(element('payload').value);
    const parts = await createTransferChunks(bytes, { chunkBytes: Number(element('chunk-size').value) });
    if (signal.aborted) return;
    original = bytes;
    chunks = parts;
    collector = new TransferCollector();
    index = 0;
    element('progress').max = chunks.length;
    element('progress').value = 0;
    element('progress-text').textContent = `0 / ${chunks.length}`;
    element('result').textContent = '';
    display();
    report('Transfer ready. Collect parts in any order.');
  }));
  listen('prev', 'click', attempt(() => {
    if (busy || !chunks.length) return;
    index = (index + chunks.length - 1) % chunks.length;
    display();
  }));
  listen('next', 'click', attempt(() => {
    if (busy || !chunks.length) return;
    index = (index + 1) % chunks.length;
    display();
  }));
  listen('collect', 'click', task(async () => {
    if (!collector) throw new Error('Create a transfer first.');
    await add(index);
  }));
  listen('reverse', 'click', task(async () => {
    if (!collector) throw new Error('Create a transfer first.');
    collector = new TransferCollector();
    element('result').textContent = '';
    for (let part = chunks.length - 1; part >= 0 && !signal.aborted; part--) await add(part);
  }));
  report('Select Create transfer to begin.');

  return () => lifetime.abort();
}
