import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {photo, runtime} from './runtime.mjs';

test('desktop and mobile journeys, rich editing, board photos, and JSON backup', {timeout: 40_000}, async t => {
  const {base, password} = await runtime(t);
  const browser = await chromium.launch({channel: 'chrome', executablePath: process.env.NSA_CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1440, height: 1024}, acceptDownloads: true});
  page.setDefaultTimeout(6500);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.goto(base);
  await page.getByRole('heading', {name: 'From Nepal to UNR'}).waitFor();
  assert.equal(await page.locator('.hero-image').evaluate(async image => { await image.decode(); return image.naturalWidth; }), 1600);
  assert.equal(await page.locator('header .brand img').getAttribute('src'), '/images/NSA_logo.jpeg');
  assert.equal(await page.locator('.hero-image').getAttribute('src'), '/images/Reno-by-AP.jpeg');
  const [textBox, photoBox] = await Promise.all([page.locator('.hero-content').boundingBox(), page.locator('.hero-photo').boundingBox()]);
  assert.ok(textBox.x + textBox.width < photoBox.x);
  assert.equal(await page.getByRole('link', {name: 'Admin login'}).count(), 2);
  const navOrder = ['/before-you-fly', '/after-arrival', '/housing', '/living-in-reno', '/resources', '/shopping', '/about'];
  const paths = links => links.evaluateAll(items => items.map(link => new URL(link.href).pathname));
  assert.deepEqual(await paths(page.getByRole('navigation', {name: 'Main navigation'}).getByRole('link')), navOrder);
  if (process.env.NSA_DESKTOP_SCREENSHOT) await page.screenshot({path: process.env.NSA_DESKTOP_SCREENSHOT, fullPage: true});
  for (const slug of ['before-you-fly', 'after-arrival', 'housing', 'living-in-reno', 'shopping', 'resources', 'about']) {
    await page.goto(base + '/' + slug);
    await page.locator('main h1').waitFor();
    assert.notEqual(await page.locator('main h1').textContent(), 'Page not found');
  }
  const getInvolved = page.locator('#section-activities');
  assert.deepEqual((await getInvolved.getByRole('link').allTextContents()).map(label => label.trim()), ['Facebook', 'Instagram']);
  const groups = page.locator('.board-row');
  assert.deepEqual(await groups.evaluateAll(rows => rows.map(row => row.children.length)), [2, 3, 8]);
  assert.deepEqual(await groups.first().locator('.member-role').allTextContents(), ['President', 'Vice President']);
  assert.deepEqual(await groups.nth(1).locator('.member-role').allTextContents(), ['Treasurer', 'Secretary', 'Vice Secretary']);
  const memberPhotos = page.locator('.board-grid img');
  for (const image of await memberPhotos.all()) {
    await image.scrollIntoViewIfNeeded();
    assert.ok(await image.evaluate(async item => { await item.decode(); return item.naturalWidth > 0; }));
  }
  await page.getByRole('heading', {name: 'Meet the Developer'}).waitFor();
  assert.equal(await page.getByRole('link', {name: 'adarshapandey07.com.np'}).getAttribute('href'), 'https://adarshapandey07.com.np/');
  if (process.env.NSA_ABOUT_SCREENSHOT) await page.screenshot({path: process.env.NSA_ABOUT_SCREENSHOT, fullPage: true});
  const relatedPaths = {
    'before-you-fly': ['/living-in-reno', '/shopping', '/housing', '/resources'],
    'after-arrival': ['/resources', '/housing', '/living-in-reno', '/shopping'],
  };
  for (const [slug, destinations] of Object.entries(relatedPaths)) {
    await page.goto(base + '/' + slug);
    const related = page.getByRole('navigation', {name: 'Related guides'});
    await related.waitFor();
    assert.deepEqual(await paths(related.getByRole('link')), destinations);
  }
  await page.goto(base + '/resources');
  await page.getByRole('link', {name: 'Facebook'}).waitFor();
  assert.equal(await page.getByRole('link', {name: 'Instagram'}).getAttribute('href'), 'https://www.instagram.com/');

  const mobile = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await mobile.goto(base);
  await mobile.getByRole('heading', {name: 'From Nepal to UNR'}).waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  if (process.env.NSA_MOBILE_SCREENSHOT) await mobile.screenshot({path: process.env.NSA_MOBILE_SCREENSHOT, fullPage: true});
  const [mobileText, mobilePhoto] = await Promise.all([mobile.locator('.hero-content').boundingBox(), mobile.locator('.hero-photo').boundingBox()]);
  assert.ok(mobileText.y + mobileText.height < mobilePhoto.y);
  await mobile.locator('header').getByRole('link', {name: 'Admin login'}).waitFor();
  await mobile.getByRole('button', {name: 'Open menu'}).click();
  assert.deepEqual(await paths(mobile.getByRole('navigation', {name: 'Main navigation'}).getByRole('link')), navOrder);
  await mobile.getByRole('navigation', {name: 'Main navigation'}).getByRole('link', {name: 'Shopping'}).click();
  await mobile.getByRole('heading', {name: 'Shop for the Essentials'}).waitFor();
  assert.equal(await mobile.getByRole('button', {name: 'Open menu'}).getAttribute('aria-expanded'), 'false');
  await mobile.close();

  await page.locator('header').getByRole('link', {name: 'Admin login'}).click();
  await page.getByLabel('Username').fill('local-test');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.getByText('Editing mode', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Edit this page'}).click();
  await page.getByLabel('Page title').fill('Welcome, Nepali students');
  const rich = page.getByRole('textbox', {name: 'Section content'});
  await rich.fill('Campus arrivals');
  await rich.press('ControlOrMeta+a');
  await page.getByRole('button', {name: 'Bold', exact: true}).click();
  await page.getByRole('button', {name: 'Underline', exact: true}).click();
  await page.getByRole('button', {name: 'Align center'}).click();
  await page.getByRole('button', {name: 'Apply changes'}).click();
  await page.getByRole('button', {name: 'Preview', exact: true}).click();
  await page.getByRole('heading', {name: 'Welcome, Nepali students'}).waitFor();
  await page.getByRole('button', {name: 'Exit preview'}).click();

  const addMember = async (name, position) => {
    await page.getByRole('button', {name: 'Add board member'}).click();
    await page.getByRole('textbox', {name: 'Name', exact: true}).fill(name);
    await page.getByRole('textbox', {name: 'Position', exact: true}).fill(position);
  };
  const selectPhoto = async (file = {name: 'test.png', mimeType: 'image/png', buffer: photo}) => {
    await page.getByLabel(/Choose a photo/).setInputFiles(file);
    await page.getByText('Photo attached. Apply changes, then publish.').waitFor();
    await page.getByRole('img', {name: /Profile preview/}).waitFor();
  };
  await page.getByRole('button', {name: 'Board management'}).click();
  await page.getByRole('textbox', {name: 'Name', exact: true}).fill('Aarav Updated');
  await addMember('Asha Example', 'President');
  await page.getByLabel(/Choose a photo/).setInputFiles({name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken')});
  await page.getByRole('alert').getByText(/Photo not attached/).waitFor();
  await page.getByRole('button', {name: 'Retry upload'}).waitFor();
  const jpeg = await readFile(new URL('../public/images/NSA_members/Jr65i79o.jpeg', import.meta.url));
  await selectPhoto({name: 'large.jpg', mimeType: '', buffer: Buffer.concat([jpeg, Buffer.alloc(6 * 1024 * 1024)])});
  const firstPhoto = await page.getByRole('img', {name: /Profile preview/}).getAttribute('src');
  await addMember('Bikash Example', 'Treasurer');
  await page.getByRole('button', {name: 'Move Bikash Example up'}).click();
  await addMember('Hidden Example', 'Secretary');
  await page.getByLabel('Committee row').selectOption('officers');
  await page.getByRole('checkbox', {name: 'Show on the public site'}).uncheck();
  await addMember('Remove Example', 'Volunteer');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: 'Remove Remove Example'}).click();
  await page.getByRole('button', {name: 'Asha Example · President', exact: true}).click();
  await page.getByRole('button', {name: 'Remove photo', exact: true}).click();
  await selectPhoto();
  assert.notEqual(await page.getByRole('img', {name: /Profile preview/}).getAttribute('src'), firstPhoto);
  await page.getByRole('button', {name: 'Apply changes'}).click();
  await page.getByRole('button', {name: 'Site settings'}).click();
  const footerCredit = '© 2026 Nepali Student Association (NSA), University of Nevada, Reno. Website designed and developed by Adarsha Pandey.';
  await page.getByLabel('Footer sign-off').fill(footerCredit);
  await page.getByLabel('Instagram URL').fill('https://www.instagram.com/nsa-example/');
  await page.getByLabel('Developer biography').fill('Graduate student developer');
  const developerEditor = page.locator('section').filter({has: page.getByRole('heading', {name: 'Developer profile', exact: true})});
  const highResolution = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3600;
    canvas.height = 2400;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#112d4f');
    gradient.addColorStop(1, '#58908d');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  await developerEditor.getByLabel(/Choose a photo/).setInputFiles({
    name: 'developer-test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(highResolution, 'base64'),
  });
  await developerEditor.getByText('Photo attached. Apply changes, then publish.').waitFor();
  await developerEditor.getByRole('img', {name: 'Developer photo preview'}).waitFor();
  await page.getByRole('button', {name: 'Apply changes'}).click();
  await page.getByRole('button', {name: 'Publish changes'}).click();
  await page.getByRole('status').getByText(/Published/).waitFor();

  const visitor = await browser.newPage();
  await visitor.goto(base);
  await visitor.locator('footer').getByText(footerCredit, {exact: true}).waitFor();
  await visitor.getByRole('heading', {name: 'Welcome, Nepali students'}).waitFor();
  assert.deepEqual((await visitor.locator('.board-grid h3').allTextContents()).slice(-2), ['Bikash Example', 'Asha Example']);
  await visitor.getByRole('img', {name: 'Asha Example'}).scrollIntoViewIfNeeded();
  assert.equal(await visitor.getByRole('img', {name: 'Asha Example'}).evaluate(async image => {
    await image.decode(); return image.naturalWidth;
  }), 1);
  assert.equal(await visitor.locator('.community-section .prose p').evaluate(element => element.style.textAlign), 'center');
  assert.equal(await visitor.locator('.community-section .prose strong u, .community-section .prose u strong').textContent(), 'Campus arrivals');
  await visitor.goto(base + '/about');
  await visitor.getByText('Graduate student developer').waitFor();
  await visitor.getByRole('heading', {name: 'Aarav Updated'}).waitFor();
  await visitor.locator('.developer-card img').scrollIntoViewIfNeeded();
  assert.equal(await visitor.locator('.developer-card img').evaluate(async image => { await image.decode(); return image.naturalWidth; }), 1600);
  const developerSource = await visitor.locator('.developer-card img').getAttribute('src');
  assert.ok((await (await visitor.request.get(base + developerSource)).body()).length <= 1024 * 1024);
  await visitor.goto(base + '/resources');
  await visitor.getByRole('link', {name: 'Instagram'}).waitFor();
  assert.equal(await visitor.getByRole('link', {name: 'Instagram'}).getAttribute('href'), 'https://www.instagram.com/nsa-example/');
  await visitor.close();

  await page.reload();
  await page.getByRole('heading', {name: 'Welcome, Nepali students'}).waitFor();
  await page.getByRole('button', {name: 'Site settings'}).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export published JSON'}).click();
  const backup = await pending;
  const backupPath = await backup.path();
  assert.ok(backup.suggestedFilename().endsWith('.json'));
  await page.getByRole('button', {name: 'Close editor'}).click();
  await page.getByRole('button', {name: 'Edit this page'}).click();
  await page.getByLabel('Page title').fill('Temporary title');
  await page.getByRole('button', {name: 'Apply changes'}).click();
  await page.getByRole('button', {name: 'Publish changes'}).click();
  await page.getByRole('status').getByText(/Published/).waitFor();
  await page.getByRole('button', {name: 'Site settings'}).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByLabel('Restore a JSON backup').setInputFiles(backupPath);
  await page.getByRole('status').getByText(/Changes staged/).waitFor();
  await page.getByRole('heading', {name: 'Welcome, Nepali students'}).waitFor();
  await page.getByRole('button', {name: 'Publish changes'}).click();
  await page.getByRole('status').getByText(/Published/).waitFor();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await page.locator('header').getByRole('link', {name: 'Admin login'}).waitFor();
  assert.deepEqual(failures, []);
});
