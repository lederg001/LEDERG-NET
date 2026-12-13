const PORTAL_ORIGIN = "https://lederg-net.cc.cd";
const MAIL_ORIGIN = "https://ledmail.cc.cd";
const NET_COOKIE = "lederg_net_session";
const GH_API = "https://api.github.com";
const GH_API_VERSION = "2022-11-28";
const AUDIO_EXTENSIONS = /\.(mp3|m4a|aac|ogg|opus|wav|flac|mp4)$/i;
const MAX_TRACK_BYTES = 15 * 1024 * 1024;
const RATE_BUCKETS = new Map();
const MUSIC_METADATA_PATH = "music-metadata.json";
const MAX_COVER_BYTES = 300 * 1024;
const PANZER_CACHE = new Map();
const PANZER_PROTECTED_DOMAINS = ["lederg-net.cc.cd", "lederg-core.lederg.workers.dev", "lederg-neiro-edge.lederg.workers.dev", "lederg-neiro-edge.lederg001.workers.dev", "lederg-neiro-edge.ledergdns2.workers.dev", "lederg-neiro-edge.ledergdns3.workers.dev", "lederg-neiro-edge.ledergdns4.workers.dev", "lederg-neiro-edge.ledergdns5.workers.dev", "lederg-neiro-edge.ledergneiro6.workers.dev", "lederg-neiro-edge.ledergdns7.workers.dev", "lederg-neiro-edge.ledergdns8.workers.dev"];
const PANZER_PROTECTED_IPS = new Set(["185.199.108.153", "185.199.109.153", "185.199.110.153", "185.199.111.153", "2606:50c0:8000::153", "2606:50c0:8001::153", "2606:50c0:8002::153", "2606:50c0:8003::153"]);
const NEIRO_NODES = [
  { name: "dns", url: "https://lederg-neiro-edge.lederg.workers.dev" },
  { name: "dns1", url: "https://lederg-neiro-edge.lederg001.workers.dev" },
  { name: "dns2", url: "https://lederg-neiro-edge.ledergdns2.workers.dev" },
  { name: "dns3", url: "https://lederg-neiro-edge.ledergdns3.workers.dev" },
  { name: "dns4", url: "https://lederg-neiro-edge.ledergdns4.workers.dev" },
  { name: "dns5", url: "https://lederg-neiro-edge.ledergdns5.workers.dev" },
  { name: "dns6", url: "https://lederg-neiro-edge.ledergneiro6.workers.dev" },
  { name: "dns7", url: "https://lederg-neiro-edge.ledergdns7.workers.dev" },
  { name: "dns8", url: "https://lederg-neiro-edge.ledergdns8.workers.dev" }
];
const NEIRO_STT_MODEL = "@cf/deepgram/nova-3";
let NEIRO_NEXT_NODE = 0;


function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === PORTAL_ORIGIN ? PORTAL_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept, Range, Authorization, X-Media-Size",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin"
  };
}

function mailCorsHeaders(origin) {
  const headers = corsHeaders(PORTAL_ORIGIN);
  if (origin === "null") {
    headers["Access-Control-Allow-Origin"] = "null";
    delete headers["Access-Control-Allow-Credentials"];
  }
  return headers;
}

function dohCorsHeaders(origin) {
  const portal = origin === PORTAL_ORIGIN;
  const headers = {
    "Access-Control-Allow-Origin": portal ? PORTAL_ORIGIN : "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type",
    "Access-Control-Expose-Headers": "Content-Type, Content-Length",
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  };
  if (portal) headers["Access-Control-Allow-Credentials"] = "true";
  return headers;
}
function dohFail(code, message, status, origin) {
  return json({ ok: false, error: { code: code, message: message } }, status || 400, dohCorsHeaders(origin));
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }, headers || {})
  });
}

function fail(code, message, status, origin) {
  return json({ ok: false, error: { code: code, message: message } }, status || 400, corsHeaders(origin));
}

function allowedOrigin(request) {
  return request.headers.get("Origin") === PORTAL_ORIGIN;
}

function rateLimit(request, key, limit, windowMs) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const bucketKey = key + ":" + ip;
  const current = Date.now();
  const prior = RATE_BUCKETS.get(bucketKey);
  if (!prior || current >= prior.expires) {
    RATE_BUCKETS.delete(bucketKey);
    RATE_BUCKETS.set(bucketKey, { started: current, expires: current + windowMs, count: 1 });
    if (RATE_BUCKETS.size > 4096) {
      for (const [storedKey, bucket] of RATE_BUCKETS) {
        if (bucket.expires <= current) RATE_BUCKETS.delete(storedKey);
        if (RATE_BUCKETS.size <= 4096) break;
      }
      while (RATE_BUCKETS.size > 4096) RATE_BUCKETS.delete(RATE_BUCKETS.keys().next().value);
    }
    return true;
  }
  prior.count += 1;
  RATE_BUCKETS.delete(bucketKey);
  RATE_BUCKETS.set(bucketKey, prior);
  return prior.count <= limit;
}
function getPanzerCached(key) {
  const entry = PANZER_CACHE.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    PANZER_CACHE.delete(key);
    return null;
  }
  return entry.value;
}
function setPanzerCached(key, value, ttlMs) {
  const now = Date.now();
  if (PANZER_CACHE.size >= 512) {
    for (const [storedKey, entry] of PANZER_CACHE) {
      if (entry.expires <= now) PANZER_CACHE.delete(storedKey);
      if (PANZER_CACHE.size < 512) break;
    }
  }
  while (PANZER_CACHE.size >= 512) PANZER_CACHE.delete(PANZER_CACHE.keys().next().value);
  PANZER_CACHE.delete(key);
  PANZER_CACHE.set(key, { value, expires: now + ttlMs });
}

function decodeEntities(value) {
  return String(value || "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, function (_, entity) {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    if (lower === "nbsp") return " ";
    const number = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
    if (!Number.isFinite(number) || number <= 0 || number > 0x10ffff || (number >= 0xd800 && number <= 0xdfff)) return "";
    return String.fromCodePoint(number);
  });
}

function plainText(value) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

function attribute(markup, name) {
  const match = String(markup || "").match(new RegExp("\\b" + name + "=[\"']([^\"']*)[\"']", "i"));
  return match ? decodeEntities(match[1]) : "";
}

