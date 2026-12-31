import starter from '../../shared/starter.json' with {type: 'json'};
import {cleanContent, CONTENT_KEY, imageKey, MAX_CONTENT, referencedImages} from '../../shared/content.js';
import {login, logout, session} from '../../server/auth.js';
import {json, readJSON, RequestError, sameOrigin} from '../../server/http.js';
import {haveImages, listImages, serveImage, uploadImage} from '../../server/images.js';
import {withMutation} from '../../server/mutations.js';
import {upgradeContent} from '../../shared/upgrade.js';

const imageCooldown = 120_000;

async function published(env) {
  const saved = await env.CONTENT.get(CONTENT_KEY, 'json');
  return saved ? upgradeContent(saved) : starter;
}

async function save(incoming, env, current, markPending) {
  if (incoming?.revision !== current.revision) {
    throw new RequestError(409, 'A newer revision is available. Export your changes before reloading.');
  }
  let content;
  try {
    content = cleanContent(incoming);
  } catch (error) {
    throw new RequestError(400, error.message);
  }
  const keys = [...referencedImages(content)];
  if (keys.length > 100) throw new RequestError(400, 'A site can reference up to 100 photographs.');
  if (!await haveImages(env.PHOTOS, keys)) {
    throw new RequestError(400, 'A referenced photograph is missing. Restore it or select a replacement.');
  }
  const result = {...content, revision: crypto.randomUUID(), updatedAt: new Date().toISOString()};
  await markPending(result.revision);
  await env.CONTENT.put(CONTENT_KEY, JSON.stringify(result));
  return json(result);
}

async function removeImage(request, env, key, current) {
  if (request.headers.get('If-Match') !== `"${current.revision}"`) {
    throw new RequestError(409, 'Reload the latest revision before deleting a photograph.');
  }
  if (referencedImages(current).has(key)) {
    throw new RequestError(409, 'Remove this photograph from all site sections and profiles, then publish first.');
  }
  if (Date.now() - Date.parse(current.updatedAt) < imageCooldown) {
    throw new RequestError(409, 'Wait two minutes after publishing before deleting photographs.');
  }
  await env.PHOTOS.prepare('DELETE FROM photos WHERE key = ?').bind(key).run();
  return new Response(null, {status: 204, headers: {'Cache-Control': 'no-store'}});
}

async function route(request, env) {
  const {pathname, searchParams} = new URL(request.url);
  const path = pathname.slice('/api/'.length);
  const method = request.method;
  if (method !== 'GET') sameOrigin(request);
  if (path === 'content' && method === 'GET') {
    const {boardMembers, ...content} = await published(env);
    return json({...content, boardMembers: boardMembers.filter(member => member.active)});
  }
  if (imageKey.test(path) && method === 'GET') {
    if (!referencedImages(await published(env), true).has(path)) throw new RequestError(404, 'Image not found.');
    return serveImage(request, env.PHOTOS, path);
  }
  if (path === 'auth/login' && method === 'POST') return login(request, env);
  if (path === 'auth/session' && method === 'GET') return json({authenticated: await session(request, env)});
  if (path === 'auth/logout' && method === 'POST') return logout();
  if (path.startsWith('admin/')) {
    if (!await session(request, env)) throw new RequestError(401, 'Sign in to continue.');
    if (path === 'admin/content') {
      if (method === 'GET') return json(await published(env));
      if (method === 'PUT') {
        const incoming = await readJSON(request, MAX_CONTENT);
        return withMutation(env.PHOTOS, () => published(env), (current, markPending) => save(incoming, env, current, markPending));
      }
    }
    if (path === 'admin/images') {
      if (method === 'POST') return json(await uploadImage(request, env.PHOTOS), 201);
      if (method === 'GET') {
        const cursor = searchParams.get('cursor') ?? '';
        if (cursor && !imageKey.test(cursor)) throw new RequestError(400, 'Invalid photo page.');
        return json(await listImages(env.PHOTOS, cursor));
      }
    }
    const key = path.slice('admin/'.length);
    if (imageKey.test(key)) {
      if (method === 'GET') return serveImage(request, env.PHOTOS, key, true);
      if (method === 'PUT') return json(await uploadImage(request, env.PHOTOS, key));
      if (method === 'DELETE') return withMutation(env.PHOTOS, () => published(env), current => removeImage(request, env, key, current));
    }
  }
  throw new RequestError(404, 'That API endpoint was not found.');
}

export const onRequest = async ({request, env}) => {
  try {
    const response = await route(request, env);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  } catch (error) {
    if (!(error instanceof RequestError)) console.error('NSA API operation failed', request.method);
    const response = error instanceof RequestError
      ? json({error: error.message}, error.status, error.headers)
      : json({error: 'The site could not complete the request. Please try again shortly.'}, 503);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  }
};
