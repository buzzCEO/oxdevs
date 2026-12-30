let content = [];
const of = type => content.filter(item => item.type === type);
const block = list => list.map(item =>
  "<details><summary>" + esc(item.title) + " " + esc(item.version) + "</summary><p class=\"text\">" +
  esc(item.body) + "</p></details>"
).join("") || "<p>Nothing published yet.</p>";

const previousRoute = route;
route = function () {
  let hash = location.hash;
  try { hash = decodeURIComponent(hash); } catch {}
  const [, page, parameter] = hash.split("/");
  previousRoute();

  if (page === "updates") appRoot.innerHTML = "<h1>Product updates</h1>" + block(of("update"));
  else if (page === "rewards") appRoot.innerHTML = "<h1>Member rewards</h1>" + block(of("reward"));
  else if (page === "faq") {
    of("faq").forEach(item => {
      if (!FAQ.some(entry => entry[0] === item.title)) FAQ.push([item.title, item.body]);
    });
    previousRoute();
  } else if (page === "policies") {
    const policy = of("policy").find(item => item.title.toLowerCase() === (parameter || "").toLowerCase());
    if (policy) appRoot.innerHTML = "<h1>" + esc(policy.title) + "</h1><p class=\"text\">" + esc(policy.body) + "</p>";
  } else if (page === "sell") {
    appRoot.innerHTML =
      "<h1>Become a creator</h1><p class=\"text\">Submit work you own or may distribute, with a portfolio and preview link. Every application is reviewed manually; submitting does not grant seller privileges.</p>" +
      "<form id=\"creator-application\" class=\"form\">" +
      "<label>Name<input name=\"name\" maxlength=\"80\" required></label>" +
      "<label>Discord username<input name=\"discord\" maxlength=\"80\" required></label>" +
      "<label>Email<input name=\"email\" type=\"email\" maxlength=\"254\" required></label>" +
      "<label>Portfolio URL<input name=\"portfolio\" type=\"url\" maxlength=\"500\" placeholder=\"https://\" required></label>" +
      "<label>Creator category<select name=\"category\" required><option value=\"\">Choose one</option>" +
      ["Scripting", "Building", "UI design", "Modelling", "VFX", "Animation", "Other"].map(value =>
        "<option value=\"" + value + "\">" + value + "</option>").join("") +
      "</select></label>" +
      "<label>Experience and description<textarea name=\"description\" minlength=\"20\" maxlength=\"3000\" rows=\"6\" required></textarea></label>" +
      "<label>Work preview URL<input name=\"preview\" type=\"url\" maxlength=\"500\" placeholder=\"https://\" required></label>" +
      "<label class=\"honeypot\" aria-hidden=\"true\">Website<input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label>" +
      "<button class=\"btn\" type=\"submit\" id=\"creator-submit\">Submit application</button><p id=\"creator-message\" role=\"status\"></p></form>";
    const form = document.getElementById("creator-application");
    form.onsubmit = async event => {
      event.preventDefault();
      const button = document.getElementById("creator-submit");
      const message = document.getElementById("creator-message");
      const data = Object.fromEntries(new FormData(form).entries());
      button.disabled = true;
      message.textContent = "Submitting…";
      try {
        const response = await fetch("/api/applications", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "The application could not be submitted.");
        message.textContent = result.message || "Application submitted for manual review.";
        form.reset();
      } catch (error) {
        message.textContent = error.message + " You can also contact oxdevsteam@gmail.com.";
        button.disabled = false;
      }
    };
  } else if (page === "p") {
    const item = products.find(product => product.id === parameter);
    if (item) {
      const gallery = [].concat(item.gallery || []).map(image => url(image)
        ? "<img class=\"cover\" src=\"" + url(image) + "\" alt=\"" + esc(item.name) + " gallery image\" loading=\"lazy\">"
        : "").join("");
      appRoot.insertAdjacentHTML("beforeend",
        gallery + "<p><a href=\"#/updates\">Product updates</a></p><h2>Related products</h2>" +
        cards(products.filter(product => product.category === item.category && product.id !== item.id).slice(0, 4)));
    }
  }
};

async function loadContent() {
  if (!OX.projectId || !OX.apiKey) return;
  try {
    const response = await fetch(
      "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(OX.projectId) +
      "/databases/(default)/documents/content?pageSize=300&key=" + encodeURIComponent(OX.apiKey)
    );
    if (!response.ok) return;
    const result = await response.json();
    content = (result.documents || []).map(document => Object.fromEntries(
      Object.entries(document.fields || {}).map(([key, field]) => [key, val(field)])
    ));
  } catch {
    content = [];
  }
}
