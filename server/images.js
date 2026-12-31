import {imageKey, MAX_IMAGE} from '../shared/content.js';
import {readBytes, RequestError} from './http.js';

const types = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};

function looksLike(bytes, type) {
  if (bytes.length < 16) return false;
  const at = (index, ...signature) => signature.every((byte, offset) => bytes[index + offset] === byte);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === 'image/jpeg') return at(0, 255, 216, 255) && at(bytes.length - 2, 255, 217);
  if (type === 'image/png') return at(0, 137, 80, 78, 71, 13, 10, 26)
    && at(12, 73, 72, 68, 82) && at(bytes.length - 8, 73, 69, 78, 68);
  return at(0, 82, 73, 70, 70) && view.getUint32(4, true) + 8 === bytes.length
    && at(8, 87, 69, 66, 80) && at(12, 86, 80, 56) && [32, 76, 88].includes(bytes[15]);
}

export async function uploadImage(request, bucket) {
  const type = request.headers.get('Content-Type');
  if (!Object.hasOwn(types, type)) throw new RequestError(415, 'Choose a JPEG, PNG, or WebP image.');
  const bytes = await readBytes(request, MAX_IMAGE);
  if (!looksLike(bytes, type)) throw new RequestError(415, 'The file does not match its image format.');
  const key = `images/${crypto.randomUUID()}.${types[type]}`;
  await bucket.put(key, bytes, {httpMetadata: {contentType: type}});
  return {key};
}

export async function serveImage(request, bucket, key, admin = false) {
  if (!imageKey.test(key)) throw new RequestError(404, 'Image not found.');
  const etag = request.headers.get('If-None-Match');
  const object = await bucket.get(key, etag ? {onlyIf: new Headers({'If-None-Match': etag})} : undefined);
  if (!object) throw new RequestError(404, 'Image not found.');
  const type = object.httpMetadata?.contentType;
  if (!Object.hasOwn(types, type) || !key.endsWith('.' + types[type])) throw new RequestError(404, 'Image not found.');
  const headers = {
    'Content-Type': type,
    'Cache-Control': admin ? 'private, no-store' : 'public, max-age=300',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    ETag: object.httpEtag,
  };
  return 'body' in object ? new Response(object.body, {headers}) : new Response(null, {status: 304, headers});
}
