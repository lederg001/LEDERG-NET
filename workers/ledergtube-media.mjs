export const MAX_MEDIA_UPLOAD_BYTES = 90 * 1024 * 1024;
export const MAX_MEDIA_STORAGE_TOKENS = 8;

const MEDIA_TYPES = Object.freeze({
  mp4: { kind: "video", mime: "video/mp4" },
  webm: { kind: "video", mime: "video/webm" },
  mp3: { kind: "audio", mime: "audio/mpeg" },
  m4a: { kind: "audio", mime: "audio/mp4" },
  aac: { kind: "audio", mime: "audio/aac" },
  ogg: { kind: "audio", mime: "audio/ogg" },
  opus: { kind: "audio", mime: "audio/ogg" },
  wav: { kind: "audio", mime: "audio/wav" },
  flac: { kind: "audio", mime: "audio/flac" }
});

function boundedText(value, maximum) {
  return String(value || "").trim().replace(/\u0000/g, "").slice(0, maximum);
}

export function normalizeMediaUpload(input = {}) {
  const rawName = String(input.filename || "").split(/[\\/]/).pop().normalize("NFKC");
  const extension = rawName.includes(".") ? rawName.split(".").pop().toLowerCase() : "";
  const type = MEDIA_TYPES[extension];
  if (!type) throw new Error("MEDIA_TYPE_UNSUPPORTED");
  const kind = String(input.kind || "").trim().toLowerCase();
  if (kind !== "video" && kind !== "audio") throw new Error("MEDIA_KIND_INVALID");
  if (type.kind !== kind) throw new Error("MEDIA_KIND_MISMATCH");

  const rawContentType = String(input.contentType || "").split(";")[0].trim().toLowerCase();
  const contentType = rawContentType === "audio/x-wav" ? "audio/wav" : rawContentType === "audio/x-flac" ? "audio/flac" : rawContentType;
  if (contentType !== type.mime) throw new Error("MEDIA_MIME_MISMATCH");

  const size = Number(input.size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error("MEDIA_SIZE_INVALID");
  if (size > MAX_MEDIA_UPLOAD_BYTES) throw new Error("MEDIA_TOO_LARGE");

  const safeBase = rawName
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/[ ]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100) || "media";
  const safeFilename = (safeBase + "." + extension).slice(0, 120);
  const title = boundedText(input.title, 120) || safeBase.replace(/_/g, " ");
  const description = boundedText(input.description, 4000);

  return { filename: safeFilename, extension, kind, contentType, size, title, description };
}

export function createMediaRepositoryName(datePart, suffix) {
  const date = String(datePart || "").toLowerCase().replace(/[^0-9]/g, "").slice(0, 8);
  const random = String(suffix || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  if (date.length !== 8 || random.length < 6) throw new Error("MEDIA_REPOSITORY_NAME_INVALID");
  return "ledergtube-media-" + date + "-" + random;
}

export function buildMediaRepositoryPayload(name) {
  const repositoryName = String(name || "");
  if (!/^ledergtube-media-[a-z0-9-]{8,40}$/.test(repositoryName)) {
    throw new Error("MEDIA_REPOSITORY_NAME_INVALID");
  }
  return {
    name: repositoryName,
    description: "Public media storage for LEDERGTUBE and LEDERG MUSIC.",
    homepage: "https://lederg-net.cc.cd/services/ledergtube/",
    private: false,
    auto_init: true,
    has_issues: false,
    has_projects: false,
    has_wiki: false
  };
}

export function chooseMediaStorage(storages) {
  const active = (Array.isArray(storages) ? storages : [])
    .filter(item => item && item.status === "active" && item.encryptedToken);
  active.sort((a, b) => {
    const count = Number(a.uploadCount || 0) - Number(b.uploadCount || 0);
    if (count) return count;
    const aTime = a.lastUsedAt ? Date.parse(a.lastUsedAt) || 0 : 0;
    const bTime = b.lastUsedAt ? Date.parse(b.lastUsedAt) || 0 : 0;
    if (aTime !== bTime) return aTime - bTime;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
  return active[0] || null;
}

export function sanitizeMediaItem(item = {}) {
  return {
    id: String(item.id || ""),
    kind: item.kind === "audio" ? "audio" : "video",
    title: boundedText(item.title, 120),
    description: boundedText(item.description, 4000),
    contentType: String(item.contentType || "").slice(0, 80),
    size: Math.max(0, Number(item.size || 0)),
    filename: String(item.filename || "").slice(0, 120),
    downloadUrl: String(item.downloadUrl || ""),
    repository: String(item.repository || ""),
    repositoryUrl: String(item.repositoryUrl || ""),
    createdAt: item.createdAt || null,
    uploadedBy: String(item.uploadedBy || "LEDERG user").slice(0, 100),
    artist: boundedText(item.artist, 100),
    album: boundedText(item.album, 100),
    duration: Math.max(0, Number(item.duration || 0)),
    coverUrl: String(item.coverUrl || ""),
    playUrl: String(item.downloadUrl || "")
  };
}

export function resolveReleaseUploadUrl(rawUrl, filename, owner, repository) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").replace(/\{\?name,label\}$/, ""));
  } catch {
    throw new Error("MEDIA_UPLOAD_URL_REJECTED");
  }
  const expectedPrefix = "/repos/" + encodeURIComponent(String(owner || "")) + "/" +
    encodeURIComponent(String(repository || "")) + "/releases/";
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "uploads.github.com" ||
    parsed.username ||
    parsed.password ||
    !parsed.pathname.startsWith(expectedPrefix) ||
    !/\/releases\/\d+\/assets$/.test(parsed.pathname)
  ) {
    throw new Error("MEDIA_UPLOAD_URL_REJECTED");
  }
  parsed.searchParams.set("name", String(filename || ""));
  return parsed.href;
}
