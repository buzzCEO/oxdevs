import { getStore } from "@netlify/blobs";

const CHUNK_BYTES = 3_500_000;
const MAX_PARTS = 128;
const SAFE_KEY = /^[A-Za-z0-9_-]{20,80}$/;
const SAFE_ORDER = /^[A-Za-z0-9_-]{1,128}$/;

function tokenClaims(auth, projectId) {
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const parts = auth.slice(7).split(".");
  if (parts.length !== 3) return null;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (!claims || typeof claims.sub !== "string" || !claims.sub ||
        claims.user_id !== claims.sub || claims.aud !== projectId ||
        claims.iss !== "https://securetoken.google.com/" + projectId ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        claims.email_verified !== true) return null;
    return claims;
  } catch {
    return null;
  }
}

function safeFileName(value) {
  const name = String(value || "download.zip")
    .replace(/[\r\n"]/g, "")
    .replace(/[\/\\]/g, "_")
    .trim()
    .slice(0, 180);
  return name || "download.zip";
}

export function createHandler({ getStoreImpl, fetchImpl = fetch, projectId = process.env.FIREBASE_PROJECT_ID } = {}) {
  return async function handler(req) {
    const no = (status, message) => new Response(message, {
      status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
    if (req.method !== "GET" && req.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
    }
    if (!projectId || typeof projectId !== "string") return no(503, "File service is not configured");

    const claims = tokenClaims(req.headers.get("authorization"), projectId);
    if (!claims) return no(401, "A valid, verified sign-in is required");

    const store = (getStoreImpl || getStore)({ name: "files", consistency: "strong" });
    const base = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(projectId) +
      "/databases/(default)/documents/";
    const readDocument = path => fetchImpl(base + path, {
      headers: { authorization: req.headers.get("authorization"), accept: "application/json" }
    });

    try {
      const query = new URL(req.url).searchParams;
      if (req.method === "POST") {
        const key = query.get("key") || "";
        const part = Number(query.get("part"));
        const parts = Number(query.get("parts"));
        if (!SAFE_KEY.test(key)) return no(400, "Invalid upload key");
        if (!Number.isInteger(part) || !Number.isInteger(parts) ||
            parts < 1 || parts > MAX_PARTS || part < 0 || part >= parts) {
          return no(400, "Invalid upload part");
        }
        // Firestore validates the token signature and the admins/{uid} read rule.
        const adminResponse = await readDocument("admins/" + encodeURIComponent(claims.sub));
        if (!adminResponse.ok) return no(403, "Founder access required");
        const bytes = await req.arrayBuffer();
        if (bytes.byteLength < 1 || bytes.byteLength > CHUNK_BYTES) {
          return no(413, "Upload chunk must be between 1 byte and 3.5 MB");
        }
        await store.set(key + "." + part, bytes, { metadata: { parts, uploadedBy: claims.sub } });
        return new Response(JSON.stringify({ ok: true, key, part, parts }), {
          status: 200,
          headers: { "content-type": "application/json", "cache-control": "no-store" }
        });
      }

      const orderId = query.get("order") || "";
      const part = Number(query.get("part") || "0");
      if (!SAFE_ORDER.test(orderId) || !Number.isInteger(part) || part < 0 || part >= MAX_PARTS) {
        return no(400, "Invalid order or file part");
      }
      // Firestore rules enforce that this caller owns the order or is an admin.
      const orderResponse = await readDocument("orders/" + encodeURIComponent(orderId));
      if ([401, 403, 404].includes(orderResponse.status)) {
        return no(403, "This file is not available to this account");
      }
      if (!orderResponse.ok) return no(502, "Could not verify the order");
      const orderDocument = await orderResponse.json();
      const fields = orderDocument.fields || {};
      if (!fields.status || fields.status.stringValue !== "verified" ||
          !fields.file || typeof fields.file.stringValue !== "string" ||
          !SAFE_KEY.test(fields.file.stringValue)) {
        return no(403, "This order does not have a verified protected file");
      }

      const object = await store.getWithMetadata(fields.file.stringValue + "." + part, { type: "arrayBuffer" });
      if (!object) return no(404, "File part not found");
      const totalParts = Number(object.metadata && object.metadata.parts);
      if (!Number.isInteger(totalParts) || totalParts < 1 || totalParts > MAX_PARTS || part >= totalParts) {
        return no(404, "File part not found");
      }
      const name = safeFileName(fields.fileName && fields.fileName.stringValue);
      const fallback = name.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/["\\]/g, "_");
      return new Response(object.data, {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": "attachment; filename=\"" + fallback + "\"; filename*=UTF-8''" + encodeURIComponent(name),
          "x-parts": String(totalParts),
          "cache-control": "private, no-store, max-age=0",
          "x-content-type-options": "nosniff"
        }
      });
    } catch {
      return no(500, "The file service encountered an internal error");
    }
  };
}

export default createHandler({ getStoreImpl: getStore });
export const config = {
  path: "/api/files",
  rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
