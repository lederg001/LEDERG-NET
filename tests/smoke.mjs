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
test('music stores files directly in the private GitHub repository', () => {
  for (const route of ['/api/music/tracks','/api/music/play/','/api/music/upload']) assert.ok(app.includes(route));
  assert.match(app, /\/api\/music\/tracks\//);
  for (const route of ['/api/music/tracks','/api/music/play/','/api/music/upload']) assert.ok(worker.includes(route));
  assert.match(worker, /GITHUB_TOKEN/);
  assert.match(worker, /GITHUB_OWNER/);
  assert.match(worker, /GITHUB_REPO/);
  assert.match(worker, /githubContentsPath/);
  assert.match(worker, /application\/vnd\.github\.raw\+json/);
  assert.ok(!worker.includes('/releases/'));
  assert.ok(!worker.includes('MUSIC_ADMIN_KEY'));
  assert.ok(worker.includes('/contents/'));
});

test('music follows the repository default branch and reports a missing folder instead of hiding it', () => {
  assert.ok(worker.includes('branch: String(env.GITHUB_BRANCH || "").trim()'));
  assert.ok(worker.includes('function githubRefQuery(config)'));
  assert.ok(worker.includes('function githubBranchBody(config)'));
  assert.ok(!worker.includes('GITHUB_BRANCH || "main"'));
  assert.ok(!worker.includes('tracks: []'));
});

test('registration explains and validates LEDERG login and password requirements', () => {
  assert.ok(html.includes('id="auth-rules"'));
  assert.ok(app.includes("passwordField.setAttribute('minlength','10')"));
  assert.ok(app.includes("confirmField.required = true"));
  assert.ok(app.includes("const normalizedLogin = login.toLowerCase()"));
  assert.ok(app.includes("password.length < 10 || password.length > 128"));
  assert.ok(app.includes("!normalizedLogin.includes('..')"));
});

test('one LEDERG identity protects Mail and Music', () => {
  for (const id of ['auth-modal','auth-form','account-button','logout-button']) assert.ok(html.includes('id="'+id+'"'));
  assert.match(app, /\/api\/auth\/me/);
  assert.match(app, /\/api\/auth\/bridge-token/);
  assert.ok(app.includes("'/api/auth/'+authMode"));
  assert.match(app, /credentials:'include'/);
  assert.match(worker, /\/api\/auth\/register/);
  assert.match(worker, /\/api\/auth\/login/);
  assert.match(worker, /\/internal\/net-auth\/verify/);
  assert.match(worker, /\/internal\/net-auth\/bridge/);
  assert.match(worker, /HttpOnly; Secure; SameSite=None; Partitioned/);
  assert.match(app, /LEDERG_MAIL_READY/);
});
test('music management is controlled by the shared account role', () => {
  assert.match(app, /\['owner','admin'\]/);
  assert.ok(!app.includes('music-admin-key'));
  assert.ok(!html.includes('music-admin-key'));
  assert.ok(!app.includes('X-LEDERG-MUSIC-ADMIN'));
});
test('secrets never appear in the browser bundle', () => {
  assert.ok(!/gh[pousr]_[A-Za-z0-9_]{20,}/.test(app));
  assert.ok(!app.includes('Authorization: Bearer'));
});
test('PWA shell cache is refreshed and no external apps are cached', () => {
  assert.equal(manifest.name, 'LEDERG NET');
  assert.equal(manifest.start_url, './');
  assert.match(sw, /lederg-net-shell-v5/);
  assert.match(sw, /new URL\(request.url\)\.origin !== self.location.origin/);
});
test('portal app and core worker have parsable JavaScript', () => {
  assert.doesNotThrow(() => new Function(app));
  assert.match(worker, /^const PORTAL_ORIGIN/m);
  assert.match(worker, /export default/);
  assert.doesNotThrow(() => new Function(sw));
  assert.match(css, /--red:#f04467/);
});
