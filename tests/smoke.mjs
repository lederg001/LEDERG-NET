import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const cname = (await readFile(new URL('../CNAME', import.meta.url), 'utf8')).trim();

test('publishes the requested apex domain', () => {
  assert.equal(cname, 'lederg-net.cc.cd');
});

test('contains working search, mail, and host entry points', () => {
  assert.match(html, /id=["']search-form["']/);
  assert.match(app, /html\.duckduckgo\.com\/html/);
  assert.match(html, /https:\/\/ledmail\.cc\.cd/);
  assert.match(html, /id=["']host-button["']/);
});

test('includes the LEDERG navigation and quick links', () => {
  for (const label of ['LEDERG BOX', 'LEDERG MESSENGER', 'LEDERG GAME', 'LEDERG SEARCH']) {
    assert.ok(html.includes(label), `missing ${label}`);
  }
});

test('is installable and caches the shell for offline startup', () => {
  assert.equal(manifest.name, 'LEDERG NET');
  assert.equal(manifest.start_url, './');
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /styles\.css/);
  assert.match(app, /serviceWorker\.register/);
  assert.match(css, /--red:#f04467/);
  assert.match(sw, /addAll/);
});

test('opens LEDERG services in the built-in browser workspace', () => {
  assert.match(html, /id=["']workspace["']/);
  assert.match(html, /id=["']service-frame["']/);
  assert.match(html, /id=["']browser-address-form["']/);
  assert.match(html, /id=["']browser-address["'][^>]*type=["']text["']/);
  assert.match(app, /function openWorkspace/);
  assert.match(app, /internalServices/);
  assert.match(css, /workspace-open/);
});

test('provides a safe external fallback for sites that block embedding', () => {
  assert.match(html, /id=["']workspace-external["']/);
  assert.match(html, /id=["']workspace-hint["']/);
  assert.ok(app.includes("startsWith('https://')") && app.includes("startsWith('http://')"));
});
