import { createSign } from "node:crypto";

const encodeValue = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === "number" && Number.isFinite(value)) return { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (value && typeof value === "object") {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v)])) } };
  }
  throw new TypeError("Unsupported Firestore value");
};

const decodeValue = value => {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("nullValue" in value) return null;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  return null;
};

const decodeFields = fields => Object.fromEntries(
  Object.entries(fields || {}).map(([key, value]) => [key, decodeValue(value)])
);

const base64url = value => Buffer.from(value).toString("base64url");

export function createFirebaseRest({ fetchImpl = fetch, env = process.env } = {}) {
  const projectId = env.FIREBASE_PROJECT_ID;
  let tokenCache = null;

  function serviceAccount() {
    if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("Firebase server credentials are not configured");
    let account;
    try { account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON); }
    catch { throw new Error("Firebase server credentials are invalid JSON"); }
    if (!account || !account.client_email || !account.private_key || !account.project_id) {
      throw new Error("Firebase server credentials are incomplete");
    }
    if (projectId && account.project_id !== projectId) throw new Error("Firebase service account belongs to a different project");
    return account;
  }

  async function accessToken() {
    if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.value;
    const account = serviceAccount();
    const now = Math.floor(Date.now() / 1000);
    const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const payload = base64url(JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: tokenUri,
      iat: now,
      exp: now + 3600
    }));
    const unsigned = header + "." + payload;
    const signer = createSign("RSA-SHA256");
    signer.update(unsigned);
    signer.end();
    const assertion = unsigned + "." + signer.sign(account.private_key.replace(/\\n/g, "\n"), "base64url");
    const response = await fetchImpl(tokenUri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
      })
    });
    if (!response.ok) throw new Error("Firebase service authentication failed");
    const result = await response.json();
    if (!result.access_token) throw new Error("Firebase did not issue a service access token");
    tokenCache = { value: result.access_token, expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000 };
    return tokenCache.value;
  }

  function documentUrl(path) {
    if (!projectId) throw new Error("Firebase project is not configured");
    const clean = String(path || "").split("/").filter(Boolean);
    if (!clean.length || clean.some(part => part === "." || part === "..")) throw new Error("Invalid Firestore document path");
    return "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(projectId) +
      "/databases/(default)/documents/" + clean.map(encodeURIComponent).join("/");
  }

  async function request(url, options = {}) {
    const bearer = await accessToken();
    const response = await fetchImpl(url, {
      ...options,
      headers: { authorization: "Bearer " + bearer, accept: "application/json", ...(options.headers || {}) }
    });
    return response;
  }

  async function getDocument(path) {
    const response = await request(documentUrl(path));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("Could not read Firestore document");
    const document = await response.json();
    return { ...decodeFields(document.fields || {}), _name: document.name };
  }

  async function setDocument(path, data, { createOnly = false } = {}) {
    const url = documentUrl(path) + (createOnly ? "?currentDocument.exists=false" : "");
    const fields = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encodeValue(value)]));
    const response = await request(url, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fields })
    });
    if (createOnly && response.status === 409) return false;
    if (!response.ok) throw new Error("Could not write Firestore document");
    return true;
  }

  async function listDocuments(collectionPath, pageSize = 500) {
    const url = documentUrl(collectionPath) + "?pageSize=" + Math.max(1, Math.min(1000, pageSize));
    const response = await request(url);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error("Could not list Firestore documents");
    const result = await response.json();
    return (result.documents || []).map(document => ({
      ...decodeFields(document.fields || {}),
      _name: document.name,
      _id: document.name.split("/").pop()
    }));
  }

  return { getDocument, setDocument, listDocuments };
}
