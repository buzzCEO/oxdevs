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
  const stable = [
    purchase.resourceId, purchase.buyerId, purchase.purchaseDate,
    purchase.purchaseTitle, purchase.finalPrice, purchase.renewal ? "1" : "0"
  ].map(value => String(value || "").trim()).join("|");
  return "bb_" + createHash("sha256").update(stable).digest("hex");
}

export async function processPurchaseEvent(db, eventId, event) {
  const resourceId = String(event.resourceId || "");
  const buyerId = String(event.buyerId || "");
  const mapping = await db.getDocument("builtbybitResources/" + resourceId);
  if (!mapping || mapping.enabled === false ||
      !/^[A-Za-z0-9_-]{20,80}$/.test(String(mapping.file || "")) ||
      typeof mapping.fileName !== "string" || !mapping.fileName.trim() ||
      !mapping.productId) {
    await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
      ...event, status: "unmapped_resource", updatedAt: new Date().toISOString()
    });
    return "unmapped_resource";
  }

  const link = await db.getDocument("builtbybitLinks/" + buyerId);
  if (!link || !link.uid || !link.email) {
    await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
      ...event, status: "unlinked_buyer", updatedAt: new Date().toISOString()
    });
    return "unlinked_buyer";
  }

  const seconds = Number(event.purchaseDate);
  const date = Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000).toISOString()
    : new Date().toISOString();
  const orderId = eventId;
  const existing = await db.getDocument("orders/" + orderId);
  if (existing && existing.uid !== link.uid) throw new Error("Purchase fingerprint collision requires manual review");
  if (!existing) {
    await db.setDocument("orders/" + orderId, {
      uid: link.uid,
      email: link.email,
      product: String(mapping.productName || event.resourceTitle || event.purchaseTitle || "BuiltByBit product").slice(0, 160),
      status: "verified",
      file: mapping.file,
      fileName: mapping.fileName.slice(0, 180),
      date,
      source: "BuiltByBit",
      builtByBitUserId: buyerId,
      builtByBitUsername: String(event.buyerUsername || link.username || "").slice(0, 80),
      builtByBitResourceId: resourceId,
      builtByBitPurchaseTitle: String(event.purchaseTitle || "").slice(0, 180),
      builtByBitFinalPrice: String(event.finalPrice || "").slice(0, 40),
      builtByBitRenewal: event.renewal === true,
      builtByBitPurchaseDate: date,
      builtByBitEventId: eventId
    });
  }
  await db.setDocument("builtbybitPurchaseEvents/" + eventId, {
    ...event, status: "processed", orderId, firebaseUid: link.uid,
    updatedAt: new Date().toISOString()
  });
  return "processed";
}