function parseSearchResults(html) {
  const source = String(html || "");
  const matches = Array.from(source.matchAll(/<a\b([^>]*class=["'][^"']*result__a[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi));
  const results = [];
  for (let i = 0; i < matches.length && results.length < 10; i += 1) {
    const match = matches[i];
    let href = attribute(match[1], "href");
    if (href.startsWith("/l/")) {
      try {
        const redirect = new URL(href, "https://duckduckgo.com");
        href = redirect.searchParams.get("uddg") || href;
      } catch (_) {}
    }
    try {
      const url = new URL(href);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      const nextIndex = i + 1 < matches.length ? matches[i + 1].index : source.length;
      const segment = source.slice(match.index + match[0].length, nextIndex);
      const snippetMatch = segment.match(/<a\b([^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*)>([\s\S]*?)<\/a>/i);
      results.push({
        title: plainText(match[2]).slice(0, 240),
        url: url.href,
        domain: url.hostname,
        snippet: snippetMatch ? plainText(snippetMatch[2]).slice(0, 600) : ""
      });
    } catch (_) {}
  }
  return results;
}

async function search(request, env) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().slice(0, 240);
  if (!query) return fail("EMPTY_QUERY", "Введите поисковый запрос.", 400, PORTAL_ORIGIN);
  if (!rateLimit(request, "search", 35, 60000)) return fail("RATE_LIMIT", "Слишком много запросов. Попробуйте чуть позже.", 429, PORTAL_ORIGIN);
  const upstream = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), {
    headers: {
      "Accept": "text/html,application/xhtml+xml",
      "User-Agent": "Mozilla/5.0 (compatible; LEDERG-Search/1.0)"
    },
    cf: { cacheTtl: 0, cacheEverything: false }
  });
  if (!upstream.ok) return fail("SEARCH_UPSTREAM", "Поисковый провайдер временно не ответил (" + upstream.status + ").", 502, PORTAL_ORIGIN);
  const html = await upstream.text();
  const results = parseSearchResults(html);
  return json({ ok: true, query: query, provider: "DuckDuckGo", count: results.length, results: results }, 200, corsHeaders(PORTAL_ORIGIN));
}

function decodeBase64Url(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function doh(request) {
  const origin = request.headers.get("Origin") || "";
  if (!rateLimit(request, "doh", 45, 60000)) return dohFail("RATE_LIMIT", "Превышен лимит DNS-запросов.", 429, origin);
  const url = new URL(request.url);
  const accept = request.headers.get("Accept") || "application/dns-message";
  let upstreamUrl = "https://cloudflare-dns.com/dns-query";
  const headers = new Headers({ "Accept": accept.includes("application/dns-json") ? "application/dns-json" : "application/dns-message" });
  const init = { method: request.method, headers: headers };
  if (request.method === "GET") {
    if (url.searchParams.has("dns")) {
      const value = url.searchParams.get("dns");
      if (value.length > 8192) return dohFail("DNS_QUERY_TOO_LARGE", "DNS-запрос слишком большой.", 413, origin);
      upstreamUrl += "?dns=" + encodeURIComponent(value);
    } else if (url.searchParams.has("name")) {
      const name = String(url.searchParams.get("name") || "").trim();
      const type = String(url.searchParams.get("type") || "A").toUpperCase();
      if (!/^[a-z0-9.-]{1,253}$/i.test(name) || !/^(A|AAAA|CNAME|MX|TXT|NS|SOA|CAA|HTTPS|SVCB)$/i.test(type)) {
        return dohFail("INVALID_DNS_QUERY", "Некорректное DNS-имя или тип записи.", 400, origin);
      }
      upstreamUrl += "?name=" + encodeURIComponent(name) + "&type=" + encodeURIComponent(type);
      headers.set("Accept", "application/dns-json");
    } else {
      return dohFail("MISSING_DNS_QUERY", "Передайте dns или name/type.", 400, origin);
    }
  } else if (request.method === "POST") {
    const contentType = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/dns-message") return dohFail("UNSUPPORTED_MEDIA_TYPE", "Для POST требуется application/dns-message.", 415, origin);
    const body = await request.arrayBuffer();
    if (body.byteLength < 12 || body.byteLength > 4096) return dohFail("INVALID_DNS_MESSAGE", "Некорректный размер DNS-сообщения.", 400, origin);
    init.body = body;
    headers.set("Content-Type", "application/dns-message");
  } else {
    return dohFail("METHOD_NOT_ALLOWED", "DoH поддерживает GET и POST.", 405, origin);
  }
  const upstream = await fetch(upstreamUrl, init);
  const responseHeaders = new Headers(dohCorsHeaders(origin));
  responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/dns-message");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}


function githubHeaders(env, accept) {
  return new Headers({
    "Authorization": "Bearer " + env.GITHUB_TOKEN,
    "Accept": accept || "application/vnd.github+json",
    "X-GitHub-Api-Version": GH_API_VERSION,
    "User-Agent": "LEDERG-NET-Core"
  });
}
function githubConfig(env) {
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is not configured.");
  if (!env.GITHUB_OWNER || !env.GITHUB_REPO) throw new Error("GITHUB_OWNER or GITHUB_REPO is missing.");
  return { owner: env.GITHUB_OWNER, repo: env.GITHUB_REPO, branch: String(env.GITHUB_BRANCH || "").trim() };
}
function githubRefQuery(config) {
  return config.branch ? "?ref=" + encodeURIComponent(config.branch) : "";
}
function githubBranchBody(config) {
  return config.branch ? { branch: config.branch } : {};
}
function githubContentsPath(config, path) {
  return "/repos/" + encodeURIComponent(config.owner) + "/" + encodeURIComponent(config.repo) + "/contents/" +
    String(path).split("/").map(encodeURIComponent).join("/");
}
async function githubJson(path, env, options) {
  const init = Object.assign({ headers: githubHeaders(env) }, options || {});
  if (init.body && typeof init.body !== "string") init.body = JSON.stringify(init.body);
  if (init.body) {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
    init.headers = headers;
  }
  const response = await fetch(GH_API + path, init);
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!response.ok) {
    const error = new Error(data.message || "GitHub API error (" + response.status + ").");
    error.status = response.status;
    throw error;
  }
  return data;
}
function safeFileName(name) {
  const base = String(name || "track").split(/[\\/]/).pop();
  const normalized = base.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/[ ]+/g, "_").replace(/_+/g, "_").slice(0, 100);
  return normalized || "track.mp3";
}
function safeTrackPath(raw) {
  let value = "";
  try { value = decodeURIComponent(String(raw || "")); } catch (_) { return null; }
  if (!value.startsWith("music/") || value.split("/").length !== 2 || value.includes("..") || value.includes("\\") || !AUDIO_EXTENSIONS.test(value)) return null;
  return value;
}
function trackContentType(name) {
  const ext = String(name).split(".").pop().toLowerCase();
  const types = { mp3:"audio/mpeg",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",opus:"audio/ogg",wav:"audio/wav",flac:"audio/flac",mp4:"video/mp4" };
  return types[ext] || "application/octet-stream";
}
function musicFile(file, metadata) {
  const fallbackName = String(file.name || "").replace(/^[0-9a-f-]{36}__/, "");
  const meta = metadata || {};
  const name = String(meta.title || fallbackName.replace(/\.[^.]+$/, "")).slice(0, 120);
  const coverFile = typeof meta.coverPath === "string" ? meta.coverPath.replace(/^music-covers\//, "") : "";
  return {
    id: file.path,
    name: name || fallbackName,
    title: name || fallbackName,
    artist: String(meta.artist || "").slice(0, 100),
    album: String(meta.album || "").slice(0, 100),
    size: Number(file.size || 0),
    contentType: trackContentType(fallbackName),
    duration: Number(meta.duration || 0),
    coverUrl: /^[0-9a-f-]{36}\.(?:jpg|jpeg|png|webp)$/i.test(coverFile) ? "/api/music/cover/" + coverFile : "",
    sha: file.sha
  };
}
function decodeGitHubText(content) {
  const binary = atob(String(content || "").replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
async function readMusicMetadata(env) {
  const config = githubConfig(env);
  try {
    const file = await githubJson(githubContentsPath(config, MUSIC_METADATA_PATH) + githubRefQuery(config), env);
    const parsed = file && file.content ? JSON.parse(decodeGitHubText(file.content)) : {};
    return { entries: parsed && parsed.version === 1 && parsed.tracks && typeof parsed.tracks === "object" ? parsed.tracks : {}, sha: file.sha || null };
  } catch (error) {
    if (error && error.status === 404) return { entries: {}, sha: null };
    throw error;
  }
}
async function writeMusicMetadata(env, trackPath, entry) {
  const config = githubConfig(env);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await readMusicMetadata(env);
    const tracks = Object.assign({}, current.entries);
    if (entry) tracks[trackPath] = entry;
    else delete tracks[trackPath];
    const payload = JSON.stringify({ version: 1, tracks: tracks });
    const body = Object.assign({
      message: "LEDERG MUSIC: update metadata",
      content: bytesToBase64(new TextEncoder().encode(payload))
    }, current.sha ? { sha: current.sha } : {}, githubBranchBody(config));
    try {
      await githubJson(githubContentsPath(config, MUSIC_METADATA_PATH), env, { method: "PUT", body: body });
      return true;
    } catch (error) {
      if (!(error && error.status === 409) || attempt === 2) throw error;
    }
  }
  return false;
}
async function saveMusicCover(env, id, cover) {
  if (!cover || typeof cover.arrayBuffer !== "function" || cover.size < 1 || cover.size > MAX_COVER_BYTES) return "";
  const type = String(cover.type || "").toLowerCase();
  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const extension = extensions[type];
  if (!extension) return "";
  const path = "music-covers/" + id + "." + extension;
  const config = githubConfig(env);
  const bytes = new Uint8Array(await cover.arrayBuffer());
  await githubJson(githubContentsPath(config, path), env, {
    method: "PUT",
    body: Object.assign({
      message: "LEDERG MUSIC: add cover",
      content: bytesToBase64(bytes)
    }, githubBranchBody(config))
  });
  return path;
}
function safeCoverPath(raw) {
  const value = String(raw || "");
  if (!/^[0-9a-f-]{36}\.(?:jpg|jpeg|png|webp)$/i.test(value)) return null;
  return "music-covers/" + value;
}
function bytesToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}
async function listTracks(env) {
  const config = githubConfig(env);
  const path = githubContentsPath(config, "music") + githubRefQuery(config);
  const [files, metadata] = await Promise.all([githubJson(path, env), readMusicMetadata(env)]);
  if (!Array.isArray(files)) throw new Error("GitHub returned an unexpected response while reading the music/ folder.");
  const tracks = files.filter(file => file && file.type === "file" && AUDIO_EXTENSIONS.test(file.name || ""))
    .map(file => musicFile(file, metadata.entries[file.path])).sort((a,b) => a.name.localeCompare(b.name));
  return { ok: true, configured: true, storage: "github-contents", tracks: tracks };
}
async function uploadTrack(request, env) {
  if (!rateLimit(request, "music-upload", 5, 60000)) return fail("MUSIC_UPLOAD_RATE_LIMIT", "Слишком много загрузок. Попробуй позже.", 429, PORTAL_ORIGIN);
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function" || !file.name) return fail("FILE_REQUIRED", "Выберите аудиофайл.", 400, PORTAL_ORIGIN);
  const filename = safeFileName(file.name);
  if (!AUDIO_EXTENSIONS.test(filename)) return fail("UNSUPPORTED_AUDIO", "Поддерживаются MP3, M4A, AAC, OGG, OPUS, WAV, FLAC и MP4.", 415, PORTAL_ORIGIN);
  if (file.size < 1 || file.size > MAX_TRACK_BYTES) return fail("FILE_TOO_LARGE", "Лимит одного трека — 15 MiB.", 413, PORTAL_ORIGIN);
  const config = githubConfig(env);
  const id = crypto.randomUUID();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const path = "music/" + id + "__" + filename;
  const created = await githubJson(githubContentsPath(config, path), env, {
    method: "PUT",
    body: Object.assign({
      message: "LEDERG MUSIC: add " + filename,
      content: bytesToBase64(bytes)
    }, githubBranchBody(config))
  });
  const title = String(form.get("title") || "").trim().slice(0, 120);
  const artist = String(form.get("artist") || "").trim().slice(0, 100);
  const album = String(form.get("album") || "").trim().slice(0, 100);
  const duration = Math.max(0, Math.min(86400, Number(form.get("duration") || 0) || 0));
  let coverPath = "";
  try {
    coverPath = await saveMusicCover(env, id, form.get("cover"));
    await writeMusicMetadata(env, path, {
      title: title || filename.replace(/\\.[^.]+$/, ""),
      artist: artist,
      album: album,
      duration: duration,
      coverPath: coverPath
    });
  } catch (_) {
    // The audio file remains usable even if optional metadata storage is unavailable.
  }
  const metadata = { title: title || filename.replace(/\\.[^.]+$/, ""), artist: artist, album: album, duration: duration, coverPath: coverPath };
  return json({ ok: true, track: musicFile(created.content || { path:path, name:filename, size:file.size, sha:null }, metadata) }, 201, corsHeaders(PORTAL_ORIGIN));
}
async function deleteTrack(request, env, rawId) {
  const config = githubConfig(env);
  const path = safeTrackPath(rawId);
  if (!path) return fail("INVALID_TRACK_ID", "Некорректный идентификатор трека.", 400, PORTAL_ORIGIN);
  const target = await githubJson(githubContentsPath(config, path) + githubRefQuery(config), env);
  if (!target || !target.sha) return fail("TRACK_NOT_FOUND", "Трек не найден.", 404, PORTAL_ORIGIN);
  await githubJson(githubContentsPath(config, path), env, {
    method: "DELETE",
    body: Object.assign({ message: "LEDERG MUSIC: delete " + target.name, sha: target.sha }, githubBranchBody(config))
  });
  try {
    const metadata = await readMusicMetadata(env);
    const entry = metadata.entries[path] || {};
    const coverPath = safeCoverPath(String(entry.coverPath || "").replace(/^music-covers\//, ""));
    delete metadata.entries[path];
    await writeMusicMetadata(env, path, null);
    if (coverPath) {
      const cover = await githubJson(githubContentsPath(config, coverPath) + githubRefQuery(config), env).catch(() => null);
      if (cover && cover.sha) await githubJson(githubContentsPath(config, coverPath), env, {
        method: "DELETE",
        body: Object.assign({ message: "LEDERG MUSIC: remove cover", sha: cover.sha }, githubBranchBody(config))
      }).catch(() => {});
    }
  } catch (_) {}
  return json({ ok: true, deleted: path }, 200, corsHeaders(PORTAL_ORIGIN));
}
async function playTrack(request, env, rawId) {
  const config = githubConfig(env);
  const path = safeTrackPath(rawId);
  if (!path) return fail("INVALID_TRACK_ID", "Некорректный идентификатор трека.", 400, PORTAL_ORIGIN);
  const headers = githubHeaders(env, "application/vnd.github.raw+json");
  const range = request.headers.get("Range");
  if (range) headers.set("Range", range);
  const upstream = await fetch(GH_API + githubContentsPath(config, path) + githubRefQuery(config), {
    method: "GET", headers: headers, redirect: "follow"
  });
  if (!upstream.ok) return fail("TRACK_NOT_FOUND", "Трек не найден или недоступен (" + upstream.status + ").", upstream.status === 404 ? 404 : 502, PORTAL_ORIGIN);
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", trackContentType(path));
  responseHeaders.set("Cache-Control", "private, max-age=60");
  responseHeaders.set("Accept-Ranges", upstream.headers.get("Accept-Ranges") || "bytes");
  for (const name of ["Content-Length","Content-Range"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  responseHeaders.set("Content-Disposition", "inline");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
function readNetCookie(request) {
  const cookie = String(request.headers.get("Cookie") || "");
  const prefix = NET_COOKIE + "=";
  for (const part of cookie.split(";")) {
    const item = part.trim();
    if (item.startsWith(prefix)) {
      try { return decodeURIComponent(item.slice(prefix.length)); } catch (_) { return item.slice(prefix.length); }
    }
  }
  return "";
}
function netSetCookie(token, clear) {
  if (clear) return NET_COOKIE + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned";
  return NET_COOKIE + "=" + encodeURIComponent(token) + "; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=None; Partitioned";
}
function encodeBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").split("+").join("-").split("/").join("_");
}
async function mailJson(path, options) {
  const response = await fetch(MAIL_ORIGIN + path, options || {});
  let data = {};
  try { data = await response.json(); } catch (_) {}
  return { response: response, data: data };
}
function authReply(result, status) {
  const token = String(result && result.netToken || "");
  if (!token) return fail("AUTH_TOKEN_MISSING", "Почтовая система не выдала токен LEDERG NET.", 502, PORTAL_ORIGIN);
  return json({ ok: true, user: result.user }, status || 200, Object.assign(corsHeaders(PORTAL_ORIGIN), { "Set-Cookie": netSetCookie(token, false) }));
}
async function netRegister(request) {
  const body = await request.json();
  const result = await mailJson("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": MAIL_ORIGIN, "Accept": "application/json" },
    body: JSON.stringify({ login: body.login, password: body.password })
  });
  if (!result.response.ok) return json(result.data, result.response.status, corsHeaders(PORTAL_ORIGIN));
  return authReply(result.data, result.response.status);
}
async function netLogin(request) {
  const body = await request.json();
  const login = String(body.login || "").trim();
  const password = String(body.password || "");
  if (!login || password.length < 1 || password.length > 128) return fail("INVALID_CREDENTIALS", "Проверь логин и пароль.", 422, PORTAL_ORIGIN);
  const challengeResult = await mailJson("/api/auth/challenge", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": MAIL_ORIGIN, "Accept": "application/json" },
    body: JSON.stringify({ login: login })
  });
  if (!challengeResult.response.ok) return json(challengeResult.data, challengeResult.response.status, corsHeaders(PORTAL_ORIGIN));
  const challenge = challengeResult.data;
  const passwordKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const verifier = new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: decodeBase64Url(challenge.salt), iterations: Number(challenge.iterations), hash: "SHA-256"
  }, passwordKey, 256));
  const proofKey = await crypto.subtle.importKey("raw", verifier, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const proof = encodeBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", proofKey, decodeBase64Url(challenge.nonce))));
  const loginResult = await mailJson("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": MAIL_ORIGIN, "Accept": "application/json" },
    body: JSON.stringify({ login: login, challengeId: challenge.challengeId, proof: proof, password: password })
  });
  if (!loginResult.response.ok) return json(loginResult.data, loginResult.response.status, corsHeaders(PORTAL_ORIGIN));
  return authReply(loginResult.data, 200);
}
const NET_SESSION_CACHE = new Map();
async function getNetSession(request) {
  const token = readNetCookie(request);
  if (!token) return null;
  const cached = NET_SESSION_CACHE.get(token);
  if (cached && cached.expires > Date.now()) return { token: token, user: cached.user };
  const check = await mailJson("/internal/net-auth/verify", {
    method: "GET",
    headers: { "Authorization": "Bearer " + token, "Accept": "application/json" }
  });
  if (!check.response.ok || !check.data.user) {
    NET_SESSION_CACHE.delete(token);
    return null;
  }
  const result = { token: token, user: check.data.user };
  NET_SESSION_CACHE.set(token, { user: result.user, expires: Date.now() + 20000 });
  if (NET_SESSION_CACHE.size > 1500) NET_SESSION_CACHE.clear();
  return result;
}
async function authMe(request) {
  const session = await getNetSession(request);
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET.", 401, PORTAL_ORIGIN);
  return json({ ok: true, user: session.user }, 200, corsHeaders(PORTAL_ORIGIN));
}
async function authBridge(request) {
  const session = await getNetSession(request);
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET.", 401, PORTAL_ORIGIN);
  const result = await mailJson("/internal/net-auth/bridge", {
    method: "GET",
    headers: { "Authorization": "Bearer " + session.token, "Accept": "application/json" }
  });
  if (!result.response.ok || !result.data.token) return fail("MAIL_BRIDGE_ERROR", "Не удалось передать учётную запись в LEDERG MAIL.", 502, PORTAL_ORIGIN);
  return json({ ok: true, token: result.data.token }, 200, corsHeaders(PORTAL_ORIGIN));
}
async function authLogout() {
  NET_SESSION_CACHE.clear();
  return json({ ok: true }, 200, Object.assign(corsHeaders(PORTAL_ORIGIN), { "Set-Cookie": netSetCookie("", true) }));
}
async function authRoute(request, url) {
  if (url.pathname === "/api/auth/register" && request.method === "POST") return netRegister(request);
  if (url.pathname === "/api/auth/login" && request.method === "POST") return netLogin(request);
  if (url.pathname === "/api/auth/me" && request.method === "GET") return authMe(request);
  if (url.pathname === "/api/auth/bridge-token" && request.method === "GET") return authBridge(request);
  if (url.pathname === "/api/auth/logout" && request.method === "POST") return authLogout();
  return fail("NOT_FOUND", "Auth API route not found.", 404, PORTAL_ORIGIN);
}



async function mailAppRoute(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return fail("METHOD_NOT_ALLOWED", "Метод не поддерживается.", 405, PORTAL_ORIGIN);
  }
  const upstream = await fetch(MAIL_ORIGIN + "/", {
    method: "GET",
    headers: {
      "Accept": "text/html",
    },
    redirect: "follow",
    cf: { cacheTtl: 0 }
  });
  if (!upstream.ok) {
    return fail("MAIL_APP_UPSTREAM", "Почтовый интерфейс временно недоступен.", 502, PORTAL_ORIGIN);
  }
  let html = await upstream.text();
  if (!html || !html.toLowerCase().includes("</head>")) {
    return fail("MAIL_APP_INVALID", "Почтовый интерфейс не удалось загрузить.", 502, PORTAL_ORIGIN);
  }
  const bridgeNonce = encodeBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const proxyScript = [
    '<script id="lederg-net-mail-proxy" data-bridge-nonce="' + bridgeNonce + '">',
    '(function(){',
    '"use strict";',
    'var PORTAL="https://lederg-net.cc.cd";',
    'var CORE="https://lederg-core.lederg.workers.dev";',
    'var NONCE="' + bridgeNonce + '";',
    'var token="";',
    'var bridgeUser=null;',
    'var resolveFirstToken=null;',
    'var firstToken=new Promise(function(resolve){resolveFirstToken=resolve;setTimeout(function(){if(resolveFirstToken){resolveFirstToken("");resolveFirstToken=null;}},10000);});',
    'function acceptMessage(event){',
    'if(event.source!==window.parent||event.origin!==PORTAL)return;',
    'var data=event.data||{};',
    'if(data.type==="LEDERG_NET_AUTH"&&data.nonce===NONCE&&typeof data.token==="string"&&data.token.length>=30&&data.token.length<=4096){',
    'token=data.token;',
    'bridgeUser=data.user&&typeof data.user==="object"?{id:String(data.user.id||""),login:String(data.user.login||""),role:String(data.user.role||"user"),first_name:String(data.user.first_name||""),last_name:String(data.user.last_name||""),email:String(data.user.email||"")}:null;',
    'if(resolveFirstToken){resolveFirstToken(token);resolveFirstToken=null;}',
    '}else if(data.type==="LEDERG_NET_LOGOUT"&&data.nonce===NONCE){token="";bridgeUser=null;}',
    '}',
    'window.addEventListener("message",acceptMessage);',
    'function requestBridgeToken(){window.parent.postMessage({type:"LEDERG_MAIL_READY",nonce:NONCE},PORTAL);}',
    'requestBridgeToken();',
    'setInterval(requestBridgeToken,240000);',
    'var previousFetch=window.fetch.bind(window);',
    'window.fetch=async function(input,init){',
    'var target;',
    'try{target=new URL(input instanceof Request?input.url:String(input),document.baseURI);}catch(_){return previousFetch(input,init);}',
    'if(target.origin!==PORTAL)return previousFetch(input,init);',
    'if(target.pathname==="/api/auth/me"){',
    'if(!token)await firstToken;',
    'if(!token||!bridgeUser)return new Response(JSON.stringify({ok:false,error:{code:"AUTH_REQUIRED",message:"Сначала войди в LEDERG NET."}}),{status:401,headers:{"Content-Type":"application/json; charset=utf-8"}});',
    'return new Response(JSON.stringify({ok:true,user:bridgeUser}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});',
    '}',
    'if(target.pathname==="/api/auth/logout"){window.parent.postMessage({type:"LEDERG_MAIL_LOGOUT",nonce:NONCE},PORTAL);return new Response(JSON.stringify({ok:true}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8"}});}',
    'if(target.pathname.startsWith("/api/auth/"))return new Response(JSON.stringify({ok:false,error:{code:"USE_LEDERG_NET_LOGIN",message:"Вход и регистрация выполняются только через LEDERG NET."}}),{status:403,headers:{"Content-Type":"application/json; charset=utf-8"}});',
    'if(!target.pathname.startsWith("/api/")||target.pathname.startsWith("/api/agent/"))return previousFetch(input,init);',
    'var request;',
    'try{request=input instanceof Request?new Request(input,init||{}):new Request(target.href,init||{});}catch(_){return previousFetch(input,init);}',
    'if(!token)await firstToken;',
    'if(!token)return new Response(JSON.stringify({error:{code:"AUTH_REQUIRED",message:"Войди в LEDERG NET."}}),{status:401,headers:{"Content-Type":"application/json; charset=utf-8"}});',
    'var headers=new Headers(request.headers);',
    'headers.set("Authorization","Bearer "+token);',
    'var options={method:request.method,headers:headers,mode:"cors",credentials:"omit",cache:"no-store",redirect:"follow"};',
    'if(request.method!=="GET"&&request.method!=="HEAD")options.body=await request.arrayBuffer();',
    'return previousFetch(CORE+"/api/mail/proxy"+target.pathname+target.search,options);',
    '};',
    'var xhrOpen=XMLHttpRequest.prototype.open;',
    'var xhrSend=XMLHttpRequest.prototype.send;',
    'XMLHttpRequest.prototype.open=function(method,url,async,user,password){',
    'try{var target=new URL(String(url),document.baseURI);if(target.origin===PORTAL&&target.pathname.startsWith("/api/")&&!target.pathname.startsWith("/api/auth/")&&!target.pathname.startsWith("/api/agent/")){this.__ledergMailProxy=true;return xhrOpen.call(this,method,CORE+"/api/mail/proxy"+target.pathname+target.search,async,user,password);}}catch(_){}',
    'return xhrOpen.call(this,method,url,async,user,password);',
    '};',
    'XMLHttpRequest.prototype.send=function(body){',
    'var xhr=this;',
    'if(xhr.__ledergMailProxy&&!token){firstToken.then(function(){if(token)xhr.setRequestHeader("Authorization","Bearer "+token);xhrSend.call(xhr,body);});return;}',
    'if(xhr.__ledergMailProxy&&token)xhr.setRequestHeader("Authorization","Bearer "+token);',
    'return xhrSend.call(xhr,body);',
    '};',
    '})();',
    '</script>'
  ].join("");
  if (!html.includes('id="lederg-net-mail-proxy"')) {
    const headStart = html.toLowerCase().indexOf("<head");
    const headOpenEnd = headStart >= 0 ? html.indexOf(">", headStart) : -1;
    if (headOpenEnd < 0) return fail("MAIL_APP_INVALID", "Почтовый интерфейс не содержит секцию head.", 502, PORTAL_ORIGIN);
    const csp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https://lederg-net.cc.cd data: blob:; connect-src 'self' https://lederg-net.cc.cd https://lederg-core.lederg.workers.dev; font-src 'self' https://lederg-net.cc.cd data:; media-src 'self' https://lederg-net.cc.cd blob: data:; object-src 'none'; base-uri https://lederg-net.cc.cd; form-action 'self' https://lederg-net.cc.cd";
    const cspMeta = '<meta http-equiv="Content-Security-Policy" content="' + csp + '">';
    html = html.slice(0, headOpenEnd + 1) + cspMeta + proxyScript + html.slice(headOpenEnd + 1);
  }
  html = html.replace(/\/favicon\.png(?:\?v=\d+)?/g, PORTAL_ORIGIN + "/favicon.svg");
  const headers = new Headers(corsHeaders(PORTAL_ORIGIN));
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  return new Response(request.method === "HEAD" ? null : html, { status: 200, headers: headers });
}

