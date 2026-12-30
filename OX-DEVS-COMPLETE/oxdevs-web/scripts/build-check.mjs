import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const required = [
  "public/index.html", "public/style.css", "public/app.js", "public/extra.js",
  "public/ui.js", "public/account.js", "public/config.js", "public/logo-white.png",
  "public/logo.jpg", "public/favicon.png", "public/banner.jpg",
  "netlify/functions/files.mjs", "netlify/functions/applications.mjs",\n  "netlify/functions/_lib/firebase-rest.mjs", "netlify/functions/_lib/builtbybit-core.mjs",\n  "netlify/functions/builtbybit-start.mjs", "netlify/functions/builtbybit-callback.mjs",\n  "netlify/functions/builtbybit-webhook.mjs", "netlify/functions/builtbybit-status.mjs",\n  "netlify/functions/builtbybit-reprocess.mjs", "BUILTBYBIT_SETUP.md",
  "firestore.rules", "netlify.toml", ".env.example"
];
for (const file of required) {
  if (!fs.existsSync(path.join(root, file))) throw new Error("Missing required file: " + file);
}
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
for (const script of ["config.js", "app.js", "extra.js", "ui.js", "account.js"]) {
  if (!html.includes(script)) throw new Error("index.html does not load " + script);
}
const jsFiles = [
  "public/app.js", "public/extra.js", "public/ui.js", "public/account.js",
  "public/config.js", "netlify/functions/files.mjs", "netlify/functions/applications.mjs",\n  "netlify/functions/_lib/firebase-rest.mjs", "netlify/functions/_lib/builtbybit-core.mjs",\n  "netlify/functions/builtbybit-start.mjs", "netlify/functions/builtbybit-callback.mjs",\n  "netlify/functions/builtbybit-webhook.mjs", "netlify/functions/builtbybit-status.mjs",\n  "netlify/functions/builtbybit-reprocess.mjs"
];
for (const file of jsFiles) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  if (result.status !== 0) throw new Error("Syntax check failed for " + file + ": " + result.stderr);
}
const config = fs.readFileSync(path.join(root, "public/config.js"), "utf8");
if (/projectId:\s*["'][^"']+["']/.test(config) || /apiKey:\s*["'][^"']+["']/.test(config)) {
  throw new Error("Do not commit Firebase project credentials to the starter config; set them locally before launch.");
}
console.log("Build checks passed: required files exist, scripts are referenced, and JavaScript syntax is valid.");
