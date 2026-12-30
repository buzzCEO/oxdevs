import { createHash, timingSafeEqual } from "node:crypto";

export function readBearer(request) {
  const value = request.headers.get("authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : "";
}

export async function verifyFirebaseUser(request, fetchImpl = fetch, env = process.env) {
  const idToken = readBearer(request);
  if (!idToken || !env.FIREBASE_API_KEY) throw new Error("A signed-in Firebase account is required");
  const response = await fetchImpl(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(env.FIREBASE_API_KEY),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );
  if (!response.ok) throw new Error("Your sign-in has expired. Sign in again.");
  const result = await response.json();
  const user = result.users && result.users[0];
  if (!user || !user.localId || user.emailVerified !== true || !user.email) {
    throw new Error("A verified Firebase email is required");
  }
  return { uid: user.localId, email: String(user.email).toLowerCase() };
}

export function safeSecretEqual(expected, actual) {
  if (typeof expected !== "string" || typeof actual !== "string") return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function purchaseFingerprint(purchase) {
  // BuiltByBit's documented purchase webhook does not expose a unique purchase ID.
  // Hash the strongest available immutable-ish purchase tuple to make retries idempotent.
  const stable = [
    purchase.resourceId, purchase.buyerId, purchase.purchaseDate,
    purchase.purchaseTitle, purchase.finalPrice, purchase.listPrice,
    purchase.addonId, purchase.bundleId, purchase.renewal ? "1" : "0"
  ].map(value => String(value || "").trim()).join("|");
  return "bb_" + createHash("sha256").update(stable).digest("hex");
}

const storedEvent = event => ({
  resourceId: String(event.resourceId || ""),
  buyerId: String(event.buyerId || ""),
  purchaseDate: String(event.purchaseDate || ""),
  purchaseTitle: String(event.purchaseTitle || "").slice(0, 180),
  finalPrice: String(event.finalPrice || "").slice(0, 40),
  listPrice: String(event.listPrice || "").slice(0, 40),
  addonId: String(event.addonId || "").slice(0, 24),
  addonTitle: String(event.addonTitle || "").slice(0, 160),
  bundleId: String(event.bundleId || "").slice(0, 24),
  bundleTitle: String(event.bundleTitle || "").slice(0, 160),
  buyerUsername: String(event.buyerUsername || "").slice(0, 80),
  resourceTitle: String(event.resourceTitle || "").slice(0, 160),
  renewal: event.renewal === true,
  receivedAt: String(event.receivedAt || new Date().toISOString())
});

export async function processPurchaseEvent(db, eventId, event) {
  if (!/^bb_[a-f0-9]{64}$/.test(String(eventId || ""))) {
    throw new Error("Invalid BuiltByBit event identifier");
  }
  const safeEvent = storedEvent(event);
  const resourceId = safeEvent.resourceId;
  const buyerId = safeEvent.buyerId;
  if (safeEvent.addonId || safeEvent.bundleId) {
    await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
      ...safeEvent, status: "unsupported_purchase_variant", updatedAt: new Date().toISOString()
    });
    return "unsupported_purchase_variant";
  }
  const mapping = await db.getDocument("builtbybitResources/" + resourceId);
  if (!mapping || mapping.enabled === false ||
      !/^[A-Za-z0-9_-]{20,80}$/.test(String(mapping.file || "")) ||
      typeof mapping.fileName !== "string" || !mapping.fileName.trim() ||
      !mapping.productId) {
    await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
      ...safeEvent, status: "unmapped_resource", updatedAt: new Date().toISOString()
    });
    return "unmapped_resource";
  }

  const link = await db.getDocument("builtbybitLinks/" + buyerId);
  if (!link || !link.uid || !link.email) {
    await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
      ...safeEvent, status: "unlinked_buyer", updatedAt: new Date().toISOString()
    });
    return "unlinked_buyer";
  }

  const seconds = Number(safeEvent.purchaseDate);
  const date = Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000).toISOString()
    : new Date().toISOString();
  const orderId = eventId;
  const existing = await db.getDocument("orders/" + orderId);
  if (existing && existing.uid !== link.uid) throw new Error("Purchase fingerprint collision requires manual review");
  if (!existing) {
    await db.setDocument("orders/" + orderId, {
      uid: link.uid,
      email: String(link.email).toLowerCase(),
      product: String(mapping.productName || safeEvent.addonTitle || safeEvent.bundleTitle ||
        safeEvent.resourceTitle || safeEvent.purchaseTitle || "BuiltByBit product").slice(0, 160),
      status: "verified",
      file: mapping.file,
      fileName: mapping.fileName.slice(0, 180),
      date,
      source: "BuiltByBit",
      builtByBitUserId: buyerId,
      builtByBitUsername: String(safeEvent.buyerUsername || link.username || "").slice(0, 80),
      builtByBitResourceId: resourceId,
      builtByBitPurchaseTitle: safeEvent.purchaseTitle,
      builtByBitFinalPrice: safeEvent.finalPrice,
      builtByBitListPrice: safeEvent.listPrice,
      builtByBitRenewal: safeEvent.renewal,
      builtByBitPurchaseDate: date,
      builtByBitEventId: eventId
    });
  }
  await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
    ...safeEvent, status: "processed", orderId, firebaseUid: link.uid,
    updatedAt: new Date().toISOString()
  });
  return "processed";
}
