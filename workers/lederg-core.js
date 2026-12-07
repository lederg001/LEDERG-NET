const PORTAL_ORIGIN = "https://lederg-net.cc.cd";
const GH_API = "https://api.github.com";
const GH_API_VERSION = "2022-11-28";
const AUDIO_EXTENSIONS = /\.(mp3|m4a|aac|ogg|opus|wav|flac|mp4)$/i;
const MAX_TRACK_BYTES = 15 * 1024 * 1024;
const RATE_BUCKETS = new Map();

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === PORTAL_ORIGIN ? PORTAL_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Range, Authorization, X-LEDERG-MUSIC-ADMIN",
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin"
  };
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
  if (!prior || current - prior.started >= windowMs) {
    RATE_BUCKETS.set(bucketKey, { started: current, count: 1 });
    return true;
  }
  prior.count += 1;
  return prior.count <= limit;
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
  if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "DoH доступен только из LEDERG NET.", 403, request.headers.get("Origin"));
  if (!rateLimit(request, "doh", 45, 60000)) return fail("RATE_LIMIT", "Превышен лимит DNS-запросов.", 429, PORTAL_ORIGIN);
  const url = new URL(request.url);
  const accept = request.headers.get("Accept") || "application/dns-message";
  let upstreamUrl = "https://cloudflare-dns.com/dns-query";
  const headers = new Headers({ "Accept": accept.includes("application/dns-json") ? "application/dns-json" : "application/dns-message" });
  const init = { method: request.method, headers: headers };
  if (request.method === "GET") {
    if (url.searchParams.has("dns")) {
      const value = url.searchParams.get("dns");
      if (value.length > 8192) return fail("DNS_QUERY_TOO_LARGE", "DNS-запрос слишком большой.", 413, PORTAL_ORIGIN);
      upstreamUrl += "?dns=" + encodeURIComponent(value);
    } else if (url.searchParams.has("name")) {
      const name = String(url.searchParams.get("name") || "").trim();
      const type = String(url.searchParams.get("type") || "A").toUpperCase();
      if (!/^[a-z0-9.-]{1,253}$/i.test(name) || !/^(A|AAAA|CNAME|MX|TXT|NS|SOA|CAA|HTTPS|SVCB)$/i.test(type)) {
        return fail("INVALID_DNS_QUERY", "Некорректное DNS-имя или тип записи.", 400, PORTAL_ORIGIN);
      }
      upstreamUrl += "?name=" + encodeURIComponent(name) + "&type=" + encodeURIComponent(type);
      headers.set("Accept", "application/dns-json");
    } else {
      return fail("MISSING_DNS_QUERY", "Передайте dns или name/type.", 400, PORTAL_ORIGIN);
    }
  } else if (request.method === "POST") {
    const contentType = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/dns-message") return fail("UNSUPPORTED_MEDIA_TYPE", "Для POST требуется application/dns-message.", 415, PORTAL_ORIGIN);
    const body = await request.arrayBuffer();
    if (body.byteLength < 12 || body.byteLength > 4096) return fail("INVALID_DNS_MESSAGE", "Некорректный размер DNS-сообщения.", 400, PORTAL_ORIGIN);
    init.body = body;
    headers.set("Content-Type", "application/dns-message");
  } else {
    return fail("METHOD_NOT_ALLOWED", "DoH поддерживает GET и POST.", 405, PORTAL_ORIGIN);
  }
  const upstream = await fetch(upstreamUrl, init);
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/dns-message");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

function githubHeaders(env, accept) {
  const headers = new Headers({
    "Authorization": "Bearer " + env.GITHUB_TOKEN,
    "Accept": accept || "application/vnd.github+json",
    "X-GitHub-Api-Version": GH_API_VERSION,
    "User-Agent": "LEDERG-NET-Core"
  });
  return headers;
}

function githubConfig(env) {
  if (!env.GITHUB_TOKEN) throw new Error("GitHub token is not configured. Add the GITHUB_TOKEN Worker Secret.");
  if (!env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_RELEASE_TAG) throw new Error("GitHub music repository settings are missing.");
  return {
    owner: env.GITHUB_OWNER,
    repo: env.GITHUB_REPO,
    tag: env.GITHUB_RELEASE_TAG
  };
}