async function mailProxyRoute(request, url) {
  const requestOrigin = request.headers.get("Origin") || "";
  if (requestOrigin !== PORTAL_ORIGIN && requestOrigin !== "null") {
    return fail("ORIGIN_REJECTED", "Почтовый API доступен только из LEDERG NET.", 403, PORTAL_ORIGIN);
  }
  if (!["GET", "HEAD", "POST", "PATCH", "DELETE"].includes(request.method)) {
    return fail("METHOD_NOT_ALLOWED", "Метод не поддерживается.", 405, PORTAL_ORIGIN);
  }
  const path = url.pathname.slice("/api/mail/proxy".length);
  if (!path.startsWith("/api/") || path.length > 512 || path.includes(String.fromCharCode(92)) || path.split("/").includes("..")) {
    return fail("INVALID_MAIL_PATH", "Недопустимый адрес почтового API.", 400, PORTAL_ORIGIN);
  }
  if (path.startsWith("/api/auth/") || path.startsWith("/api/agent/")) {
    return fail("MAIL_ROUTE_FORBIDDEN", "Этот почтовый API маршрут недоступен через портал.", 403, PORTAL_ORIGIN);
  }
  const authorization = String(request.headers.get("Authorization") || "");
  if (!/^Bearer [A-Za-z0-9._-]{30,4096}$/.test(authorization)) {
    return fail("AUTH_REQUIRED", "Требуется действующая сессия LEDERG NET.", 401, PORTAL_ORIGIN);
  }
  const headers = new Headers({
    "Authorization": authorization,
    "Origin": MAIL_ORIGIN,
    "Accept": request.headers.get("Accept") || "application/json, */*"
  });
  for (const name of ["Content-Type", "Range", "If-None-Match"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.arrayBuffer();
    if (body.byteLength > 25 * 1024 * 1024) {
      return fail("MAIL_PAYLOAD_TOO_LARGE", "Запрос почты слишком большой.", 413, PORTAL_ORIGIN);
    }
  }
  const upstream = await fetch(MAIL_ORIGIN + path + url.search, {
    method: request.method,
    headers: headers,
    body: body,
    redirect: "manual"
  });
  const responseHeaders = new Headers(mailCorsHeaders(requestOrigin));
  for (const name of ["Content-Type", "Content-Disposition", "Accept-Ranges", "Content-Range", "ETag", "Last-Modified"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  responseHeaders.set("Cache-Control", "no-store");
  const responseBody = request.method === "HEAD" || upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
  return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
}

async function adminRoute(request, url) {
  const session = await getNetSession(request);
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET.", 401, PORTAL_ORIGIN);
  const adminPath = url.pathname.slice("/api/admin".length);
  if (!/^\/[a-zA-Z0-9_\-/]*$/.test(adminPath)) return fail("INVALID_ADMIN_PATH", "Некорректный адрес панели.", 400, PORTAL_ORIGIN);
  if (!["GET", "POST", "DELETE"].includes(request.method)) return fail("METHOD_NOT_ALLOWED", "Метод не поддерживается.", 405, PORTAL_ORIGIN);
  const headers = new Headers({
    "Authorization": "Bearer " + session.token,
    "Accept": "application/json"
  });
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.arrayBuffer();
    if (body.byteLength > 128 * 1024) return fail("ADMIN_PAYLOAD_TOO_LARGE", "Слишком большой запрос панели.", 413, PORTAL_ORIGIN);
    const contentType = request.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
  }
  const upstream = await fetch(MAIL_ORIGIN + "/internal/net-admin" + adminPath + url.search, {
    method: request.method,
    headers: headers,
    body: body
  });
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}


const FACTORY_ORIGIN = "https://lederg-ai-factory.lederg.workers.dev";
async function factoryRoute(request, env, url) {
  let session;
  try { session = await getNetSession(request); }
  catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET.", 401, PORTAL_ORIGIN);
  const role = String(session.user?.role || "").toLowerCase();
  if (!["owner", "admin"].includes(role)) return fail("ADMIN_REQUIRED", "LEDERG AI FACTORY доступна только владельцу и администраторам.", 403, PORTAL_ORIGIN);
  if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Запрос отклонён проверкой источника.", 403, PORTAL_ORIGIN);
  if (!["GET", "POST"].includes(request.method)) return fail("METHOD_NOT_ALLOWED", "Метод не поддерживается.", 405, PORTAL_ORIGIN);
  const headers = new Headers({
    "Authorization": "Bearer " + session.token,
    "Accept": request.headers.get("Accept") || "application/json",
    "X-Factory-Role": role,
    "X-Factory-Actor": String(session.user?.login || session.user?.id || "owner").slice(0, 100)
  });
  let body;
  if (request.method === "POST") {
    body = await request.arrayBuffer();
    if (body.byteLength > 48 * 1024) return fail("FACTORY_PAYLOAD_TOO_LARGE", "Запрос AI FACTORY слишком большой.", 413, PORTAL_ORIGIN);
    const contentType = request.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
  }
  const path = url.pathname.slice("/api/factory".length) || "/";
  const factoryRequest = new Request("https://factory.internal/factory" + path + url.search, {
    method: request.method,
    headers,
    body,
    redirect: "manual"
  });
  const upstream = env.FACTORY
    ? await env.FACTORY.fetch(factoryRequest)
    : await fetch(FACTORY_ORIGIN + "/factory" + path + url.search, {
        method: request.method,
        headers,
        body,
        redirect: "manual",
        cf: { cacheTtl: 0 }
      });
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

async function factoryMediaFetch(env, path, options = {}) {
  const method = options.method || "GET";
  const headers = new Headers(options.headers || {});
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  const body = ["GET", "HEAD"].includes(method) ? undefined : options.body;
  const request = new Request("https://factory.internal/media" + path, { method, headers, body, redirect: "manual" });
  return env.FACTORY
    ? env.FACTORY.fetch(request)
    : fetch(FACTORY_ORIGIN + "/media" + path, { method, headers, body, redirect: "manual", cf: { cacheTtl: 0 } });
}

async function loadFactoryMedia(env, kind) {
  const query = kind ? "?kind=" + encodeURIComponent(kind) : "";
  const response = await factoryMediaFetch(env, "/list" + query);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error?.message || "LEDERGTUBE media library unavailable.");
  return { configured: Boolean(data.configured), items: Array.isArray(data.items) ? data.items : [] };
}

async function ledertubeRoute(request, env, url) {
  if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "LEDERGTUBE API доступен только из LEDERG NET.", 403, PORTAL_ORIGIN);
  if (request.method === "GET" && url.pathname === "/api/ledergtube/list") {
    try {
      const library = await loadFactoryMedia(env, url.searchParams.get("kind") || "");
      return json({ ok: true, configured: library.configured, items: library.items }, 200, corsHeaders(PORTAL_ORIGIN));
    } catch (error) {
      return fail("LEDERGTUBE_LIBRARY_ERROR", String(error.message || error).slice(0, 260), 503, PORTAL_ORIGIN);
    }
  }
  if (request.method === "POST" && url.pathname === "/api/ledergtube/upload") {
    let session = null;
    try { session = await getNetSession(request); }
    catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
    if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET, чтобы загружать видео и музыку.", 401, PORTAL_ORIGIN);
    if (!rateLimit(request, "ledergtube-upload:" + String(session.user.login || "user"), 8, 60000)) return fail("MEDIA_UPLOAD_RATE_LIMIT", "Слишком много загрузок. Попробуй позже.", 429, PORTAL_ORIGIN);
    const size = Number(request.headers.get("X-Media-Size") || request.headers.get("Content-Length") || 0);
    if (size > 90 * 1024 * 1024) return fail("MEDIA_TOO_LARGE", "Лимит одного файла — 90 MiB.", 413, PORTAL_ORIGIN);
    const headers = new Headers({
      "Authorization": "Bearer " + session.token,
      "Accept": "application/json"
    });
    const contentType = request.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
    if (request.headers.get("X-Media-Size")) headers.set("X-Media-Size", request.headers.get("X-Media-Size"));
    else if (request.headers.get("Content-Length")) headers.set("X-Media-Size", request.headers.get("Content-Length"));
    try {
      const upstream = await factoryMediaFetch(env, "/upload" + url.search, { method: "POST", headers, body: request.body });
      const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
      responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/json; charset=utf-8");
      responseHeaders.set("Cache-Control", "no-store");
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch (error) {
      return fail("LEDERGTUBE_UPLOAD_UPSTREAM", String(error.message || error).slice(0, 260), 502, PORTAL_ORIGIN);
    }
  }
  const deleteMatch = url.pathname.match(/^\/api\/ledergtube\/media\/([a-f0-9-]{36})$/i);
  if (request.method === "DELETE" && deleteMatch) {
    let session = null;
    try { session = await getNetSession(request); }
    catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
    if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET.", 401, PORTAL_ORIGIN);
    if (!["owner", "admin"].includes(String(session.user.role || "").toLowerCase())) return fail("ADMIN_REQUIRED", "Удалять публикации могут только администраторы LEDERG.", 403, PORTAL_ORIGIN);
    const headers = { "Authorization": "Bearer " + session.token, "Accept": "application/json" };
    try {
      const upstream = await factoryMediaFetch(env, "/" + deleteMatch[1], { method: "DELETE", headers });
      const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
      responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/json; charset=utf-8");
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch (error) {
      return fail("LEDERGTUBE_DELETE_UPSTREAM", String(error.message || error).slice(0, 240), 502, PORTAL_ORIGIN);
    }
  }
  return fail("NOT_FOUND", "LEDERGTUBE API route not found.", 404, PORTAL_ORIGIN);
}

function normalizeNeiroHistory(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 16) throw new Error("INVALID_HISTORY");
  let total = 0;
  const messages = value.map(item => {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") throw new Error("INVALID_MESSAGE");
    const content = item.content.trim();
    if (!content || content.length > 6000) throw new Error("INVALID_MESSAGE");
    total += content.length;
    return { role: item.role, content: content };
  });
  if (total > 16000 || messages[messages.length - 1].role !== "user") throw new Error("INVALID_HISTORY");
  return messages;
}

async function neiroRoute(request, url) {
  let session = null;
  try { session = await getNetSession(request); }
  catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET, чтобы использовать LEDERG NEIRO.", 401, PORTAL_ORIGIN);

  if (url.pathname === "/api/neiro/health" && request.method === "GET") {
    const nodes = await Promise.all(NEIRO_NODES.map(async node => {
      try {
        const response = await fetch(node.url + "/health", { headers: { "Accept": "application/json" }, cf: { cacheTtl: 0 } });
        const data = await response.json();
        return { name: node.name, online: response.ok && data.ok === true, model: data.model || null };
      } catch (_) {
        return { name: node.name, online: false, model: null };
      }
    }));
    return json({ ok: true, online: nodes.filter(node => node.online).length, total: nodes.length, sttModel: NEIRO_STT_MODEL, nodes: nodes }, 200, corsHeaders(PORTAL_ORIGIN));
  }


  if (url.pathname === "/api/neiro/transcribe" && request.method === "POST") {
    if (!rateLimit(request, "neiro-stt:" + String(session.user.login || session.user.chat_id || "user"), 20, 60000)) {
      return fail("NEIRO_RATE_LIMIT", "Слишком много голосовых запросов. Подожди немного.", 429, PORTAL_ORIGIN);
    }
    const mime = String(request.headers.get("Content-Type") || "audio/webm").split(";")[0].trim().toLowerCase();
    if (!["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/flac"].includes(mime)) {
      return fail("NEIRO_AUDIO_TYPE", "Формат аудио не поддерживается.", 415, PORTAL_ORIGIN);
    }
    let audio;
    try { audio = await request.arrayBuffer(); }
    catch (_) { return fail("NEIRO_AUDIO_INVALID", "Не удалось прочитать аудиозапись.", 400, PORTAL_ORIGIN); }
    if (audio.byteLength < 1200 || audio.byteLength > 5 * 1024 * 1024) {
      return fail("NEIRO_AUDIO_SIZE", "Аудиозапись должна быть короче и занимать не более 5 МБ.", 413, PORTAL_ORIGIN);
    }
    let language = String(url.searchParams.get("lang") || "multi").toLowerCase();
    if (language === "uk" || !["en", "ru", "es", "fr", "de", "hi", "pt", "ja", "it", "nl", "multi"].includes(language)) language = "multi";
    const start = NEIRO_NEXT_NODE % NEIRO_NODES.length;
    NEIRO_NEXT_NODE = (NEIRO_NEXT_NODE + 1) % NEIRO_NODES.length;
    for (let offset = 0; offset < NEIRO_NODES.length; offset += 1) {
      const node = NEIRO_NODES[(start + offset) % NEIRO_NODES.length];
      try {
        const upstream = await fetch(node.url + "/v1/transcribe?lang=" + encodeURIComponent(language), {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + session.token,
            "Content-Type": mime,
            "Accept": "application/json"
          },
          body: audio,
          cf: { cacheTtl: 0 }
        });
        let data = {};
        try { data = await upstream.json(); } catch (_) {}
        if (upstream.ok && data.ok === true && typeof data.transcript === "string" && data.transcript.trim()) {
          return json({ ok: true, transcript: data.transcript, language: data.language || language, node: node.name }, 200, corsHeaders(PORTAL_ORIGIN));
        }
      } catch (_) {}
    }
    return fail("NEIRO_TRANSCRIPTION_UNAVAILABLE", "Не удалось распознать речь. Попробуй ещё раз или напиши сообщение.", 503, PORTAL_ORIGIN);
  }

  const isPanzerChat = url.pathname === "/api/neiro/panzer-chat";
  if (url.pathname !== "/api/neiro/chat" && !isPanzerChat || request.method !== "POST") {
    return fail("NOT_FOUND", "LEDERG NEIRO route not found.", 404, PORTAL_ORIGIN);
  }
  const userKey = String(session.user.login || session.user.chat_id || "user");
  if (!rateLimit(request, (isPanzerChat ? "panzer-neiro:" : "neiro:") + userKey, isPanzerChat ? 10 : 15, 60000)) {
    return fail("NEIRO_RATE_LIMIT", "Слишком много запросов к AI. Подожди немного.", 429, PORTAL_ORIGIN);
  }

  let body;
  try { body = await request.json(); }
  catch (_) { return fail("INVALID_JSON", "Некорректный запрос LEDERG NEIRO.", 400, PORTAL_ORIGIN); }
  let history;
  try { history = normalizeNeiroHistory(body.history); }
  catch (_) { return fail("NEIRO_HISTORY_INVALID", "История разговора некорректна или слишком длинная.", 422, PORTAL_ORIGIN); }

  const start = NEIRO_NEXT_NODE % NEIRO_NODES.length;
  NEIRO_NEXT_NODE = (NEIRO_NEXT_NODE + 1) % NEIRO_NODES.length;
  // PANZER NEIRO shares the healthy edge pool and falls through to another node on errors.
  const targetNodes = NEIRO_NODES;
  for (let offset = 0; offset < targetNodes.length; offset += 1) {
    const node = targetNodes[(start + offset) % targetNodes.length];
    try {
      const upstream = await fetch(node.url + (isPanzerChat ? "/v1/panzer-chat" : "/v1/chat"), {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + session.token,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ history: history }),
        cf: { cacheTtl: 0 }
      });
      let data = {};
      try { data = await upstream.json(); } catch (_) {}
      if (upstream.ok && data.ok === true && typeof data.answer === "string" && data.answer.trim()) {
        return json({
          ok: true,
          answer: data.answer,
          model: data.model || "@cf/openai/gpt-oss-20b",
          node: node.name,
          provider: "Cloudflare Workers AI"
        }, 200, corsHeaders(PORTAL_ORIGIN));
      }
    } catch (_) {}
  }
  return fail(isPanzerChat ? "PANZER_NEIRO_UNAVAILABLE" : "NEIRO_UNAVAILABLE", isPanzerChat ? "Узел PANZER NEIRO временно недоступен." : "Все вычислительные узлы NEIRO временно недоступны. Повтори запрос позже.", 503, PORTAL_ORIGIN);
}

