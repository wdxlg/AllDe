// allde-new-windows-20261216 regression: a bridged run_command script must not leave bash `$_`
// holding the OSC start marker (`\033]633;AllDe;<token>;S;<n>\007`). An unescaped `$_` in a
// double-quoted `powershell -Command "... ? { $_.Name ... }"` used to expand to that marker,
// and PowerShell ran its `AllDe` segment (the allde CLI) once per pipeline item -> window flood.
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const root = path.resolve(__dirname, "..");
const mjs = fs.readFileSync(path.join(root, "recovered/esm/000-extension.js/module-0165.mjs"), "utf8");
const ts = fs.readFileSync(path.join(root, "recovered/typescript/extensions/allde/src/ide-tool-broker.ts"), "utf8");
let fail = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };

// 1) Pull writeTempScript out of the shipped module and run it with real fs/path/os.
const start = mjs.indexOf("function writeTempScript(");
const end = mjs.indexOf("\nfunction encodingPreludeInsertIndex", start);
ok(start >= 0 && end > start, "found writeTempScript in module-0165.mjs");
const src = mjs.slice(start, end);
const writeTempScript = new Function("import_node_path30", "import_node_os9", "import_node_fs23", "encodingPreludeInsertIndex",
  src + "\nreturn writeTempScript;")({ default: path }, { default: os }, { default: fs }, () => -1);
ok(/:\s*'\$_'/.test(ts.slice(ts.indexOf("function writeTempScript("), ts.indexOf("function encodingPreludeInsertIndex"))),
  "ide-tool-broker.ts writeTempScript has the same `: '$_'` reset");

const marker = "printf '\\033]633;AllDe;testtoken123;S;7\\007'";
const command = "printf '[%s]\\n' \"$_\"\nprintf 'after:[%s]\\n' done";
const scriptPath = writeTempScript("cmd_regr" + Date.now().toString(16), command, "bash", marker);
const body = fs.readFileSync(scriptPath, "utf8");
ok(body.split("\n")[0].startsWith(marker + "; : '$_'; "), "marker, $_ reset and payload share line 1");

const shells = [];
const gitBash = [process.env.ALLDE_TEST_BASH,
  "E:/allde/resources/app/extensions/allde/runtime/git/usr/bin/bash.exe",
  "E:/allde/resources/app/extensions/allde/runtime/git/bin/bash.exe", "/bin/bash"].find(p => p && fs.existsSync(p));
if (gitBash) shells.push([gitBash, ["--noprofile", "--norc", scriptPath]]);
const brush = "E:/allde/resources/app/extensions/allde/runtime/brush/brush.exe";
if (fs.existsSync(brush)) shells.push([brush, ["--noprofile", "--norc", "--no-config", scriptPath]]);
ok(shells.length > 0, "found at least one shell to execute the script");
for (const [exe, args] of shells) {
  let out = "";
  try { out = cp.execFileSync(exe, args, { encoding: "utf8", timeout: 20000 }); }
  catch (e) { out = String(e.stdout || "") + String(e.stderr || ""); }
  const clean = out.replace(/\x1b\]633;[^\x07]*\x07/g, "");
  ok(!/633;AllDe/.test(clean) && !clean.includes("testtoken123"), path.basename(exe) + ": $_ does not leak the marker");
  ok(clean.includes("[$_]"), path.basename(exe) + ": $_ expands to literal $_ (got " + JSON.stringify(clean.trim()) + ")");
}
fs.rmSync(scriptPath, { force: true });
console.log(fail ? "FAILED " + fail : "ALL PASS");
process.exit(fail ? 1 : 0);
