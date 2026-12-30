import test from "node:test";
import assert from "node:assert/strict";
import { createHandler as createWebhookHandler } from "../netlify/functions/builtbybit-webhook.mjs";
import {
  processPurchaseEvent, purchaseFingerprint, safeSecretEqual
} from "../netlify/functions/_lib/builtbybit-core.mjs";

const SECRET = "test-webhook-secret-that-is-long-enough-123456";
const event = {
  resourceId: "12345",
  buyerId: "67890",
  purchaseDate: "1790000000",
  purchaseTitle: "OX DEVS - Deluxe System",
  finalPrice: "9.99 USD",
  listPrice: "12.99 USD",
  buyerUsername: "buyer_test",
  resourceTitle: "Deluxe System",
  addonId: "",
  addonTitle: "",
  bundleId: "",
  bundleTitle: "",
  renewal: false,
  receivedAt: "2026-12-30T00:00:00.000Z"
};

function fakeDb({ linked = true, mapped = true } = {}) {
  const docs = new Map();
  if (mapped) docs.set("builtbybitResources/12345", {
    resourceId: "12345", productId: "product_1", productName: "Deluxe System",
    file: "opaque_protected_file_key_123456", fileName: "deluxe.zip", enabled: true
  });
  if (linked) docs.set("builtbybitLinks/67890", {
    uid: "firebase_buyer_uid", email: "buyer@example.com", username: "buyer_test"
  });
  return {
    docs,
    async getDocument(path) { return docs.get(path) || null; },
    async setDocument(path, value, options = {}) {
      if (options.createOnly && docs.has(path)) return false;
      docs.set(path, value);
      return true;
    },
    async listDocuments(path) {
      const prefix = path + "/";
      return [...docs.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ ...value, _id: key.slice(prefix.length) }));
    }
  };
}

function webhookRequest(body, method = "POST") {
  return new Request("https://oxdevs.example/api/builtbybit/webhook", {
    method,
    headers: { "content-type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined
  });
}

test("webhook secret comparison accepts exact secret and rejects changes", () => {
  assert.equal(safeSecretEqual(SECRET, SECRET), true);
  assert.equal(safeSecretEqual(SECRET, SECRET + "x"), false);
  assert.equal(safeSecretEqual(SECRET, ""), false);
});

test("purchase fingerprint is stable across webhook retries", () => {
  assert.equal(purchaseFingerprint(event), purchaseFingerprint({ ...event }));
  assert.notEqual(purchaseFingerprint(event), purchaseFingerprint({ ...event, finalPrice: "8.99 USD" }));
});

test("mapped purchase from a linked buyer creates one verified protected order", async () => {
  const db = fakeDb();
  const eventId = purchaseFingerprint(event);
  assert.equal(await processPurchaseEvent(db, eventId, event), "processed");
  const order = await db.getDocument("orders/" + eventId);
  assert.equal(order.status, "verified");
  assert.equal(order.uid, "firebase_buyer_uid");
  assert.equal(order.email, "buyer@example.com");
  assert.equal(order.file, "opaque_protected_file_key_123456");
  assert.equal(order.fileName, "deluxe.zip");
  assert.equal(order.source, "BuiltByBit");
  assert.equal(db.docs.get("builtbybitPurchaseEvents/" + eventId).status, "processed");

  assert.equal(await processPurchaseEvent(db, eventId, event), "processed");
  assert.equal([...db.docs.keys()].filter(key => key.startsWith("orders/")).length, 1);
});

test("purchase is queued when the buyer has not linked BuiltByBit yet", async () => {
  const db = fakeDb({ linked: false });
  const eventId = purchaseFingerprint(event);
  assert.equal(await processPurchaseEvent(db, eventId, event), "unlinked_buyer");
  assert.equal(db.docs.has("orders/" + eventId), false);
  assert.equal(db.docs.get("builtbybitPurchaseEvents/" + eventId).status, "unlinked_buyer");
});

test("addon and bundle purchases stay in manual review instead of receiving the parent resource file", async () => {
  const db = fakeDb();
  const variant = { ...event, addonId: "777" };
  const eventId = purchaseFingerprint(variant);
  assert.equal(await processPurchaseEvent(db, eventId, variant), "unsupported_purchase_variant");
  assert.equal(db.docs.has("orders/" + eventId), false);
  assert.equal(db.docs.get("builtbybitPurchaseEvents/" + eventId).status, "unsupported_purchase_variant");
});

test("purchase is held when its resource delivery mapping is missing", async () => {
  const db = fakeDb({ mapped: false });
  const eventId = purchaseFingerprint(event);
  assert.equal(await processPurchaseEvent(db, eventId, event), "unmapped_resource");
  assert.equal(db.docs.has("orders/" + eventId), false);
});

test("rejects invalid webhook secrets before accessing Firestore", async () => {
  let dbCreated = false;
  const handler = createWebhookHandler({
    env: { BUILTBYBIT_WEBHOOK_SECRET: SECRET },
    createDb: () => { dbCreated = true; return fakeDb(); }
  });
  const response = await handler(webhookRequest({ secret: "wrong", resource_id: "12345" }));
  assert.equal(response.status, 401);
  assert.equal(dbCreated, false);
});

test("rejects missing configuration and non-POST requests", async () => {
  const unconfigured = createWebhookHandler({ env: {} });
  assert.equal((await unconfigured(webhookRequest({}))).status, 503);
  const configured = createWebhookHandler({ env: { BUILTBYBIT_WEBHOOK_SECRET: SECRET } });
  assert.equal((await configured(webhookRequest({}, "GET"))).status, 405);
});

test("valid purchase webhook creates an automatic verified order", async () => {
  const db = fakeDb();
  const handler = createWebhookHandler({
    env: { BUILTBYBIT_WEBHOOK_SECRET: SECRET },
    createDb: () => db
  });
  const response = await handler(webhookRequest({
    secret: SECRET,
    resource_id: event.resourceId,
    resource_title: event.resourceTitle,
    buyer_id: event.buyerId,
    buyer_username: event.buyerUsername,
    purchase_title: event.purchaseTitle,
    renewal: "false",
    final_price: event.finalPrice,
    list_price: event.listPrice,
    purchase_date: event.purchaseDate
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "processed");
  assert.equal([...db.docs.keys()].filter(key => key.startsWith("orders/")).length, 1);
});

test("accepts bundle-only purchases as manual-review events rather than retry errors", async () => {
  const db = fakeDb();
  const handler = createWebhookHandler({
    env: { BUILTBYBIT_WEBHOOK_SECRET: SECRET },
    createDb: () => db
  });
  const response = await handler(webhookRequest({
    secret: SECRET,
    resource_id: "",
    buyer_id: "67890",
    purchase_title: "OX DEVS Bundle",
    final_price: "14.99 USD",
    purchase_date: "1790000000",
    bundle_id: "98765",
    bundle_title: "Systems Bundle"
  }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, "unsupported_purchase_variant");
  assert.equal([...db.docs.keys()].filter(key => key.startsWith("orders/")).length, 0);
});

test("rejects malformed purchase webhook identifiers", async () => {
  const handler = createWebhookHandler({
    env: { BUILTBYBIT_WEBHOOK_SECRET: SECRET },
    createDb: () => fakeDb()
  });
  const response = await handler(webhookRequest({
    secret: SECRET,
    resource_id: "../admin",
    buyer_id: "67890",
    purchase_title: "Bad event",
    final_price: "1.00",
    purchase_date: "1790000000"
  }));
  assert.equal(response.status, 400);
});
