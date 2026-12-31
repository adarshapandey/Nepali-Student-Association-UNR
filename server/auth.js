import {json, readJSON, RequestError} from './http.js';

const cookieName = '__Host-nsa_session';
const sessionSeconds = 4 * 60 * 60;
export const iterations = 100_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0));
const safePart = /^[\w-]+$/;

export async function passwordDigest(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations}, key, 256);
}

export async function makeHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(24));
  return `pbkdf2-sha256:${iterations}:${encode(salt)}:${encode(await passwordDigest(password, salt))}`;
}

function configured(env) {
  const record = /^pbkdf2-sha256:100000:([\w-]{32}):([\w-]{43})$/.exec(env.ADMIN_PASSWORD_HASH ?? '');
  if (!env.ADMIN_USERNAME || !/^[\w-]{43,}$/.test(env.SESSION_SECRET ?? '') || !record) return null;
  return record;
}

function signingKey(env) {
  // Rotating any credential invalidates existing cookies.
  return crypto.subtle.importKey('raw', encoder.encode(JSON.stringify([
    env.SESSION_SECRET, env.ADMIN_USERNAME, env.ADMIN_PASSWORD_HASH,
  ])), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
}

function cookie(value, maxAge) {
  return `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

async function issue(env) {
  const payload = encode(encoder.encode(JSON.stringify({exp: Math.floor(Date.now() / 1000) + sessionSeconds, id: crypto.randomUUID()})));
  const signature = await crypto.subtle.sign('HMAC', await signingKey(env), encoder.encode(payload));
  return cookie(`${payload}.${encode(signature)}`, sessionSeconds);
}

export async function session(request, env) {
  const value = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-nsa_session=([^;]+)/)?.[1];
  if (!value || value.length > 250 || !configured(env)) return false;
  const parts = value.split('.');
  if (parts.length !== 2 || parts.some(part => !safePart.test(part))) return false;
  try {
    const [payload, signature] = parts;
    if (!await crypto.subtle.verify('HMAC', await signingKey(env), decode(signature), encoder.encode(payload))) return false;
    const {exp} = JSON.parse(decoder.decode(decode(payload)));
    return Number.isInteger(exp) && exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

async function throttle(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${env.SESSION_SECRET}:${ip}`));
  const windowSeconds = 900;
  const now = Math.floor(Date.now() / 1000);
  const key = `login:${Math.floor(now / windowSeconds)}:${encode(digest)}`;
  const previous = Number(await env.CONTENT.get(key) ?? 0);
  if (previous >= 5) throw new RequestError(429, 'Too many attempts. Try again later.', {'Retry-After': String(windowSeconds - now % windowSeconds)});
  try {
    await env.CONTENT.put(key, String(previous + 1), {expirationTtl: windowSeconds + 60});
  } catch {
    throw new RequestError(429, 'Login is temporarily limited. Wait before trying again.', {'Retry-After': '15'});
  }
}

export async function login(request, env) {
  const record = configured(env);
  if (!record) throw new RequestError(503, 'Administrator login has not been configured.');
  const body = await readJSON(request, 2048);
  if (typeof body?.username !== 'string' || body.username.length > 120 ||
      typeof body?.password !== 'string' || !body.password.length || body.password.length > 256) {
    throw new RequestError(400, 'Enter a username and password.');
  }
  await throttle(request, env);
  const [expectedUser, suppliedUser] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_USERNAME)),
    crypto.subtle.digest('SHA-256', encoder.encode(body.username)),
  ]);
  const candidate = await passwordDigest(body.password, decode(record[1]));
  const same = (left, right) => {
    if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(left, right);
    const first = new Uint8Array(left);
    const second = new Uint8Array(right);
    return first.reduce((difference, value, index) => difference | (value ^ second[index]), 0) === 0;
  };
  if (!(Number(same(expectedUser, suppliedUser)) & Number(same(candidate, decode(record[2]))))) {
    throw new RequestError(401, 'The username or password is incorrect.');
  }
  return json({authenticated: true}, 200, {'Set-Cookie': await issue(env)});
}

export function logout() {
  return json({authenticated: false}, 200, {'Set-Cookie': cookie('', 0)});
}
