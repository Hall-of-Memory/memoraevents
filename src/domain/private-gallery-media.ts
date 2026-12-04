import {
  authorizeGalleryAsset,
  authorizeGalleryGrant,
  hashOpaqueGalleryToken,
  type GalleryAccessGrant,
  type GalleryAssetScope,
} from './gallery-access.ts';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const transportId = /^[A-Za-z0-9_-]{1,256}$/;
const bearer = /^Bearer ([A-Za-z0-9_-]{32,256})$/i;

/**
 * Adapter contract: use authoritative, fresh grant data and private,
 * gallery-scoped storage. Never turn either ID into an unchecked file path,
 * return a public object URL, or cache a grant across requests.
 */
export interface PrivateGalleryMediaStore {
  findGrantByHash(hash: string): Promise<GalleryAccessGrant | null>;
  findAsset(galleryId: string, assetId: string): Promise<GalleryAssetScope | null>;
  openAsset(scope: GalleryAssetScope): Promise<{
    contentType: string;
    body: ArrayBuffer | ReadableStream<Uint8Array>;
  } | null>;
}

function privateHeaders(): Headers {
  return new Headers({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
}

function unavailable(status = 404): Response {
  return new Response(null, { status, headers: privateHeaders() });
}

/**
 * Unmounted HTTP boundary for synthetic/local verification. The Authorization
 * header is a technical test transport, not a decision about customer login.
 * No listing, token issuance, download policy, retention or route is provided.
 */
export async function servePrivateGalleryMedia(
  request: Request,
  requestedGalleryId: string,
  requestedAssetId: string,
  store: PrivateGalleryMediaStore,
  now = Date.now(),
): Promise<Response> {
  if (request.method !== 'GET') {
    const headers = privateHeaders();
    headers.set('Allow', 'GET');
    return new Response(null, { status: 405, headers });
  }
  const token = bearer.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token || !transportId.test(requestedGalleryId) || !transportId.test(requestedAssetId)) {
    return unavailable();
  }
  try {
    const grant = await store.findGrantByHash(await hashOpaqueGalleryToken(token));
    if (!grant) return unavailable();
    const access = await authorizeGalleryGrant(token, grant, requestedGalleryId, now);
    if (!access.ok) return unavailable();

    const asset = await store.findAsset(access.galleryId, requestedAssetId);
    if (!asset || asset.id !== requestedAssetId) return unavailable();
    const decision = authorizeGalleryAsset(access, asset);
    if (!decision.ok) return unavailable();

    // Pass only the verified identifiers, not an attacker-controlled object key.
    const media = await store.openAsset({ galleryId: decision.galleryId, id: decision.assetId });
    if (!media) return unavailable();
    if (!imageTypes.has(media.contentType)) {
      if (media.body instanceof ReadableStream) await media.body.cancel().catch(() => undefined);
      return unavailable();
    }
    const headers = privateHeaders();
    headers.set('Content-Type', media.contentType);
    return new Response(media.body, { status: 200, headers });
  } catch {
    // Infrastructure failures must not expose keys, tokens, metadata or stacks.
    return unavailable(503);
  }
}
