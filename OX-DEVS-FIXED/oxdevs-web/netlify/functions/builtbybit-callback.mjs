import { getStore } from "@netlify/blobs";
import { createFirebaseRest } from "./_lib/firebase-rest.mjs";
import { processPurchaseEvent } from "./_lib/builtbybit-core.mjs";

const errorRedirect = origin => Response.redirect(origin + "/?bb_link=failed#/account", 302);

export function createHandler({ getStoreImpl = getStore, fetchImpl = fetch, env = process.env, createDb = createFirebaseRest } = {}) {
  return async function handler(request) {
    const origin = new URL(env.SITE_URL || request.url).origin;
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const query = new URL(request.url).searchParams;
    const code = query.get("code") || "";
    const state = query.get("state") || "";
    if (!code || code.length > 4096 || !/^[a-f0-9]{64}$/.test(state) ||
        !(request.headers.get("cookie") || "").split(/;\s*/).includes("bb_state=" + state) ||
        !env.BUILTBYBIT_CLIENT_ID || !env.BUILTBYBIT_CLIENT_SECRET ||
        !env.BUILTBYBIT_REDIRECT_URI) return errorRedirect(origin);

    try {
      const store = getStoreImpl({ name: "builtbybit-oauth-state", consistency: "strong" });
      const rawState = await store.get(state, { type: "text" });
      if (!rawState) return errorRedirect(origin);
      await store.delete(state);
      const saved = JSON.parse(rawState);
      if (!saved.uid || !saved.email || !Number.isFinite(saved.createdAt) ||
          Date.now() - saved.createdAt > 10 * 60 * 1000) return errorRedirect(origin);

      const basic = Buffer.from(env.BUILTBYBIT_CLIENT_ID + ":" + env.BUILTBYBIT_CLIENT_SECRET).toString("base64");
      const tokenResponse = await fetchImpl("https://api.builtbybit.com/oauth2/token", {
        method: "POST",
        headers: {
          authorization: "Basic " + basic,
          "content-type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({ grant_type: "authorization_code", code })
      });
      if (!tokenResponse.ok) return errorRedirect(origin);
      const tokenData = await tokenResponse.json();
      if (!tokenData.access_token) return errorRedirect(origin);

      const memberResponse = await fetchImpl("https://api.builtbybit.com/v2/members/self", {
        headers: { authorization: "Bearer " + tokenData.access_token, accept: "application/json" }
      });
      if (!memberResponse.ok) return errorRedirect(origin);
      const memberData = await memberResponse.json();
      const member = memberData.data && memberData.data.self;
      const builtByBitUserId = String(member && member.user_id || "");
      if (!/^[0-9]{1,24}$/.test(builtByBitUserId)) return errorRedirect(origin);

      const db = createDb({ fetchImpl, env });
      const reversePath = "builtbybitLinks/" + builtByBitUserId;
      const userPath = "builtbybitUserLinks/" + saved.uid;
      const [existingReverse, existingUser] = await Promise.all([
        db.getDocument(reversePath),
        db.getDocument(userPath)
      ]);
      if ((existingReverse && existingReverse.uid !== saved.uid) ||
          (existingUser && existingUser.builtByBitUserId !== builtByBitUserId)) {
        return Response.redirect(origin + "/?bb_link=already-linked#/account", 302);
      }

      const linkData = {
        uid: saved.uid,
        email: saved.email,
        builtByBitUserId,
        username: String(member.username || "").slice(0, 80),
        linkedAt: new Date().toISOString()
      };
      await db.setDocument(reversePath, linkData);
      await db.setDocument(userPath, {
        builtByBitUserId,
        username: linkData.username,
        linkedAt: linkData.linkedAt
      });

      // Purchases received before this identity was linked are reconciled now.
      const pending = await db.listDocuments("builtbybitPurchaseEvents", 500);
      for (const event of pending) {
        if (String(event.buyerId) === builtByBitUserId && event.status !== "processed") {
          await processPurchaseEvent(db, event._id, event);
        }
      }
      return Response.redirect(origin + "/?bb_link=success#/account", 302);
    } catch {
      return errorRedirect(origin);
    }
  };
}

export default createHandler();
export const config = { path: "/api/builtbybit/callback" };