async function githubJson(path, env, options) {
  const init = Object.assign({ headers: githubHeaders(env) }, options || {});
  if (init.body && typeof init.body !== "string") init.body = JSON.stringify(init.body);
  if (init.body) init.headers = new Headers(Object.assign(Object.fromEntries(init.headers.entries()), { "Content-Type": "application/json" }));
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

async function getMusicRelease(env, create) {
  const config = githubConfig(env);
  const encodedOwner = encodeURIComponent(config.owner);
  const encodedRepo = encodeURIComponent(config.repo);
  const path = "/repos/" + encodedOwner + "/" + encodedRepo + "/releases/tags/" + encodeURIComponent(config.tag);
  try {
    return await githubJson(path, env);
  } catch (error) {
    if (error.status !== 404 || !create) throw error;
  }
  return await githubJson("/repos/" + encodedOwner + "/" + encodedRepo + "/releases", env, {
    method: "POST",
    body: {
      tag_name: config.tag,
      target_commitish: "main",
      name: "LEDERG MUSIC Library",
      body: "Private audio library managed by LEDERG NET.",
      draft: false,
      prerelease: true
    }
  });
}

function musicAsset(asset) {
  return {
    id: asset.id,
    name: asset.name,
    size: asset.size,
    contentType: asset.content_type,
    createdAt: asset.created_at,
    downloadCount: asset.download_count
  };
}

async function listTracks(env) {
  const release = await getMusicRelease(env, false).catch(function (error) {
    if (error.status === 404) return null;
    throw error;
  });
  if (!release) return { ok: true, configured: true, tracks: [] };
  const assets = Array.isArray(release.assets) ? release.assets : [];
  return {
    ok: true,
    configured: true,
    tracks: assets.filter(function (asset) {
      return asset.state === "uploaded" && AUDIO_EXTENSIONS.test(asset.name);
    }).map(musicAsset)
  };
}

function safeFileName(name) {
  const base = String(name || "track").split(/[\\\\/]/).pop();
  const normalized = base.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/[ ]+/g, "_").replace(/_+/g, "_").slice(0, 100);
  return normalized || "track.mp3";
}

function isMusicAdmin(request, env) {
  const expected = String(env.MUSIC_ADMIN_KEY || "");
  const provided = String(request.headers.get("X-LEDERG-MUSIC-ADMIN") || "");
  if (!expected || !provided || expected.length !== provided.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) mismatch |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return mismatch === 0;
}

async function uploadTrack(request, env) {
  if (!isMusicAdmin(request, env)) return fail("ADMIN_REQUIRED", "Для загрузки музыки требуется ключ администратора LEDERG.", 403, PORTAL_ORIGIN);
  if (!env.GITHUB_TOKEN) return fail("GITHUB_NOT_CONFIGURED", "Сначала добавьте секрет GITHUB_TOKEN в Cloudflare Worker.", 503, PORTAL_ORIGIN);
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function" || !file.name) return fail("FILE_REQUIRED", "Выберите аудиофайл.", 400, PORTAL_ORIGIN);
  const filename = safeFileName(file.name);
  if (!AUDIO_EXTENSIONS.test(filename)) return fail("UNSUPPORTED_AUDIO", "Поддерживаются MP3, M4A, AAC, OGG, OPUS, WAV, FLAC и MP4.", 415, PORTAL_ORIGIN);
  if (file.size < 1 || file.size > MAX_TRACK_BYTES) return fail("FILE_TOO_LARGE", "Лимит одного трека в этой версии — 15 MiB.", 413, PORTAL_ORIGIN);
  const config = githubConfig(env);
  const release = await getMusicRelease(env, true);
  const uploadUrl = "https://uploads.github.com/repos/" + encodeURIComponent(config.owner) + "/" + encodeURIComponent(config.repo) + "/releases/" + release.id + "/assets?name=" + encodeURIComponent(filename);
  const bytes = await file.arrayBuffer();
  const uploadHeaders = githubHeaders(env, "application/vnd.github+json");
  uploadHeaders.set("Content-Type", file.type || "application/octet-stream");
  const upstream = await fetch(uploadUrl, {
    method: "POST",
    headers: uploadHeaders,
    body: bytes
  });
  const raw = await upstream.text();
  let asset = {};
  try { asset = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!upstream.ok) return fail("GITHUB_UPLOAD_FAILED", asset.message || "GitHub не принял трек (" + upstream.status + ").", 502, PORTAL_ORIGIN);
  return json({ ok: true, track: musicAsset(asset) }, 201, corsHeaders(PORTAL_ORIGIN));
}

