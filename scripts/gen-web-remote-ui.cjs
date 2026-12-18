// AllDe web-remote-20261122: regenerate recovered/esm/000-extension.js/web-remote-ui.mjs from recovered/web-remote-ui/*.
// Run from anywhere: node scripts/gen-web-remote-ui.cjs   (the build does not run this; commit the generated module)
// web-remote-2-20261122: also packs sw.js (its __OC_SHELL_VERSION__ = hash of the shell files) and PNG icons ("base64:" prefix).
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.resolve(__dirname, "..");
const dir = path.join(root, "recovered", "web-remote-ui");
const out = path.join(root, "recovered", "esm", "000-extension.js", "web-remote-ui.mjs");
const names = ["index.html", "app.css", "app.js", "oc-model-picker.js", "icon.svg", "manifest.webmanifest", "sw.js"];
const binary = ["icon-192.png", "icon-512.png", "apple-touch-icon.png"];
const obj = {};
const hash = crypto.createHash("sha256");
const read = file => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const shared = ext => read(path.join(root, "recovered", "web-shim", "overlay", "desktop-controls." + ext));
for (const n of names) {
  let text = read(path.join(dir, n));
  if (n === "app.js") text = read(path.join(root, "recovered/shared/ink-editor.mjs")) + "\n;\n" + shared("js") + "\n;\n" + text;
  if (n === "app.css") text += "\n" + shared("css");
  obj[n] = text;
  if (n !== "sw.js") hash.update(n + "\0" + text);
}
for (const n of binary) { const b = fs.readFileSync(path.join(dir, n)); obj[n] = "base64:" + b.toString("base64"); hash.update(n + "\0").update(b); }
const version = hash.digest("hex").slice(0, 12);
if (!obj["sw.js"].includes("__OC_SHELL_VERSION__")) throw new Error("sw.js lacks __OC_SHELL_VERSION__");
obj["sw.js"] = obj["sw.js"].replace("__OC_SHELL_VERSION__", version);
const body = "// Generated from recovered/web-remote-ui/ by scripts/gen-web-remote-ui.cjs — do not edit by hand.\n" +
  "// AllDe Web Remote static UI (web-remote-20261122): served by web-remote.mjs at /web/.\n" +
  "var OC_WEB_REMOTE_UI = " + JSON.stringify(obj).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + ";\n" +
  "export { OC_WEB_REMOTE_UI };\n";
fs.writeFileSync(out, body);
console.log("wrote", path.relative(root, out), body.length, "bytes, shell version", version);
