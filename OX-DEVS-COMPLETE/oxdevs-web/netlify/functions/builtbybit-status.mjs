import { createFirebaseRest } from "./_lib/firebase-rest.mjs";
import { verifyFirebaseUser } from "./_lib/builtbybit-core.mjs";

export function createHandler({ fetchImpl = fetch, env = process.env, createDb = createFirebaseRest } = {}) {
  return async function handler(request) {
    const respond = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
    if (request.method !== "GET") return respond(405, { error: "Method not allowed" });
    try {
      const user = await verifyFirebaseUser(request, fetchImpl, env);
      const db = createDb({ fetchImpl, env });
      const link = await db.getDocument("builtbybitUserLinks/" + user.uid);
      return respond(200, link
        ? { linked: true, username: link.username || "", userId: link.builtByBitUserId }
        : { linked: false });
    } catch (error) {
      return respond(401, { error: error.message || "Unable to read BuiltByBit link status." });
    }
  };
}

export default createHandler();
export const config = {
  path: "/api/builtbybit/status",
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
