import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc,
  updateDoc, deleteDoc, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

let auth, db, user;
if (OX.projectId && OX.apiKey) {
  const app = initializeApp({
    apiKey: OX.apiKey,
    projectId: OX.projectId,
    authDomain: OX.projectId + ".firebaseapp.com"
  });
  auth = getAuth(app);
  db = getFirestore(app);
  onAuthStateChanged(auth, currentUser => {
    user = currentUser;
    if (/#\/(account|admin)/.test(location.hash)) route();
  });
}

const all = async q => (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() }));
const bind = (selector, fn) => document.querySelectorAll(selector).forEach(element => {
  element.onclick = async () => {
    try { await fn(element); }
    catch (error) { alert("That action failed: " + (error.code || error.message || "Unknown error")); }
  };
});
const value = id => {
  const element = document.getElementById(id);
  return element ? element.value.trim() : "";
};
const safeKey = /^[A-Za-z0-9_-]{20,80}$/;
const safeOrderId = /^[A-Za-z0-9_-]{1,128}$/;

window.oxAccount = async (page, element) => {
  if (!auth) {
    element.innerHTML = "<h1>Account</h1><p>Sign-in is not connected yet. Configure the new Firebase project first.</p>";
    return;
  }
  if (!user) {
    element.innerHTML =
      "<h1>Sign in</h1><p>Sign in with Google or your email account.</p>" +
      "<button class=\"btn\" id=\"google-in\">Continue with Google</button>" +
      "<div class=\"form\"><label>Email<input id=\"auth-email\" type=\"email\" autocomplete=\"email\"></label>" +
      "<label>Password<input id=\"auth-password\" type=\"password\" autocomplete=\"current-password\"></label></div>" +
      "<button class=\"btn\" id=\"email-in\">Sign in</button>" +
      "<button class=\"btn\" id=\"register\">Create account</button>" +
      "<button class=\"btn\" id=\"reset-password\">Reset password</button><p id=\"auth-message\" role=\"status\"></p>";
    bind("#google-in", () => signInWithPopup(auth, new GoogleAuthProvider()));
    bind("#email-in", () => signInWithEmailAndPassword(auth, value("auth-email"), value("auth-password")));
    bind("#register", async () => {
      const credential = await createUserWithEmailAndPassword(auth, value("auth-email"), value("auth-password"));
      await sendEmailVerification(credential.user);
      document.getElementById("auth-message").textContent = "Account created. Check your email for the verification link.";
    });
    bind("#reset-password", async () => {
      await sendPasswordResetEmail(auth, value("auth-email"));
      document.getElementById("auth-message").textContent = "If the account exists, a password-reset email has been sent.";
    });
    return;
  }
  if (!user.emailVerified) {
    element.innerHTML = "<h1>Verify your email</h1><p>Open the verification link sent to " +
      esc(user.email) + ", then sign out and sign in again.</p><button class=\"btn\" id=\"sign-out\">Sign out</button>";
    bind("#sign-out", () => signOut(auth));
    return;
  }
  try {
    if (page === "admin") await renderAdmin(element);
    else await renderOrders(element);
  } catch (error) {
    element.innerHTML = "<p>Could not load this page: " + esc(error.code || error.message) + "</p>";
  }
};

