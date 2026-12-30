const MAX_BODY = 12_000; // capped request body
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isHttpsUrl = value => {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
};

export function createHandler({ fetchImpl = fetch, projectId = process.env.FIREBASE_PROJECT_ID, apiKey = process.env.FIREBASE_API_KEY } = {}) {
  return async function handler(req) {
    const respond = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
    if (req.method !== "POST") return respond(405, { error: "Method not allowed" });
    if (!projectId || !apiKey) return respond(503, { error: "Application form is not configured" });
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY) return respond(413, { error: "Application is too large" });
    let rawBody;
    try { rawBody = await req.text(); } catch { return respond(400, { error: "Invalid request body" }); }
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY) return respond(413, { error: "Application is too large" });
    let body;
    try { body = JSON.parse(rawBody); } catch { return respond(400, { error: "Invalid request body" }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return respond(400, { error: "Invalid application" });
    if (typeof body.website === "string" && body.website.trim()) return respond(202, { ok: true });

    const fieldNames = ["name", "discord", "email", "portfolio", "category", "description", "preview"];
    const allowedFields = new Set([...fieldNames, "website"]);
    if (Object.keys(body).some(field => !allowedFields.has(field))) return respond(400, { error: "Unexpected application field" });
    const data = {};
    for (const field of fieldNames) {
      if (typeof body[field] !== "string") return respond(400, { error: "Missing or invalid " + field });
      data[field] = body[field].trim();
    }
    if (data.name.length < 2 || data.name.length > 80) return respond(400, { error: "Name must be 2–80 characters" });
    if (data.discord.length < 2 || data.discord.length > 80) return respond(400, { error: "Discord field must be 2–80 characters" });
    if (!EMAIL.test(data.email) || data.email.length > 254) return respond(400, { error: "Enter a valid email address" });
    if (!data.portfolio || data.portfolio.length > 500 || !isHttpsUrl(data.portfolio)) return respond(400, { error: "Portfolio must be an HTTPS link under 500 characters" });
    if (!["Scripting", "Building", "UI design", "Modelling", "VFX", "Animation", "Other"].includes(data.category)) return respond(400, { error: "Choose a valid creator category" });
    if (data.description.length < 20 || data.description.length > 3000) return respond(400, { error: "Description must be 20–3,000 characters" });
    if (!data.preview || data.preview.length > 500 || !isHttpsUrl(data.preview)) return respond(400, { error: "Preview must be an HTTPS link under 500 characters" });

    const firestoreFields = {};
    for (const field of fieldNames) firestoreFields[field] = { stringValue: data[field] };
    firestoreFields.status = { stringValue: "pending" };
    firestoreFields.createdAt = { timestampValue: new Date().toISOString() };

    try {
      const endpoint = "https://firestore.googleapis.com/v1/projects/" +
        encodeURIComponent(projectId) + "/databases/(default)/documents/applications?key=" +
        encodeURIComponent(apiKey);
      const result = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fields: firestoreFields })
      });
      if (!result.ok) return respond(502, { error: "The application could not be saved. Please contact support." });
      return respond(201, { ok: true, message: "Application submitted for manual review." });
    } catch {
      return respond(502, { error: "The application service is temporarily unavailable." });
    }
  };
}

export default createHandler();

export const config = {
  path: "/api/applications",
  rateLimit: { windowLimit: 5, windowSize: 900, aggregateBy: ["ip", "domain"] }
};
