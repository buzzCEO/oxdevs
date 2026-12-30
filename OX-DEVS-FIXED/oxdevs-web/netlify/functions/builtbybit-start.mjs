import { randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { verifyFirebaseUser } from "./_lib/builtbybit-core.mjs";

export function createHandler({ getStoreImpl = getStore, fetchImpl = fetch, env = process.env } = {}) {
  return async function handler(request) {
    const respond = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
    if (request.method !== "POST") return respond(405, { error: "Method not allowed" });
    if (!env.BUILTBYBIT_CLIENT_ID || !env.BUILTBYBIT_REDIRECT_URI || !env.FIREBASE_API_KEY) {
      return respond(503, { error: "BuiltByBit linking is not configured yet." });
    }
    try {
      const user = await verifyFirebaseUser(request, fetchImpl, env);
      const state = randomBytes(32).toString("hex");
      const store = getStoreImpl({ name: "builtbybit-oauth-state", consistency: "strong" });
      await store.set(state, JSON.stringify({ uid: user.uid, email: user.email, createdAt: Date.now() }));
      const authorize = new URL("https://builtbybit.com/account/external/authorize");
      authorize.searchParams.set("client_id", env.BUILTBYBIT_CLIENT_ID);
      authorize.searchParams.set("response_type", "code");
      authorize.searchParams.set("redirect_uri", env.BUILTBYBIT_REDIRECT_URI);
      authorize.searchParams.set("scope", "members.self");
      authorize.searchParams.set("state", state);
      const response = respond(200, { authorizationUrl: authorize.toString() });
      // Ties this OAuth attempt to the browser that started it.
      response.headers.set("set-cookie", "bb_state=" + state + "; Path=/api/builtbybit; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
      return response;
    } catch (error) {
      return respond(401, { error: error.message || "Unable to start account linking." });
    }
  };
}

export default createHandler();
export const config = {
  path: "/api/builtbybit/start",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
