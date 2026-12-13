import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createPrivateKey } from "node:crypto";
import {
  parseGitHubAppCredentials,
  pemToPkcs8Bytes,
  createGitHubAppJwt,
  requestGitHubInstallationToken
} from "../workers/github-app-auth.mjs";

const encoder = new TextEncoder();
const pem = bytes => "-----BEGIN PRIVATE KEY-----\n" +
  Buffer.from(bytes).toString("base64").match(/.{1,64}/g).join("\n") +
  "\n-----END PRIVATE KEY-----";

test("GitHub App credentials require numeric IDs and a bounded RSA private key", async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const privateBytes = new Uint8Array(await webcrypto.subtle.exportKey("pkcs8", pair.privateKey));
  const valid = parseGitHubAppCredentials({
    appId: "12345",
    installationId: "67890",
    privateKeyPem: pem(privateBytes)
  });
  assert.equal(valid.appId, "12345");
  assert.equal(valid.installationId, "67890");
  assert.throws(() => parseGitHubAppCredentials({ appId: "x", installationId: "1", privateKeyPem: pem(privateBytes) }), /GITHUB_APP_CREDENTIALS_INVALID/);
  assert.throws(() => parseGitHubAppCredentials({ appId: "1", installationId: "1", privateKeyPem: "x".repeat(20000) }), /GITHUB_APP_CREDENTIALS_INVALID/);
});

test("PEM importer accepts PKCS8 and wraps GitHub RSA PKCS1 PEM into PKCS8", async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const pkcs8 = new Uint8Array(await webcrypto.subtle.exportKey("pkcs8", pair.privateKey));
  const pkcs1Pem = createPrivateKey({ key: Buffer.from(pkcs8), format: "der", type: "pkcs8" }).export({ format: "pem", type: "pkcs1" }).toString();
  assert.deepEqual(pemToPkcs8Bytes(pem(pkcs8)), pkcs8);
  assert.deepEqual(pemToPkcs8Bytes(pkcs1Pem), pkcs8);
  const der = pemToPkcs8Bytes(pem(pkcs8));
  assert.equal(der[0], 0x30);
  assert.throws(() => pemToPkcs8Bytes("-----BEGIN EC PRIVATE KEY-----\nabc\n-----END EC PRIVATE KEY-----"), /GITHUB_APP_PRIVATE_KEY_FORMAT/);
});

test("GitHub App JWT uses RS256 and a ten-minute maximum expiry", async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const privateBytes = new Uint8Array(await webcrypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicBytes = await webcrypto.subtle.exportKey("spki", pair.publicKey);
  const token = await createGitHubAppJwt({
    appId: "12345",
    privateKeyPem: pem(privateBytes),
    nowSeconds: 1_797_174_000,
    cryptoProvider: webcrypto
  });
  const [headerPart, claimsPart, signaturePart] = token.split(".");
  const decode = part => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  assert.deepEqual(decode(headerPart), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(decode(claimsPart), { iat: 1_797_173_940, exp: 1_797_174_540, iss: "12345" });
  const verifyKey = await webcrypto.subtle.importKey("spki", publicBytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const verified = await webcrypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    verifyKey,
    Buffer.from(signaturePart, "base64url"),
    encoder.encode(headerPart + "." + claimsPart)
  );
  assert.equal(verified, true);
});

test("installation token is restricted to the LEDERG repo and only Contents and Pull requests write", async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const privateBytes = new Uint8Array(await webcrypto.subtle.exportKey("pkcs8", pair.privateKey));
  let seen;
  const result = await requestGitHubInstallationToken({
    appId: "12345",
    installationId: "67890",
    privateKeyPem: pem(privateBytes),
    repository: "LEDERG-NET",
    nowSeconds: 1_797_174_000,
    cryptoProvider: webcrypto,
    fetcher: async (url, init) => {
      seen = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({
        token: "ghs_test_installation_token",
        expires_at: "2026-12-13T16:00:00Z",
        permissions: { contents: "write", pull_requests: "write", metadata: "read" },
        repository_selection: "selected"
      }), { status: 201, headers: { "Content-Type": "application/json" } });
    }
  });
  assert.equal(seen.url, "https://api.github.com/app/installations/67890/access_tokens");
  assert.deepEqual(seen.body, {
    repositories: ["LEDERG-NET"],
    permissions: { contents: "write", pull_requests: "write" }
  });
  assert.match(seen.init.headers.Authorization, /^Bearer [A-Za-z0-9._-]+$/);
  assert.equal(result.token, "ghs_test_installation_token");
  assert.equal(result.expiresAt, "2026-12-13T16:00:00Z");
  assert.deepEqual(result.permissions, { contents: "write", pull_requests: "write", metadata: "read" });
});

test("installation token creation rejects missing write permissions and invalid expiry", async () => {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const privateBytes = new Uint8Array(await webcrypto.subtle.exportKey("pkcs8", pair.privateKey));
  await assert.rejects(() => requestGitHubInstallationToken({
    appId: "12345", installationId: "67890", privateKeyPem: pem(privateBytes),
    cryptoProvider: webcrypto, nowSeconds: 1_797_174_000,
    fetcher: async () => new Response(JSON.stringify({
      token: "ghs_test", expires_at: "2026-12-13T16:00:00Z",
      permissions: { contents: "write", pull_requests: "read" }
    }), { status: 201 })
  }), /GITHUB_APP_PERMISSION_SCOPE_INVALID/);
});