async function renderOrders(element) {
  const [uidOrders, emailOrders, bbStatus] = await Promise.all([
    all(query(collection(db, "orders"), where("uid", "==", user.uid))),
    all(query(collection(db, "orders"), where("email", "==", user.email))),
    fetch("/api/builtbybit/status", { headers: { authorization: "Bearer " + await user.getIdToken() }, cache: "no-store" })
      .then(async response => response.ok ? response.json() : { linked: false, unavailable: true })
      .catch(() => ({ linked: false, unavailable: true }))
  ]);
  const orders = [...new Map([...uidOrders, ...emailOrders].map(order => [order.id, order])).values()];
  element.innerHTML = "<h1>My Orders</h1><p>" + esc(user.email) +
    " <button class=\"btn\" id=\"sign-out\">Sign out</button></p>" +
    "<section class=\"card\"><h2>BuiltByBit account</h2>" +
    (bbStatus.linked
      ? "<p>Connected as <b>" + esc(bbStatus.username || "BuiltByBit member") + "</b>.</p>"
      : bbStatus.unavailable
        ? "<p>BuiltByBit linking is not configured yet.</p>"
        : "<p>Connect the BuiltByBit account you use to purchase products. Purchases can then be matched automatically.</p><button class=\"btn\" id=\"connect-builtbybit\">Connect BuiltByBit</button>") +
    "</section>" +
    (orders.map(order => {
      const canDownload = order.status === "verified" && safeKey.test(order.file || "");
      return "<article class=\"card\"><h3>" + esc(order.product || "Digital product") + "</h3>" +
        "<p>Order " + esc(order.id) + " · " + esc(order.date || "") + " · " + esc(order.status || "pending") + "</p>" +
        (canDownload
          ? "<button class=\"btn\" data-download-order=\"" + esc(order.id) + "\" data-download-name=\"" +
            esc(order.fileName || "download.zip") + "\">Download protected file</button>"
          : "<p>" + (order.status === "verified"
              ? "The protected file has not been assigned yet. Contact support if this seems incorrect."
              : "Your order is not verified yet.") + "</p>") +
        "<button class=\"btn\" data-request-file=\"" + esc(order.id) + "\">Request a replacement file</button></article>";
    }).join("<br>") || "<p>No orders found for this account. If you purchased through BuiltByBit, contact support with your order details.</p>");

  bind("#sign-out", () => signOut(auth));
  bind("#connect-builtbybit", async button => {
    button.disabled = true;
    const response = await fetch("/api/builtbybit/start", {
      method: "POST",
      headers: { authorization: "Bearer " + await user.getIdToken() }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.authorizationUrl) throw new Error(result.error || "Could not start BuiltByBit linking.");
    window.location.assign(result.authorizationUrl);
  });
  bind("[data-download-order]", async button => {
    const orderId = button.dataset.downloadOrder;
    const total = [];
    let part = 0;
    let partCount = 1;
    button.disabled = true;
    try {
      do {
        const response = await fetch("/api/files?order=" + encodeURIComponent(orderId) + "&part=" + part, {
          headers: { authorization: "Bearer " + await user.getIdToken() },
          cache: "no-store"
        });
        if (!response.ok) throw new Error(await response.text());
        const headerCount = Number(response.headers.get("x-parts"));
        if (!Number.isInteger(headerCount) || headerCount < 1 || headerCount > 128 || (part > 0 && headerCount !== partCount)) {
          throw new Error("The download returned invalid file-part information.");
        }
        partCount = headerCount;
        total.push(await response.blob());
        part += 1;
      } while (part < partCount);

      const blobUrl = URL.createObjectURL(new Blob(total, { type: "application/octet-stream" }));
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = button.dataset.downloadName || "download.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } finally {
      button.disabled = false;
    }
  });
  bind("[data-request-file]", async button => {
    const reason = prompt("Briefly explain why you need a replacement file.");
    if (!reason || !reason.trim()) return;
    await addDoc(collection(db, "requests"), {
      orderId: button.dataset.requestFile,
      email: user.email,
      why: reason.trim().slice(0, 1000),
      status: "pending"
    });
    alert("Replacement request submitted.");
  });
}

const PRODUCT_FIELDS = [
  "name", "category", "price", "image", "builtByBitUrl", "downloadUrl",
  "builtByBitResourceId", "deliveryFile", "deliveryFileName",
  "tags", "description", "features", "files", "compatibility", "requirements",
  "installation", "version", "changelog", "updated", "gallery"
];

async function renderAdmin(element) {
  const adminDocument = await getDoc(doc(db, "admins", user.uid));
  if (!adminDocument.exists()) {
    element.innerHTML = "<h1>Founder access only</h1><p>Your Firebase user ID is:</p><code>" +
      esc(user.uid) + "</code><p>Create a document with this ID in the admins collection of the NEW Firebase project.</p>";
    return;
  }

  const [products, orders, requests, applications, reviews, bbResources, bbEvents] = await Promise.all([
    all(collection(db, "products")),
    all(collection(db, "orders")),
    all(collection(db, "requests")),
    all(collection(db, "applications")),
    all(collection(db, "reviews")),
    all(collection(db, "builtbybitResources")),
    all(collection(db, "builtbybitPurchaseEvents"))
  ]);
  const customers = [...new Set(orders.map(order => order.email).filter(Boolean))];

  element.innerHTML =
    "<h1>Founder Dashboard</h1><p>Signed in as " + esc(user.email) +
    " <button class=\"btn\" id=\"sign-out\">Sign out</button></p>" +
    "<h2>Product management</h2><select id=\"product-pick\"><option value=\"\">New product</option>" +
    products.map(p => "<option value=\"" + esc(p.id) + "\">" + esc(p.name) + "</option>").join("") +
    "</select><div class=\"form\">" +
    PRODUCT_FIELDS.map(field => "<label>" + esc(field) + "<textarea id=\"product-" + field + "\" rows=\"1\"></textarea></label>").join("") +
    "<label><input type=\"checkbox\" id=\"product-published\"> Published</label>" +
    "<label><input type=\"checkbox\" id=\"product-featured\"> Featured</label></div>" +
    "<button class=\"btn\" id=\"save-product\">Save product</button> <button class=\"btn\" id=\"delete-product\">Delete product</button>" +
    "<h2>Automatic BuiltByBit delivery</h2><p>For each paid product, set its BuiltByBit resource ID and assign its protected delivery file in the product editor. Buyers must connect their BuiltByBit account in My Orders. Configure the purchase webhook using BUILTBYBIT_SETUP.md. Manual verification remains available as a fallback.</p>" +
    "<h2>Manual order verification</h2><p>Use this only as a fallback or for exceptions. Verify the transaction in BuiltByBit before marking it verified.</p>" +
    "<div class=\"form\">" +
    ["orderId", "email", "product", "file", "fileName"].map(field =>
      "<label>" + esc(field) + "<input id=\"order-" + field + "\"></label>").join("") +
    "<label>Status<select id=\"order-status\"><option value=\"pending\">Pending</option><option value=\"verified\">Verified</option>" +
    "<option value=\"rejected\">Rejected</option><option value=\"refunded\">Refunded</option></select></label></div>" +
    "<button class=\"btn\" id=\"save-order\">Save order</button>" +
    "<h3>Existing orders</h3>" +
    (orders.map(order => "<p>" + esc(order.id) + ": " + esc(order.email) + ", " + esc(order.product) + ", " +
      esc(order.status) + "</p>").join("") || "<p>No orders yet.</p>") +
    "<h2>Pending BuiltByBit purchase events</h2>" +
    (bbEvents.filter(event => event.status !== "processed").map(event => "<p>Buyer " + esc(event.buyerId) + " · Resource " + esc(event.resourceId) + " · " + esc(event.status) + "</p>").join("") || "<p>None.</p>") +
    "<button class=\"btn\" id=\"retry-bb-events\">Retry pending BuiltByBit events</button>" +
    "<h2>Customers</h2>" + (customers.map(email => "<p>" + esc(email) + "</p>").join("") || "<p>No customers yet.</p>") +
    "<h2>File requests</h2>" +
    (requests.map(request => "<p>" + esc(request.orderId) + ", " + esc(request.email) + ": " + esc(request.why) +
      " (" + esc(request.status) + ") " +
      ["approved", "rejected", "resolved"].map(status => "<button class=\"btn\" data-request-status=\"" + esc(status) +
        "\" data-request-id=\"" + esc(request.id) + "\">" + esc(status) + "</button>").join("") + "</p>").join("") || "<p>None.</p>") +
    "<h2>Review moderation</h2>" +
    (reviews.map(review => "<article class=\"card\"><p>Product: " + esc(review.productId) + " · " +
      esc(review.email) + " · " + esc(review.rating) + "/5</p><p>" + esc(review.body) + "</p><p>Status: " +
      esc(review.status) + "</p>" +
      ["published", "rejected"].map(status => "<button class=\"btn\" data-review-status=\"" + status +
        "\" data-review-id=\"" + esc(review.id) + "\">" + status + "</button>").join("") + "</article>").join("") || "<p>No reviews yet.</p>");

  bind("#sign-out", () => signOut(auth));
  const pick = document.getElementById("product-pick");
  pick.onchange = () => {
    const product = products.find(item => item.id === pick.value) || {};
    const mapping = bbResources.find(item => item.productId === product.id) || {};
    PRODUCT_FIELDS.forEach(field => {
      const current = field === "deliveryFile" ? mapping.file : field === "deliveryFileName" ? mapping.fileName : product[field];
      document.getElementById("product-" + field).value = Array.isArray(current) ? current.join("\n") : (current ?? "");
    });
    document.getElementById("product-published").checked = !!product.published;
    document.getElementById("product-featured").checked = !!product.featured;
  };

  bind("#save-product", async () => {
    const product = {};
    PRODUCT_FIELDS.forEach(field => { product[field] = value("product-" + field); });
    const resourceId = product.builtByBitResourceId.trim();
    const deliveryFile = product.deliveryFile.trim();
    const deliveryFileName = product.deliveryFileName.trim();
    delete product.deliveryFile;
    delete product.deliveryFileName;
    if (resourceId && !/^[0-9]{1,24}$/.test(resourceId)) return alert("BuiltByBit resource ID must contain only digits.");
    if (resourceId && (!safeKey.test(deliveryFile) || !deliveryFileName)) return alert("Add a protected delivery file key and original filename for automatic delivery.");
    const occupiedMapping = bbResources.find(item => item.resourceId === resourceId && item.productId !== pick.value);
    if (resourceId && occupiedMapping) return alert("That BuiltByBit resource ID is already assigned to another OX DEVS product.");
    product.price = Number(product.price || 0);
    if (!Number.isFinite(product.price) || product.price < 0) return alert("Enter a valid non-negative price.");
    if (!product.name) return alert("Product name is required.");
    if (["image", "builtByBitUrl", "downloadUrl"].some(field => product[field] && !url(product[field]))) {
      return alert("Product links must use HTTPS.");
    }
    ["tags", "features", "gallery"].forEach(field => {
      product[field] = product[field].split("\n").map(item => item.trim()).filter(Boolean);
    });
    product.updated = product.updated || new Date().toISOString().slice(0, 10);
    if (product.price > 0) product.downloadUrl = "";
    product.published = document.getElementById("product-published").checked;
    product.featured = document.getElementById("product-featured").checked;
    const productId = pick.value;
    let savedProductId = productId;
    if (productId) await setDoc(doc(db, "products", productId), product);
    else savedProductId = (await addDoc(collection(db, "products"), product)).id;
    for (const oldMapping of bbResources.filter(item => item.productId === savedProductId && item.resourceId !== resourceId)) {
      await deleteDoc(doc(db, "builtbybitResources", oldMapping.resourceId));
    }
    if (resourceId) {
      await setDoc(doc(db, "builtbybitResources", resourceId), {
        resourceId, productId: savedProductId, productName: product.name,
        file: deliveryFile, fileName: deliveryFileName, enabled: true
      });
      try {
        await fetch("/api/builtbybit/reprocess", { method: "POST", headers: { authorization: "Bearer " + await user.getIdToken() } });
      } catch {}
    }
    alert("Product saved.");
    await renderAdmin(element);
  });

  bind("#delete-product", async () => {
    if (!pick.value) return alert("Choose a product first.");
    if (!confirm("Delete this product? Existing orders will not be deleted.")) return;
    await deleteDoc(doc(db, "products", pick.value));
    for (const mapping of bbResources.filter(item => item.productId === pick.value)) {
      await deleteDoc(doc(db, "builtbybitResources", mapping.resourceId));
    }
    await renderAdmin(element);
  });

  bind("#save-order", async () => {
    const orderId = value("order-orderId");
    const email = value("order-email");
    const status = value("order-status");
    const file = value("order-file");
    const fileName = value("order-fileName");
    if (!safeOrderId.test(orderId)) return alert("Order ID may contain only letters, numbers, underscores and hyphens.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return alert("Enter the buyer's exact Firebase email address.");
    if (!value("order-product")) return alert("Product name is required.");
    if (status === "verified" && (!safeKey.test(file) || !fileName)) {
      return alert("A verified order needs a protected file key and original filename. Upload the file first.");
    }
    await setDoc(doc(db, "orders", orderId), {
      email, product: value("order-product"), status,
      file: status === "verified" ? file : "",
      fileName: status === "verified" ? fileName.slice(0, 180) : "",
      date: new Date().toISOString().slice(0, 10)
    });
    alert("Order saved.");
    await renderAdmin(element);
  });

  bind("#retry-bb-events", async button => {
    button.disabled = true;
    const response = await fetch("/api/builtbybit/reprocess", { method: "POST", headers: { authorization: "Bearer " + await user.getIdToken() } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not retry BuiltByBit events.");
    alert("Processed " + Number(result.processed || 0) + " pending purchase event(s).");
    await renderAdmin(element);
  });

  bind("[data-request-status]", async button => {
    await updateDoc(doc(db, "requests", button.dataset.requestId), { status: button.dataset.requestStatus });
    await renderAdmin(element);
  });
  bind("[data-review-status]", async button => {
    await updateDoc(doc(db, "reviews", button.dataset.reviewId), { status: button.dataset.reviewStatus });
    await renderAdmin(element);
  });

  await renderAdminExtras(element);
}

async function renderAdminExtras(element) {
  const [contentItems, applications] = await Promise.all([
    all(collection(db, "content")),
    all(collection(db, "applications"))
  ]);
  element.insertAdjacentHTML("beforeend",
    "<h2>Protected file upload</h2><p>Upload a file, then copy the generated key into the order's file field and the original filename into fileName.</p>" +
    "<input type=\"file\" id=\"paid-file\"><button class=\"btn\" id=\"upload-file\">Upload protected file</button><p id=\"upload-status\" role=\"status\"></p>" +
    "<h2>Website content</h2><p>For policies, use the titles Terms, Refunds or Privacy. Draft legal copy must be reviewed before launch.</p>" +
    "<select id=\"content-pick\"><option value=\"\">New entry</option>" +
    contentItems.map(item => "<option value=\"" + esc(item.id) + "\">" + esc(item.type) + ": " + esc(item.title) + "</option>").join("") +
    "</select><div class=\"form\"><select id=\"content-type\">" +
    ["faq", "update", "reward", "review", "policy"].map(type => "<option value=\"" + type + "\">" + type + "</option>").join("") +
    "</select><label>Title<input id=\"content-title\"></label><label>Version<input id=\"content-version\"></label>" +
    "<label>Text<textarea id=\"content-body\" rows=\"6\"></textarea></label></div>" +
    "<button class=\"btn\" id=\"save-content\">Save content</button> <button class=\"btn\" id=\"delete-content\">Delete content</button>" +
    "<h2>Creator applications</h2>" +
    (applications.map(application => {
      const details = Object.entries(application).filter(entry => entry[0] !== "id" && entry[0] !== "status")
        .map(entry => entry[0] + ": " + entry[1]).join("\n");
      return "<article class=\"card\"><p class=\"text\">" + esc(details) + "</p><p>Status: " +
        esc(application.status || "pending") + "</p>" +
        ["pending", "accepted", "rejected"].map(status => "<button class=\"btn\" data-application-status=\"" + status +
          "\" data-application-id=\"" + esc(application.id) + "\">" + status + "</button>").join("") + "</article>";
    }).join("") || "<p>No applications yet.</p>")
  );

  const fileInput = document.getElementById("paid-file");
  bind("#upload-file", async button => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return alert("Choose a file first.");
    const chunkSize = 3_500_000;
    const partCount = Math.max(1, Math.ceil(file.size / chunkSize));
    if (partCount > 128) return alert("This file exceeds the current 128-part upload limit (about 448 MB).");
    const key = crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, "");
    const status = document.getElementById("upload-status");
    button.disabled = true;
    try {
      for (let part = 0; part < partCount; part++) {
        status.textContent = "Uploading part " + (part + 1) + " of " + partCount + "…";
        const response = await fetch("/api/files?key=" + encodeURIComponent(key) +
          "&part=" + part + "&parts=" + partCount, {
            method: "POST",
            headers: { authorization: "Bearer " + await user.getIdToken() },
            body: file.slice(part * chunkSize, Math.min(file.size, (part + 1) * chunkSize))
          });
        if (!response.ok) throw new Error(await response.text());
      }
      status.textContent = "Upload complete. File key: " + key + " · Original filename: " + file.name;
      try { await navigator.clipboard.writeText(key); status.textContent += " · Key copied to clipboard."; } catch {}
    } finally {
      button.disabled = false;
    }
  });

  const contentPick = document.getElementById("content-pick");
  contentPick.onchange = () => {
    const item = contentItems.find(entry => entry.id === contentPick.value) || {};
    document.getElementById("content-type").value = item.type || "faq";
    document.getElementById("content-title").value = item.title || "";
    document.getElementById("content-version").value = item.version || "";
    document.getElementById("content-body").value = item.body || "";
  };
  bind("#save-content", async () => {
    const item = {
      type: value("content-type"),
      title: value("content-title"),
      version: value("content-version"),
      body: document.getElementById("content-body").value
    };
    if (!item.title) return alert("Content title is required.");
    if (contentPick.value) await setDoc(doc(db, "content", contentPick.value), item);
    else await addDoc(collection(db, "content"), item);
    await renderAdmin(element);
  });
  bind("#delete-content", async () => {
    if (!contentPick.value) return alert("Choose a content entry first.");
    if (!confirm("Delete this content entry?")) return;
    await deleteDoc(doc(db, "content", contentPick.value));
    await renderAdmin(element);
  });
  bind("[data-application-status]", async button => {
    await updateDoc(doc(db, "applications", button.dataset.applicationId), { status: button.dataset.applicationStatus });
    await renderAdmin(element);
  });
}

window.oxReviewForm = async (productId, element) => {
  if (!element || !db) {
    if (element) element.innerHTML = "<h2>Customer reviews</h2><p>Reviews are not connected yet.</p>";
    return;
  }
  const reviews = await all(query(
    collection(db, "reviews"),
    where("productId", "==", productId),
    where("status", "==", "published")
  ));
  const publicList = reviews.map(review =>
    "<article class=\"card\"><p>Verified customer · " + esc(review.rating) +
    "/5</p><p>" + esc(review.body) + "</p></article>"
  ).join("") || "<p>No published reviews yet.</p>";

  if (!user || !user.emailVerified) {
    element.innerHTML = "<h2>Customer reviews</h2>" + publicList +
      "<p>Sign in with a verified account to submit a review.</p><a class=\"btn\" href=\"#/account\">Sign in</a>";
    return;
  }

  element.innerHTML = "<h2>Customer reviews</h2>" + publicList +
    "<h3>Write a review</h3><label>Rating<select id=\"review-rating\"><option value=\"5\">5 — Excellent</option><option value=\"4\">4 — Good</option>" +
    "<option value=\"3\">3 — Average</option><option value=\"2\">2 — Poor</option><option value=\"1\">1 — Very poor</option></select></label>" +
    "<label>Review<textarea id=\"review-body\" rows=\"4\" maxlength=\"1200\"></textarea></label>" +
    "<button class=\"btn\" id=\"submit-review\">Submit review</button><p id=\"review-message\" role=\"status\"></p>";
  bind("#submit-review", async button => {
    const body = value("review-body");
    if (body.length < 10 || body.length > 1200) return alert("Review must be 10–1,200 characters.");
    button.disabled = true;
    try {
      const reviewId = productId + "_" + user.uid;
      await setDoc(doc(db, "reviews", reviewId), {
        productId, rating: Number(value("review-rating")),
        body, status: "pending", createdAt: serverTimestamp()
      });
      document.getElementById("review-message").textContent = "Review submitted for founder moderation. Only one review per account and product is allowed.";
      document.getElementById("review-body").value = "";
    } finally {
      button.disabled = false;
    }
  });
};
