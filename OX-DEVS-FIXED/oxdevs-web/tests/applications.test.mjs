import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../netlify/functions/applications.mjs";

const valid = {
  name: "Test Creator",
  discord: "test_creator",
  email: "creator@example.com",
  portfolio: "https://example.com/portfolio",
  category: "Scripting",
  description: "I create polished Roblox gameplay systems and tools for development teams.",
  preview: "https://example.com/work"
};
const post = body => new Request("https://example.test/api/applications", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
});

test("rejects non-POST requests", async () => {
  const handler = createHandler({ projectId: "test", apiKey: "key", fetchImpl: async () => new Response("", { status: 200 }) });
  assert.equal((await handler(new Request("https://example.test/api/applications"))).status, 405);
});
test("rejects missing configuration", async () => {
  const handler = createHandler({ projectId: "", apiKey: "", fetchImpl: async () => new Response("", { status: 200 }) });
  assert.equal((await handler(post(valid))).status, 503);
});
test("rejects invalid email and unsafe URLs without writing", async () => {
  let writes = 0;
  const handler = createHandler({ projectId: "test", apiKey: "key", fetchImpl: async () => { writes++; return new Response("", { status: 200 }); } });
  assert.equal((await handler(post({ ...valid, email: "not-an-email" }))).status, 400);
  assert.equal((await handler(post({ ...valid, preview: "javascript:alert(1)" }))).status, 400);
  assert.equal(writes, 0);
});
test("honey-pot is acknowledged but not stored", async () => {
  let writes = 0;
  const handler = createHandler({ projectId: "test", apiKey: "key", fetchImpl: async () => { writes++; return new Response("", { status: 200 }); } });
  assert.equal((await handler(post({ ...valid, website: "spam" }))).status, 202);
  assert.equal(writes, 0);
});
test("stores a valid application as pending", async () => {
  let payload;
  const handler = createHandler({
    projectId: "test", apiKey: "key",
    fetchImpl: async (_url, options) => { payload = JSON.parse(options.body); return new Response("{}", { status: 200 }); }
  });
  const response = await handler(post(valid));
  assert.equal(response.status, 201);
  assert.equal(payload.fields.status.stringValue, "pending");
  assert.equal(payload.fields.name.stringValue, valid.name);
  assert.ok(payload.fields.createdAt.timestampValue);
});
test("surfaces Firestore failures without claiming success", async () => {
  const handler = createHandler({ projectId: "test", apiKey: "key", fetchImpl: async () => new Response("", { status: 403 }) });
  assert.equal((await handler(post(valid))).status, 502);
});
