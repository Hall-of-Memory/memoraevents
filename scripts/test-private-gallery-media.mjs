import assert from 'node:assert/strict';
import {
  generateOpaqueGalleryToken, hashOpaqueGalleryToken,
} from '../src/domain/gallery-access.ts';
import { servePrivateGalleryMedia } from '../src/domain/private-gallery-media.ts';

const now = Date.UTC(2026, 11, 4);
const tokenA = generateOpaqueGalleryToken();
const tokenB = generateOpaqueGalleryToken();
const hashA = await hashOpaqueGalleryToken(tokenA);
const hashB = await hashOpaqueGalleryToken(tokenB);
const grants = new Map([
  [hashA, { galleryId: 'event-a', tokenHash: hashA, expiresAt: now + 60_000 }],
  [hashB, { galleryId: 'event-b', tokenHash: hashB, expiresAt: now + 60_000 }],
]);
const assets = new Map([
  ['event-a/photo-1', { galleryId: 'event-a', id: 'photo-1' }],
  ['event-b/photo-1', { galleryId: 'event-b', id: 'photo-1' }],
  ['event-a/foreign', { galleryId: 'event-b', id: 'foreign' }],
  ['event-a/wrong-id', { galleryId: 'event-a', id: 'other' }],
  ['event-a/active-content', { galleryId: 'event-a', id: 'active-content' }],
]);
const reads = [];
const lookups = [];
const store = {
  async findGrantByHash(hash) {
    lookups.push(hash);
    return grants.get(hash) ?? null;
  },
  async findAsset(galleryId, id) {
    return assets.get(galleryId + '/' + id) ?? null;
  },
  async openAsset({ galleryId, id }) {
    reads.push([galleryId, id]);
    return {
      contentType: id === 'active-content' ? 'image/svg+xml' : 'image/jpeg',
      body: new TextEncoder().encode('synthetic-' + galleryId).buffer,
    };
  },
};
function request(token, method = 'GET', url = 'https://gallery.invalid/media') {
  return new Request(url, { method, headers: token ? { Authorization: 'Bearer ' + token } : {} });
}
function assertPrivate(response) {
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(response.headers.get('Location'), null);
  assert.equal(response.headers.get('ETag'), null);
}
async function deny(req, gallery, id, clock = now, adapter = store, status = 404) {
  const count = reads.length;
  const response = await servePrivateGalleryMedia(req, gallery, id, adapter, clock);
  assert.equal(response.status, status);
  assertPrivate(response);
  assert.equal(await response.text(), '');
  assert.equal(reads.length, count, 'unauthorized request must not open media');
}

for (const [token, gallery] of [[tokenA, 'event-a'], [tokenB, 'event-b']]) {
  const response = await servePrivateGalleryMedia(request(token), gallery, 'photo-1', store, now);
  assert.equal(response.status, 200);
  assertPrivate(response);
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(await response.text(), 'synthetic-' + gallery);
}
assert.deepEqual(reads, [['event-a', 'photo-1'], ['event-b', 'photo-1']]);
assert.deepEqual(lookups, [hashA, hashB], 'store sees only hashes, never bearer tokens');

const lookupCount = lookups.length;
await deny(request(), 'event-a', 'photo-1');
await deny(request('short'), 'event-a', 'photo-1');
await deny(request(undefined, 'GET', 'https://gallery.invalid/media?token=' + tokenA), 'event-a', 'photo-1');
await deny(request(tokenA), 'event-a', '../photo-1');
await deny(request(tokenA), 'event-a', 'photo/1');
await deny(request(tokenA, 'POST'), 'event-a', 'photo-1', now, store, 405);
assert.equal(lookups.length, lookupCount, 'invalid transport must not reach store');
await deny(request(generateOpaqueGalleryToken()), 'event-a', 'photo-1');
await deny(request(tokenA), 'event-b', 'photo-1');
await deny(request(tokenB), 'event-a', 'photo-1');
await deny(request(tokenA), 'event-a', 'foreign');
await deny(request(tokenA), 'event-a', 'wrong-id');
await deny(request(tokenA), 'event-a', 'missing');
await deny(request(tokenA), 'event-a', 'photo-1', now + 60_000);
await deny(request(tokenA), 'event-a', 'photo-1', now, { ...store, findGrantByHash: async () => grants.get(hashB) });

// A previously successful token must be checked afresh on the next request.
grants.set(hashA, { ...grants.get(hashA), revokedAt: now });
await deny(request(tokenA), 'event-a', 'photo-1');
grants.set(hashA, { ...grants.get(hashA), revokedAt: null });
const response = await servePrivateGalleryMedia(request(tokenA), 'event-a', 'active-content', store, now);
assert.equal(response.status, 404, 'active content must never be served as a gallery photo');
assertPrivate(response);
assert.equal(await response.text(), '');
await deny(request(tokenA), 'event-a', 'photo-1', now, {
  ...store, findGrantByHash: async () => { throw new Error('private storage detail'); },
}, 503);

let cancelled = false;
const rejectedStream = new ReadableStream({ cancel() { cancelled = true; } });
await deny(request(tokenA), 'event-a', 'photo-1', now, {
  ...store, openAsset: async () => ({ contentType: 'text/html', body: rejectedStream }),
});
assert.equal(cancelled, true, 'rejected media stream must be cancelled');

console.log('private-gallery-http-boundary-ok');
