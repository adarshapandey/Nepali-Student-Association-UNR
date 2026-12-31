import assert from 'node:assert/strict';
import test from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import {cleanContent, cleanRich, safeHref, MAX_IMAGE} from '../shared/content.js';
import {client, photo, runtime} from './runtime.mjs';
import starterContent from '../shared/starter.json' with {type: 'json'};
import {upgradeContent} from '../shared/upgrade.js';

test('rich text accepts a constrained document and rejects unsafe attributes', () => {
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('//example.com'), null);
  assert.equal(safeHref('/housing'), '/housing');
  assert.equal(safeHref('https://unr.edu'), 'https://unr.edu/');
  assert.throws(() => cleanRich({type: 'doc', content: [{type: 'script'}]}));
  assert.throws(() => cleanRich({type: 'doc', content: [{type: 'image', attrs: {src: 'https://example.com/a.png'}}]}));
  const cleaned = cleanRich({type: 'doc', content: [{
    type: 'paragraph', attrs: {textAlign: 'center', title: 'ignored'},
    content: [{type: 'text', text: '<strong>literal</strong>', marks: [{type: 'bold'}]}],
  }]});
  assert.deepEqual(cleaned.content[0].attrs, {textAlign: 'center'});
});

test('existing content keeps its revision, custom copy, and members when upgraded', () => {
  const old = structuredClone(starterContent);
  old.version = 1;
  old.revision = 'existing-revision';
  old.settings.brand = 'NSA Reno';
  old.pages.home.intro = 'A custom introduction';
  old.boardMembers = [{id: 'existing-member', name: 'Existing Member', position: 'Vice-President', description: '', image: '', active: true}];
  const upgraded = upgradeContent(old);
  assert.equal(upgraded.revision, 'existing-revision');
  assert.equal(upgraded.pages.home.intro, 'A custom introduction');
  assert.equal(upgraded.boardMembers[0].tier, 'leadership');
  assert.equal(upgraded.settings.brand, 'Nepali Student Association (NSA)');
  assert.equal(cleanContent(upgraded).boardMembers.length, 1);
  assert.equal(upgradeContent({...old, boardMembers: []}).boardMembers.length, 13);
});

