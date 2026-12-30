import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../netlify/functions/files.mjs";

const PROJECT = "oxdevs-test-project";
const now = Math.floor(Date.now() / 1000);
function makeToken(uid, extra = {}) {
  const payload = {
    sub: uid, user_id: uid, aud: PROJECT,
    iss: "https://securetoken.google.com/" + PROJECT,
    exp: now + 3600, email: uid + "@example.com", email_verified: true, ...extra
  };
  return "e30." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".signature";
}
function fixture() {
  const data = new Map();
  let orderStatus = "verified";
  let orderOwner = "buyer";
  const store = {
    async set(key, value, options) { data.set(key, { data: value, metadata: options.metadata }); },
    async getWithMetadata(key) { return data.get(key) || null; }
  };
  const fetchImpl = async (url, options) => {
    const token = options.headers.authorization.slice(7);
    const uid = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
    if (url.includes("/admins/")) return new Response("", { status: uid === "admin" ? 200 : 403 });
    if (url.includes("/orders/")) {
      if (uid !== orderOwner && uid !== "admin") return new Response("", { status: 403 });
      return new Response(JSON.stringify({ fields: {
        status: { stringValue: orderStatus },
        file: { stringValue: "a-unique-opaque-file-key-1234" },
        fileName: { stringValue: "example.zip" }
      }}), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("", { status: 404 });
  };
  return { data, store, fetchImpl, setOrderStatus(v) { orderStatus = v; }, setOrderOwner(v) { orderOwner = v; } };
}
function request(path, token, method = "GET", body) {
  const headers = token ? { authorization: "Bearer " + token } : {};
  if (body !== undefined) headers["content-type"] = "application/octet-stream";
  return new Request("https://example.test/api/files" + path, {
    method, headers, body: body === undefined ? undefined : body
  });
}

test("rejects missing authentication", async () => {
  const f = fixture();
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: PROJECT });
  assert.equal((await handler(request("?order=order_1", null))).status, 401);
});
test("rejects expired and wrong-project tokens", async () => {
  const f = fixture();
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: PROJECT });
  assert.equal((await handler(request("?order=order_1", makeToken("buyer", { exp: now - 10 })))).status, 401);
  assert.equal((await handler(request("?order=order_1", makeToken("buyer", { aud: "other" })))).status, 401);
});
test("rejects unsupported methods and malformed order identifiers", async () => {
  const f = fixture();
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: PROJECT });
  assert.equal((await handler(request("?order=order_1", makeToken("buyer"), "PUT"))).status, 405);
  assert.equal((await handler(request("?order=../private", makeToken("buyer")))).status, 400);
});
test("only founders can upload valid bounded chunks", async () => {
  const f = fixture();
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: PROJECT });
  const key = "a-unique-opaque-file-key-1234";
  assert.equal((await handler(request("?key=" + key + "&part=0&parts=1", makeToken("buyer"), "POST", "abc"))).status, 403);
  assert.equal((await handler(request("?key=../bad&part=0&parts=1", makeToken("admin"), "POST", "abc"))).status, 400);
  assert.equal((await handler(request("?key=" + key + "&part=2&parts=1", makeToken("admin"), "POST", "abc"))).status, 400);
  const response = await handler(request("?key=" + key + "&part=0&parts=1", makeToken("admin"), "POST", "abc"));
  assert.equal(response.status, 200);
  assert.equal(f.data.get(key + ".0").metadata.parts, 1);
});
test("only verified order owners can retrieve protected file parts", async () => {
  const f = fixture();
  const key = "a-unique-opaque-file-key-1234";
  await f.store.set(key + ".0", new Uint8Array([1, 2, 3]), { metadata: { parts: 2 } });
  await f.store.set(key + ".1", new Uint8Array([4, 5]), { metadata: { parts: 2 } });
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: PROJECT });
  const buyer = makeToken("buyer");
  assert.equal((await handler(request("?order=order_1&part=0", makeToken("stranger")))).status, 403);
  const response = await handler(request("?order=order_1&part=0", buyer));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-parts"), "2");
  assert.match(response.headers.get("content-disposition"), /example\.zip/);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);
  assert.equal((await handler(request("?order=order_1&part=2", buyer))).status, 404);
  f.setOrderStatus("pending");
  assert.equal((await handler(request("?order=order_1&part=0", buyer))).status, 403);
});
test("returns a configuration error when Firebase project is missing", async () => {
  const f = fixture();
  const handler = createHandler({ getStoreImpl: () => f.store, fetchImpl: f.fetchImpl, projectId: "" });
  assert.equal((await handler(request("?order=order_1", makeToken("buyer")))).status, 503);
});
