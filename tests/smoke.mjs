import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../workers/lederg-core.js';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const cssV3 = await readFile(new URL('../styles-v3.css', import.meta.url), 'utf8');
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
  assert.ok(!html.includes('allow-same-origin'), 'mail must not share the portal DOM origin');
  assert.ok(!html.includes('type="url"') && !html.includes('placeholder="Адрес сайта'));
  assert.ok(!app.includes("https://ledmail.cc.cd"));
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
  assert.match(sw, /lederg-net-shell-v11/);
  assert.match(sw, /new URL\(request.url\)\.origin !== self.location.origin/);
});
test('portal app and core worker have parsable JavaScript', () => {
  assert.doesNotThrow(() => new Function(app));
  assert.match(worker, /^const PORTAL_ORIGIN/m);
  assert.match(worker, /export default/);
  assert.doesNotThrow(() => new Function(sw));
  assert.match(css, /--red:#f04467/);
});


test('DoH works for non-portal DNS clients without Origin', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://cloudflare-dns.com/dns-query?name=example.com&type=A');
    return new Response(JSON.stringify({ Status: 0, Answer: [{ name: 'example.com', type: 1, data: '93.184.216.34' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/dns-json' }
    });
  };
  try {
    const request = new Request('https://lederg-core.lederg.workers.dev/dns-query?name=example.com&type=A', {
      headers: { Accept: 'application/dns-json' }
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
    const data = await response.json();
    assert.equal(data.Status, 0);
    assert.equal(data.Answer[0].data, '93.184.216.34');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('DoH permits external DNS-message CORS preflight', async () => {
  const request = new Request('https://lederg-core.lederg.workers.dev/dns-query', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://resolver.example',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type'
    }
  });
  const response = await core.fetch(request, {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(response.headers.get('Access-Control-Allow-Methods') || '', /POST/);
  assert.match(response.headers.get('Access-Control-Allow-Headers') || '', /content-type/i);
});

test('DoH keeps credentialed CORS restricted to the LEDERG NET portal', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ Status: 0, Answer: [{ name: 'example.com', type: 1, data: '93.184.216.34' }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/dns-json' }
  });
  try {
    const request = new Request('https://lederg-core.lederg.workers.dev/dns-query?name=example.com&type=A', {
      headers: { Origin: 'https://lederg-net.cc.cd', Accept: 'application/dns-json' }
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://lederg-net.cc.cd');
    assert.equal(response.headers.get('Access-Control-Allow-Credentials'), 'true');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('admin UI is mounted only after the backend confirms owner/admin role', () => {
  assert.match(html, /id="view-admin"/);
  assert.match(app, /function syncAdminNav/);
  assert.match(app, /adminApi\('overview'\)/);
  assert.match(app, /adminNav\.remove\(\)/);
  assert.match(worker, /\/api\/admin\//);
});

test('owner-only role management and protected integrations are present', () => {
  assert.match(app, /adminApi\('admins'/);
  assert.match(app, /adminApi\('integrations'/);
  assert.match(app, /adminApi\('ai\/chat'/);
  assert.match(worker, /async function adminRoute/);
});

test('LEDERG NEIRO does not offer unverified fallback model IDs', () => {
  assert.ok(app.includes("model.id !== '@cf/qwen/qwen3.8-27b'"));
});

test('admin panel labels Windows node data as telemetry until compute dispatch exists', () => {
  assert.match(html, /пока передают только телеметрию CPU\/RAM\/GPU/);
  assert.match(html, /мониторинг, а не как уже доступная вычислительная мощность/);
});

test('Windows resource agent only enrolls and reports metrics; no remote command executor', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-AGENT.bat', import.meta.url), 'utf8');
  const ps = await readFile(new URL('../LEDERG-NET-AGENT.ps1', import.meta.url), 'utf8');
  assert.match(bat, /LEDERG-NET-AGENT\.ps1/);
  assert.match(ps, /\/api\/agent\/enroll/);
  assert.match(ps, /\/api\/agent\/heartbeat/);
  assert.ok(!ps.includes('Invoke-Expression'));
  assert.ok(!ps.includes('iex '));
  assert.ok(!ps.includes('cmd.exe /c'));
});

test('LEDERG NEIRO is available to regular signed-in users with voice controls', () => {
  assert.match(html, /id="neiro-fab"/);
  assert.match(html, /id="neiro-voice"/);
  assert.match(app, /webkitSpeechRecognition/);
  assert.match(app, /MediaRecorder/);
  assert.match(app, /\/api\/neiro\/transcribe/);
  assert.match(worker, /\/api\/neiro\/transcribe/);
  assert.match(worker, /@cf\/deepgram\/nova-3/);
  assert.match(app, /speechSynthesis/);
  assert.match(worker, /\/api\/neiro\/chat/);
  assert.match(worker, /\/internal\/net-auth\/verify/);
  assert.equal((worker.match(/lederg-neiro-edge\./g) || []).length, 9);
  assert.match(css, /\.neiro-fab/);
  assert.ok(html.includes('id="neiro-nodes-state"'));
  assert.match(app, /\/api\/neiro\/health/);
});

test('LEDERG NEIRO chat authenticates through the shared NET session and reaches an AI node', async () => {
  const originalFetch = globalThis.fetch;
  let nodeUrl = '';
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === 'https://ledmail.cc.cd/internal/net-auth/verify') {
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer neiro-test-session-token');
      return new Response(JSON.stringify({ user: { login: 'regular-user', role: 'user' } }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (url.includes('lederg-neiro-edge.') && url.endsWith('/v1/chat')) {
      nodeUrl = url;
      const body = JSON.parse(init.body);
      assert.equal(body.history[0].content, 'Hello NEIRO');
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer neiro-test-session-token');
      return new Response(JSON.stringify({ ok: true, answer: 'READY', model: '@cf/openai/gpt-oss-20b', node: 'dns' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    throw new Error('Unexpected upstream: ' + url);
  };
  try {
    const request = new Request('https://lederg-core.lederg.workers.dev/api/neiro/chat', {
      method: 'POST',
      headers: {
        Origin: 'https://lederg-net.cc.cd',
        Cookie: 'lederg_net_session=neiro-test-session-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ history: [{ role: 'user', content: 'Hello NEIRO' }] })
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.answer, 'READY');
    assert.equal(data.node, 'dns');
    assert.match(nodeUrl, /lederg-neiro-edge\.lederg\.workers\.dev/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LEDERG NEIRO rejects guests without a LEDERG NET session', async () => {
  const request = new Request('https://lederg-core.lederg.workers.dev/api/neiro/chat', {
    method: 'POST',
    headers: { Origin: 'https://lederg-net.cc.cd', 'Content-Type': 'application/json' },
    body: JSON.stringify({ history: [{ role: 'user', content: 'Hello' }] })
  });
  const response = await core.fetch(request, {});
  assert.equal(response.status, 401);
});

test('LEDERG NET Acceleration has a multilingual ASCII bootstrapper', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  assert.ok(!/[^\x00-\x7F]/.test(bat), 'BAT must be ASCII-only');
  assert.match(bat, /choice \/C UER/);
  assert.match(bat, /LED_NET_ACCEL_LANG=uk/);
  assert.match(bat, /LED_NET_ACCEL_LANG=en/);
  assert.match(bat, /LED_NET_ACCEL_LANG=ru/);
  assert.match(bat, /LEDERG NET ACCELERATION/);
  assert.match(bat, /raw\.githubusercontent\.com/);
  assert.match(bat, /176\.111\.37\.5:39811/);
  assert.match(bat, /Invoke-WebRequest/);
  assert.match(bat, /LEDERG-NET-ACCELERATION\.ps1/);
});

test('LEDERG Acceleration auto-selects DNS first and then validates the unauthenticated HTTP proxy', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /Cloudflare DNS over HTTPS/);
  assert.match(ps, /Google Public DNS over HTTPS/);
  assert.match(ps, /Quad9 DNS over TLS/);
  assert.match(ps, /cloudflare-dns\.com/);
  assert.match(ps, /dns\.google/);
  assert.match(ps, /dns\.quad9\.net/);
  assert.match(ps, /1\.1\.1\.1/);
  assert.match(ps, /8\.8\.8\.8/);
  assert.match(ps, /9\.9\.9\.9/);
  assert.match(ps, /public static string SelectResolver/);
  const selectSection = ps.slice(ps.indexOf('public static string SelectResolver'), ps.indexOf('public static string CheckProxy'));
  assert.match(selectSection, /new string\[\] \{ "Google", "Cloudflare", "Quad9" \}/);
  assert.ok(selectSection.indexOf('"Google"') < selectSection.indexOf('"Cloudflare"'), 'Google DNS must be probed first');
  assert.match(ps, /dnsGoogle='Google Public DNS over HTTPS \(primary\)'/);
  assert.match(ps, /public static string CheckProxy/);
  assert.match(ps, /TryOpenUpstreamTunnel/);
  assert.match(ps, /CONNECT /);
  assert.match(ps, /DNS SELECTED provider=/);
  assert.match(ps, /DNS OK provider=/);
  assert.match(ps, /DNS SELECT FAILED/);
  assert.match(ps, /No DNS resolver is available; local proxy bridge will not start/);
  assert.doesNotMatch(ps, /ProxyRemote/);
  assert.doesNotMatch(ps, /DIRECT FALLBACK HOST=/);
  assert.match(ps, /PROXY ROUTES FAILED HOST=/);
  assert.match(ps, /WriteHttpError\(localStream, 502/);
  assert.match(ps, /dnsFirstRequest='DNS is selected at startup; answers are cached for 120 seconds\.'/);
  assert.match(ps, /CONNECT lederg-net\.cc\.cd:443 HTTP\/1\.1/);
  assert.match(ps, /HTTP CONNECT=200 no-auth/);
  assert.match(ps, /code == 407/);
  assert.doesNotMatch(ps, /Proxy-Authorization/i);
  const enableSection = ps.slice(ps.indexOf('function Enable-Acceleration'), ps.indexOf('function Stop-LocalBridge'));
  assert.ok(enableSection.indexOf('SelectResolver') >= 0);
  assert.ok(enableSection.indexOf('CheckProxy') > enableSection.indexOf('SelectResolver'), 'DNS selection must precede proxy verification');
  assert.ok(!enableSection.includes("Read-Host (T 'dnsChoose')"), 'DNS must be selected without a prompt');
  assert.match(enableSection, /localBridgeReady/);
  assert.match(enableSection, /if\(\$Resolver -eq 'Unavailable'\)/);
  assert.ok(enableSection.indexOf("throw 'Google DNS and all backup resolvers are unreachable") < enableSection.indexOf('CheckProxy'), 'proxy must not be checked when DNS failed');
  assert.match(ps, /127\.0\.0\.1/);
  assert.match(ps, /176\.111\.37\.5/);
  assert.match(ps, /lederg-net\.cc\.cd/);
  assert.match(ps, /ledmail\.cc\.cd/);
  assert.match(ps, /lederg-core\.lederg\.workers\.dev/);
  assert.match(ps, /lederg-neiro-edge/);
  assert.match(ps, /AutoConfigURL/);
  assert.match(ps, /InternetSettingsPath/);
  assert.match(ps, /Restore-RegistrySnapshot/);
  const route = ps.match(/return "PROXY 127\.0\.0\.1:39181; PROXY 176\.111\.37\.5:39811"/);
  assert.ok(route, 'LEDERG hosts must use the local bridge and upstream HTTP proxy');
  assert.ok(!ps.includes('Set-DnsClientServerAddress'), 'global adapter DNS settings must not be changed');
  assert.ok(!ps.includes('netsh winhttp set proxy'), 'global WinHTTP proxy must not be changed');
});

test('LEDERG acceleration keeps resource use bounded and never directly bypasses the upstream proxy', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /new SemaphoreSlim\(16, 16\)/);
  assert.match(ps, /byte\[\] buffer = new byte\[32768\]/);
  assert.match(ps, /Cache\.Count >= 128/);
  assert.match(ps, /AddSeconds\(120\)/);
  assert.match(ps, /Length > 1048576/);
  assert.doesNotMatch(ps, /DIRECT FALLBACK HOST=/);
  assert.doesNotMatch(ps, /ConnectTcp\(host, port, 4500\)/);
  assert.match(ps, /127\.0\.0\.1/);
});

test('DNS probes use direct encrypted resolvers before the unauthenticated HTTP proxy is checked', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  const dnsChannel = ps.slice(ps.indexOf('private static TlsChannel OpenTlsChannel'), ps.indexOf('private static string QueryDohJson'));
  assert.match(dnsChannel, /ConnectTcp\(ip, port, 3500\)/);
  assert.doesNotMatch(dnsChannel, /TryOpenUpstreamTunnel/);
  const enable = ps.slice(ps.indexOf('function Enable-Acceleration'), ps.indexOf('function Stop-LocalBridge'));
  assert.ok(enable.indexOf('SelectResolver') < enable.indexOf('CheckProxy'));
  assert.match(enable, /Register-BridgeStartup -PreferredResolver 'Auto'/);
});



test('LEDERG Acceleration only relays LEDERG CONNECT requests and does not create an open proxy', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /IsAllowedHost/);
  assert.match(ps, /HTTPS CONNECT is required/);
  assert.match(ps, /port != 443/);
  assert.match(ps, /127\.0\.0\.1/);
  assert.match(ps, /servicePid/);
  assert.match(ps, /LEDERG NET Acceleration/);
  assert.match(ps, /No background traffic or relay for other users is created/);
});

test('legacy RU filenames remain compatibility launchers for LEDERG NET Acceleration', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  const ps = await readFile(new URL('../LEDERG-NET-RU.ps1', import.meta.url), 'utf8');
  const workflow = await readFile(new URL('../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
  assert.ok(!/[^\x00-\x7F]/.test(bat));
  assert.match(bat, /LEDERG-NET-ACCELERATION\.ps1/);
  assert.match(ps, /LEDERG-NET-ACCELERATION\.ps1/);
  assert.match(workflow, /LEDERG-NET-ACCELERATION\.bat/);
  assert.match(workflow, /LEDERG-NET-ACCELERATION\.ps1/);
  assert.match(workflow, /LEDERG-NET-RU\.bat/);
  assert.match(html, /LEDERG-NET-ACCELERATION\.bat/);
});

test('LEDERG NEIRO voice transcription uses the authenticated Nova-3 edge pool', async () => {
  const originalFetch = globalThis.fetch;
  let nodeUrl = '';
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === 'https://ledmail.cc.cd/internal/net-auth/verify') {
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer neiro-stt-session-token');
      return new Response(JSON.stringify({ user: { login: 'regular-user', role: 'user' } }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (url.includes('lederg-neiro-edge.') && url.includes('/v1/transcribe?lang=ru')) {
      nodeUrl = url;
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer neiro-stt-session-token');
      assert.equal(new Headers(init.headers).get('Content-Type'), 'audio/webm');
      assert.ok(init.body instanceof ArrayBuffer);
      return new Response(JSON.stringify({ ok: true, transcript: 'Проверка голоса', language: 'ru', node: 'dns' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    throw new Error('Unexpected upstream: ' + url);
  };
  try {
    const audio = new Uint8Array(2048);
    const request = new Request('https://lederg-core.lederg.workers.dev/api/neiro/transcribe?lang=ru', {
      method: 'POST',
      headers: {
        Origin: 'https://lederg-net.cc.cd',
        Cookie: 'lederg_net_session=neiro-stt-session-token',
        'Content-Type': 'audio/webm'
      },
      body: audio
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.transcript, 'Проверка голоса');
    assert.match(nodeUrl, /lederg-neiro-edge\./);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('deployed NEIRO edge source pins the chat and multilingual transcription models', async () => {
  const edge = await readFile(new URL('../workers/lederg-neiro-edge.mjs', import.meta.url), 'utf8');
  assert.match(edge, /@cf\/openai\/gpt-oss-20b/);
  assert.match(edge, /@cf\/deepgram\/nova-3/);
  assert.match(edge, /internal\/net-auth\/verify/);
  assert.match(edge, /\/v1\/transcribe/);
  assert.match(edge, /\/v1\/chat/);
});


test('visual refresh is loaded and NEIRO node status has a single DOM id', () => {
  assert.match(html, /styles-v3\.css/);
  assert.equal((html.match(/id="neiro-nodes-state"/g) || []).length, 1);
  assert.match(cssV3, /--red:#ff315c/);
  assert.match(cssV3, /\.neiro-fab/);
});

test('GitHub Models permission labels do not imply an available inference API', () => {
  assert.match(html, /models:read/);
  assert.match(html, /GitHub отключил GitHub Models Inference API/);
});

test('all Windows acceleration launchers are ASCII and use the new multilingual manager', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const legacyBat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  const legacyPs = await readFile(new URL('../LEDERG-NET-RU.ps1', import.meta.url), 'utf8');
  for (const launcher of [bat, legacyBat]) {
    assert.ok(!/[^\x00-\x7F]/.test(launcher), 'BAT must remain plain ASCII for cmd.exe compatibility');
    assert.match(launcher, /Invoke-WebRequest/);
    assert.match(launcher, /LEDERG-NET-ACCELERATION\.ps1/);
  }
  assert.match(bat, /choice \/C UER/);
  assert.match(bat, /LED_NET_ACCEL_LANG=uk/);
  assert.match(bat, /LED_NET_ACCEL_LANG=en/);
  assert.match(bat, /LED_NET_ACCEL_LANG=ru/);
  assert.match(bat, /raw\.githubusercontent\.com/);
  assert.match(ps, /function FindProxyForURL/);
  assert.match(ps, /176\.111\.37\.5/);
  assert.match(ps, /Cloudflare DNS over HTTPS/);
  assert.match(ps, /Google Public DNS over HTTPS/);
  assert.match(ps, /Quad9 DNS over TLS/);
  assert.match(legacyPs, /LEDERG-NET-ACCELERATION\.ps1/);
});


test('LEDERG NET acceleration BAT passes named PowerShell parameters safely', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  assert.ok(bat.includes('$invoke=@{Language=$env:LED_NET_ACCEL_LANG}'));
  assert.ok(bat.includes('& $env:LED_NET_ACCEL_SCRIPT @invoke'));
  assert.ok(!bat.includes("$a=@('-Language'"));
});
test('LEDERG NET acceleration BAT bootstrap messages are translated into Ukrainian, English and Russian', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const expected = {
    uk: ['Завантаження LEDERG NET ACCELERATION', 'Не вдалося завантажити модуль', 'Не вдалося запустити LEDERG NET ACCELERATION', 'Невідома команда'],
    en: ['Loading LEDERG NET ACCELERATION', 'Could not download the module', 'LEDERG NET ACCELERATION could not start', 'Unknown command'],
    ru: ['Загрузка LEDERG NET ACCELERATION', 'Не удалось загрузить модуль', 'Не удалось запустить LEDERG NET ACCELERATION', 'Неизвестная команда']
  };
  for (const [language, phrases] of Object.entries(expected)) {
    const suffix = language.toUpperCase();
    for (const [index, key] of ['LOADING', 'DOWNLOAD', 'FAILED', 'INVALID'].entries()) {
      const match = bat.match(new RegExp('set "LED_NET_MSG_' + key + '_' + suffix + '=([A-Za-z0-9+/=]+)"'));
      assert.ok(match, 'missing ' + key + ' translation for ' + language);
      const decoded = Buffer.from(match[1], 'base64').toString('utf16le');
      assert.ok(decoded.includes(phrases[index]), 'incorrect ' + key + ' translation for ' + language);
    }
  }
});

test('LEDERG NET acceleration PowerShell manager includes localized runtime status messages', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  for (const language of ['uk', 'en', 'ru']) {
    const tableLine = ps.split('\n').find(line => line.startsWith('  ' + language + ' = @{')) || '';
    assert.ok(tableLine, 'missing language dictionary ' + language);
    for (const key of ['proxyOnline', 'proxyOffline', 'dnsFirstRequest', 'bridgePortBusy', 'bridgeFailed', 'bridgeNotReady']) {
      assert.ok(tableLine.includes(key + '='), 'missing ' + key + ' translation for ' + language);
    }
  }
});

test('LEDERG NET acceleration language picker and both launchers are complete', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const legacyBat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  const picker = bat.match(/call :say "([A-Za-z0-9+/=]+)"\nchoice \/C UER/);
  assert.ok(picker, 'language picker must be translated before the choice');
  const prompt = Buffer.from(picker[1], 'base64').toString('utf16le');
  for (const phrase of ['Choose language', 'Оберіть мову', 'Выберите язык']) assert.ok(prompt.includes(phrase));
  assert.equal(legacyBat, bat, 'legacy BAT must use the same fixed launcher');
});

test('LEDERG NET acceleration BAT preserves the PowerShell exit code', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  assert.match(bat, /set "LED_NET_RESULT=%ERRORLEVEL%"/);
  assert.match(bat, /endlocal & exit \/b %LED_NET_RESULT%/);
});

test('LEDERG NET acceleration PowerShell source avoids smart quotes that terminate strings', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.doesNotMatch(ps, /[\u2018\u2019\u201c\u201d]/);
});


test('LEDERG NET acceleration BAT prompt runs as a command and works from arbitrary folders', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const legacyBat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  assert.match(bat, /^call :say "[A-Za-z0-9+/=]+"$/m);
  assert.doesNotMatch(bat, /^"call :say /m, 'subroutine call must not be wrapped in quotes');
  assert.match(bat, /if not defined LOCALAPPDATA set "LOCALAPPDATA=%USERPROFILE%\\AppData\\Local"/);
  assert.match(bat, /set "LED_NET_ACCEL_DIR=%LOCALAPPDATA%\\LEDERG\\NET-ACCELERATION"/);
  assert.match(bat, /set "LED_NET_ACCEL_SCRIPT=%LED_NET_ACCEL_DIR%\\LEDERG-NET-ACCELERATION\.ps1"/);
  assert.match(bat, /OutFile=\$env:LED_NET_ACCEL_SCRIPT/);
  assert.equal(legacyBat, bat);
});


test('serves LEDERG MAIL inside the LEDERG NET origin', () => {
  assert.ok(!app.includes("https://ledmail.cc.cd"));
  assert.ok(app.includes("$('mail-frame').srcdoc = html;"));
  assert.ok(app.includes("/api/mail/app"));
  assert.ok(!app.includes("https://ledmail.cc.cd"));
  assert.ok(worker.includes("async function mailAppRoute"));
  assert.ok(worker.includes("async function mailProxyRoute"));
  assert.ok(worker.includes("/api/mail/proxy"));
  assert.ok(worker.includes('headers.set("Authorization","Bearer "+token)'));
  assert.ok(worker.includes('data.nonce===NONCE'));
  assert.ok(worker.includes('event.origin !== \'null\'') || worker.includes('requestOrigin !== "null"'));
});

test('LEDERG MAIL HTML is delivered by LEDERG CORE for the portal iframe', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    assert.equal(String(input), 'https://ledmail.cc.cd/');
    assert.equal(new Headers(init.headers).get('Accept'), 'text/html');
    return new Response('<!doctype html><html><head></head><body>LEDERG MAIL</body></html>', {
      status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  };
  try {
    const request = new Request('https://lederg-core.lederg.workers.dev/api/mail/app', {
      headers: { Origin: 'https://lederg-net.cc.cd', Accept: 'text/html' }
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://lederg-net.cc.cd');
    const body = await response.text();
    assert.match(body, /lederg-net-mail-proxy/);
    assert.match(body, /LEDERG MAIL/);
    assert.match(body, /Content-Security-Policy/);
    assert.match(body, /https:\/\/lederg-core\.lederg\.workers\.dev/);
    assert.match(body, /document\.baseURI/);
    assert.match(body, /data-bridge-nonce/);
    assert.match(body, /data\.nonce===NONCE/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LEDERG MAIL API proxy forwards only signed portal sessions to the mail engine', async () => {
  const originalFetch = globalThis.fetch;
  let forwarded = false;
  globalThis.fetch = async (input, init = {}) => {
    forwarded = true;
    assert.equal(String(input), 'https://ledmail.cc.cd/api/me?folder=inbox');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('Authorization'), 'Bearer ' + 'x'.repeat(64));
    assert.equal(headers.get('Origin'), 'https://ledmail.cc.cd');
    return new Response(JSON.stringify({ ok: true, mailboxes: [] }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const request = new Request('https://lederg-core.lederg.workers.dev/api/mail/proxy/api/me?folder=inbox', {
      headers: {
        Origin: 'null',
        Authorization: 'Bearer ' + 'x'.repeat(64),
        Accept: 'application/json'
      }
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'null');
    assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
    assert.equal((await response.json()).ok, true);
    assert.equal(forwarded, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LEDERG MAIL API proxy rejects guests and blocks standalone authentication routes', async () => {
  const request = new Request('https://lederg-core.lederg.workers.dev/api/mail/proxy/api/me', {
    headers: { Origin: 'https://lederg-net.cc.cd' }
  });
  const guestResponse = await core.fetch(request, {});
  assert.equal(guestResponse.status, 401);

  const authRequest = new Request('https://lederg-core.lederg.workers.dev/api/mail/proxy/api/auth/register', {
    method: 'POST',
    headers: {
      Origin: 'https://lederg-net.cc.cd',
      Authorization: 'Bearer ' + 'x'.repeat(64),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ login: 'bypass', password: 'not-allowed-123' })
  });
  const authResponse = await core.fetch(authRequest, {});
  assert.equal(authResponse.status, 403);
});

test('LEDERG MAIL proxy preflight accepts PATCH from LEDERG NET', async () => {
  const request = new Request('https://lederg-core.lederg.workers.dev/api/mail/proxy/api/mailboxes/test', {
    method: 'OPTIONS',
    headers: {
      Origin: 'null',
      'Access-Control-Request-Method': 'PATCH',
      'Access-Control-Request-Headers': 'authorization,content-type'
    }
  });
  const response = await core.fetch(request, {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'null');
  assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
  assert.match(response.headers.get('Access-Control-Allow-Methods') || '', /PATCH/);
  assert.match(response.headers.get('Access-Control-Allow-Headers') || '', /Authorization/i);
});