async function serveMusicCover(request, env, rawId) {
  const config = githubConfig(env);
  const path = safeCoverPath(rawId);
  if (!path) return fail("INVALID_COVER_ID", "Некорректная обложка.", 400, PORTAL_ORIGIN);
  const headers = githubHeaders(env, "application/vnd.github.raw+json");
  const upstream = await fetch(GH_API + githubContentsPath(config, path) + githubRefQuery(config), { method: "GET", headers: headers, redirect: "follow" });
  if (!upstream.ok) return fail("COVER_NOT_FOUND", "Обложка не найдена.", upstream.status === 404 ? 404 : 502, PORTAL_ORIGIN);
  const extension = path.split(".").pop().toLowerCase();
  const type = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", type);
  responseHeaders.set("Cache-Control", "private, max-age=3600");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

function isPublicIpv4(value) {
  const parts = String(value).split(".");
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a,b,c] = parts.map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 2 || b === 168 || (b === 88 && c === 99))) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}
function isPublicIp(value) {
  const ip = String(value || "").trim();
  if (isPublicIpv4(ip)) return true;
  if (!/^[0-9a-f:]+$/i.test(ip) || (ip.match(/:/g) || []).length < 2) return false;
  try { new URL("http://[" + ip + "]/"); } catch (_) { return false; }
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb") || lower.startsWith("ff") || lower.startsWith("2001:db8")) return false;
  return lower.startsWith("2") || lower.startsWith("3");
}
function canonicalPanzerIp(value) {
  const ip = String(value || "").trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (ip.includes(":")) {
    try { return new URL("http://[" + ip + "]/").hostname.replace(/^\[|\]$/g, "").toLowerCase(); }
    catch (_) { return ip; }
  }
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return ip;
  return parts.map(part => String(Number(part))).join(".");
}
function validatePanzerIp(value) {
  const ip = canonicalPanzerIp(value);
  return ip.length <= 45 && isPublicIp(ip) ? ip : "";
}
function isProtectedPanzerDomain(domain) {
  return PANZER_PROTECTED_DOMAINS.some(root => domain === root || domain.endsWith("." + root));
}
function isProtectedPanzerIp(ip) {
  return PANZER_PROTECTED_IPS.has(canonicalPanzerIp(ip));
}
function normalizePanzerDomain(value) {
  let raw = String(value || "").trim().toLowerCase();
  if (raw.startsWith("https://")) raw = raw.slice(8);
  else if (raw.startsWith("http://")) raw = raw.slice(7);
  if (!raw || raw.length > 255 || /[\s/@?#]/.test(raw)) return "";
  let domain = raw.replace(/\.$/, "");
  if (domain.includes(":") || domain.includes("/") || domain.includes("@")) return "";
  try {
    const parsed = new URL("https://" + domain);
    domain = parsed.hostname.toLowerCase();
    if (parsed.username || parsed.password || parsed.port || parsed.pathname !== "/" || parsed.search || parsed.hash) return "";
  } catch (_) { return ""; }
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return "";
  if (domain === "localhost" || domain.endsWith(".localhost") || domain.endsWith(".local") || domain.endsWith(".internal")) return "";
  return domain;
}
function normalizeRussianPhone(value) {
  let digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.length === 10) digits = "7" + digits;
  else if (digits.length === 11 && digits[0] === "8") digits = "7" + digits.slice(1);
  return /^7[3-9]\d{9}$/.test(digits) ? digits : "";
}
async function panzerJson(url, accept) {
  const response = await fetch(url, { headers: { "Accept": accept || "application/json" }, redirect: "follow" });
  let data = {};
  try { data = await response.json(); } catch (_) {}
  return { response: response, data: data };
}
async function panzerRoute(request, env, url) {
  let session = null;
  try { session = await getNetSession(request); }
  catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET, чтобы использовать LEDERG PANZER.", 401, PORTAL_ORIGIN);
  const path = url.pathname;
  if (!rateLimit(request, "panzer:" + path, 12, 60000)) return fail("PANZER_RATE_LIMIT", "Слишком много проверок. Подожди минуту.", 429, PORTAL_ORIGIN);

  if (path === "/api/panzer/ip" && request.method === "GET") {
    const ip = validatePanzerIp(url.searchParams.get("ip"));
    if (!ip) return fail("PANZER_INVALID_IP", "Укажи корректный публичный IPv4 или IPv6 адрес.", 422, PORTAL_ORIGIN);
    if (isProtectedPanzerIp(ip)) return fail("PANZER_PROTECTED_TARGET", "IP-адрес LEDERG NET и его общего хостинга исключён из проверок PANZER.", 403, PORTAL_ORIGIN);
    const key = "ip:" + ip;
    const cached = getPanzerCached(key);
    if (cached) return json(cached, 200, corsHeaders(PORTAL_ORIGIN));
    const [result, portIndex] = await Promise.all([
      panzerJson("https://ipwho.is/" + encodeURIComponent(ip)),
      panzerJson("https://internetdb.shodan.io/" + encodeURIComponent(ip)).catch(() => ({ response: { ok: false, status: 0 }, data: {} }))
    ]);
    if (!result.response.ok || result.data.success === false) return fail("PANZER_IP_LOOKUP", "Не удалось получить геоданные для этого IP.", 502, PORTAL_ORIGIN);
    const indexedPorts = portIndex.response.ok && Array.isArray(portIndex.data.ports)
      ? Array.from(new Set(portIndex.data.ports.map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 65535))).sort((a,b) => a-b)
      : [];
    const portDataAvailable = Boolean(portIndex.response.ok);
    const data = {
      ok: true, ip: ip, type: result.data.type || "",
      country: result.data.country || "", countryCode: result.data.country_code || "",
      region: result.data.region || "", city: result.data.city || "",
      postal: result.data.postal || "", latitude: Number(result.data.latitude) || null,
      longitude: Number(result.data.longitude) || null,
      timezone: result.data.timezone && result.data.timezone.id || "",
      isp: result.data.connection && result.data.connection.isp || "",
      organization: result.data.connection && result.data.connection.org || "",
      asn: result.data.connection && result.data.connection.asn || "",
      ports: indexedPorts,
      portsIndexed: portDataAvailable,
      portHostnames: portDataAvailable && Array.isArray(portIndex.data.hostnames) ? portIndex.data.hostnames.slice(0, 12).map(value => String(value).slice(0, 253)) : [],
      portCpes: portDataAvailable && Array.isArray(portIndex.data.cpes) ? portIndex.data.cpes.slice(0, 12).map(value => String(value).slice(0, 160)) : [],
      portTags: portDataAvailable && Array.isArray(portIndex.data.tags) ? portIndex.data.tags.slice(0, 12).map(value => String(value).slice(0, 80)) : [],
      portVulns: portDataAvailable && Array.isArray(portIndex.data.vulns) ? portIndex.data.vulns.slice(0, 30).map(value => String(value).slice(0, 40)) : [],
      portSource: "Shodan InternetDB",
      portDataNote: "Это порты, ранее замеченные индексом Shodan. Данные могут быть устаревшими; это не live-проверка и не активное сканирование."
    };
    setPanzerCached(key, data, 6 * 60 * 60 * 1000);
    return json(data, 200, corsHeaders(PORTAL_ORIGIN));
  }

  if (path === "/api/panzer/phone" && request.method === "GET") {
    const phone = normalizeRussianPhone(url.searchParams.get("phone"));
    if (!phone) return fail("PANZER_INVALID_PHONE", "Укажи российский номер в формате +7XXXXXXXXXX.", 422, PORTAL_ORIGIN);
    const key = "phone:" + phone;
    const cached = getPanzerCached(key);
    if (cached) return json(cached, 200, corsHeaders(PORTAL_ORIGIN));
    const result = await panzerJson("https://www.kodtelefona.ru/api/v1/demo/?phone=" + encodeURIComponent(phone));
    if (result.response.status === 429) return fail("PANZER_PHONE_LIMIT", "Исчерпан дневной лимит бесплатной базы номеров. Попробуй завтра.", 429, PORTAL_ORIGIN);
    if (!result.response.ok || result.data.valid !== true) return fail("PANZER_PHONE_LOOKUP", "Не удалось найти диапазон номера в открытой базе.", 404, PORTAL_ORIGIN);
    const data = {
      ok: true, phone: result.data.number || result.data.phone || ("+" + phone),
      code: String(result.data.code || ""),
      operator: String(result.data.operator || "Не определён").slice(0, 120),
      region: String(result.data.region || "").slice(0, 120),
      city: result.data.city ? String(result.data.city).slice(0, 120) : "",
      country: String(result.data.country || "RU").slice(0, 8),
      rangeKnown: result.data.range_known !== false,
      source: String(result.data.source || "open numbering registry").slice(0, 80),
      note: "Показываются оператор и территория, которым был выделен исходный диапазон нумерации. Это не владелец, не адрес и не текущее местоположение. При переносе номера (MNP) фактический оператор может отличаться."
    };
    setPanzerCached(key, data, 60 * 60 * 1000);
    return json(data, 200, corsHeaders(PORTAL_ORIGIN));
  }

  if (path === "/api/panzer/pagespeed" && request.method === "GET") {
    const raw = String(url.searchParams.get("url") || "").trim();
    if (raw.length > 2048) return fail("PANZER_INVALID_URL", "Адрес слишком длинный.", 422, PORTAL_ORIGIN);
    let target;
    try { target = new URL(raw.includes("://") ? raw : "https://" + raw); }
    catch (_) { return fail("PANZER_INVALID_URL", "Укажи корректный публичный URL.", 422, PORTAL_ORIGIN); }
    const host = target.hostname.toLowerCase();
    const isIpLiteral = host.includes(":") || /^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(host);
    if (!["http:","https:"].includes(target.protocol) || target.username || target.password ||
        !host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
        host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid") ||
        (isIpLiteral && !isPublicIp(host))) {
      return fail("PANZER_UNSAFE_URL", "Допускаются только публичные HTTP/HTTPS-адреса.", 422, PORTAL_ORIGIN);
    }
    target.hash = "";
    const normalizedUrl = target.href.slice(0, 2048);
    const key = "pagespeed:mobile:" + normalizedUrl;
    const cached = PANZER_CACHE.get(key);
    if (cached && cached.expires > Date.now()) return json(cached.value, 200, corsHeaders(PORTAL_ORIGIN));
    if (!rateLimit(request, "panzer-pagespeed", 3, 60000)) {
      return fail("PANZER_PAGESPEED_RATE_LIMIT", "Лимит PageSpeed: не более трёх новых анализов в минуту. Повторный результат берётся из кэша.", 429, PORTAL_ORIGIN);
    }
    const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    endpoint.searchParams.set("url", normalizedUrl);
    endpoint.searchParams.set("strategy", "mobile");
    for (const category of ["PERFORMANCE","ACCESSIBILITY","BEST_PRACTICES","SEO"]) endpoint.searchParams.append("category", category);
    const result = await panzerJson(endpoint.href);
    if (result.response.status === 429) return fail("PANZER_PAGESPEED_LIMIT", "Google PageSpeed временно ограничил запросы. Попробуй позже.", 429, PORTAL_ORIGIN);
    if (!result.response.ok || !result.data.lighthouseResult) {
      return fail("PANZER_PAGESPEED_UPSTREAM", "Google PageSpeed не смог завершить анализ этого сайта.", 502, PORTAL_ORIGIN);
    }
    const lighthouse = result.data.lighthouseResult;
    const score = category => {
      const value = lighthouse.categories && lighthouse.categories[category] && lighthouse.categories[category].score;
      return Number.isFinite(value) ? Math.round(value * 100) : null;
    };
    const audits = lighthouse.audits || {};
    const metric = id => audits[id] && audits[id].displayValue ? String(audits[id].displayValue).slice(0, 80) : "—";
    const data = {
      ok: true, url: normalizedUrl, strategy: "mobile",
      fetchedAt: lighthouse.fetchTime || new Date().toISOString(),
      scores: {
        performance: score("performance"), accessibility: score("accessibility"),
        bestPractices: score("best-practices"), seo: score("seo")
      },
      metrics: {
        firstContentfulPaint: metric("first-contentful-paint"),
        largestContentfulPaint: metric("largest-contentful-paint"),
        totalBlockingTime: metric("total-blocking-time"),
        cumulativeLayoutShift: metric("cumulative-layout-shift"),
        speedIndex: metric("speed-index")
      },
      source: "Google PageSpeed Insights / Lighthouse",
      note: "Снимок мобильного Lighthouse-теста, а не постоянный мониторинг. Результаты зависят от времени, сети и конфигурации сайта."
    };
    setPanzerCached(key, data, 60 * 60 * 1000);
    return json(data, 200, corsHeaders(PORTAL_ORIGIN));
  }

  if (path === "/api/panzer/domain" && request.method === "GET") {
    const domain = normalizePanzerDomain(url.searchParams.get("domain"));
    if (!domain) return fail("PANZER_INVALID_DOMAIN", "Введи публичное доменное имя, например example.com.", 422, PORTAL_ORIGIN);
    if (isProtectedPanzerDomain(domain)) return fail("PANZER_PROTECTED_TARGET", "Домен и инфраструктура LEDERG NET защищены от запросов через PANZER.", 403, PORTAL_ORIGIN);
    const key = "domain:" + domain;
    const cached = PANZER_CACHE.get(key);
    if (cached && cached.expires > Date.now()) return json(cached.value, 200, corsHeaders(PORTAL_ORIGIN));
    const types = ["A", "AAAA", "MX", "NS", "TXT", "CAA"];
    const dnsResults = await Promise.all(types.map(async type => {
      try {
        const result = await panzerJson("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(domain) + "&type=" + type, "application/dns-json");
        return { type: type, records: Array.isArray(result.data.Answer) ? result.data.Answer.slice(0, 12).map(item => String(item.data || "").slice(0, 300)) : [] };
      } catch (_) { return { type: type, records: [] }; }
    }));
    let rdap = null;
    try {
      const result = await panzerJson("https://rdap.org/domain/" + encodeURIComponent(domain));
      if (result.response.ok) {
        const record = result.data;
        rdap = {
          handle: String(record.handle || "").slice(0, 120),
          status: Array.isArray(record.status) ? record.status.slice(0, 12).map(value => String(value).slice(0, 80)) : [],
          nameservers: Array.isArray(record.nameservers) ? record.nameservers.slice(0, 12).map(item => String(item.ldhName || "").slice(0, 253)) : [],
          events: Array.isArray(record.events) ? record.events.slice(0, 10).map(item => ({ action: String(item.eventAction || "").slice(0, 40), date: String(item.eventDate || "").slice(0, 40) })) : []
        };
      }
    } catch (_) {}
    const data = { ok: true, domain: domain, dns: dnsResults, rdap: rdap };
    setPanzerCached(key, data, 30 * 60 * 1000);
    return json(data, 200, corsHeaders(PORTAL_ORIGIN));
  }
  return fail("NOT_FOUND", "LEDERG PANZER route not found.", 404, PORTAL_ORIGIN);
}

async function uploadMusicToMedia(request, env, session) {
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file.stream !== "function" || !file.name) return fail("FILE_REQUIRED", "Выберите аудиофайл.", 400, PORTAL_ORIGIN);
  if (file.size < 1 || file.size > MAX_TRACK_BYTES) return fail("FILE_TOO_LARGE", "Лимит одного аудиофайла LEDERG MUSIC — 15 MiB. Для больших аудиофайлов используй LEDERGTUBE.", 413, PORTAL_ORIGIN);
  const mimeByExtension = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac" };
  const extension = String(file.name).split(".").pop().toLowerCase();
  const contentType = mimeByExtension[extension] || file.type || "";
  const params = new URLSearchParams({
    filename: file.name,
    title: String(form.get("title") || file.name.replace(/\.[^.]+$/, "")).slice(0, 120),
    description: String(form.get("album") || "").slice(0, 4000),
    kind: "audio",
    artist: String(form.get("artist") || "").slice(0, 100),
    album: String(form.get("album") || "").slice(0, 100),
    duration: String(Math.max(0, Math.min(86400, Number(form.get("duration") || 0) || 0)))
  });
  const headers = {
    "Authorization": "Bearer " + session.token,
    "Accept": "application/json",
    "Content-Type": contentType,
    "X-Media-Size": String(file.size)
  };
  const response = await factoryMediaFetch(env, "/upload?" + params.toString(), { method: "POST", headers, body: file.stream() });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error?.message || "LEDERGTUBE audio upload failed.");
  const item = data.item || {};
  return json({ ok: true, track: {
    id: item.id, name: item.title, title: item.title, artist: item.artist || "", album: item.album || "",
    duration: item.duration || 0, size: item.size || file.size, contentType: item.contentType || contentType,
    playUrl: item.downloadUrl, coverUrl: item.coverUrl || ""
  } }, 201, corsHeaders(PORTAL_ORIGIN));
}

