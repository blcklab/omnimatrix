import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(resolve(root, '.principia/playground.json'), 'utf8'));
const expectedVersion = '0.1.0-alpha.22';
const assets = new Set();
let count = 0;

for (const plugin of manifest.plugins) {
  for (const asset of [plugin.asset, ...(plugin.imports ?? []).map(item => item.asset)]) {
    assert.equal(asset.package, '@blcklab/omnimatrix');
    assert.equal(asset.version, expectedVersion);
    assets.add(asset.path);
  }
  for (const example of plugin.examples) {
    const directory = resolve(root, plugin.examplesRoot, example.id);
    const html = await readFile(resolve(directory, 'index.html'), 'utf8');
    const css = await readFile(resolve(directory, 'style.css'), 'utf8');
    const js = await readFile(resolve(directory, 'main.js'), 'utf8');
    const metadata = JSON.parse(await readFile(resolve(directory, 'example.json'), 'utf8'));
    assert.equal(metadata.autoRun, true);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${example.id}: duplicate IDs`);
    assert(ids.every(id => id.startsWith('omni-')), `${example.id}: ID namespace`);
    for (const match of js.matchAll(/\b(?:element|listen)\('([^']+)'/g)) {
      assert(ids.includes(`omni-${match[1]}`), `${example.id}: missing ${match[1]}`);
    }
    for (const match of html.matchAll(/\bfor="([^"]+)"/g)) {
      assert(ids.includes(match[1]), `${example.id}: invalid label target`);
    }
    const syntax = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: js, encoding: 'utf8',
    });
    assert.equal(syntax.status, 0, syntax.stderr);
    assert(!/@import\b|url\s*\(|expression\s*\(|(?:https?:)?\/\/|(?:javascript|data)\s*:|behavior\s*:|-moz-binding/i.test(css));
    console.log(`PASS static: ${example.label}`);
    count++;
  }
}
assert.equal(count, 8);
console.log(`${count} examples passed static checks.`);

if (!process.argv[2]) {
  console.log('Published-package checks skipped. Supply the installed package directory to run them.');
  process.exit(0);
}

const packageRoot = resolve(process.argv[2]);
const metadata = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8'));
assert.equal(metadata.name, '@blcklab/omnimatrix');
assert.equal(metadata.version, expectedVersion);
const modules = new Map();
for (const path of assets) {
  modules.set(path, await import(pathToFileURL(resolve(packageRoot, path)).href));
}
const core = modules.get('dist/index.js');
const { encodeHybridSymbol, decodeHybridSymbol, renderHybridSVG, rasterizeHybridSymbol, decodeHybridRasterAutomatic } = core;
const text = new TextEncoder();
const bytes = text.encode('Hello OmniMatrix');
function roundTrip(payload, options = { S: 128, palette: 'DENSE_8', ecc: 'MEDIUM' }) {
  const symbol = encodeHybridSymbol(payload, options);
  assert.deepEqual(decodeHybridSymbol(symbol).payload, payload);
  assert.match(renderHybridSVG(symbol, 960), /<svg\b/);
  return symbol;
}
for (const palette of ['DENSE_8', 'RELIABLE_4']) {
  for (const ecc of ['LIGHT', 'MEDIUM', 'STRONG']) {
    for (const mask of [0, 1]) roundTrip(bytes, { S: 96, palette, ecc, mask });
  }
}
console.log('PASS package: palette, ECC, mask, SVG and logical round trips');
const symbol = roundTrip(bytes, { S: 96, palette: 'DENSE_8', ecc: 'MEDIUM' });
const { image } = rasterizeHybridSymbol(symbol, 960, 960);
assert.deepEqual(decodeHybridRasterAutomatic(image).decoded.payload, bytes);
console.log('PASS package: generated raster decode');

const { buildSmartPayload, parseSmartPayload, smartPayloadSummary } = modules.get('dist/payloads/index.js');
const { planSafePayloadAction } = modules.get('dist/actions/index.js');
const smart = buildSmartPayload({ kind: 'url', url: 'https://example.org' });
roundTrip(smart);
const parsed = parseSmartPayload(smart);
assert(smartPayloadSummary(parsed));
assert(planSafePayloadAction(parsed));
console.log('PASS package: smart payload and action planning');

const { packBinaryEnvelope, unpackBinaryEnvelope } = modules.get('dist/envelopes/index.js');
const packed = packBinaryEnvelope({ kind: 'file', filename: 'demo.txt', mediaType: 'text/plain', data: bytes });
roundTrip(packed);
const file = unpackBinaryEnvelope(packed);
assert.equal(file.filename, 'demo.txt');
assert.deepEqual(file.data, bytes);
console.log('PASS package: file envelope');

const { createTransferChunks, TransferCollector } = modules.get('dist/transfers/index.js');
const original = text.encode('Optical transfer test. '.repeat(20));
const chunks = await createTransferChunks(original, { chunkBytes: 128 });
assert(chunks.length > 1);
const collector = new TransferCollector();
let result;
for (const chunk of [...chunks].reverse()) {
  roundTrip(chunk, { S: 192, palette: 'DENSE_8', ecc: 'MEDIUM' });
  result = await collector.add(chunk);
}
assert.equal(result.status, 'complete');
assert.deepEqual(result.payload, original);
console.log('PASS package: reverse-order multisymbol collection');

const { encryptPayload, decryptPayload } = modules.get('dist/encryption/index.js');
const password = 'demo-only-not-a-secret';
const locked = await encryptPayload({ payload: bytes, password });
roundTrip(locked);
assert.deepEqual(await decryptPayload(locked, password), bytes);
await assert.rejects(() => decryptPayload(locked, password + '-wrong'));
console.log('PASS package: authenticated encryption and incorrect-password rejection');

const { signPayload, verifyTrustedSignedPayload } = modules.get('dist/signatures/index.js');
const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
const issuerId = 'omnimatrix-demo';
const signed = await signPayload({ issuerId, payload: bytes, privateKey: keys.privateKey });
roundTrip(signed);
const verified = await verifyTrustedSignedPayload(signed, new Map([[issuerId, keys.publicKey]]));
assert.equal(verified.status, 'trusted');
assert.deepEqual(verified.signed.payload, bytes);
assert.equal((await verifyTrustedSignedPayload(signed, new Map())).status, 'unknown-issuer');
console.log('PASS package: trusted and unknown signatures');
console.log('All package checks passed. Live Principia browser acceptance is still required.');
