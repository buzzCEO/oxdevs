const $ = selector => document.querySelector(selector);
const appRoot = $("#app");
const app = appRoot; // Compatibility alias used by the homepage and content scripts.
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => "&#" + char.charCodeAt(0) + ";");
const url = value => /^https:\/\//i.test(value || "") ? esc(value) : "";
const CATS = ["Deluxe Systems", "Standard Systems", "Asset Packs", "Free Systems", "Scripts", "UI Kits", "Models", "Animations", "VFX", "Development Tools", "Bundles"];
let products = [];
let problem = "";

const val = value => {
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(val);
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("stringValue" in value) return value.stringValue;
  return null;
};

async function load() {
  if (!OX.projectId || !OX.apiKey) {
    problem = "The catalogue is not connected yet.";
    return;
  }
  try {
    const response = await fetch(
      "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(OX.projectId) +
      "/databases/(default)/documents:runQuery?key=" + encodeURIComponent(OX.apiKey),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "products" }],
            where: { fieldFilter: { field: { fieldPath: "published" }, op: "EQUAL", value: { booleanValue: true } } }
          }
        })
      }
    );
    if (!response.ok) throw new Error("Catalogue query failed");
    const rows = await response.json();
    products = rows.filter(row => row.document).map(row => ({
      id: row.document.name.split("/").pop(),
      ...Object.fromEntries(Object.entries(row.document.fields || {}).map(([key, value]) => [key, val(value)]))
    }));
  } catch {
    problem = "Products could not be loaded. Refresh to try again.";
  }
}

const price = product => Number(product.price) > 0 ? "$" + Number(product.price).toFixed(2) : "Free";
const cards = list => list.length
  ? "<div class=\"grid\">" + list.map(product =>
      "<a class=\"card\" href=\"#/p/" + encodeURIComponent(product.id) + "\">" +
      (url(product.image) ? "<img src=\"" + url(product.image) + "\" alt=\"" + esc(product.name) + "\" loading=\"lazy\">" : "") +
      "<h3>" + esc(product.name) + "</h3><b>" + price(product) + "</b></a>"
    ).join("") + "</div>"
  : "<p>" + esc(problem || "No products here yet.") + "</p>";

function shop(category) {
  appRoot.innerHTML =
    "<h1>" + esc(category || "Shop") + "</h1>" +
    "<label>Search<input id=\"q\" placeholder=\"Search name or tag\" aria-label=\"Search products\"></label>" +
    "<label>Category<select id=\"c\"><option value=\"\">All categories</option>" +
    CATS.map(item => "<option value=\"" + esc(item) + "\"" + (item === category ? " selected" : "") + ">" + esc(item) + "</option>").join("") +
    "</select></label>" +
    "<label>Price<select id=\"f\"><option value=\"\">Free and paid</option><option value=\"free\">Free</option><option value=\"paid\">Paid</option></select></label>" +
    "<label>Sort<select id=\"s\"><option value=\"new\">Newest</option><option value=\"az\">A to Z</option><option value=\"low\">Price, low to high</option></select></label>" +
    "<div id=\"list\"></div>";
  const draw = () => {
    const queryText = $("#q").value.toLowerCase();
    const selectedCategory = $("#c").value;
    const filter = $("#f").value;
    const sort = $("#s").value;
    const list = products.filter(product =>
      (!selectedCategory || (selectedCategory === "Free Systems" ? !(Number(product.price) > 0) : product.category === selectedCategory)) &&
      (!filter || (Number(product.price) > 0) === (filter === "paid")) &&
      (String(product.name || "") + " " + [].concat(product.tags || []).join(" ")).toLowerCase().includes(queryText)
    );
    list.sort((a, b) => sort === "az"
      ? String(a.name).localeCompare(String(b.name))
      : sort === "low" ? Number(a.price) - Number(b.price)
      : String(b.updated || "").localeCompare(String(a.updated || "")));
    $("#list").innerHTML = cards(list);
  };
  appRoot.oninput = draw;
  draw();
}

function product(id) {
  const item = products.find(product => product.id === id);
  if (!item) {
    appRoot.innerHTML = "<p>" + esc(problem || "Product not found.") + "</p>";
    return;
  }
  const externalLink = url(Number(item.price) > 0 ? item.builtByBitUrl : item.downloadUrl);
  const buttonLabel = Number(item.price) > 0 ? "Buy on BuiltByBit" : "Get free product";
  appRoot.innerHTML =
    "<h1>" + esc(item.name) + "</h1>" +
    (url(item.image) ? "<img class=\"cover\" src=\"" + url(item.image) + "\" alt=\"" + esc(item.name) + "\">" : "") +
    "<p><b>" + price(item) + "</b></p>" +
    (externalLink
      ? "<a class=\"btn\" href=\"" + externalLink + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + buttonLabel + "</a>"
      : "<button class=\"btn\" disabled>Coming soon</button>") +
    (Number(item.price) > 0 ? "<p>After checkout, connect your BuiltByBit account in <a href=\"#/account\">My Orders</a> to receive automatic delivery.</p>" : "") +
    "<a class=\"btn\" href=\"#/support\">Get support</a>" +
    ["Description", "Features", "Included files", "Compatibility", "Requirements", "Installation", "Version", "Changelog", "Last updated"]
      .map((title, index) => {
        const field = ["description", "features", "files", "compatibility", "requirements", "installation", "version", "changelog", "updated"][index];
        if (!item[field]) return "";
        return "<h2>" + title + "</h2><p class=\"text\">" +
          esc([].concat(item[field]).join("\n")) + "</p>";
      }).join("") +
    "<div id=\"review-area\"><h2>Customer reviews</h2><p>Loading reviews…</p></div>";
  if (typeof window.oxReviewForm === "function") {
    window.oxReviewForm(id, $("#review-area")).catch(() => {
      $("#review-area").innerHTML = "<h2>Customer reviews</h2><p>Reviews are temporarily unavailable.</p>";
    });
  }
}