test('Pages API enforces sessions and publishes validated KV content with approved D1 photos', async t => {
  const {base, password, secret, hash} = await runtime(t);
  const request = client(base);
  const starter = await (await request('content')).json();
  assert.equal(starter.revision, 'starter');
  assert.equal(starter.boardMembers.length, 13);
  assert.equal((await request('admin/content')).status, 401);
  assert.equal((await request('admin/content', {method: 'PUT', data: starter})).status, 401);

  const credentials = {username: 'local-test', password};
  assert.equal((await request('auth/login', {method: 'POST', data: credentials, headers: {Origin: 'https://example.com'}})).status, 403);
  assert.equal((await request('auth/login', {method: 'POST', data: {...credentials, password: 'wrong'}})).status, 401);
  await wait(1100);
  const login = await request('auth/login', {method: 'POST', data: credentials});
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /^__Host-nsa_session=.+; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=14400$/);
  assert.deepEqual(await (await request('auth/session')).json(), {authenticated: true});
  const payload = Buffer.from(JSON.stringify({exp: Math.floor(Date.now() / 1000) - 1})).toString('base64url');
  const encoder = new TextEncoder();
  const keyMaterial = encoder.encode(JSON.stringify([secret, credentials.username, hash]));
  const signingKey = await crypto.subtle.importKey('raw', keyMaterial, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const signature = Buffer.from(await crypto.subtle.sign('HMAC', signingKey, encoder.encode(payload))).toString('base64url');
  assert.equal((await request('admin/content', {headers: {Cookie: '__Host-nsa_session=' + payload + '.' + signature}, withoutCookie: true})).status, 401);
  assert.equal((await request('admin/content', {method: 'PUT', data: starter, headers: {'X-NSA-Request': '0'}})).status, 403);
  const wrongFile = await request('admin/images', {method: 'POST', file: 'invalid', headers: {'Content-Type': 'image/png'}});
  assert.equal(wrongFile.status, 415);
  const tooLarge = await request('admin/images', {method: 'POST', file: Buffer.alloc(MAX_IMAGE + 1), headers: {'Content-Type': 'image/png'}});
  assert.equal(tooLarge.status, 413);
  const upload = () => request('admin/images', {method: 'POST', file: photo, headers: {'Content-Type': 'image/png'}});
  const first = await upload();
  assert.equal(first.status, 201, await first.clone().text());
  const {key} = await first.json();
  assert.equal((await request(key)).status, 404);
  const preview = await request('admin/' + key);
  assert.equal(preview.status, 200);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), photo);
  const second = await upload();
  assert.equal(second.status, 201, await second.clone().text());
  const {key: discarded} = await second.json();
  assert.equal((await request('admin/' + discarded, {method: 'DELETE', headers: {'If-Match': '"starter"'}})).status, 204);
  assert.equal((await request('admin/' + discarded)).status, 404);
  const restore = (file, withoutCookie = false) => request('admin/' + discarded, {
    method: 'PUT', file, headers: {'Content-Type': 'image/png'}, withoutCookie,
  });
  assert.equal((await restore(photo, true)).status, 401);
  assert.equal((await restore(photo)).status, 200);
  assert.equal((await restore(photo)).status, 200);
  const different = Buffer.from(photo);
  different[35] ^= 1;
  assert.equal((await restore(different)).status, 409);
  assert.deepEqual(Buffer.from(await (await request('admin/' + discarded)).arrayBuffer()), photo);
  assert.ok((await (await request('admin/images')).json()).keys.includes(key));

  const current = await (await request('admin/content')).json();
  current.pages.home.title = 'A new welcome';
  current.pages['before-you-fly'].relatedIntro = 'Compare local guides before traveling.';
  current.boardMembers = [
    {id: 'president', name: 'Test President', position: 'President', tier: 'leadership', description: '', image: key, active: true},
    {id: 'private', name: 'Unpublished Profile', position: 'Treasurer', tier: 'officers', description: '', image: '', active: false},
  ];
  const malformed = structuredClone(current);
  malformed.pages.home.sections[0].body.content.push({type: 'image', attrs: {src: 'https://example.com/a.png'}});
  assert.equal((await request('admin/content', {method: 'PUT', data: malformed})).status, 400);
  const [firstWrite, secondWrite] = await Promise.all([
    request('admin/content', {method: 'PUT', data: current}),
    request('admin/content', {method: 'PUT', data: current}),
  ]);
  assert.deepEqual([firstWrite.status, secondWrite.status].sort(), [200, 409]);
  const saved = await (firstWrite.ok ? firstWrite : secondWrite).json();
  assert.notEqual(saved.revision, current.revision);
  const publicContent = await (await request('content')).json();
  assert.equal(publicContent.pages.home.title, 'A new welcome');
  assert.equal(publicContent.pages['before-you-fly'].relatedIntro, 'Compare local guides before traveling.');
  assert.deepEqual(publicContent.boardMembers.map(member => member.name), ['Test President']);
  const delivered = await request(key);
  assert.equal(delivered.status, 200);
  assert.equal((await request(key, {headers: {'If-None-Match': delivered.headers.get('etag')}})).status, 304);
  assert.equal((await request('admin/' + key, {method: 'DELETE', headers: {'If-Match': '"' + saved.revision + '"'}})).status, 409);
  assert.equal((await request('admin/content', {method: 'PUT', data: current})).status, 409);
  assert.equal((await request('auth/logout', {method: 'POST'})).status, 200);
  assert.deepEqual(await (await request('auth/session')).json(), {authenticated: false});
  assert.equal((await request('admin/images')).status, 401);
  const wrong = () => request('auth/login', {method: 'POST', data: {...credentials, password: 'wrong'}});
  for (let i = 0; i < 3; i++) {
    await wait(1100);
    assert.equal((await wrong()).status, 401);
  }
  await wait(1100);
  assert.equal((await wrong()).status, 429);
});
