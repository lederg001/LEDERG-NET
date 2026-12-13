const encoder = new TextEncoder();
const RSA_ENCRYPTION_ALGORITHM_IDENTIFIER = new Uint8Array([
  0x30, 0x0d,
  0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
  0x05, 0x00
]);

function base64UrlEncode(bytes) {
  let binary = "";
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let offset = 0; offset < array.length; offset += 0x8000) {
    binary += String.fromCharCode(...array.subarray(offset, Math.min(offset + 0x8000, array.length)));
  }
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeDerLength(length) {
  if (!Number.isInteger(length) || length < 0) throw new Error("GITHUB_APP_PRIVATE_KEY_FORMAT");
  if (length < 0x80) return new Uint8Array([length]);
  const octets = [];
  let remaining = length;
  while (remaining > 0) {
    octets.unshift(remaining & 0xff);
    remaining = Math.floor(remaining / 256);
  }
  return new Uint8Array([0x80 | octets.length, ...octets]);
}

function derTlv(tag, value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  const length = encodeDerLength(bytes.length);
  const output = new Uint8Array(1 + length.length + bytes.length);
  output[0] = tag;
  output.set(length, 1);
  output.set(bytes, 1 + length.length);
  return output;
}

function concatenate(...parts) {
  const arrays = parts.map(value => value instanceof Uint8Array ? value : new Uint8Array(value));
  const size = arrays.reduce((sum, item) => sum + item.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const array of arrays) {
    output.set(array, offset);
    offset += array.length;
  }
  return output;
}

function wrapRsaPkcs1AsPkcs8(pkcs1) {
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  const privateKey = derTlv(0x04, pkcs1);
  return derTlv(0x30, concatenate(version, RSA_ENCRYPTION_ALGORITHM_IDENTIFIER, privateKey));
}

export function pemToPkcs8Bytes(pem) {
  const source = String(pem || "").trim();
  const match = source.match(/^-----BEGIN (RSA )?PRIVATE KEY-----\s*([A-Za-z0-9+/=\r\n]+)\s*-----END (?:RSA )?PRIVATE KEY-----$/);
  if (!match) throw new Error("GITHUB_APP_PRIVATE_KEY_FORMAT");
  const encoded = match[2].replace(/\s+/g, "");
  if (!encoded || encoded.length > 24000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error("GITHUB_APP_PRIVATE_KEY_FORMAT");
  }
  let binary;
  try { binary = atob(encoded); } catch { throw new Error("GITHUB_APP_PRIVATE_KEY_FORMAT"); }
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (bytes.length < 512 || bytes.length > 16000) throw new Error("GITHUB_APP_PRIVATE_KEY_FORMAT");
  return match[1] ? wrapRsaPkcs1AsPkcs8(bytes) : bytes;
}

export function parseGitHubAppCredentials(input = {}) {
  const appId = String(input.appId || "").trim();
  const installationId = String(input.installationId || "").trim();
  const privateKeyPem = String(input.privateKeyPem || "").trim();
  if (!/^\d{1,12}$/.test(appId) || !/^\d{1,20}$/.test(installationId) ||
      privateKeyPem.length < 500 || privateKeyPem.length > 18000 ||
      !/^-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(privateKeyPem)) {
    throw new Error("GITHUB_APP_CREDENTIALS_INVALID");
  }
  return { appId, installationId, privateKeyPem };
}

export async function createGitHubAppJwt(options = {}) {
  const appId = String(options.appId || "").trim();
  if (!/^\d{1,12}$/.test(appId)) throw new Error("GITHUB_APP_ID_INVALID");
  const nowSeconds = Number(options.nowSeconds ?? Math.floor(Date.now() / 1000));
  if (!Number.isFinite(nowSeconds) || nowSeconds <= 0) throw new Error("GITHUB_APP_CLOCK_INVALID");
  const cryptoProvider = options.cryptoProvider || globalThis.crypto;
  if (!cryptoProvider?.subtle) throw new Error("GITHUB_APP_CRYPTO_UNAVAILABLE");

  const header = base64UrlEncode(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64UrlEncode(encoder.encode(JSON.stringify({
    iat: Math.floor(nowSeconds) - 60,
    exp: Math.floor(nowSeconds) + 540,
    iss: appId
  })));
  const signingInput = header + "." + claims;
  const keyBytes = pemToPkcs8Bytes(options.privateKeyPem);
  let privateKey;
  try {
    privateKey = await cryptoProvider.subtle.importKey(
      "pkcs8",
      keyBytes,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
  } catch {
    throw new Error("GITHUB_APP_PRIVATE_KEY_INVALID");
  }
  const signature = await cryptoProvider.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    encoder.encode(signingInput)
  );
  return signingInput + "." + base64UrlEncode(signature);
}

export async function requestGitHubInstallationToken(options = {}) {
  const appId = String(options.appId || "").trim();
  const installationId = String(options.installationId || "").trim();
  const repository = String(options.repository || "LEDERG-NET").trim();
  if (!/^\d{1,12}$/.test(appId) || !/^\d{1,20}$/.test(installationId) ||
      !/^[A-Za-z0-9._-]{1,100}$/.test(repository)) {
    throw new Error("GITHUB_APP_CREDENTIALS_INVALID");
  }
  const jwt = await createGitHubAppJwt({
    appId,
    privateKeyPem: options.privateKeyPem,
    nowSeconds: options.nowSeconds,
    cryptoProvider: options.cryptoProvider
  });
  const fetcher = options.fetcher || fetch;
  const endpoint = "https://api.github.com/app/installations/" + installationId + "/access_tokens";
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + jwt,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "LEDERG-NET-GitHub-App"
    },
    body: JSON.stringify({
      repositories: [repository],
      permissions: {
        contents: "write",
        pull_requests: "write"
      }
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15000)
  });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const detail = String(data?.message || "GitHub rejected the app installation request").slice(0, 220);
    const error = new Error("GITHUB_APP_TOKEN_HTTP_" + response.status + ": " + detail);
    error.status = response.status;
    throw error;
  }
  const token = String(data?.token || "");
  const expiresAt = String(data?.expires_at || "");
  const expiryMs = Date.parse(expiresAt);
  const nowMs = Number(options.nowSeconds ?? Math.floor(Date.now() / 1000)) * 1000;
  const permissions = data?.permissions && typeof data.permissions === "object" ? data.permissions : {};
  const allowedPermissions = { contents: "write", pull_requests: "write", metadata: "read" };
  const permissionEntries = Object.entries(permissions);
  if (!/^ghs_[A-Za-z0-9_]{20,}$/.test(token) || !Number.isFinite(expiryMs) ||
      expiryMs <= nowMs || expiryMs > nowMs + 62 * 60 * 1000 ||
      permissions.contents !== "write" || permissions.pull_requests !== "write" ||
      permissionEntries.some(([name, level]) => allowedPermissions[name] !== level)) {
    throw new Error("GITHUB_APP_PERMISSION_SCOPE_INVALID");
  }
  return {
    token,
    expiresAt,
    permissions: Object.fromEntries(permissionEntries)
  };
}
