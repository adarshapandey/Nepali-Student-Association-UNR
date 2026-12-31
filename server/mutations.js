import {RequestError} from './http.js';

const lease = 180_000;

// D1 serializes edits and remembers the latest revision while KV propagates.
export async function withMutation(db, getPublished, operation) {
  const content = await getPublished();
  const now = Date.now();
  const owner = crypto.randomUUID();
  const acquired = await db.prepare(
    `UPDATE editor_state SET revision = ?1, pending = NULL, owner = ?2, expires_at = ?3
     WHERE id = 1 AND expires_at <= ?4 AND (revision IS NULL OR revision = ?1 OR pending = ?1)`,
  ).bind(content.revision, owner, now + lease, now).run();
  if (!acquired.meta.changes) {
    throw new RequestError(409, 'Another update is in progress or still reaching this location. Try again shortly.');
  }

  let pending;
  let completed = false;
  try {
    const result = await operation(content, async next => {
      const marked = await db.prepare(
        'UPDATE editor_state SET pending = ?, expires_at = ? WHERE id = 1 AND owner = ? AND expires_at > ?',
      ).bind(next, Date.now() + lease, owner, Date.now()).run();
      if (!marked.meta.changes) throw new RequestError(409, 'The publishing window expired. Try again.');
      pending = next;
    });
    completed = true;
    return result;
  } finally {
    // Leave an ambiguous KV write marked until the lease expires.
    if (!pending || completed) {
      await db.prepare(
        'UPDATE editor_state SET revision = ?, pending = NULL, owner = NULL, expires_at = 0 WHERE id = 1 AND owner = ?',
      ).bind(pending ?? content.revision, owner).run();
    }
  }
}
