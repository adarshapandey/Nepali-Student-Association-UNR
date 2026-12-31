import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {makeHash} from '../server/auth.js';

export const photo = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOYqa0PAAJUAPTpLqn9AAAAAElFTkSuQmCC',
  'base64',
);

export async function runtime(test) {
  const dir = await mkdtemp(join(tmpdir(), 'nsa-test-'));
  const port = await new Promise((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const assigned = server.address().port;
      server.close(() => resolve(assigned));
    });
  });
  const password = randomBytes(32).toString('base64url');
  const secret = randomBytes(32).toString('base64url');
  const hash = await makeHash(password);
  const child = spawn('node_modules/.bin/wrangler', [
    'pages', 'dev', 'dist', '--kv', 'CONTENT', '--r2', 'PHOTOS', '--compatibility-date', '2026-12-15',
    '--persist-to', dir, '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0',
    '--binding', 'ADMIN_USERNAME=local-test',
    '--binding', 'ADMIN_PASSWORD_HASH=' + hash,
    '--binding', 'SESSION_SECRET=' + secret,
  ], {env: {...process.env, WRANGLER_LOG_PATH: join(dir, 'wrangler.log'), WRANGLER_SEND_METRICS: 'false'}});
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const exited = new Promise(resolve => child.on('close', resolve));
  test.after(async () => {
    child.kill();
    await exited;
    await rm(dir, {recursive: true, force: true});
  });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    try {
      const response = await fetch(base + '/api/content');
      if (response.ok) return {base, password, secret, hash};
    } catch { /* Wait for the local listener. */ }
    await wait(150);
  }
  throw new Error('Local Pages did not start.\n' + output.replaceAll(hash, '[redacted]').replaceAll(secret, '[redacted]'));
}

export function client(base) {
  let cookie = '';
  return async function request(path, {method = 'GET', data, file, headers = {}, withoutCookie = false} = {}) {
    const outgoing = {...(method === 'GET' ? {} : {Origin: base, 'X-NSA-Request': '1'}), ...headers};
    if (cookie && !withoutCookie) outgoing.Cookie = cookie;
    if (data !== undefined) outgoing['Content-Type'] = 'application/json';
    const response = await fetch(base + '/api/' + path, {
      method, headers: outgoing, body: data !== undefined ? JSON.stringify(data) : file,
    });
    const setCookie = response.headers.get('Set-Cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return response;
  };
}