async function deleteTrack(request, env, assetId) {
  if (!isMusicAdmin(request, env)) return fail("ADMIN_REQUIRED", "Для удаления требуется ключ администратора LEDERG.", 403, PORTAL_ORIGIN);
  const config = githubConfig(env);
  if (!/^\d{1,20}$/.test(assetId)) return fail("INVALID_TRACK_ID", "Некорректный идентификатор трека.", 400, PORTAL_ORIGIN);
  const response = await fetch(GH_API + "/repos/" + encodeURIComponent(config.owner) + "/" + encodeURIComponent(config.repo) + "/releases/assets/" + assetId, {
    method: "DELETE",
    headers: githubHeaders(env)
  });
  if (response.status !== 204) {
    let message = "Не удалось удалить трек (" + response.status + ").";
    try { const body = await response.json(); message = body.message || message; } catch (_) {}
    return fail("GITHUB_DELETE_FAILED", message, 502, PORTAL_ORIGIN);
  }
  return json({ ok: true, deleted: Number(assetId) }, 200, corsHeaders(PORTAL_ORIGIN));
}

async function playTrack(request, env, assetId) {
  const config = githubConfig(env);
  if (!/^\d{1,20}$/.test(assetId)) return fail("INVALID_TRACK_ID", "Некорректный идентификатор трека.", 400, PORTAL_ORIGIN);
  const headers = githubHeaders(env, "application/octet-stream");
  const range = request.headers.get("Range");
  if (range) headers.set("Range", range);
  const upstream = await fetch(GH_API + "/repos/" + encodeURIComponent(config.owner) + "/" + encodeURIComponent(config.repo) + "/releases/assets/" + assetId, {
    method: "GET",
    headers: headers,
    redirect: "follow"
  });
  if (!upstream.ok) return fail("TRACK_NOT_FOUND", "Трек не найден или недоступен (" + upstream.status + ").", upstream.status === 404 ? 404 : 502, PORTAL_ORIGIN);
  const responseHeaders = new Headers(corsHeaders(PORTAL_ORIGIN));
  responseHeaders.set("Content-Type", upstream.headers.get("Content-Type") || "application/octet-stream");
  responseHeaders.set("Cache-Control", "private, no-store");
  responseHeaders.set("Accept-Ranges", upstream.headers.get("Accept-Ranges") || "bytes");
  for (const name of ["Content-Length", "Content-Range"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  responseHeaders.set("Content-Disposition", "inline");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

async function musicRoute(request, env, url) {
  const path = url.pathname;
  if (request.method === "GET" && path === "/api/music/tracks") {
    try {
      const result = await listTracks(env);
      return json(result, 200, corsHeaders(PORTAL_ORIGIN));
    } catch (error) {
      return fail("MUSIC_LIBRARY_ERROR", error.message, error.status === 404 ? 404 : 503, PORTAL_ORIGIN);
    }
  }
  if (request.method === "POST" && path === "/api/music/upload") {
    try { return await uploadTrack(request, env); }
    catch (error) { return fail("MUSIC_UPLOAD_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  if (request.method === "GET" && path.startsWith("/api/music/play/")) {
    try { return await playTrack(request, env, path.slice("/api/music/play/".length)); }
    catch (error) { return fail("MUSIC_PLAY_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  if (request.method === "DELETE" && path.startsWith("/api/music/tracks/")) {
    try { return await deleteTrack(request, env, path.slice("/api/music/tracks/".length)); }
    catch (error) { return fail("MUSIC_DELETE_ERROR", error.message, error.status || 502, PORTAL_ORIGIN); }
  }
  return fail("NOT_FOUND", "Music API route not found.", 404, PORTAL_ORIGIN);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      if (origin !== PORTAL_ORIGIN) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "LEDERG CORE", version: "1.0.2", search: true, doh: true, music: true, githubMusicConfigured: Boolean(env.GITHUB_TOKEN), musicAdminConfigured: Boolean(env.MUSIC_ADMIN_KEY) }, 200, corsHeaders(origin));
    }
    if (url.pathname === "/dns-query") {
      try { return await doh(request); }
      catch (error) { return fail("DOH_UPSTREAM", "DoH resolver temporarily unavailable.", 502, origin); }
    }
    if (url.pathname === "/api/search" && request.method === "GET") {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Search доступен только из LEDERG NET.", 403, origin);
      try { return await search(request, env); }
      catch (error) { return fail("SEARCH_ERROR", "Не удалось выполнить поиск.", 502, PORTAL_ORIGIN); }
    }
    if (url.pathname.startsWith("/api/music/")) {
      if (!allowedOrigin(request)) return fail("ORIGIN_REJECTED", "Music API доступен только из LEDERG NET.", 403, origin);
      return await musicRoute(request, env, url);
    }
    return fail("NOT_FOUND", "LEDERG CORE route not found.", 404, origin);
  }
};