import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { appJwt, installationToken } from "../src/ghapp.js";

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
test("the app's JWT is signed with its key and lasts under ten minutes", () => {
  const [h, b, sig] = appJwt(42, privateKey, 1_000_000).split(".");
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${b}`), publicKey, Buffer.from(sig, "base64url")));
  assert.deepEqual(JSON.parse(Buffer.from(b, "base64url")), { iat: 999_940, exp: 1_000_540, iss: "42" });
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });
  assert.ok(!crypto.verify("RSA-SHA256", Buffer.from(`${h}.${b}`), other.publicKey, Buffer.from(sig, "base64url")), "another key doesn't verify it");
});
test("asks GitHub for this installation's token and says why when it can't", async () => {
  let asked;
  const ok = async (url, o) => { asked = [url, o.method, o.headers.Authorization.split(".").length]; return { ok: true, status: 201, json: async () => ({ token: "ghs_x" }) }; };
  assert.equal(await installationToken({ appId: 1, installationId: 99, pem: privateKey }, { fetch: ok }), "ghs_x");
  assert.deepEqual(asked, ["https://api.github.com/app/installations/99/access_tokens", "POST", 3]);
  const no = async () => ({ ok: false, status: 401, json: async () => ({ message: "A JSON web token could not be decoded" }) });
  await assert.rejects(installationToken({ appId: 1, installationId: 99, pem: privateKey }, { fetch: no }), /401 A JSON web token/);
  await assert.rejects(installationToken({ appId: "x", installationId: 99, pem: privateKey }, { fetch: ok }), /numeric/);
});
