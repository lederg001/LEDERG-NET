const GH_API = "https://api.github.com";
const GH_UPLOAD = "https://uploads.github.com";
const GH_VERSION = "2022-11-28";
const CHUNK_SIZE = 8 * 1024 * 1024;
const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024 - 1;
const MAX_RELEASE_ASSETS = 900;

export function safeMediaName(input) {
  const base = String(input || "").split(/[\\/]/).pop() || "media.bin";
  const clean = base.normalize("NFKC").replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/[ ]+/g, "_").replace(/_+/g, "_").replace(/^\.+/, "")
    .slice(0, 120);
  return clean || "media.bin";
}

export function parseByteRange(header, total) {
  const value = String(header || "").trim();
  if (!value) return { start: 0, end: total - 1, length: total, partial: false };
  if (!Number.isSafeInteger(total) || total < 1 || !/^bytes=/.test(value) || value.includes(",")) return null;
  const match = value.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix < 1) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : total - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= total || end < start) return null;
    end = Math.min(end, total - 1);
  }
  return { start, end, length: end - start + 1, partial: true };
}

export function chooseReplicaCount(factor, availableNodes) {
  const count = Math.max(0, Math.floor(Number(availableNodes) || 0));
  const replicas = Math.max(1, Math.min(3, Math.floor(Number(factor) || 2)));
  return Math.min(replicas, count);
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
function fail(code, message, status, extra) {
  return json(Object.assign({ ok: false, error: { code: code, message: message } }, extra || {}), status || 400);
}
function text(value, max) {
  return String(value || "").trim().slice(0, max || 200);
}
function sameSecret(a, b) {
  const x = String(a || ""), y = String(b || "");
  let diff = x.length ^ y.length;
  const length = Math.max(x.length, y.length);
  for (let i = 0; i < length; i += 1) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
function bytesToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}
function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function vaultKey(env) {
  if (!env.MEDIA_ENCRYPTION_KEY) throw new Error("MEDIA_VAULT_NOT_CONFIGURED");
  const raw = base64ToBytes(env.MEDIA_ENCRYPTION_KEY);
  if (raw.byteLength !== 32) throw new Error("MEDIA_VAULT_KEY_INVALID");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptToken(env, token) {
  const key = await vaultKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(token));
  const combined = new Uint8Array(iv.byteLength + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.byteLength);
  return bytesToBase64(combined);
}
async function decryptToken(env, stored) {
  const key = await vaultKey(env);
  const combined = base64ToBytes(stored);
  if (combined.byteLength < 29) throw new Error("MEDIA_TOKEN_CIPHERTEXT_INVALID");
  const iv = combined.slice(0, 12);
  const encrypted = combined.slice(12);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, encrypted);
  return new TextDecoder().decode(clear);
}
function headers(token, accept) {
  return {
    "Authorization": "Bearer " + token,
    "Accept": accept || "application/vnd.github+json",
    "X-GitHub-Api-Version": GH_VERSION,
    "User-Agent": "LEDERG-MEDIA-STORE"
  };
}
async function gh(token, path, options) {
  const opts = options || {};
  const requestHeaders = headers(token, opts.accept);
  const init = { method: opts.method || "GET", headers: requestHeaders, redirect: "manual", signal: AbortSignal.timeout(30000) };
  if (opts.body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    init.body = JSON.stringify(opts.body);
  }
  const response = await fetch(GH_API + path, init);
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  const rate = {
    remaining: Number(response.headers.get("X-RateLimit-Remaining")),
    reset: response.headers.get("X-RateLimit-Reset") || ""
  };
  if (!response.ok) {
    const error = new Error(text(data.message || raw || ("GitHub HTTP " + response.status), 300));
    error.status = response.status;
    error.rate = rate;
    error.retryAfter = response.headers.get("Retry-After") || "";
    throw error;
  }
  return { data: data, rate: rate };
}
function repoPath(owner, repo, suffix) {
  return "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + (suffix || "");
}
function classifyGhError(error) {
  if (error && error.status === 401) return "revoked";
  if (error && error.status === 403 && error.rate && error.rate.remaining === 0) return "rate_limited";
  if (error && error.status === 403) return "permission_error";
  return "degraded";
}
async function recordNodeFailure(env, node, error) {
  const state = classifyGhError(error);
  const disable = state === "revoked" || state === "permission_error";
  await env.MEDIA_DB.prepare(
    "UPDATE storage_nodes SET status=?, enabled=CASE WHEN ?=1 THEN 0 ELSE enabled END, last_error=?, rate_remaining=?, rate_reset_at=?, last_checked_at=? WHERE id=?"
  ).bind(state, disable ? 1 : 0, text(error && error.message, 300), error && error.rate ? error.rate.remaining : null,
    error && error.rate ? error.rate.reset : null, new Date().toISOString(), node.id).run();
}
async function dbAll(env, sql, ...params) {
  const result = await env.MEDIA_DB.prepare(sql).bind(...params).all();
  return result.results || [];
}
async function dbFirst(env, sql, ...params) {
  return env.MEDIA_DB.prepare(sql).bind(...params).first();
}
async function nodeToken(env, node) {
  return decryptToken(env, node.encrypted_token);
}
function randomId() {
  return crypto.randomUUID();
}
function mediaTypeAllowed(mime, category) {
  const value = String(mime || "").toLowerCase().split(";")[0].trim();
  if (category === "video") return /^video\/(mp4|webm|quicktime|x-matroska)$/.test(value) || value === "application/octet-stream";
  if (category === "audio") return /^audio\/(mpeg|mp4|aac|ogg|opus|wav|flac|webm)$/.test(value) || value === "application/octet-stream";
  return false;
}
function releaseTag() {
  return "lederg-media-" + new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-" + randomId().slice(0, 8);
}
async function findOrCreateRepo(token, user, requestedRepo) {
  let repo = null;
  if (requestedRepo) {
    const parts = String(requestedRepo).trim().split("/");
    if (parts.length !== 2 || !/^[A-Za-z0-9_.-]{1,100}$/.test(parts[0]) || !/^[A-Za-z0-9_.-]{1,100}$/.test(parts[1])) {
      throw Object.assign(new Error("Укажи репозиторий в формате owner/name."), { status: 422, code: "INVALID_REPOSITORY" });
    }
    const result = await gh(token, repoPath(parts[0], parts[1]));
    repo = result.data;
  } else {
    try {
      const result = await gh(token, "/user/repos?per_page=100&affiliation=owner,collaborator&sort=updated");
      repo = (Array.isArray(result.data) ? result.data : []).find(item => item && item.private === true && item.permissions && item.permissions.push === true) || null;
    } catch (_) {}
    if (!repo) {
      const repoName = "lederg-media-" + String(user.login || "node").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 28) + "-" + randomId().slice(0, 6);
      try {
        const created = await gh(token, "/user/repos", { method: "POST", body: { name: repoName, description: "Private LEDERG media storage node", private: true, auto_init: true } });
        repo = created.data;
      } catch (error) {
        throw Object.assign(new Error("Токен действителен, но не найден приватный репозиторий с правом записи и GitHub не разрешил создать новый. Укажи owner/repository, где этому токену выдан Contents: Read and write."), { status: error.status || 403, code: "PRIVATE_REPOSITORY_REQUIRED" });
      }
    }
  }
  if (!repo || !repo.permissions || repo.permissions.push !== true) {
    throw Object.assign(new Error("У токена нет подтверждённого права записи в выбранный репозиторий."), { status: 403, code: "CONTENTS_WRITE_REQUIRED" });
  }
  if (repo.private !== true) {
    throw Object.assign(new Error("Для приватного медиахранилища разрешены только private-репозитории. Публичный репозиторий не подключён."), { status: 422, code: "PRIVATE_REPOSITORY_REQUIRED" });
  }
  return repo;
}
async function createOrGetRelease(token, repo, tag) {
  try {
    const found = await gh(token, repoPath(repo.owner.login, repo.name, "/releases/tags/" + encodeURIComponent(tag)));
    return found.data;
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const created = await gh(token, repoPath(repo.owner.login, repo.name, "/releases"), {
    method: "POST",
    body: {
      tag_name: tag,
      name: "LEDERG MEDIA STORAGE",
      body: "Managed by LEDERG NET. Media assets are private and accessed through the authenticated LEDERG media gateway.",
      draft: false,
      prerelease: true,
      make_latest: "false"
    }
  });
  return created.data;
}
async function connectNode(request, env, actor) {
  const body = await request.json().catch(() => ({}));
  const token = String(body.token || "").trim();
  const label = text(body.label || "GitHub storage node", 60);
  const requestedRepo = text(body.repository, 220);
  if (token.length < 20 || token.length > 4096) return fail("GITHUB_TOKEN_FORMAT", "Токен должен содержать не менее 20 символов.", 422);
  if (!env.MEDIA_ENCRYPTION_KEY) return fail("MEDIA_VAULT_NOT_CONFIGURED", "Не настроено шифрование токенов. Токен не сохранён.", 503);
  try {
    const userResult = await gh(token, "/user");
    const user = userResult.data;
    if (!user || !user.login) return fail("GITHUB_IDENTITY_FAILED", "GitHub не вернул пользователя для этого токена.", 401);
    const repo = await findOrCreateRepo(token, user, requestedRepo);
    const tag = "LEDERG-MEDIA-STORE";
    const release = await createOrGetRelease(token, repo, tag);
    const encrypted = await encryptToken(env, token);
    const id = randomId();
    const permissions = {
      authenticated: true,
      contentsRead: true,
      contentsWrite: true,
      repositoryPush: Boolean(repo.permissions && repo.permissions.push),
      repositoryAdmin: Boolean(repo.permissions && repo.permissions.admin),
      privateRepository: repo.private === true,
      releaseWrite: true,
      classicScopes: userResult.rate ? null : null
    };
    const now = new Date().toISOString();
    await env.MEDIA_DB.prepare(
      "INSERT INTO storage_nodes (id,label,login,repo_owner,repo_name,is_private,encrypted_token,permissions_json,status,enabled,priority,release_id,release_tag,asset_count,rate_remaining,rate_reset_at,last_checked_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(id, label, String(user.login), String(repo.owner.login), String(repo.name), 1, encrypted,
      JSON.stringify(permissions), "active", 1, 100, String(release.id), tag, 0,
      userResult.rate ? userResult.rate.remaining : null, userResult.rate ? userResult.rate.reset : null, now, now).run();
    return json({
      ok: true,
      node: {
        id: id, label: label, login: user.login, repository: repo.full_name, private: true,
        status: "active", enabled: true, permissions: permissions,
        masked: token.slice(0, 4) + "…" + token.slice(-4),
        releaseTag: tag
      },
      message: "Токен проверен; права чтения и записи Contents подтверждены созданием/проверкой приватного GitHub Release. Секрет зашифрован и сохранён."
    }, 201);
  } catch (error) {
    const code = error.code || (error.status === 401 ? "GITHUB_TOKEN_INVALID" : error.status === 403 ? "GITHUB_TOKEN_FORBIDDEN" : "GITHUB_CONNECT_FAILED");
    return fail(code, text(error.message || "Не удалось подключить GitHub.", 380), error.status || 502);
  }
}
function publicNode(node) {
  return {
    id: node.id, label: node.label, login: node.login, repository: node.repo_owner + "/" + node.repo_name,
    private: Boolean(node.is_private), status: node.status, enabled: Boolean(node.enabled),
    priority: Number(node.priority || 100), assetCount: Number(node.asset_count || 0),
    rateRemaining: node.rate_remaining === null ? null : Number(node.rate_remaining),
    rateResetAt: node.rate_reset_at || null, lastCheckedAt: node.last_checked_at || null,
    lastError: node.last_error || null, createdAt: node.created_at,
    permissions: JSON.parse(node.permissions_json || "{}")
  };
}
async function listNodes(env) {
  const nodes = await dbAll(env, "SELECT * FROM storage_nodes ORDER BY priority ASC, created_at ASC");
  const stats = await dbFirst(env, "SELECT COUNT(*) AS total, SUM(CASE WHEN enabled=1 AND status='active' THEN 1 ELSE 0 END) AS active FROM storage_nodes");
  const files = await dbFirst(env, "SELECT COUNT(*) AS total, COALESCE(SUM(size_bytes),0) AS bytes FROM media_files");
  const replication = await dbFirst(env, "SELECT value FROM media_settings WHERE key='replication_factor'");
  return json({
    ok: true, nodes: nodes.map(publicNode),
    stats: { nodes: Number(stats && stats.total || 0), active: Number(stats && stats.active || 0), files: Number(files && files.total || 0), bytes: Number(files && files.bytes || 0), replicationFactor: Number(replication && replication.value || 2) }
  });
}
async function checkNode(env, id) {
  const node = await dbFirst(env, "SELECT * FROM storage_nodes WHERE id=?", id);
  if (!node) return fail("NODE_NOT_FOUND", "Узел не найден.", 404);
  try {
    const token = await nodeToken(env, node);
    const user = await gh(token, "/user");
    const repo = await gh(token, repoPath(node.repo_owner, node.repo_name));
    if (String(user.data.login).toLowerCase() !== String(node.login).toLowerCase() || repo.data.permissions?.push !== true || repo.data.private !== true) {
      throw Object.assign(new Error("GitHub identity, private status or Contents write permission changed."), { status: 403 });
    }
    const now = new Date().toISOString();
    await env.MEDIA_DB.prepare("UPDATE storage_nodes SET status='active',enabled=1,last_error=NULL,last_checked_at=?,rate_remaining=?,rate_reset_at=? WHERE id=?")
      .bind(now, user.rate.remaining, user.rate.reset, id).run();
    return json({ ok: true, status: "active" });
  } catch (error) {
    await recordNodeFailure(env, node, error);
    return fail("NODE_CHECK_FAILED", text(error.message, 300), error.status || 502);
  }
}
async function toggleNode(env, id, enabled) {
  const node = await dbFirst(env, "SELECT * FROM storage_nodes WHERE id=?", id);
  if (!node) return fail("NODE_NOT_FOUND", "Узел не найден.", 404);
  await env.MEDIA_DB.prepare("UPDATE storage_nodes SET enabled=?,last_error=CASE WHEN ?=1 THEN last_error ELSE 'Paused by owner' END WHERE id=?")
    .bind(enabled ? 1 : 0, enabled ? 1 : 0, id).run();
  return json({ ok: true, enabled: Boolean(enabled) });
}
async function deleteNode(env, id) {
  const node = await dbFirst(env, "SELECT * FROM storage_nodes WHERE id=?", id);
  if (!node) return fail("NODE_NOT_FOUND", "Узел не найден.", 404);
  const unique = await dbFirst(env,
    "SELECT COUNT(*) AS total FROM (SELECT file_id FROM media_chunks WHERE node_id=? GROUP BY file_id) mine WHERE (SELECT COUNT(DISTINCT node_id) FROM media_chunks other WHERE other.file_id=mine.file_id)<=1", id);
  if (Number(unique && unique.total || 0) > 0) return fail("NODE_HAS_UNIQUE_DATA", "На этом узле есть единственные копии файлов. Сначала добавь второй узел и выполни репликацию; удаление заблокировано.", 409);
  await env.MEDIA_DB.prepare("DELETE FROM storage_nodes WHERE id=?").bind(id).run();
  await env.MEDIA_DB.prepare("DELETE FROM media_chunks WHERE node_id=?").bind(id).run();
  return json({ ok: true, deleted: id });
}
async function activeNodes(env) {
  return dbAll(env,
    "SELECT * FROM storage_nodes WHERE enabled=1 AND status='active' AND (rate_remaining IS NULL OR rate_remaining>0 OR rate_reset_at IS NULL OR rate_reset_at < ?) ORDER BY COALESCE(last_used_at,'') ASC, priority ASC, created_at ASC",
    new Date().toISOString());
}
async function ensureReleaseCapacity(env, node, chunks) {
  if (Number(node.asset_count || 0) + chunks <= MAX_RELEASE_ASSETS) return node;
  const token = await nodeToken(env, node);
  const tag = releaseTag();
  try {
    const repo = { owner: { login: node.repo_owner }, name: node.repo_name };
    const release = await createOrGetRelease(token, repo, tag);
    await env.MEDIA_DB.prepare("UPDATE storage_nodes SET release_id=?,release_tag=?,asset_count=0 WHERE id=?")
      .bind(String(release.id), tag, node.id).run();
    return Object.assign({}, node, { release_id: String(release.id), release_tag: tag, asset_count: 0 });
  } catch (error) {
    await recordNodeFailure(env, node, error);
    throw error;
  }
}
async function startUpload(request, env, actor) {
  const body = await request.json().catch(() => ({}));
  const category = body.category === "audio" ? "audio" : body.category === "video" ? "video" : "";
  const size = Number(body.sizeBytes);
  const mime = text(body.mimeType || "application/octet-stream", 120).toLowerCase();
  if (!category || !Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_SIZE) {
    return fail("INVALID_MEDIA_SIZE", "Допускаются видео и аудио размером до 2 GiB на файл.", 422);
  }
  if (!mediaTypeAllowed(mime, category)) return fail("UNSUPPORTED_MEDIA_TYPE", "Формат файла не поддерживается.", 415);
  const filename = safeMediaName(body.fileName);
  const title = text(body.title || filename.replace(/\.[^.]+$/, ""), 160) || filename;
  const artist = text(body.artist, 120);
  const album = text(body.album, 120);
  const nodes = await activeNodes(env);
  const settings = await dbFirst(env, "SELECT value FROM media_settings WHERE key='replication_factor'");
  const factor = Number(settings && settings.value || 2);
  const replicas = chooseReplicaCount(factor, nodes.length);
  if (!replicas) return fail("NO_STORAGE_NODES", "Нет активных GitHub-узлов. Добавь токены в админке LEDERGTUBE.", 503);
  const chunkCount = Math.ceil(size / CHUNK_SIZE);
  const selected = [];
  for (const candidate of nodes) {
    if (selected.length >= replicas) break;
    try {
      selected.push(await ensureReleaseCapacity(env, candidate, chunkCount));
    } catch (_) {}
  }
  if (!selected.length) return fail("NO_WRITABLE_STORAGE", "Ни один GitHub-узел не прошёл проверку записи.", 503);
  const id = randomId();
  const now = new Date().toISOString();
  await env.MEDIA_DB.prepare(
    "INSERT INTO upload_sessions (id,file_name,title,mime_type,category,size_bytes,chunk_size,chunk_count,uploaded_by,artist,album,state,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'uploading',?)"
  ).bind(id, filename, title, mime, category, size, CHUNK_SIZE, chunkCount, actor, artist, album, now).run();
  for (const node of selected) {
    await env.MEDIA_DB.prepare("INSERT INTO upload_targets(upload_id,node_id,state,uploaded_chunks) VALUES (?,?, 'uploading',0)")
      .bind(id, node.id).run();
  }
  return json({ ok: true, uploadId: id, chunkSize: CHUNK_SIZE, chunkCount: chunkCount, replicasPlanned: selected.length,
    nodes: selected.map(node => ({ id: node.id, login: node.login, repository: node.repo_owner + "/" + node.repo_name })) }, 201);
}
async function uploadAsset(token, node, assetName, body, mime) {
  const url = GH_UPLOAD + repoPath(node.repo_owner, node.repo_name, "/releases/" + encodeURIComponent(node.release_id) + "/assets") + "?name=" + encodeURIComponent(assetName);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": GH_VERSION, "User-Agent": "LEDERG-MEDIA-STORE",
      "Content-Type": "application/octet-stream", "Content-Length": String(body.byteLength)
    },
    body: body,
    redirect: "manual",
    signal: AbortSignal.timeout(60000)
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!response.ok || !data.id) {
    const error = new Error(text(data.message || raw || ("GitHub asset upload HTTP " + response.status), 300));
    error.status = response.status;
    error.rate = { remaining: Number(response.headers.get("X-RateLimit-Remaining")), reset: response.headers.get("X-RateLimit-Reset") || "" };
    throw error;
  }
  return { asset: data, rate: { remaining: Number(response.headers.get("X-RateLimit-Remaining")), reset: response.headers.get("X-RateLimit-Reset") || "" } };
}
async function uploadChunk(request, env, uploadId, index) {
  const upload = await dbFirst(env, "SELECT * FROM upload_sessions WHERE id=? AND state='uploading'", uploadId);
  if (!upload) return fail("UPLOAD_NOT_FOUND", "Сессия загрузки не найдена или уже завершена.", 404);
  if (!Number.isInteger(index) || index < 0 || index >= Number(upload.chunk_count)) return fail("INVALID_CHUNK_INDEX", "Некорректный номер части.", 422);
  const data = await request.arrayBuffer();
  const expectedSize = Math.min(Number(upload.chunk_size), Number(upload.size_bytes) - index * Number(upload.chunk_size));
  if (data.byteLength !== expectedSize) return fail("INVALID_CHUNK_SIZE", "Размер части не совпадает с ожидаемым.", 422);
  const nodes = await dbAll(env,
    "SELECT n.*,t.state AS target_state FROM upload_targets t JOIN storage_nodes n ON n.id=t.node_id WHERE t.upload_id=? AND t.state='uploading'",
    uploadId);
  const assetName = uploadId + ".part" + String(index).padStart(6, "0");
  const results = [];
  for (const node of nodes) {
    const existing = await dbFirst(env, "SELECT asset_id FROM upload_chunks WHERE upload_id=? AND node_id=? AND chunk_index=?", uploadId, node.id, index);
    if (existing) { results.push({ nodeId: node.id, ok: true, alreadyUploaded: true }); continue; }
    try {
      const token = await nodeToken(env, node);
      const uploaded = await uploadAsset(token, node, assetName, data, upload.mime_type);
      await env.MEDIA_DB.prepare("INSERT INTO upload_chunks(upload_id,node_id,chunk_index,asset_id,asset_name,size_bytes) VALUES (?,?,?,?,?,?)")
        .bind(uploadId, node.id, index, Number(uploaded.asset.id), assetName, data.byteLength).run();
      await env.MEDIA_DB.prepare("UPDATE upload_targets SET uploaded_chunks=uploaded_chunks+1 WHERE upload_id=? AND node_id=?")
        .bind(uploadId, node.id).run();
      await env.MEDIA_DB.prepare("UPDATE storage_nodes SET asset_count=asset_count+1,last_used_at=?,rate_remaining=?,rate_reset_at=?,last_error=NULL WHERE id=?")
        .bind(new Date().toISOString(), uploaded.rate.remaining, uploaded.rate.reset, node.id).run();
      results.push({ nodeId: node.id, ok: true });
    } catch (error) {
      await recordNodeFailure(env, node, error);
      await env.MEDIA_DB.prepare("UPDATE upload_targets SET state='failed',error=? WHERE upload_id=? AND node_id=?")
        .bind(text(error.message, 300), uploadId, node.id).run();
      results.push({ nodeId: node.id, ok: false, error: text(error.message, 200) });
    }
  }
  if (!results.some(item => item.ok)) return fail("CHUNK_STORAGE_FAILED", "Не удалось сохранить часть ни на одном узле.", 502, { results: results });
  return json({ ok: true, uploadId: uploadId, chunk: index, storedOn: results.filter(item => item.ok).length, results: results });
}
async function completeUpload(env, uploadId) {
  const upload = await dbFirst(env, "SELECT * FROM upload_sessions WHERE id=? AND state='uploading'", uploadId);
  if (!upload) return fail("UPLOAD_NOT_FOUND", "Сессия загрузки не найдена.", 404);
  const targets = await dbAll(env, "SELECT node_id,COUNT(*) AS chunks FROM upload_chunks WHERE upload_id=? GROUP BY node_id", uploadId);
  const completeNodes = targets.filter(item => Number(item.chunks) === Number(upload.chunk_count));
  if (!completeNodes.length) return fail("UPLOAD_NOT_REPLICATED", "Ни один узел не получил все части файла. Загрузка не опубликована.", 409);
  const replicas = completeNodes.length;
  await env.MEDIA_DB.prepare(
    "INSERT INTO media_files (id,file_name,title,mime_type,category,size_bytes,chunk_size,chunk_count,uploaded_by,artist,album,uploaded_at,replica_count,state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
  ).bind(upload.id, upload.file_name, upload.title, upload.mime_type, upload.category, upload.size_bytes,
    upload.chunk_size, upload.chunk_count, upload.uploaded_by, upload.artist, upload.album, new Date().toISOString(), replicas, replicas >= 2 ? "available" : "degraded").run();
  for (const node of completeNodes) {
    await env.MEDIA_DB.prepare(
      "INSERT INTO media_chunks(file_id,node_id,chunk_index,asset_id,asset_name,size_bytes) SELECT ?,node_id,chunk_index,asset_id,asset_name,size_bytes FROM upload_chunks WHERE upload_id=? AND node_id=?"
    ).bind(upload.id, uploadId, node.node_id).run();
  }
  await env.MEDIA_DB.prepare("UPDATE upload_sessions SET state='completed',completed_at=? WHERE id=?")
    .bind(new Date().toISOString(), uploadId).run();
  return json({ ok: true, file: {
    id: upload.id, fileName: upload.file_name, title: upload.title, mimeType: upload.mime_type, category: upload.category,
    sizeBytes: upload.size_bytes, replicaCount: replicas, state: replicas >= 2 ? "available" : "degraded",
    uploadedAt: new Date().toISOString()
  }, warning: replicas < 2 ? "Файл сохранён в одной копии: добавь ещё один активный токен для автоматической репликации." : null }, 201);
}
async function listFiles(env, url) {
  const category = url.searchParams.get("category") || "all";
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 50)));
  const rows = category === "all"
    ? await dbAll(env, "SELECT * FROM media_files ORDER BY uploaded_at DESC LIMIT ?", limit)
    : await dbAll(env, "SELECT * FROM media_files WHERE category=? ORDER BY uploaded_at DESC LIMIT ?", category, limit);
  return json({ ok: true, files: rows.map(row => ({
    id: row.id, fileName: row.file_name, title: row.title, mimeType: row.mime_type, category: row.category,
    sizeBytes: Number(row.size_bytes), uploadedBy: row.uploaded_by, uploadedAt: row.uploaded_at, artist: row.artist || "", album: row.album || "", storage: "github-pool",
    replicaCount: Number(row.replica_count), state: row.state
  })) });
}
async function getAssetBytes(env, file, chunkIndex) {
  const locations = await dbAll(env,
    "SELECT c.asset_id,c.asset_name,c.size_bytes,n.* FROM media_chunks c JOIN storage_nodes n ON n.id=c.node_id WHERE c.file_id=? AND c.chunk_index=? ORDER BY CASE WHEN n.status='active' THEN 0 ELSE 1 END, n.priority ASC, COALESCE(n.last_used_at,'') ASC",
    file.id, chunkIndex);
  let lastError = null;
  for (const node of locations) {
    try {
      const token = await nodeToken(env, node);
      const response = await fetch(GH_API + repoPath(node.repo_owner, node.repo_name, "/releases/assets/" + node.asset_id), {
        method: "GET",
        headers: headers(token, "application/octet-stream"),
        redirect: "follow",
        signal: AbortSignal.timeout(60000)
      });
      if (!response.ok) {
        const error = Object.assign(new Error("GitHub asset download HTTP " + response.status), { status: response.status });
        throw error;
      }
      const bytes = await response.arrayBuffer();
      await env.MEDIA_DB.prepare("UPDATE storage_nodes SET last_used_at=?,last_error=NULL WHERE id=?")
        .bind(new Date().toISOString(), node.id).run();
      return new Uint8Array(bytes);
    } catch (error) {
      lastError = error;
      await recordNodeFailure(env, node, error);
    }
  }
  throw lastError || new Error("NO_REPLICA_AVAILABLE");
}
async function streamFile(request, env, fileId) {
  const file = await dbFirst(env, "SELECT * FROM media_files WHERE id=?", fileId);
  if (!file) return fail("FILE_NOT_FOUND", "Файл не найден.", 404);
  const range = parseByteRange(request.headers.get("Range"), Number(file.size_bytes));
  if (!range) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + file.size_bytes, "Accept-Ranges": "bytes" } });
  const firstChunk = Math.floor(range.start / Number(file.chunk_size));
  const lastChunk = Math.floor(range.end / Number(file.chunk_size));
  let next = firstChunk;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        if (next > lastChunk) { controller.close(); return; }
        const index = next++;
        const bytes = await getAssetBytes(env, file, index);
        const chunkStart = index * Number(file.chunk_size);
        const from = Math.max(0, range.start - chunkStart);
        const to = Math.min(bytes.byteLength, range.end - chunkStart + 1);
        controller.enqueue(bytes.slice(from, to));
      } catch (error) {
        controller.error(error);
      }
    }
  });
  const responseHeaders = new Headers({
    "Content-Type": file.mime_type || "application/octet-stream",
    "Content-Length": String(range.length),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Disposition": "inline; filename=\"" + safeMediaName(file.file_name) + "\"",
    "X-LEDERG-Replicas": String(file.replica_count)
  });
  if (range.partial) responseHeaders.set("Content-Range", "bytes " + range.start + "-" + range.end + "/" + file.size_bytes);
  return new Response(stream, { status: range.partial ? 206 : 200, headers: responseHeaders });
}
async function deleteFile(env, fileId, actor, role) {
  const file = await dbFirst(env, "SELECT * FROM media_files WHERE id=?", fileId);
  if (!file) return fail("FILE_NOT_FOUND", "Файл не найден.", 404);
  if (String(role).toLowerCase() !== "owner" && String(role).toLowerCase() !== "admin" && file.uploaded_by !== actor) {
    return fail("DELETE_FORBIDDEN", "Удалять можно только свои файлы.", 403);
  }
  const chunks = await dbAll(env, "SELECT * FROM media_chunks WHERE file_id=? ORDER BY node_id,chunk_index", fileId);
  const grouped = new Map();
  for (const chunk of chunks) {
    if (!grouped.has(chunk.node_id)) grouped.set(chunk.node_id, []);
    grouped.get(chunk.node_id).push(chunk);
  }
  for (const [nodeId, entries] of grouped) {
    const node = await dbFirst(env, "SELECT * FROM storage_nodes WHERE id=?", nodeId);
    if (!node) continue;
    try {
      const token = await nodeToken(env, node);
      for (const item of entries) {
        await gh(token, repoPath(node.repo_owner, node.repo_name, "/releases/assets/" + item.asset_id), { method: "DELETE" }).catch(error => {
          if (error.status !== 404) throw error;
        });
      }
    } catch (error) { await recordNodeFailure(env, node, error); }
  }
  await env.MEDIA_DB.prepare("DELETE FROM media_chunks WHERE file_id=?").bind(fileId).run();
  await env.MEDIA_DB.prepare("DELETE FROM media_files WHERE id=?").bind(fileId).run();
  return json({ ok: true, deleted: fileId });
}
async function internalFetch(request, env) {
  if (!sameSecret(request.headers.get("X-LEDERG-MEDIA-GATEWAY"), env.INTERNAL_GATEWAY_SECRET)) {
    return fail("GATEWAY_REJECTED", "Internal gateway authorization failed.", 403);
  }
  if (!env.MEDIA_DB || !env.MEDIA_ENCRYPTION_KEY) return fail("MEDIA_NOT_CONFIGURED", "Media storage bindings are missing.", 503);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/internal/, "") || "/";
  const actor = text(request.headers.get("X-LEDERG-ACTOR") || "unknown", 100);
  const role = text(request.headers.get("X-LEDERG-ROLE") || "user", 30).toLowerCase();
  const isAdmin = role === "owner" || role === "admin";
  if (path === "/nodes" && request.method === "GET") return isAdmin ? listNodes(env) : fail("ADMIN_REQUIRED", "Admin role required.", 403);
  if (path === "/nodes" && request.method === "POST") return isAdmin ? connectNode(request, env, actor) : fail("ADMIN_REQUIRED", "Admin role required.", 403);
  const nodeMatch = path.match(/^\/nodes\/([0-9a-f-]{36})(?:\/(check|toggle))?$/i);
  if (nodeMatch) {
    if (!isAdmin) return fail("ADMIN_REQUIRED", "Admin role required.", 403);
    const id = nodeMatch[1], action = nodeMatch[2] || "";
    if (!action && request.method === "DELETE") return deleteNode(env, id);
    if (action === "check" && request.method === "POST") return checkNode(env, id);
    if (action === "toggle" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      return toggleNode(env, id, body.enabled === true);
    }
  }
  if (path === "/uploads" && request.method === "POST") return startUpload(request, env, actor);
  const chunkMatch = path.match(/^\/uploads\/([0-9a-f-]{36})\/chunks\/([0-9]+)$/i);
  if (chunkMatch && request.method === "PUT") return uploadChunk(request, env, chunkMatch[1], Number(chunkMatch[2]));
  const completeMatch = path.match(/^\/uploads\/([0-9a-f-]{36})\/complete$/i);
  if (completeMatch && request.method === "POST") return completeUpload(env, completeMatch[1]);
  if (path === "/files" && request.method === "GET") return listFiles(env, url);
  const streamMatch = path.match(/^\/files\/([0-9a-f-]{36})\/stream$/i);
  if (streamMatch && (request.method === "GET" || request.method === "HEAD")) {
    if (request.method === "HEAD") {
      const file = await dbFirst(env, "SELECT * FROM media_files WHERE id=?", streamMatch[1]);
      return file ? new Response(null, { status: 200, headers: { "Content-Type": file.mime_type, "Content-Length": String(file.size_bytes), "Accept-Ranges": "bytes" } }) : fail("FILE_NOT_FOUND", "Файл не найден.", 404);
    }
    return streamFile(request, env, streamMatch[1]);
  }
  const fileMatch = path.match(/^\/files\/([0-9a-f-]{36})$/i);
  if (fileMatch && request.method === "DELETE") return deleteFile(env, fileMatch[1], actor, role);
  return fail("NOT_FOUND", "LEDERG media route not found.", 404);
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (new URL(request.url).pathname === "/health") return json({ ok: true, service: "LEDERG MEDIA STORE", version: "1.0.0" });
    try { return await internalFetch(request, env); }
    catch (error) { return fail("MEDIA_INTERNAL_ERROR", text(error && error.message || error, 350), 500); }
  }
};