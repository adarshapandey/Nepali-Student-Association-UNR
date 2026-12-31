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

export async function uploadImage(request, db, restoreKey) {
  const type = request.headers.get('Content-Type');
  if (!Object.hasOwn(types, type)) throw new RequestError(415, 'Choose a JPEG, PNG, or WebP image.');
  if (restoreKey && (!imageKey.test(restoreKey) || !restoreKey.endsWith('.' + types[type]))) {
    throw new RequestError(415, 'The backup filename and photo format must match.');
  }
  const bytes = await readBytes(request, MAX_IMAGE);
  if (!looksLike(bytes, type)) throw new RequestError(415, 'The file does not match its image format.');
  const key = restoreKey ?? `images/${crypto.randomUUID()}.${types[type]}`;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const etag = '"' + digest.toHex() + '"';
  // Base64 stays within D1's row limit and avoids returning a JSON array per image byte.
  const inserted = await db.prepare(
    `INSERT OR IGNORE INTO photos (key, content_type, etag, data)
     SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM photos) < 250`,
  ).bind(key, type, etag, bytes.toBase64()).run();
  if (!inserted.meta.changes) {
    const existing = await db.prepare('SELECT etag FROM photos WHERE key = ?').bind(key).first();
    if (restoreKey && existing?.etag === etag) return {key};
    if (existing) throw new RequestError(409, 'A different photo already uses this backup filename.');
    throw new RequestError(409, 'The photo library is full. Back up and delete unused photos before uploading.');
  }
  return {key};
}

export async function serveImage(request, db, key, admin = false) {
  const etag = request.headers.get('If-None-Match') ?? '';
  const object = await db.prepare(
    "SELECT content_type, etag, CASE WHEN etag = ? OR ? = '*' THEN NULL ELSE data END AS data FROM photos WHERE key = ?",
  ).bind(etag, etag, key).first();
  if (!object) throw new RequestError(404, 'Image not found.');
  const headers = {
    'Content-Type': object.content_type,
    'Cache-Control': admin ? 'private, no-store' : 'public, max-age=300',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    ETag: object.etag,
  };
  return object.data === null ? new Response(null, {status: 304, headers})
    : new Response(Uint8Array.fromBase64(object.data), {headers});
}

export async function listImages(db, cursor) {
  const {results} = await db.prepare('SELECT key FROM photos WHERE key > ? ORDER BY key LIMIT 41').bind(cursor).all();
  const keys = results.slice(0, 40).map(row => row.key);
  return {keys, cursor: results.length > 40 ? keys.at(-1) : null};
}

export async function haveImages(db, keys) {
  if (!keys.length) return true;
  const result = await db.prepare(
    `SELECT count(*) AS count FROM photos WHERE key IN (${keys.map(() => '?').join(',')})`,
  ).bind(...keys).first();
  return result.count === keys.length;
}
