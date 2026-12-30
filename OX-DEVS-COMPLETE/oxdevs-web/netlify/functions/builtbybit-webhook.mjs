import { createFirebaseRest } from "./_lib/firebase-rest.mjs";
import { processPurchaseEvent, purchaseFingerprint, safeSecretEqual } from "./_lib/builtbybit-core.mjs";

export function createHandler({ fetchImpl = fetch, env = process.env, createDb = createFirebaseRest } = {}) {
  return async function handler(request) {
    const respond = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
    if (request.method !== "POST") return respond(405, { error: "Method not allowed" });
    if (!env.BUILTBYBIT_WEBHOOK_SECRET || env.BUILTBYBIT_WEBHOOK_SECRET.length < 32) {
      return respond(503, { error: "Purchase webhook is not configured" });
    }
    if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return respond(415, { error: "Webhook must use application/json" });
    }
    const length = Number(request.headers.get("content-length") || 0);
    if (length > 16_000) return respond(413, { error: "Webhook body is too large" });
    let rawBody;
    try { rawBody = await request.text(); } catch { return respond(400, { error: "Could not read webhook body" }); }
    if (new TextEncoder().encode(rawBody).byteLength > 16_000) return respond(413, { error: "Webhook body is too large" });
    let body;
    try { body = JSON.parse(rawBody); } catch { return respond(400, { error: "Expected a JSON webhook body" }); }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !safeSecretEqual(env.BUILTBYBIT_WEBHOOK_SECRET, String(body.secret || ""))) {
      return respond(401, { error: "Invalid webhook credentials" });
    }

    const resourceId = String(body.resource_id || "").trim();
    const buyerId = String(body.buyer_id || "").trim();
    const purchaseDate = String(body.purchase_date || "").trim();
    const purchaseTitle = String(body.purchase_title || "").slice(0, 180);
    const finalPrice = String(body.final_price || "").slice(0, 40);
    const listPrice = String(body.list_price || "").slice(0, 40);
    const addonId = String(body.addon_id || "").trim().slice(0, 24);
    const addonTitle = String(body.addon_title || "").slice(0, 160);
    const bundleId = String(body.bundle_id || "").trim().slice(0, 24);
    const bundleTitle = String(body.bundle_title || "").slice(0, 160);
    const buyerUsername = String(body.buyer_username || "").slice(0, 80);
    const resourceTitle = String(body.resource_title || "").slice(0, 160);
    const renewal = ["true", "1", "yes"].includes(String(body.renewal || "").toLowerCase());
    const hasSupportedResourceId = /^[0-9]{1,24}$/.test(resourceId);
    const hasVariantId = /^[0-9]{1,24}$/.test(addonId) || /^[0-9]{1,24}$/.test(bundleId);
    if ((!hasSupportedResourceId && !hasVariantId) || !/^[0-9]{1,24}$/.test(buyerId) ||
        !/^[0-9]{1,16}$/.test(purchaseDate) || !purchaseTitle || !finalPrice) {
      return respond(400, { error: "Missing or invalid BuiltByBit purchase fields" });
    }

    const event = {
      resourceId, buyerId, purchaseDate, purchaseTitle, finalPrice, listPrice,
      addonId, addonTitle, bundleId, bundleTitle,
      buyerUsername, resourceTitle, renewal,
      receivedAt: new Date().toISOString()
    };
    const eventId = purchaseFingerprint(event);
    try {
      const db = createDb({ fetchImpl, env });
      const existing = await db.getDocument("builtbybitPurchaseEvents/" + eventId);
      if (!existing) await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
        ...event, status: "received", createdAt: new Date().toISOString()
      }, { createOnly: true });
      const status = await processPurchaseEvent(db, eventId, existing || event);
      return respond(200, { ok: true, status });
    } catch {
      // A non-2xx response asks BuiltByBit to retry the delivery.
      return respond(503, { error: "Purchase could not be recorded; delivery should be retried." });
    }
  };
}

export default createHandler();
export const config = {
  path: "/api/builtbybit/webhook",
  rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
