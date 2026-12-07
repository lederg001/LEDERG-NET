import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../workers/lederg-core.js', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
const cname = (await readFile(new URL('../CNAME', import.meta.url), 'utf8')).trim();

test('publishes the requested LEDERG NET domain', () => assert.equal(cname, 'lederg-net.cc.cd'));
test('shows only the three integrated LEDERG modules', () => {
  for (const name of ['LEDERG SEARCH','LEDERG MAIL','LEDERG MUSIC']) assert.ok(html.includes(name));
  for (const old of ['LEDERG BOX','LEDERG MESSENGER','LEDERG GAME','browser-address','browser-address-form','workspace-external']) assert.ok(!html.includes(old), 'old browser/link UI remains: '+old);
});
test('renders internal mail without an address bar', () => {
  assert.match(html, /id="mail-frame"/);
  assert.match(html, /id="view-mail"/);
  assert.ok(!html.includes('type="url"') && !html.includes('placeholder="Адрес сайта'));
  assert.match(app, /const MAIL = 'https:\/\/ledmail\.cc\.cd\/'/);
});
test('search uses the LEDERG CORE API and its own result renderer', () => {
  assert.match(app, /\/api\/search\?q=/);
  assert.match(html, /id="result-list"/);
  assert.match(worker, /\/api\/search/);
  assert.ok(!app.includes('html.duckduckgo.com'));
});
test('DoH has an independently testable endpoint', () => {
  assert.match(app, /\/dns-query\?name=example\.com&type=A/);
  assert.match(worker, /\/dns-query/);
  assert.match(worker, /application\/dns-message/);
});
test('music supports listing, streaming, upload and deletion', () => {
  for (const route of ['/api/music/tracks','/api/music/play/','/api/music/upload']) assert.ok(app.includes(route));
  assert.match(app, /\/api\/music\/tracks\//);
  for (const route of ['/api/music/tracks','/api/music/play/','/api/music/upload']) assert.ok(worker.includes(route));
  assert.match(worker, /GITHUB_TOKEN/);
  assert.match(worker, /MUSIC_ADMIN_KEY/);
});
test('secrets never appear in the browser bundle', () => {
  assert.ok(!/gh[pousr]_[A-Za-z0-9_]{20,}/.test(app));
  assert.ok(!app.includes('Authorization: Bearer'));
});
test('PWA shell cache is refreshed and no external apps are cached', () => {
  assert.equal(manifest.name, 'LEDERG NET');
  assert.equal(manifest.start_url, './');
  assert.match(sw, /lederg-net-shell-v3/);
  assert.match(sw, /new URL\(request.url\)\.origin !== self.location.origin/);
});
test('portal app and core worker have parsable JavaScript', () => {
  assert.doesNotThrow(() => new Function(app));
  assert.match(worker, /^const PORTAL_ORIGIN/m);
  assert.match(worker, /export default/);
  assert.doesNotThrow(() => new Function(sw));
  assert.match(css, /--red:#f04467/);
});
