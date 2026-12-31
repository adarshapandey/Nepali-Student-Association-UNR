import {RequestError} from './http.js';

const key = 'internal/editor-state.json';
const lease = 180_000;

// A conditional R2 write serializes the single editor's mutations. KV remains the content store.
export async function withMutation(bucket, getPublished, operation) {
  const previous = await bucket.get(key);
  const state = previous ? await previous.json() : null;
  const now = Date.now();
  if (state?.until > now) throw new RequestError(409, 'Another update is in progress. Try again shortly.');

  const content = await getPublished();
  if (state && content.revision !== state.revision && content.revision !== state.pending) {
    throw new RequestError(409, 'The latest revision is still reaching this location. Try again shortly.');
  }
  const lock = {revision: content.revision, owner: crypto.randomUUID(), until: now + lease};
  let stored = await bucket.put(key, JSON.stringify(lock), {
    onlyIf: previous ? {etagMatches: previous.etag} : {etagDoesNotMatch: '*'},
  });
  if (!stored) throw new RequestError(409, 'Another update started first. Try again shortly.');

  let revision = content.revision;
  let pending;
  let completed = false;
  try {
    const result = await operation(content, async next => {
      const marked = await bucket.put(key, JSON.stringify({...lock, pending: next}), {onlyIf: {etagMatches: stored.etag}});
      if (!marked) throw new RequestError(409, 'The publishing window expired. Try again.');
      stored = marked;
      pending = next;
    });
    if (pending) revision = pending;
    completed = true;
    return result;
  } finally {
    // If a KV write failed after the pending marker, leave it for recovery after the lease.
    if (!pending || completed) {
      await bucket.put(key, JSON.stringify({revision, until: 0}), {onlyIf: {etagMatches: stored.etag}});
    }
  }
}
