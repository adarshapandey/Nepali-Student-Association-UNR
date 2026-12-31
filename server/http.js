export class RequestError extends Error {
  constructor(status, message, headers) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

export function json(data, status = 200, headers) {
  const resultHeaders = new Headers(headers);
  resultHeaders.set('Cache-Control', 'no-store');
  return Response.json(data, {status, headers: resultHeaders});
}

export function sameOrigin(request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('X-NSA-Request') !== '1') {
    throw new RequestError(403, 'Open the website directly and try again.');
  }
}

export async function readBytes(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) throw new RequestError(413, 'The file or document is too large.');
  if (!request.body) throw new RequestError(400, 'The request is empty.');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new RequestError(413, 'The file or document is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function readJSON(request, max) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') throw new RequestError(415, 'Expected JSON.');
  const bytes = await readBytes(request, max);
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch {
    throw new RequestError(400, 'The JSON document could not be read.');
  }
}
