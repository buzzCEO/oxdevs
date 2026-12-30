import test from "node:test";
import assert from "node:assert";
import { createHandler } from "../netlify/functions/builtbybit-callback.mjs";

test("callback rejects a browser that did not start the link", async () => {
  let reads = 0;
  const handler = createHandler({
    env: { SITE_URL: "https://x.test", BUILTBYBIT_CLIENT_ID: "a", BUILTBYBIT_CLIENT_SECRET: "b", BUILTBYBIT_REDIRECT_URI: "c" },
    getStoreImpl: () => ({ get: async () => { reads++; return null; }, delete: async () => {} })
  });
  const state = "a".repeat(64), url = "https://x.test/api/builtbybit/callback?code=1&state=" + state;
  await handler(new Request(url));
  assert.equal(reads, 0);
  await handler(new Request(url, { headers: { cookie: "bb_state=" + state } }));
  assert.equal(reads, 1);
});