const FAQ = [
  ["What is OX DEVS?", "A Roblox development studio and marketplace for systems, assets and other digital products."],
  ["Do I need an account for free products?", "No. Open a free product and use its public download link."],
  ["How do I buy a product?", "Select Buy on BuiltByBit to open its external checkout listing. A return redirect does not prove payment."],
  ["I lost my files or my purchase is missing.", "Open a support ticket with your order ID and product name."],
  ["Are refunds available?", "See the Refunds page. Your legal consumer rights still apply."],
  ["Can I sell through OX DEVS?", "Submit a creator application. Every application is reviewed manually."]
];
const DRAFT = "Draft for review before publication.\n\n";
const POLICIES = {
  terms: ["Terms", DRAFT + "Products are digital and licensed under the licence stated with each product. Do not resell or redistribute files unless that licence allows it. OX DEVS retains its intellectual property. Checkout is handled by an external provider under its own terms. Check compatibility before buying. Support is available through Discord or email."],
  refunds: ["Refunds", DRAFT + "Contact support about duplicate payments, failed delivery or defective products, with your order ID. We will investigate and offer a fix, replacement or refund as appropriate. Nothing here limits your legal consumer rights."],
  privacy: ["Privacy", DRAFT + "If you sign in, we store your account email, orders and file requests in Firebase. Our hosting and service providers may receive technical data such as your IP address. External checkout and Discord have their own privacy policies. Contact oxdevsteam@gmail.com for privacy questions or data requests."]
};

function route() {
  let hash = location.hash;
  try { hash = decodeURIComponent(hash); } catch {}
  const [, page, parameter] = hash.split("/");
  appRoot.oninput = null;
  $("nav").classList.remove("open");
  $("#menu").setAttribute("aria-expanded", "false");
  window.scrollTo(0, 0);
  if (page === "shop") shop();
  else if (page === "c") shop(parameter);
  else if (page === "p") product(parameter);
  else if (page === "faq") {
    appRoot.innerHTML = "<h1>FAQs</h1><input id=\"q\" placeholder=\"Search FAQs\" aria-label=\"Search FAQs\"><div id=\"list\"></div>";
    const draw = () => {
      $("#list").innerHTML = FAQ.filter(item => item.join(" ").toLowerCase().includes($("#q").value.toLowerCase()))
        .map(item => "<details><summary>" + esc(item[0]) + "</summary><p>" + esc(item[1]) + "</p></details>").join("") ||
        "<p>No matching questions.</p>";
    };
    appRoot.oninput = draw;
    draw();
  } else if (page === "account" || page === "admin") {
    appRoot.innerHTML = "<p>Loading…</p>";
    if (typeof window.oxAccount === "function") window.oxAccount(page, appRoot);
  } else if (page === "support") {
    appRoot.innerHTML = "<h1>Support</h1><p class=\"text\">Include the product name, your order ID if you have one, and what went wrong. This covers orders, lost files, installation and troubleshooting.</p>" +
      "<a class=\"btn\" href=\"https://discord.gg/4gzaPRZdPh\" target=\"_blank\" rel=\"noopener noreferrer\">Open a ticket</a>" +
      "<a class=\"btn\" href=\"mailto:oxdevsteam@gmail.com\">Email support</a>";
  } else if (page === "policies" && POLICIES[parameter]) {
    appRoot.innerHTML = "<h1>" + POLICIES[parameter][0] + "</h1><p class=\"text\">" + esc(POLICIES[parameter][1]) + "</p>";
  } else {
    appRoot.innerHTML = "<section class=\"hero\"><div><h1>Systems and assets for your Roblox game</h1>" +
      "<p>OX DEVS is a Roblox development studio and digital marketplace.</p>" +
      "<a class=\"btn\" href=\"#/shop\">Shop now</a><a class=\"btn\" href=\"#/c/Free Systems\">Explore free systems</a></div></section>" +
      "<h2>Featured</h2>" + cards(products.filter(item => item.featured));
  }
}

$("#menu").onclick = () => {
  const open = $("nav").classList.toggle("open");
  $("#menu").setAttribute("aria-expanded", String(open));
};
$("#y").textContent = new Date().getFullYear();
