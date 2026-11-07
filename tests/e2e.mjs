// End-to-end check in a headless browser against a running server (mock AI is fine).
//   BASE=http://localhost:3000 PIN=0000 node tests/e2e.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:3000';
const PIN = process.env.PIN || '0000';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const step = (s) => console.log('·', s);

await page.goto(BASE + '/');
step('setup: Start (no name) → pick a role for each contact');
assert.equal(await page.$('#su-a'), null, 'no name field');
await page.click('[data-track="setup.start"]');
await page.waitForSelector('#role-family');
assert.ok(await page.isDisabled('[data-track="setup.roles_done"]'), 'Continue waits for all three roles');
await page.selectOption('#role-family', 'Mom');
await page.selectOption('#role-work', 'Manager');
await page.selectOption('#role-social', 'Close friend');
await page.click('[data-track="setup.roles_done"]');
await page.waitForSelector('#setup', { state: 'hidden' });
assert.equal(await page.textContent('#top-name'), 'Mom');
const convs = await page.$$eval('.conv .n', (els) => els.map((e) => e.textContent));
assert.deepEqual(convs.sort(), ['Close friend', 'Manager', 'Mom'].sort());

step('plain text message');
await page.fill('#input', 'hey');
await page.keyboard.press('Enter');
await page.waitForSelector('.row.me .bub');

step('link → Preview card → sheet');
await page.fill('#input', "Let's go eat here https://maps.example.com/place/noodle-lab");
await page.waitForSelector('[data-track="share.preview_link"]');
await page.keyboard.press('Enter');                       // Send opens the preview, nothing is sent yet
await page.waitForSelector('.sheet .rich.editable', { timeout: 15000 });
assert.equal(await page.$$eval('.thread .rich', (x) => x.length), 0);
assert.ok(!(await page.textContent('.sheet')).includes('AI'), 'no AI label in the sheet');

step('edit a chip, remove one, restore it');
const firstFact = page.locator('.sheet .anc.fact').first();
await firstFact.hover();
await firstFact.locator('[data-track="card.edit"]').click();
await page.fill('#edit-active', 'Edited by sender');
await page.keyboard.press('Enter');
await page.waitForSelector('text=Edited by sender');
const second = page.locator('.sheet .anc.fact').nth(1);
await second.hover();
await second.locator('[data-track="card.remove"]').click();
await page.waitForSelector('[data-track="card.restore"]');
await page.click('[data-track="card.restore"]');

step('Add detail: manual + Ask');
await page.click('[data-track="card.add_open"]');
await page.fill('#add-inp', 'Bring cash');
await page.click('[data-track="card.add_manual"]');
await page.waitForSelector('text=Bring cash');
await page.fill('#add-inp', 'parking');
await page.click('[data-track="card.add_ai"]');
await page.waitForFunction(() => document.querySelectorAll('.sheet .anc.fact').length > 0 && !document.querySelector('.addrow .spin'));

step('change intent keeps sender items');
await page.click('[data-track="share.intent_open"]');
await page.locator('[data-track="share.intent_pick"]').first().click();
await page.waitForSelector('.sheet .rich.editable', { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('.sheet .spin'));
assert.ok((await page.textContent('.sheet')).includes('Bring cash'));
assert.ok((await page.textContent('.sheet')).includes('Edited by sender'));

step('Send');
await page.click('.sheet [data-track="share.send_card"]');
await page.waitForSelector('.thread .rich');
assert.ok((await page.textContent('.thread')).includes('Bring cash'));

step('contact profile');
await page.click('#whobtn');
await page.waitForSelector('#prof:not([hidden]) dl');
assert.match(await page.textContent('#prof'), /Clintonville, Columbus/);
assert.match(await page.textContent('#prof'), /Woman/, 'gender follows the role');
await page.keyboard.press('Escape');

step('switch chat → Close friend');
await page.click('.conv:has-text("Close friend")');
assert.equal(await page.textContent('#top-name'), 'Close friend');

step('read failure → paste text');
await page.fill('#input', 'This place looks so good https://unreadable.invalid/p/1');
await page.keyboard.press('Enter');
await page.waitForSelector('#paste-in', { timeout: 20000 });
await page.fill('#paste-in', 'A small bakery on Main St. Open 7am to 3pm. Known for croissants.');
await page.click('[data-track="share.paste_use"]');
await page.waitForSelector('.sheet .rich.editable', { timeout: 15000 });
await page.click('.sheet [data-track="share.close"]');

step('participant ⋯ menu shows no study settings');
await page.click('#studybtn');
assert.ok(await page.isHidden('#devonly'));
assert.match(await page.textContent('#whoami'), /^P\d+/);

step('developer mode: wrong PIN, right PIN');
await page.click('#devtoggle');
await page.fill('#pinin', '9999'); await page.click('#pinok');
await page.waitForSelector('text=Wrong PIN.');
await page.fill('#pinin', PIN); await page.click('#pinok');
await page.waitForSelector('#devonly:not([hidden])');
await page.waitForSelector('#plusbtn:not([hidden])');
await page.click('body', { position: { x: 5, y: 5 } });
await page.click('#plusbtn');
await page.locator('[data-track="compose.sample"]').nth(1).click();
assert.match(await page.inputValue('#input'), /Whalefall/);

step('flush + export: no names or sender location; events, AI calls, messages present');
await page.waitForTimeout(3500);
const exp = await page.evaluate(async () => { const s = JSON.parse(localStorage.getItem('intentshare4.sessions'))[0]; return NET.dev('export', { id: s.id }); });
const blob = JSON.stringify(exp);
assert.ok(!/Jordan|Riley|Casey|Morgan/.test(blob), 'no contact names anywhere');
assert.ok(exp.messages.length >= 2, 'messages saved');
assert.ok(exp.ai_calls.length >= 4, 'AI calls saved');
const types = new Set(exp.events.map((e) => e.type));
for (const t of ['setup.created', 'setup.roles_chosen', 'share.sheet_opened', 'share.field_edited', 'share.field_removed', 'share.field_restored', 'share.field_added', 'share.intent_changed', 'share.sent_card', 'contact.profile_open', 'persona_selected', 'share.read_fallback_pasted', 'ui.click'])
  assert.ok(types.has(t), 'missing event ' + t);
assert.ok(exp.ai_calls.every((c) => c.prompt && c.prompt_version), 'full prompt saved with version');
assert.ok(exp.ai_calls.some((c) => c.prompt.includes('"relationshipToSender":"Mom"')), 'chosen role in prompt');
assert.ok(exp.ai_calls.every((c) => !/Sender lives/.test(c.prompt) && !/"name"\s*:/.test(c.prompt)), 'no name or sender location in prompts');

step('reload → resume the session from the start screen');
await page.reload();
await page.waitForSelector('[data-track="setup.resume"]');
await page.click('[data-track="setup.resume"]');
await page.waitForSelector('#setup', { state: 'hidden' });
await page.waitForSelector('.conv');
await page.click('.conv:has-text("Mom")');
await page.waitForSelector('.thread .rich');

step('narrow window (400px)');
await page.setViewportSize({ width: 400, height: 800 });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
assert.ok(!overflow, 'no horizontal scroll at 400px');

await browser.close();
const real = errors.filter((e) => !/Failed to load resource/.test(e));
assert.deepEqual(real, [], 'console errors: ' + real.join('\n'));
console.log('e2e: all checks passed');
