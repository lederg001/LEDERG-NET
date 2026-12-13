import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MEDIA_UPLOAD_BYTES,
  MAX_MEDIA_STORAGE_TOKENS,
  normalizeMediaUpload,
  createMediaRepositoryName,
  buildMediaRepositoryPayload,
  chooseMediaStorage,
  sanitizeMediaItem,
  resolveReleaseUploadUrl
} from "../workers/ledergtube-media.mjs";

test("accepts a supported video and normalizes its metadata", () => {
  const media = normalizeMediaUpload({
    filename: "My Holiday Clip.mp4",
    title: "  Лето  ",
    description: "  First trip  ",
    kind: "video",
    contentType: "video/mp4",
    size: 12_345
  });
  assert.equal(media.kind, "video");
  assert.equal(media.filename, "My_Holiday_Clip.mp4");
  assert.equal(media.title, "Лето");
  assert.equal(media.description, "First trip");
  assert.equal(media.contentType, "video/mp4");
  assert.equal(media.size, 12_345);
});

test("accepts supported audio formats and keeps video/audio namespaces separate", () => {
  const audio = normalizeMediaUpload({
    filename: "track.m4a",
    title: "",
    description: "",
    kind: "audio",
    contentType: "audio/mp4",
    size: 512
  });
  assert.equal(audio.kind, "audio");
  assert.equal(audio.title, "track");
  assert.equal(audio.contentType, "audio/mp4");
  assert.throws(() => normalizeMediaUpload({
    filename: "track.mp4",
    kind: "audio",
    contentType: "video/mp4",
    size: 512
  }), /MEDIA_KIND_MISMATCH/);
});

test("rejects unsupported extensions and mismatched MIME types", () => {
  assert.throws(() => normalizeMediaUpload({
    filename: "payload.exe", kind: "video", contentType: "application/octet-stream", size: 50
  }), /MEDIA_TYPE_UNSUPPORTED/);
  assert.throws(() => normalizeMediaUpload({
    filename: "clip.mp4", kind: "video", contentType: "text/html", size: 50
  }), /MEDIA_MIME_MISMATCH/);
});

test("enforces positive size and the bounded Worker upload limit", () => {
  assert.equal(MAX_MEDIA_UPLOAD_BYTES, 90 * 1024 * 1024);
  assert.throws(() => normalizeMediaUpload({
    filename: "empty.mp4", kind: "video", contentType: "video/mp4", size: 0
  }), /MEDIA_SIZE_INVALID/);
  assert.throws(() => normalizeMediaUpload({
    filename: "large.mp4", kind: "video", contentType: "video/mp4", size: MAX_MEDIA_UPLOAD_BYTES + 1
  }), /MEDIA_TOO_LARGE/);
});

test("traversal-like filenames are reduced to a safe basename", () => {
  const media = normalizeMediaUpload({
    filename: "../../folder/clip name.webm",
    kind: "video",
    contentType: "video/webm",
    size: 50
  });
  assert.equal(media.filename, "clip_name.webm");
  assert.ok(!media.filename.includes(".."));
  assert.ok(!media.filename.includes("/"));
});

test("creates a safe public media repository name and explicit repository settings", () => {
  const name = createMediaRepositoryName("20261213", "A1B2C3D4");
  assert.equal(name, "ledergtube-media-20261213-a1b2c3d4");
  assert.match(name, /^[a-z0-9-]{1,100}$/);
  const payload = buildMediaRepositoryPayload(name);
  assert.equal(payload.name, name);
  assert.equal(payload.private, false);
  assert.equal(payload.auto_init, true);
  assert.equal(payload.has_issues, false);
  assert.equal(payload.has_projects, false);
  assert.equal(payload.has_wiki, false);
  assert.match(payload.homepage, /services\/ledergtube/);
  assert.equal(MAX_MEDIA_STORAGE_TOKENS, 8);
});

test("selects the least-used active GitHub storage shard deterministically", () => {
  const selected = chooseMediaStorage([
    { id: "busy", status: "active", encryptedToken: { iv: "iv", cipher: "cipher" }, uploadCount: 20, lastUsedAt: "2026-12-13T10:00:00Z" },
    { id: "paused", status: "paused", uploadCount: 0, lastUsedAt: null },
    { id: "idle", status: "active", encryptedToken: { iv: "iv", cipher: "cipher" }, uploadCount: 2, lastUsedAt: "2026-12-13T09:00:00Z" },
    { id: "fresh", status: "active", encryptedToken: { iv: "iv", cipher: "cipher" }, uploadCount: 2, lastUsedAt: null }
  ]);
  assert.equal(selected.id, "fresh");
  assert.equal(chooseMediaStorage([{ id: "paused", status: "paused" }]), null);
});

test("public media DTO never exposes storage credentials or internal release identifiers", () => {
  const item = sanitizeMediaItem({
    id: "video-1",
    kind: "video",
    title: "Demo",
    description: "Public clip",
    contentType: "video/mp4",
    size: 123,
    downloadUrl: "https://github.com/example/media/releases/download/v1/demo.mp4",
    repository: "owner/ledergtube-media-demo",
    repositoryUrl: "https://github.com/owner/ledergtube-media-demo",
    releaseId: 12345,
    assetId: 67890,
    tokenId: "secret-shard",
    encryptedToken: { iv: "private", cipher: "private" },
    createdAt: "2026-12-13T10:00:00Z",
    uploadedBy: "tester"
  });
  assert.equal(item.id, "video-1");
  assert.equal(item.downloadUrl, "https://github.com/example/media/releases/download/v1/demo.mp4");
  assert.equal("tokenId" in item, false);
  assert.equal("encryptedToken" in item, false);
  assert.equal("releaseId" in item, false);
  assert.equal("assetId" in item, false);
});

test("release asset upload URL is restricted to the matching GitHub uploads host and repository", () => {
  const valid = resolveReleaseUploadUrl(
    "https://uploads.github.com/repos/octocat/ledergtube-media-a1/releases/123/assets{?name,label}",
    "clip.mp4",
    "octocat",
    "ledergtube-media-a1"
  );
  assert.equal(valid, "https://uploads.github.com/repos/octocat/ledergtube-media-a1/releases/123/assets?name=clip.mp4");
  assert.throws(() => resolveReleaseUploadUrl(
    "https://attacker.example/repos/octocat/ledergtube-media-a1/releases/123/assets{?name,label}",
    "clip.mp4",
    "octocat",
    "ledergtube-media-a1"
  ), /MEDIA_UPLOAD_URL_REJECTED/);
  assert.throws(() => resolveReleaseUploadUrl(
    "https://uploads.github.com/repos/octocat/other/releases/123/assets{?name,label}",
    "clip.mp4",
    "octocat",
    "ledergtube-media-a1"
  ), /MEDIA_UPLOAD_URL_REJECTED/);
});
