import { createFirebaseRest } from "./_lib/firebase-rest.mjs";
import { verifyFirebaseUser, processPurchaseEvent } from "./_lib/builtbybit-core.mjs";

export function createHandler({ fetchImpl = fetch, env = process.env, createDb = createFirebaseRest } = {}) {
  return async function handler(request) {
    const respond = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
    if (request.method !== "POST") return respond(405, { error: "Method not allowed" });
    try {
      const user = await verifyFirebaseUser(request, fetchImpl, env);
      const db = createDb({ fetchImpl, env });
      if (!await db.getDocument("admins/" + user.uid)) return respond(403, { error: "Founder access required" });
      const events = await db.listDocuments("builtbybitPurchaseEvents", 500);
      let processed = 0;
      for (const event of events) {
        if (event.status !== "processed") {
          const status = await processPurchaseEvent(db, event._id, event);
          if (status === "processed") processed++;
        }
      }
      return respond(200, { ok: true, processed });
    } catch (error) {
      return respond(401, { error: error.message || "Unable to reconcile purchases." });
    }
  };
}

export default createHandler();
export const config = {
  path: "/api/builtbybit/reprocess",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
