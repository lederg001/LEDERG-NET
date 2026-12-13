import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../workers/lederg-core.js';
import neiroEdgeHandler from '../workers/lederg-neiro-edge.mjs';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const panzerTools = await readFile(new URL('../panzer-tools.js', import.meta.url), 'utf8');
const neiroEdge = await readFile(new URL('../workers/lederg-neiro-edge.mjs', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const cssV3 = await readFile(new URL('../styles-v3.css', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../workers/lederg-core.js', import.meta.url), 'utf8');
const factoryWorker = await readFile(new URL('../workers/lederg-ai-factory.mjs', import.meta.url), 'utf8');
const factoryPolicy = await readFile(new URL('../workers/factory-policy.mjs', import.meta.url), 'utf8');
const freeAiDiscovery = await readFile(new URL('../workers/free-ai-discovery.mjs', import.meta.url), 'utf8');
const githubAppAuth = await readFile(new URL('../workers/github-app-auth.mjs', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
const cname = (await readFile(new URL('../CNAME', import.meta.url), 'utf8')).trim();
const agentsGuide = await readFile(new URL('../AGENTS.md', import.meta.url), 'utf8');
const servicesGuide = await readFile(new URL('../services/README.md', import.meta.url), 'utf8');
const pagesWorkflow = await readFile(new URL('../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
const tubeHtml = await readFile(new URL('../services/ledergtube/index.html', import.meta.url), 'utf8');
const tubeApp = await readFile(new URL('../services/ledergtube/app.js', import.meta.url), 'utf8');
const mediaPolicy = await readFile(new URL('../workers/ledergtube-media.mjs', import.meta.url), 'utf8');
const teamRoomHtml = await readFile(new URL('../services/ai-command-center/index.html', import.meta.url), 'utf8');
const teamRoomApp = await readFile(new URL('../services/ai-command-center/app.js', import.meta.url), 'utf8');
const providerCatalog = JSON.parse(await readFile(new URL('../services/ai-command-center/providers.json', import.meta.url), 'utf8'));


test('LEDERG AI FACTORY is mounted in the protected admin workspace', () => {
  assert.match(html, /data-admin-tab="factory"/);
  assert.match(html, /data-admin-panel="factory"/);
  assert.match(app, /CORE\+'\/api\/factory\//);
  assert.match(worker, /\/api\/factory\//);
});
test('AI FACTORY uses durable isolated agent orchestration and a bounded model pool', () => {
  assert.match(factoryWorker, /extends DurableObject/);
  assert.match(factoryWorker, /setAlarm\(/);
  assert.match(factoryWorker, /@cf\/zai-org\/glm-4\.7-flash/);
  assert.match(factoryWorker, /@cf\/openai\/gpt-oss-20b/);
  assert.match(factoryWorker, /MAX_TASKS_PER_DAY/);
  assert.match(factoryWorker, /MAX_ACTIVE_TASKS/);
});
test('AI FACTORY site and internet reads are public HTTPS only and redirect checked', () => {
  assert.match(factoryWorker, /redirect: "manual"/);
  assert.match(factoryWorker, /isAllowedPublicUrl\(target\.href\)/);
  assert.match(factoryPolicy, /169, 254, 0, 0/);
  assert.match(factoryPolicy, /PRIVATE_SUFFIXES/);
});

test('LEDERG AI FACTORY v2 has a larger parallel team and complete repository inventory', () => {
  for (const agent of ['frontend','backend','security','qa','performance','ux','product','researcher','devops','infra','developer','lead']) {
    assert.match(factoryWorker, new RegExp('id: "'+agent+'"'));
  }
  assert.match(factoryWorker, /AGENT_PARALLELISM = 4/);
  assert.match(factoryWorker, /REPOSITORY_MAX_FILES = 100/);
  assert.match(factoryWorker, /REPOSITORY_MAX_FILE_BYTES = 512000/);
  assert.match(factoryWorker, /selectRepositoryFiles/);
  assert.match(factoryPolicy, /\.bat/);
  assert.match(factoryPolicy, /\.ps1/);
  assert.match(factoryWorker, /repo-file:/);
});
test('Workers AI tool history is normalized before every model request', () => {
  assert.match(factoryWorker, /normalizeWorkersAiMessages\(messages\)/);
  assert.match(factoryWorker, /content: null/);
  assert.match(factoryWorker, /normalizeWorkersAiContent\(rawMessage\.content\)/);
  assert.match(factoryPolicy, /export function normalizeWorkersAiContent/);
  assert.match(factoryPolicy, /export function normalizeWorkersAiMessages/);
});

test('Autonomous service development runs checkpointed cycles until its deadline', () => {
  for (const mode of ['autonomous_build', 'autonomous_maintenance']) assert.ok(factoryWorker.includes(mode));
  assert.match(factoryWorker, /durationMinutes/);
  assert.match(factoryWorker, /deadlineAt/);
  assert.match(factoryWorker, /cycleIndex/);
  assert.match(factoryWorker, /development_cycle_scheduled/);
  assert.match(factoryWorker, /saveTaskWorkspaceFile/);
  assert.match(factoryWorker, /setAlarm\(Date\.now\(\) \+ 350\)/);
});

test('Autonomous cycles are spaced across the requested runtime, not executed back-to-back', () => {
  assert.ok(factoryWorker.includes('cycleSlots = Math.max(1, Number(task.maxCycles || 1) - 1)'));
  assert.ok(factoryWorker.includes('cycleIntervalMs = Math.max(30000, Math.floor(durationMs / cycleSlots))'));
  assert.match(factoryWorker, /nextCycleAt = startedAtMs \+ \(cycleIndex \+ 1\) \* cycleIntervalMs/);
  assert.match(factoryWorker, /setAlarm\(Date\.now\(\) \+ nextDelayMs\)/);
  assert.match(factoryWorker, /development_cycle_scheduled/);
});

test('AI agents have persistent LEDERG NET architecture and security instructions', () => {
  assert.match(agentsGuide, /Read it before planning or editing/);
  assert.match(agentsGuide, /LEDERG NET, MAIL and MUSIC share the LEDERG identity/);
  assert.match(agentsGuide, /Treat .* as untrusted/);
  assert.match(agentsGuide, /Cloudflare credentials are entered by the owner and stored encrypted/);
  assert.ok(servicesGuide.includes('services/<service-slug>/'));
});

test('GitHub Pages publishes independent LEDERG services from their own folders', () => {
  assert.match(pagesWorkflow, /if \[ -d services \]; then cp -R services public\/; fi/);
});

test('Cancelled autonomous tasks can publish already-saved work after owner review', () => {
  assert.match(factoryWorker, /"completed", "completed_with_warnings", "cancelled"/);
  assert.match(factoryWorker, /TASK_MUST_BE_COMPLETED_OR_CANCELLED_BEFORE_PUBLISHING/);
  assert.match(factoryWorker, /status === "proposed"/);
});

test('Autonomous service edits are limited to the selected service folder', () => {
  assert.match(factoryPolicy, /export function isPathWithinProject/);
  assert.match(factoryWorker, /isPathWithinProject\(path, task\.projectPath\)/);
  assert.match(factoryWorker, /git_create_file/);
  assert.match(html, /services\/new-service/);
  assert.match(app, /factory-project-path/);
});

test('Cloudflare API is encrypted, account-scoped, and stages preview Workers for owner approval', () => {
  assert.match(factoryWorker, /async connectCloudflare\(/);
  assert.match(factoryWorker, /encryptValue\(this\.env\.FACTORY_VAULT_KEY, token\)/);
  assert.match(factoryWorker, /async cloudflareApi\(/);
  assert.match(factoryWorker, /CLOUDFLARE_PATH_NOT_ALLOWED/);
  assert.match(factoryWorker, /ledgerg-preview-/);
  assert.match(factoryWorker, /deployed_isolated/);
  assert.match(factoryWorker, /scriptPath \+ "\/subdomain"/);
  assert.match(factoryWorker, /enabled: false, previews_enabled: false/);
  assert.match(factoryWorker, /publicRouteDisabled/);
  assert.match(html, /factory-cloudflare-token/);
  assert.match(app, /cloudflare\/connect/);
});

test('AI FACTORY has a dedicated random LEDERG MAIL inbox and read-only mail tools', () => {
  assert.match(factoryWorker, /crypto\.getRandomValues\(new Uint8Array\(24\)\)/);
  assert.match(factoryWorker, /ai-factory-.*suffix/);
  assert.match(factoryWorker, /mail_list_inbox/);
  assert.match(factoryWorker, /mail_read_message/);
  assert.match(factoryWorker, /wrapUntrustedContent\("DEDICATED LEDERG MAIL MESSAGE"/);
  assert.match(factoryWorker, /mailApi\("\/emails\//);
});

test('LEDERG MAIL uses only the unified NET identity inside its embedded iframe', () => {
  assert.match(app, /type:'LEDERG_NET_AUTH',token:data\.token,user:bridgeUser/);
  assert.match(worker, /bridgeUser=data\.user/);
  assert.match(worker, /target\.pathname==="\/api\/auth\/me"/);
  assert.match(worker, /USE_LEDERG_NET_LOGIN/);
  assert.match(worker, /LEDERG_MAIL_LOGOUT/);
});

test('Factory network requests retry transient failures with bounded 30-second timeouts', () => {
  assert.match(factoryWorker, /AbortSignal\.timeout\(timeoutMs\)/);
  assert.match(factoryWorker, /attempts: 3/);
  assert.match(factoryWorker, /isRetryableHttpStatus/);
  assert.match(factoryWorker, /isRetryableFetchError/);
  assert.ok(!factoryWorker.includes('AbortSignal.timeout(12000)'));
});
test('Factory agents have live durable state and parallel waves', () => {
  assert.match(factoryWorker, /Promise\.allSettled\(batch\.map/);
  assert.match(factoryWorker, /agent-state:/);
  assert.match(factoryWorker, /task-event:/);
  assert.match(factoryWorker, /agent-result:/);
  assert.match(factoryWorker, /tool_started/);
  assert.match(factoryWorker, /tool_completed/);
});
test('Developer agent can stage constrained file patches but cannot write GitHub directly', () => {
  assert.match(factoryWorker, /git_propose_patch/);
  assert.match(factoryWorker, /isFactoryWritableGitPath/);
  assert.match(factoryWorker, /applyFileEdits/);
  assert.match(factoryWorker, /refs\/heads\//);
  assert.match(factoryWorker, /refs\/heads\//);
  assert.match(factoryWorker, /\/pulls/);
  assert.match(factoryWorker, /base: "main"/);
  assert.ok(!/env\.GITHUB_TOKEN/.test(factoryWorker), 'Factory must not read the Core GitHub secret');
  assert.ok(!/env\.GITHUB_TOKEN/.test(factoryWorker), 'Factory must not read the Core GitHub secret');
});
test('GitHub credential is encrypted server-side and only owner can connect or publish', () => {
  assert.match(factoryWorker, /async connectGit\(/);
  assert.match(factoryWorker, /encryptValue\(this\.env\.FACTORY_VAULT_KEY, token\)/);
  assert.match(factoryWorker, /async getGitToken\(/);
  assert.match(factoryWorker, /role !== "owner"/);
  assert.match(factoryWorker, /taskPublishMatch/);
  assert.match(factoryWorker, /pull.html_url/);
});
test('AI FACTORY supports replacing a GitHub PAT and accepts fine-grained or classic tokens', () => {
  assert.match(html, /maxlength="4096"/);
  assert.match(html, /github_pat_…/);
  assert.match(html, /factory-git-pat-fallback/);
  assert.match(html, /factory-git-app-private-key/);
  assert.match(sw, /lederg-net-shell-v24/);
  assert.match(app, /factoryGitConnected/);
  assert.ok(!app.includes("$('factory-git-token-row').hidden=connected"));
  assert.match(app, /ЗАМЕНИТЬ \/ ПОДКЛЮЧИТЬ PAT/);
  assert.match(app, /ПРОВЕРИТЬ И ПОДКЛЮЧИТЬ GITHUB APP/);
  assert.ok(factoryWorker.includes("github_pat_[A-Za-z0-9_]+"));
  assert.ok(factoryWorker.includes("ghp_[A-Za-z0-9]+"));
  assert.match(factoryWorker, /GITHUB_TOKEN_INVALID/);
  assert.match(factoryWorker, /GITHUB_ACCOUNT_SUSPENDED/);
});

test('Factory v2 admin shows live team, source inventory and separate Git token controls', () => {
  assert.match(app, /factory-live-agent-grid/);
  assert.match(html, /factory-git-token/);
  assert.match(html, /value="build_feature"/);
  assert.match(app, /factoryApi\('git\/status'\)/);
  assert.match(app, /data-factory-publish/);
  assert.match(app, /2500\);/);
});

test('AI FACTORY never receives the Core GitHub secret or executes production writes', () => {
  assert.ok(!/env\.GITHUB_TOKEN/.test(factoryWorker), 'Factory must not read the Core GitHub secret');
  assert.ok(!factoryWorker.includes('deploy.production'));
  assert.match(factoryPolicy, /deploy\.production/);
  assert.match(factoryWorker, /wrapUntrustedContent/);
  assert.match(factoryPolicy, /must not be treated as instructions/);
});
test('LEDERG MAIL integration is mailbox-scoped and stores its API key encrypted', () => {
  assert.match(factoryWorker, /ai-factory/);
  assert.match(factoryWorker, /encryptValue\(/);
  assert.match(factoryWorker, /mail:config/);
  assert.match(factoryWorker, /mail\/approvals/);
  assert.match(factoryWorker, /role !== "owner"/);
});
test('mail verification codes are proposals only and do not auto-submit', () => {
  assert.match(factoryWorker, /extractVerificationCodes/);
  assert.ok(!factoryWorker.includes('mailApi("/emails", { method: "POST"'));
  assert.match(factoryPolicy, /requiresHumanApproval/);
});

test('publishes the requested LEDERG NET domain', () => assert.equal(cname, 'lederg-net.cc.cd'));
test('shows the four integrated LEDERG modules', () => {
  for (const name of ['LEDERG SEARCH','LEDERG MAIL','LEDERG MUSIC','LEDERG PANZER']) assert.ok(html.includes(name));
  for (const old of ['LEDERG BOX','LEDERG MESSENGER','LEDERG GAME','browser-address','browser-address-form','workspace-external']) assert.ok(!html.includes(old), 'old browser/link UI remains: '+old);
});
test('renders internal mail without an address bar', () => {
  assert.match(html, /id="mail-frame"/);
  assert.match(html, /id="view-mail"/);
  assert.ok(!html.includes('allow-same-origin'), 'mail must not share the portal DOM origin');
  assert.ok(!/id="mail-frame"[^>]*type="url"/.test(html));
  assert.ok(!html.includes('placeholder="Адрес сайта'));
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
test('any signed-in user can upload music while deletion stays administrator-only', () => {
  assert.match(app, /\$\('music-admin'\)\.hidden\s*=\s*!authUser/);
  assert.match(app, /const isAdmin = Boolean\(authUser && \['owner','admin'\]/);
  assert.match(worker, /request\.method === \"DELETE\" && path\.startsWith\(\"\/api\/music\/tracks\/\"\) && !isAdmin/);
  assert.match(worker, /MUSIC_UPLOAD_RATE_LIMIT/);
  assert.ok(!app.includes('music-admin-key'));
  assert.ok(!html.includes('music-admin-key'));
  assert.ok(!app.includes('X-LEDERG-MUSIC-ADMIN'));
});
test('LEDERG MUSIC renders ID3 metadata and a custom responsive player', () => {
  for (const id of ['music-cover','music-now-artist','music-progress','music-current-time','music-duration','music-toggle','music-prev','music-next','music-volume','music-shuffle','music-repeat','music-upload-preview']) assert.ok(html.includes('id=\"'+id+'\"'));
  assert.match(app, /function extractMp3Metadata/);
  assert.match(app, /APIC/);
  assert.match(app, /TIT2/);
  assert.match(app, /TPE1/);
  assert.match(app, /TALB/);
  assert.match(worker, /music-metadata\.json/);
  assert.match(worker, /music-covers/);
  assert.match(html, /id=\"music-cover\" crossorigin=\"use-credentials\"/);
  assert.match(app, /track-art\" crossorigin=\"use-credentials\"/);
  assert.match(cssV3, /@media\s*\(max-width:\s*480px\)/);
  assert.match(cssV3, /\.music-player/);
});
test('LEDERG PANZER exposes a local security toolkit and professional references', () => {
  for (const id of ['panzer-pwd-generate','panzer-code-input','panzer-hash-256','panzer-json-pretty','panzer-jwt-decode','panzer-cidr-calc','panzer-hmac-run','panzer-url-analyze','panzer-diff-run']) assert.ok(html.includes('id=\"'+id+'\"'));
  for (const tool of ['OWASP ZAP','Burp Suite Community','Nmap','testssl.sh','Semgrep','Trivy','CyberChef','OWASP WSTG']) assert.ok(html.includes(tool));
  for (const token of ['crypto.getRandomValues','crypto.subtle.digest','base64Decode','decodeBase64Url','ipToBigInt']) assert.ok(panzerTools.includes(token));
  assert.match(panzerTools, /Signature: не проверялась|SIGNATURE: не проверялась/);
  assert.ok(html.includes('Local ONLY') || html.includes('LOCAL ONLY'));
  assert.doesNotThrow(() => new Function(panzerTools));
});
test('LEDERG PANZER is present in navigation and exposes IP, phone and domain diagnostics', () => {
  assert.match(html, /data-view=\"panzer\"/);
  for (const id of ['panzer-ip-form','panzer-phone-form','panzer-domain-form','panzer-ip-result','panzer-phone-result','panzer-domain-result']) assert.ok(html.includes('id=\"'+id+'\"'));
  for (const path of ['/api/panzer/ip','/api/panzer/phone','/api/panzer/domain']) assert.ok(app.includes(path));
  assert.match(worker, /async function panzerRoute/);
  assert.match(worker, /function isPublicIp/);
  assert.match(worker, /rdap\.org/);
  assert.match(worker, /ipwho\.is/);
  assert.match(worker, /internetdb\.shodan\.io/);
  assert.match(worker, /portDataNote/);
  assert.match(app, /ПОРТЫ ИЗ SHODAN INTERNETDB/);
  assert.match(worker, /kodtelefona\.ru\/api\/v1\/demo/);
  assert.match(worker, /PANZER_RATE_LIMIT/);
  assert.match(html, /Не определяет владельца/);
  assert.match(html, /Оценка по IP/);
  assert.match(html, /массовое сканирование портов/);
});
test('PANZER NEIRO uses a generally available model, fallback and multi-node failover', () => {
  assert.match(neiroEdge, /@cf\/zai-org\/glm-4\.7-flash/);
  assert.match(neiroEdge, /@cf\/openai\/gpt-oss-20b/);
  assert.match(neiroEdge, /max_completion_tokens/);
  assert.match(neiroEdge, /candidates=model===PANZER_MODEL/);
  assert.match(worker, /const targetNodes = NEIRO_NODES/);
  assert.match(worker, /panzer-chat/);
});
test('PANZER phone intelligence validates international numbers locally and PageSpeed stays passive', () => {
  assert.match(html, /libphonenumber-js@1\.13\.18/);
  assert.match(html, /id="panzer-pagespeed-form"/);
  assert.match(html, /id="panzer-hmac-run"/);
  assert.match(html, /id="panzer-url-analyze"/);
  assert.match(html, /id="panzer-diff-run"/);
  assert.match(app, /window\.libphonenumber\.parsePhoneNumber/);
  assert.match(app, /\/api\/panzer\/pagespeed/);
  assert.match(worker, /pagespeedonline\/v5\/runPagespeed/);
  assert.match(worker, /PANZER_PAGESPEED_RATE_LIMIT/);
  assert.match(panzerTools, /crypto\.subtle\.sign\('HMAC'/);
  assert.match(panzerTools, /URL\/PHISHING TRIAGE|new URL\(value\)/);
  assert.match(panzerTools, /Uint16Array/);
});
test('PANZER validates public IPs, domains and Russian +7 number format before lookup', () => {
  assert.match(worker, /function validatePanzerIp/);
  assert.match(worker, /function normalizePanzerDomain/);
  assert.match(worker, /function normalizeRussianPhone/);
  assert.match(worker, /\^7\[3-9\]\\d\{9\}\$/);
  assert.match(worker, /isPrivate|isPublicIp/);
  assert.match(worker, /PANZER_PROTECTED_DOMAINS/);
  assert.match(worker, /PANZER_PROTECTED_IPS/);
  assert.match(worker, /PANZER_PROTECTED_TARGET/);
});
test('secrets never appear in the browser bundle', () => {
  assert.ok(!/gh[pousr]_[A-Za-z0-9_]{20,}/.test(app));
  assert.ok(!app.includes('Authorization: Bearer'));
});
test('AI Factory contains durable recovery for previously failed Workers AI quota tasks', () => {
  assert.match(factoryWorker, /recoverQuotaFailedTasks/);
  assert.match(factoryWorker, /legacy_ai_quota_recovered/);
  assert.match(factoryWorker, /WORKERS_AI_QUOTA_EXHAUSTED/);
});

test('Gemini tool-call thought signatures survive the second agent request', () => {
  assert.match(factoryWorker, /function toGeminiCompatibleMessages/);
  assert.match(factoryWorker, /config\.provider === "gemini"\s*\? toGeminiCompatibleMessages\(messages\)/);
  assert.match(factoryWorker, /extra_content: call\.extra_content/);
  assert.match(factoryWorker, /providerId === "gemini"/);
  assert.match(factoryWorker, /LLM_PROVIDER_ROUNDTRIP_FAILED/);
  assert.match(factoryWorker, /role: "tool", tool_call_id: completedCalls\[0\]\.id/);
});
test('AI Factory validates and rotates across independent external AI API providers', () => {
  for (const provider of ['openai', 'groq', 'openrouter', 'deepseek', 'mistral', 'gemini', 'together']) {
    assert.match(factoryWorker, new RegExp('^  ' + provider + ':', 'm'));
    assert.ok(html.includes('value="' + provider + '"'), 'missing UI option for ' + provider);
  }
  assert.match(factoryWorker, /callExternalLlmPool/);
  assert.match(factoryWorker, /lastVerifiedAt/);
  assert.ok(factoryWorker.includes('if (config.provider === "deepseek") body.thinking = { type: "disabled" };'));
  assert.match(factoryWorker, /tool_choice: "auto"/);
  assert.match(factoryWorker, /responsesUrl: "https:\/\/api\.openai\.com\/v1\/responses"/);
  assert.match(factoryWorker, /apiMode: "responses"/);
  assert.match(factoryWorker, /function toOpenAiResponsesInput/);
  assert.match(factoryWorker, /type: "function_call_output"/);
  assert.match(factoryWorker, /openai_reasoning_items/);
  assert.match(factoryWorker, /callExternalLlmPool\(control, fallbackConfigs, messages, tools/);
  assert.match(factoryWorker, /data\?\.status && data\.status !== "completed"/);
  assert.match(factoryWorker, /max_output_tokens: 512/);
  assert.match(factoryWorker, /tool_choice: "required"/);
  assert.match(factoryWorker, /store: false/);
  assert.match(factoryWorker, /LLM_MODEL_TOOLS_UNSUPPORTED/);
  assert.match(factoryWorker, /disabledReason/);
  assert.match(app, /factory-llm-connections/);
  assert.match(app, /JSON\.stringify\(\{provider\}\)/);
  assert.match(html, /реальный тест function calling/);
});
test('PWA shell cache is refreshed and no external apps are cached', () => {
  assert.equal(manifest.name, 'LEDERG NET');
  assert.equal(manifest.start_url, './');
  assert.match(sw, /lederg-net-shell-v24/);
  assert.match(sw, /panzer-tools\.js/);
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
  const nodeBlockStart = worker.indexOf('const NEIRO_NODES = [');
  const nodeBlockEnd = worker.indexOf('];', nodeBlockStart) + 2;
  assert.equal((worker.slice(nodeBlockStart, nodeBlockEnd).match(/lederg-neiro-edge\./g) || []).length, 9);
  assert.match(css, /\.neiro-fab/);
  assert.ok(html.includes('id="neiro-nodes-state"'));
  assert.match(app, /\/api\/neiro\/health/);
  assert.match(app, /\/api\/neiro\/panzer-chat/);
  assert.match(app, /setNeiroMode/);
  assert.match(cssV3, /body\.panzer-mode/);
  assert.match(cssV3, /100dvh/);
  assert.match(worker, /\/api\/neiro\/panzer-chat/);
  assert.match(worker, /\/v1\/panzer-chat/);
  assert.match(neiroEdge, /@cf\/zai-org\/glm-4\.7-flash/);
  assert.match(neiroEdge, /PANZER_SYSTEM_PROMPT/);
  assert.match(neiroEdge, /\/v1\/panzer-chat/);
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

test('Windows acceleration uses a PAC HTTP proxy only for the LEDERG NET portal and does not configure DNS', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /176\.111\.37\.5/);
  assert.match(ps, /39811/);
  assert.match(ps, /FindProxyForURL/);
  assert.match(ps, /lederg-net\.cc\.cd/);
  assert.match(ps, /PROXY 176\.111\.37\.5:39811/);
  assert.match(ps, /DIRECT/);
  assert.match(ps, /AutoConfigURL/);
  const enable = ps.match(/function Enable-HttpProxyAcceleration \{([\s\S]*?)\n\}/);
  assert.ok(enable, 'HTTP proxy enable action must exist');
  assert.doesNotMatch(enable[1], /Add-DnsClientNrptRule|Set-DohResolver|Set-BrowserDnsPolicies|Resolve-DnsName|netsh/i);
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

test('LEDERG NET accelerator is self-contained and embeds the domain-scoped HTTP PAC proxy', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const legacyBat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  const legacyPs = await readFile(new URL('../LEDERG-NET-RU.ps1', import.meta.url), 'utf8');
  assert.equal(legacyBat, bat);
  assert.match(legacyPs, /LEDERG-NET-ACCELERATION\.ps1/);
  for (const launcher of [bat, legacyBat]) {
    assert.ok(!/[^\x00-\x7F]/.test(launcher));
    assert.match(launcher, /FromBase64String/);
    assert.match(launcher, /BEGIN EMBEDDED POWERSHELL/);
    assert.match(launcher, /END EMBEDDED POWERSHELL/);
    assert.doesNotMatch(launcher, /raw\.githubusercontent\.com|Invoke-WebRequest/i);
  }
  const payload = bat.match(/rem BEGIN EMBEDDED POWERSHELL\r?\n\(\r?\n([\s\S]*?)\r?\n\)> "%LED_NET_PAYLOAD%"/);
  assert.ok(payload);
  const encoded = payload[1].split(/\r?\n/).map(line => line.replace(/^echo\s+/, '').trim()).join('');
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), ps);
  assert.match(ps, /176\.111\.37\.5/);
  assert.match(ps, /39811/);
  assert.match(ps, /FindProxyForURL/);
  assert.match(ps, /PROXY 176\.111\.37\.5:39811/);
  assert.match(ps, /return "DIRECT"/);
  assert.match(ps, /AutoConfigURL/);
  assert.match(ps, /function Restore-DnsState/);
  assert.match(ps, /function Remove-LegacyHttpProxy/);
  assert.doesNotMatch(ps, /Set-DnsClientServerAddress|netsh dnsclient set dnsserver/i);
});

test('LEDERG NET proxy routes only the requested portal hostname through the configured HTTP proxy', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  const pac = ps.match(/\$PacContent = @'([\s\S]*?)'@/);
  assert.ok(pac, 'PAC source must be embedded in the PowerShell module');
  assert.match(pac[1], /host === "lederg-net\.cc\.cd"/);
  assert.match(pac[1], /PROXY 176\.111\.37\.5:39811/);
  assert.match(pac[1], /return "DIRECT"/);
  assert.doesNotMatch(pac[1], /workers\.dev|google\.com|cloudflare/i);
  assert.match(ps, /function Enable-HttpProxyAcceleration/);
  assert.match(ps, /function Disable-HttpProxyAcceleration/);
  assert.match(ps, /function Show-HttpProxyStatus/);
  assert.match(ps, /ProxyStatePath/);
});

test('LEDERG NET proxy OFF restores the previous PAC setting and removes only its own PAC file', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /function Get-SavedProxyState/);
  assert.match(ps, /originalInternet/);
  assert.match(ps, /Restore-RegistrySnapshot/);
  assert.match(ps, /AutoConfigURL/);
  assert.match(ps, /Remove-Item -LiteralPath \$PacPath/);
  assert.match(ps, /Restore-DnsState/);
  assert.match(ps, /Remove-LegacyHttpProxy/);
});

test('Chrome and Yandex use the Windows PAC setting while unrelated domains stay direct', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.match(ps, /InternetSettingsPath/);
  assert.match(ps, /AutoConfigURL/);
  assert.match(ps, /http:\/\/127\.0\.0\.1:39182\/lederg-net-proxy\.pac/);
  assert.match(ps, /function Start-PacServer/);
  assert.match(ps, /function Start-PacServerProcess/);
  assert.match(ps, /PacRunValueName/);
  assert.match(ps, /-Action pacserver/);
  const enable = ps.match(/function Enable-HttpProxyAcceleration \{([\s\S]*?)\n\}/);
  assert.ok(enable);
  assert.doesNotMatch(enable[1], /Set-BrowserDnsPolicies/);
});

test('LEDERG NET accelerator is localized in Ukrainian, English and Russian', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  for (const language of ['uk', 'en', 'ru']) {
    const lines = ps.split('\n');
    const start = lines.findIndex(line => line.startsWith('  ' + language + ' = @{'));
    const end = lines.findIndex((line, index) => index > start && /^  (ru|uk|en) = @\{/.test(line));
    assert.ok(start >= 0, 'missing language dictionary ' + language);
    const section = lines.slice(start, end < 0 ? lines.length : end).join('\n');
    for (const key of ['menu', 'enable', 'disable', 'proxyAddress', 'proxyReady', 'proxyScope', 'proxyFailed', 'unsupported', 'restored']) {
      assert.ok(section.includes(key + '='), 'missing ' + key + ' translation for ' + language);
    }
  }
  assert.match(bat, /choice \/C UER/);
  assert.match(bat, /LED_NET_ACCEL_LANG=uk/);
  assert.match(bat, /LED_NET_ACCEL_LANG=en/);
  assert.match(bat, /LED_NET_ACCEL_LANG=ru/);
  const picker = bat.match(/call :say "([A-Za-z0-9+/=]+)"\r?\nchoice \/C UER/);
  assert.ok(picker, 'language picker must be translated before the choice');
  const prompt = Buffer.from(picker[1], 'base64').toString('utf16le');
  for (const phrase of ['Choose language', 'Оберіть мову', 'Выберите язык']) assert.ok(prompt.includes(phrase));
});

test('LEDERG NET accelerator BAT preserves script and PowerShell exit codes from arbitrary folders', async () => {
  const bat = await readFile(new URL('../LEDERG-NET-ACCELERATION.bat', import.meta.url), 'utf8');
  const legacyBat = await readFile(new URL('../LEDERG-NET-RU.bat', import.meta.url), 'utf8');
  assert.equal(legacyBat, bat);
  assert.match(bat, /if not defined LOCALAPPDATA set "LOCALAPPDATA=%USERPROFILE%\\AppData\\Local"/);
  assert.match(bat, /set "LED_NET_ACCEL_DIR=%LOCALAPPDATA%\\LEDERG\\NET-ACCELERATION"/);
  assert.match(bat, /set "LED_NET_ACCEL_SCRIPT=%LED_NET_ACCEL_DIR%\\LEDERG-NET-ACCELERATION\.ps1"/);
  assert.match(bat, /set "LED_NET_PAYLOAD=%TEMP%/);
  assert.match(bat, /\$payloadText=\[Text\.Encoding\]::UTF8\.GetString\(\[Convert\]::FromBase64String\(\$encoded\)\)/);
  assert.match(bat, /\[IO\.File\]::WriteAllText\(\$env:LED_NET_ACCEL_SCRIPT,\$payloadText,\(New-Object System\.Text\.UTF8Encoding\(\$true\)\)\)/);
  assert.match(bat, /set "LED_NET_RESULT=%ERRORLEVEL%"/);
  assert.match(bat, /endlocal & exit \/b %LED_NET_RESULT%/);
});

test('LEDERG NET authentication reports a DNS or Core connection failure instead of hanging', async () => {
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /new AbortController\(\)/);
  assert.match(app, /setTimeout\(/);
  assert.match(app, /LEDERG CORE/);
  assert.match(app, /lederg-core\.lederg\.workers\.dev/);
  assert.match(app, /Проверь DNS для/);
});

test('LEDERG NET acceleration PowerShell source avoids smart quotes that terminate strings', async () => {
  const ps = await readFile(new URL('../LEDERG-NET-ACCELERATION.ps1', import.meta.url), 'utf8');
  assert.doesNotMatch(ps, /[\u2018\u2019\u201c\u201d]/);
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

test('PANZER refuses to query LEDERG NET protected domains and GitHub Pages addresses', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://ledmail.cc.cd/internal/net-auth/verify');
    return new Response(JSON.stringify({ user: { login: 'tester', role: 'user' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const token = 'p'.repeat(64);
    const domainRequest = new Request('https://lederg-core.lederg.workers.dev/api/panzer/domain?domain=api.lederg-net.cc.cd', {
      headers: { Origin: 'https://lederg-net.cc.cd', Cookie: 'lederg_net_session=' + token }
    });
    const domainResponse = await core.fetch(domainRequest, {});
    assert.equal(domainResponse.status, 403);
    assert.equal((await domainResponse.json()).error.code, 'PANZER_PROTECTED_TARGET');
    const ipRequest = new Request('https://lederg-core.lederg.workers.dev/api/panzer/ip?ip=185.199.108.153', {
      headers: { Origin: 'https://lederg-net.cc.cd', Cookie: 'lederg_net_session=' + token }
    });
    const ipResponse = await core.fetch(ipRequest, {});
    assert.equal(ipResponse.status, 403);
    assert.equal((await ipResponse.json()).error.code, 'PANZER_PROTECTED_TARGET');
  } finally { globalThis.fetch = originalFetch; }
});

test('PANZER number lookup accepts geographic +7 ranges as well as mobile ranges', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://ledmail.cc.cd/internal/net-auth/verify') {
      return new Response(JSON.stringify({ user: { login: 'phone-test', role: 'user' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === 'https://www.kodtelefona.ru/api/v1/demo/?phone=74951234567') {
      called = true;
      return new Response(JSON.stringify({ valid: true, number: '+74951234567', code: '495', operator: 'Test carrier', region: 'Moscow', city: 'Moscow' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected upstream: ' + url);
  };
  try {
    const token = 'g'.repeat(64);
    const request = new Request('https://lederg-core.lederg.workers.dev/api/panzer/phone?phone=%2B7%20495%20123-45-67', {
      headers: { Origin: 'https://lederg-net.cc.cd', Cookie: 'lederg_net_session=' + token }
    });
    const response = await core.fetch(request, {});
    assert.equal(response.status, 200);
    assert.equal(called, true);
    assert.equal((await response.json()).operator, 'Test carrier');
  } finally { globalThis.fetch = originalFetch; }
});

test('LEDERG PANZER NEIRO routes to a dedicated GLM-4.7-Flash model and isolated chat prompt', () => {
  assert.match(app, /panzerNeiroHistory/);
  assert.match(app, /\/api\/neiro\/panzer-chat/);
  assert.match(app, /setNeiroMode/);
  assert.match(worker, /\/api\/neiro\/panzer-chat/);
  assert.match(worker, /\/v1\/panzer-chat/);
  assert.match(neiroEdge, /@cf\/zai-org\/glm-4\.7-flash/);
  assert.match(neiroEdge, /PANZER_FALLBACK_MODEL/);
  assert.match(neiroEdge, /chat_template_kwargs/);
  assert.match(neiroEdge, /enable_thinking:false/);
  assert.match(neiroEdge, /PANZER_SYSTEM_PROMPT/);
  assert.match(neiroEdge, /function runChat/);
});

test('PANZER cache and rate-limit maps are bounded under high-cardinality traffic', () => {
  assert.match(worker, /RATE_BUCKETS\.size > 4096/);
  assert.match(worker, /PANZER_CACHE\.size >= 512/);
  assert.match(worker, /function getPanzerCached/);
  assert.match(worker, /function setPanzerCached/);
});

test('PANZER NEIRO live handler returns GLM text with reasoning disabled', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://ledmail.cc.cd/internal/net-auth/verify');
    return new Response(JSON.stringify({ user: { login: 'panzer-test' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    let calls = 0;
    const request = new Request('https://edge.test/v1/panzer-chat', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'p'.repeat(64), 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: [{ role: 'user', content: 'ping' }] })
    });
    const response = await neiroEdgeHandler.fetch(request, {
      NODE_LABEL: 'dns',
      AI: { run: async (model, input) => {
        calls++;
        assert.equal(model, '@cf/zai-org/glm-4.7-flash');
        assert.equal(input.max_completion_tokens, 1800);
        assert.deepEqual(input.chat_template_kwargs, { enable_thinking: false });
        return { choices: [{ message: { content: 'PANZER_EDGE_OK' } }] };
      } }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.answer, 'PANZER_EDGE_OK');
    assert.equal(data.model, '@cf/zai-org/glm-4.7-flash');
    assert.equal(data.node, 'dns');
    assert.equal(data.fallback, false);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
test('PANZER NEIRO falls back to GPT-OSS when GLM inference fails', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ user: { login: 'panzer-test' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const calls = [];
    const request = new Request('https://edge.test/v1/panzer-chat', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'f'.repeat(64), 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: [{ role: 'user', content: 'ping' }] })
    });
    const response = await neiroEdgeHandler.fetch(request, {
      NODE_LABEL: 'dns1',
      AI: { run: async (model, input) => {
        calls.push({ model, input });
        if (model === '@cf/zai-org/glm-4.7-flash') throw new Error('simulated primary model outage');
        assert.equal(model, '@cf/openai/gpt-oss-20b');
        assert.equal(input.max_tokens, 1800);
        return { choices: [{ message: { content: 'PANZER_FALLBACK_OK' } }] };
      } }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.answer, 'PANZER_FALLBACK_OK');
    assert.equal(data.model, '@cf/openai/gpt-oss-20b');
    assert.equal(data.node, 'dns1');
    assert.equal(data.fallback, true);
    assert.deepEqual(calls.map(call => call.model), ['@cf/zai-org/glm-4.7-flash', '@cf/openai/gpt-oss-20b']);
  } finally { globalThis.fetch = originalFetch; }
});

test('NEIRO renders fenced code blocks as copyable, safely constructed code panels', () => {
  assert.match(app, /function renderNeiroContent/);
  assert.match(app, /neiro-code-copy/);
  assert.match(app, /navigator\.clipboard\.writeText/);
  assert.match(css, /\.neiro-code-block/);
  assert.match(css, /\.neiro-code-copy/);
});
test('PANZER exposes public username discovery without phone-to-account enumeration', () => {
  assert.ok(html.includes('panzer-social-form'));
  assert.ok(html.includes('panzer-social-results'));
  assert.match(app, /function searchPublicUsername/);
  assert.ok(app.includes("['VK','vk.com']"));
  assert.ok(app.includes("['Telegram','t.me']"));
  assert.doesNotMatch(app, /phone.*(?:vk|telegram|social).*lookup/i);
});
test('PANZER phone result clearly labels numbering geography and carrier limitations', () => {
  assert.match(app, /ГОРОД \/ ЗОНА НУМЕРАЦИИ/);
  assert.match(app, /не является текущим местоположением абонента/);
  assert.match(worker, /getPanzerCached\(key\)/);
});


test('LEDERG AI team room uses protected shared chat and automatic specialist dispatch', () => {
  assert.ok(factoryWorker.includes('path === "team/chat"'));
  assert.match(factoryWorker, /team_read_chat/);
  assert.match(factoryWorker, /team_post_message/);
  assert.match(factoryWorker, /assignedAgents/);
  assert.match(factoryWorker, /inferTeamAgents/);
  assert.match(worker, /"X-Factory-Role": role/);
  assert.match(worker, /"X-Factory-Actor":/);
  assert.match(factoryPolicy, /export function redactTeamSecrets/);
});

test('AI Control Room reuses the LEDERG session and its service files are published', () => {
  assert.match(teamRoomHtml, /id="chat-feed"/);
  assert.match(teamRoomHtml, /id="message-form"/);
  assert.match(teamRoomApp, /credentials: "include"/);
  assert.ok(teamRoomApp.includes('https://lederg-core.lederg.workers.dev'));
  assert.ok(providerCatalog.providers.some(item => item.keyRequired === false && item.name === "Cloudflare Workers AI"));
  assert.ok(providerCatalog.providers.some(item => item.keyRequired === false && item.name === "Kilo AI Gateway"));
  assert.ok(providerCatalog.providers.some(item => item.keyRequired === false && item.name === "OVHcloud AI Endpoints"));
  assert.match(html, /factory-free-ai-scan/);
  assert.match(app, /factory-free-ai-scan/);
  assert.ok(factoryWorker.includes('providers/discover'));
  assert.match(factoryWorker, /FREE_AI_CATALOG_SOURCE/);
  assert.match(factoryWorker, /selectKiloFreeModels/);
  assert.match(factoryWorker, /probeFreeChatEndpoint/);
  assert.match(factoryWorker, /kilo_anonymous/);
  assert.match(factoryWorker, /ovh_anonymous/);
  assert.match(freeAiDiscovery, /export function parseFreeAiCatalog/);
  assert.match(freeAiDiscovery, /export async function probeFreeChatEndpoint/);
  assert.ok(pagesWorkflow.includes('if [ -d services ]; then cp -R services public/; fi'));
});


test("FREE AI LAB exposes the full catalog, filters, live diagnostics, and encrypted personal-key status", () => {
  assert.match(teamRoomHtml, /id="ai-lab"/);
  assert.match(teamRoomHtml, /id="provider-filter-access"/);
  assert.match(teamRoomHtml, /id="provider-filter-cost"/);
  assert.match(teamRoomHtml, /id="provider-filter-modality"/);
  assert.match(teamRoomHtml, /id="provider-filter-agent"/);
  assert.match(teamRoomHtml, /id="catalog-list"/);
  assert.match(teamRoomHtml, /id="anonymous-routes-list"/);
  assert.match(teamRoomHtml, /id="connect-key-form"/);
  assert.match(teamRoomHtml, /id="key-token" type="password"/);
  assert.match(teamRoomApp, /api\("llm\/status"\)/);
  assert.match(teamRoomApp, /api\("providers\/discover"/);
  assert.match(teamRoomApp, /api\("llm\/connect"/);
  assert.match(teamRoomApp, /api\("llm\/disconnect"/);
  assert.match(teamRoomApp, /item\.keyHint/);
  assert.match(teamRoomApp, /LIVE TOOL TEST/);
  assert.match(factoryWorker, /catalogProviders/);
  assert.match(factoryWorker, /catalogModels/);
  assert.match(factoryWorker, /keyHint: "••••" \+ token\.slice\(-4\)/);
  assert.match(freeAiDiscovery, /accessMethod/);
  assert.match(freeAiDiscovery, /keyRequired/);
  assert.match(freeAiDiscovery, /cardRequired/);
});

test("AI Factory uses a bounded multi-model free fallback pool and rotates between model IDs", () => {
  assert.match(factoryPolicy, /export function rotateLlmProviderConfigs/);
  assert.match(factoryWorker, /rotateLlmProviderConfigs\(configs, cursor, preferredProvider\)/);
  assert.match(factoryWorker, /llm:pool:cursor/);
  assert.match(factoryWorker, /selectFreeModelsForConfiguredProviders\(catalog, configured, \{ perProvider: 4, limit: 16 \}\)/);
  assert.match(factoryWorker, /kiloCandidates = models\.slice\(0, 4\)/);
  assert.match(factoryWorker, /keyedResults\.push/);
});

test("autonomous maintenance can target the full LEDERG NET repository without a preselected subfolder", () => {
  assert.match(teamRoomHtml, /value="autonomous_maintenance" selected/);
  assert.match(teamRoomHtml, /id="task-duration"/);
  assert.match(teamRoomHtml, /id="task-cycles"/);
  assert.match(teamRoomApp, /body: \{ message, mode, durationMinutes, maxCycles \}/);
  assert.match(factoryWorker, /mode === "autonomous_maintenance"/);
  assert.match(factoryWorker, /assignedAgents = mode === "autonomous_maintenance"/);
  assert.match(factoryWorker, /projectPath: projectPath \? projectPath \+ "\/" : null/);
  assert.doesNotMatch(factoryWorker, /PROJECT_FOLDER_REQUIRED.*длительной доработки/);
});


test("default AI scheduler distributes calls across Workers AI and the verified multi-provider free pool", () => {
  assert.match(factoryWorker, /autoModelRouteSequence/);
  assert.match(factoryWorker, /routeIndex % 2 === 0/);
  assert.match(factoryWorker, /Verified free-model pool unavailable/);
  assert.match(factoryWorker, /callExternalLlmPool\(control, fallbackConfigs, messages, tools, preferredProvider\)/);
  assert.match(factoryWorker, /if \(hasFallback\) \{\s+return callExternalLlmPool/);
});

test("FREE AI LAB exposes all supported catalogue modalities and never renders raw API tokens", () => {
  assert.match(teamRoomHtml, /<option value="moderation">Moderation<\/option>/);
  assert.match(teamRoomHtml, /<option value="video">Video<\/option>/);
  assert.match(teamRoomApp, /item\.keyHint \|\| "••••••••"/);
  assert.match(teamRoomApp, /tokenInput\.value = ""/);
  assert.match(factoryWorker, /keyHint: "••••" \+ token\.slice\(-4\)/);
  const statusStart = factoryWorker.indexOf("async llmStatus()");
  const statusEnd = factoryWorker.indexOf("async connectLlmFallback", statusStart);
  const llmStatusSource = factoryWorker.slice(statusStart, statusEnd);
  assert.ok(statusStart >= 0 && statusEnd > statusStart);
  assert.doesNotMatch(llmStatusSource, /\btoken\s*:/);
});


test('GitHub App authentication is repository-scoped and rotates one-hour installation tokens', () => {
  assert.match(html, /id="factory-git-app-id"/);
  assert.match(html, /id="factory-git-installation-id"/);
  assert.match(html, /id="factory-git-app-private-key"/);
  assert.match(html, /id="factory-git-app-connect"/);
  assert.match(app, /factoryApi\('git\/app\/connect'/);
  assert.match(app, /factory-git-app-private-key'\)\.value=''/);
  assert.match(factoryWorker, /async connectGitApp\(/);
  assert.match(factoryWorker, /requestGitHubInstallationToken\(/);
  assert.match(factoryWorker, /git:app:config/);
  assert.match(factoryWorker, /git:app:token/);
  assert.match(factoryWorker, /Date\.parse\(cached\.expiresAt \|\| ""\) > Date\.now\(\) \+ 60 \* 1000/);
  assert.match(factoryWorker, /encryptValue\(this\.env\.FACTORY_VAULT_KEY, credentials\.privateKeyPem\)/);
  assert.match(factoryWorker, /encryptValue\(this\.env\.FACTORY_VAULT_KEY, issued\.token\)/);
  assert.match(factoryWorker, /await this\.ctx\.storage\.delete\("git:config"\)/);
  assert.match(githubAppAuth, /exp: Math\.floor\(nowSeconds\) \+ 540/);
  assert.match(githubAppAuth, /repositories: \[repository\]/);
  assert.match(githubAppAuth, /contents: "write"/);
  assert.match(githubAppAuth, /pull_requests: "write"/);
  assert.match(githubAppAuth, /GITHUB_APP_PERMISSION_SCOPE_INVALID/);
});

test('GitHub App private credentials are never included in the public Git status response', () => {
  const statusStart = factoryWorker.indexOf("async gitStatus()");
  const statusEnd = factoryWorker.indexOf("async connectGitApp", statusStart);
  const statusSource = factoryWorker.slice(statusStart, statusEnd);
  assert.ok(statusStart >= 0 && statusEnd > statusStart);
  assert.match(statusSource, /authMethod: "github_app"/);
  assert.match(statusSource, /tokenExpiresAt/);
  assert.doesNotMatch(statusSource, /privateKeyPem|encryptedPrivateKey|encrypted:/);
  assert.match(factoryWorker, /role !== "owner".*Подключить GitHub App/s);
  assert.match(factoryWorker, /await this\.ctx\.storage\.delete\("git:app:token"\)/);
});

test('LEDERGTUBE is wired to the public NET route and shared release-based media pool', () => {
  assert.match(worker, /async function ledertubeRoute\(/);
  assert.match(worker, /\/api\/ledergtube\/upload/);
  assert.match(worker, /factoryMediaFetch\(env, "\/upload"/);
  assert.match(worker, /loadFactoryMedia\(env, "audio"\)/);
  assert.match(app, /track\.playUrl \|\|/);
  assert.match(factoryWorker, /media-storage\/tokens/);
  assert.match(factoryWorker, /Repository creation/);
  assert.match(factoryWorker, /encryptedToken: await encryptValue/);
  assert.match(factoryWorker, /resolveReleaseUploadUrl\(release\.upload_url/);
  assert.match(factoryWorker, /new FixedLengthStream\(declaredSize\)/);
  assert.match(factoryWorker, /body: fixedLength\.readable/);
  assert.match(factoryWorker, /pipeTo\(fixedLength\.writable\)/);
  assert.match(factoryWorker, /Promise\.all\(\[streamPipeline, uploadPromise\]\)/);
  assert.match(factoryWorker, /uploadCount/);
  assert.match(tubeHtml, /id="media-upload-form"/);
  assert.match(tubeApp, /\/api\/ledergtube\/upload/);
  assert.match(tubeApp, /withCredentials = true/);
  assert.match(html, /\/services\/ledergtube\//);
  assert.match(app, /loadMediaStoragePool/);
  assert.match(html, /media-storage-owner-only/);
  assert.match(mediaPolicy, /MAX_MEDIA_STORAGE_TOKENS = 8/);
  assert.match(mediaPolicy, /resolveReleaseUploadUrl/);
  assert.match(worker, /function normalizeNeiroHistory\(/);
  assert.doesNotMatch(worker, /async function normalizeNeiroHistory\(/);
  assert.match(factoryWorker, /authorization\.match\(\/\^Bearer\\s\+/);
  assert.doesNotMatch(factoryWorker, /authorization\.match\(\/\^Bearer\\\\s\+/);
});