async function deleteMediaFromFactory(env, session, mediaId) {
  const response = await factoryMediaFetch(env, "/" + mediaId, {
    method: "DELETE",
    headers: { "Authorization": "Bearer " + session.token, "Accept": "application/json" }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error?.message || "Unable to delete media.");
  return data;
}

async function musicRoute(request, env, url) {
  let session = null;
  try { session = await getNetSession(request); }
  catch (_) { return fail("AUTH_UPSTREAM", "Сервис учётных записей временно недоступен.", 503, PORTAL_ORIGIN); }
  if (!session) return fail("AUTH_REQUIRED", "Войди в LEDERG NET, чтобы использовать LEDERG MUSIC.", 401, PORTAL_ORIGIN);
  const path = url.pathname;
  const isAdmin = ["owner", "admin"].includes(String(session.user.role || "").toLowerCase());
  if (request.method === "DELETE" && path.startsWith("/api/music/tracks/") && !isAdmin) {
    return fail("ADMIN_REQUIRED", "Удаление треков доступно только администраторам LEDERG.", 403, PORTAL_ORIGIN);
  }
  if (request.method === "GET" && path === "/api/music/tracks") {
    let legacyTracks = [];
    let mediaLibrary = { configured: false, items: [] };
    try { const legacy = await listTracks(env); legacyTracks = Array.isArray(legacy.tracks) ? legacy.tracks : []; } catch (_) {}
    try { mediaLibrary = await loadFactoryMedia(env, "audio"); } catch (_) {}
    const mediaTracks = mediaLibrary.items.map(item => ({
      id: item.id, name: item.title, title: item.title, artist: item.artist || item.uploadedBy || "",
      album: item.album || "", duration: Number(item.duration || 0), size: item.size,
      contentType: item.contentType, playUrl: item.downloadUrl, coverUrl: item.coverUrl || ""
    }));
    if (!legacyTracks.length && !mediaLibrary.configured && !mediaTracks.length) {
      return fail("MUSIC_LIBRARY_ERROR", "Подключи media storage в админ-панели или настрой прежнее хранилище музыки.", 503, PORTAL_ORIGIN);
    }
    return json({ ok: true, configured: true, storage: mediaLibrary.configured ? "github-releases" : "github-contents", tracks: [...mediaTracks, ...legacyTracks] }, 200, corsHeaders(PORTAL_ORIGIN));
  }
  if (request.method === "POST" && path === "/api/music/upload") {
    try {
      const mediaLibrary = await loadFactoryMedia(env, "audio").catch(() => ({ configured: false }));
      if (mediaLibrary.configured) return await uploadMusicToMedia(request, env, session);
      return await uploadTrack(request, env);
    } catch (error) { return fail("MUSIC_UPLOAD_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  if (request.method === "GET" && path.startsWith("/api/music/cover/")) {
    try { return await serveMusicCover(request, env, path.slice("/api/music/cover/".length)); }
    catch (error) { return fail("MUSIC_COVER_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  if (request.method === "GET" && path.startsWith("/api/music/play/")) {
    try { return await playTrack(request, env, path.slice("/api/music/play/".length)); }
    catch (error) { return fail("MUSIC_PLAY_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  if (request.method === "DELETE" && path.startsWith("/api/music/tracks/")) {
    const rawId = path.slice("/api/music/tracks/".length);
    try {
      if (/^[a-f0-9-]{36}$/i.test(rawId)) return json(await deleteMediaFromFactory(env, session, rawId), 200, corsHeaders(PORTAL_ORIGIN));
      return await deleteTrack(request, env, rawId);
    } catch (error) { return fail("MUSIC_DELETE_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  return fail("NOT_FOUND", "Music API route not found.", 404, PORTAL_ORIGIN);
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (url.pathname === "/dns-query" && request.method === "OPTIONS") {
      const requestedMethod = request.headers.get("Access-Control-Request-Method");
      if (requestedMethod && !["GET", "POST"].includes(requestedMethod.toUpperCase())) {
        return new Response(null, { status: 405, headers: dohCorsHeaders(origin) });
      }
      return new Response(null, { status: 204, headers: dohCorsHeaders(origin) });
    }
    if (request.method === "OPTIONS") {
      const opaqueMailOrigin = origin === "null" && url.pathname.startsWith("/api/mail/proxy/");
      if (!allowedOrigin(request) && !opaqueMailOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: opaqueMailOrigin ? mailCorsHeaders("null") : corsHeaders(origin)
      });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "LEDERG CORE", version: "2.0.0", search: true, doh: true, music: "github-contents", auth: "LEDERG MAIL shared identity" }, 200, corsHeaders(origin));
    }
    if (url.pathname.startsWith("/api/auth/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Auth API доступен только из LEDERG NET.", 403, origin);
      try { return await authRoute(request, url); }
      catch (error) { return fail("AUTH_UPSTREAM", "Не удалось выполнить запрос учётной записи.", 502, PORTAL_ORIGIN); }
    }
    if (url.pathname === "/dns-query") {
      try { return await doh(request); }
      catch (_) { return dohFail("DOH_UPSTREAM", "DoH resolver temporarily unavailable.", 502, origin); }
    }
    if (url.pathname === "/api/search" && request.method === "GET") {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Search доступен только из LEDERG NET.", 403, origin);
      try { return await search(request, env); }
      catch (_) { return fail("SEARCH_ERROR", "Не удалось выполнить поиск.", 502, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/neiro/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "LEDERG NEIRO доступна только из LEDERG NET.", 403, origin);
      try { return await neiroRoute(request, url); }
      catch (_) { return fail("NEIRO_UPSTREAM", "LEDERG NEIRO временно недоступна.", 503, PORTAL_ORIGIN); }
    }
    if (url.pathname === "/api/mail/app" && (request.method === "GET" || request.method === "HEAD")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Почтовый интерфейс доступен только из LEDERG NET.", 403, origin);
      try { return await mailAppRoute(request); }
      catch (_) { return fail("MAIL_APP_UPSTREAM", "Не удалось загрузить почтовый интерфейс.", 502, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/mail/proxy/")) {
      if (!allowedOrigin(request) && origin !== "null") return fail("ORIGIN_REJECTED", "Почтовый API доступен только из LEDERG NET.", 403, origin);
      try { return await mailProxyRoute(request, url); }
      catch (_) { return fail("MAIL_PROXY_UPSTREAM", "Почтовый сервис временно недоступен.", 502, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/factory/")) {
      try { return await factoryRoute(request, env, url); }
      catch (_) { return fail("FACTORY_UPSTREAM", "LEDERG AI FACTORY временно недоступна.", 503, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/admin/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Admin API доступен только из LEDERG NET.", 403, origin);
      try { return await adminRoute(request, url); }
      catch (_) { return fail("ADMIN_UPSTREAM", "Панель администрирования временно недоступна.", 503, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/ledergtube/")) {
      try { return await ledertubeRoute(request, env, url); }
      catch (error) { return fail("LEDERGTUBE_ERROR", String(error.message || error).slice(0, 260), 502, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/panzer/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "PANZER API доступен только из LEDERG NET.", 403, origin);
      try { return await panzerRoute(request, env, url); }
      catch (_) { return fail("PANZER_UPSTREAM", "Сервис сетевой диагностики временно недоступен.", 503, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/music/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Music API доступен только из LEDERG NET.", 403, origin);
      return await musicRoute(request, env, url);
    }
    return fail("NOT_FOUND", "LEDERG CORE route not found.", 404, origin);
  }
};
