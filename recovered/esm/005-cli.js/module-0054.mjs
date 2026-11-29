// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/cli.js
// Original module marker: src/bootstrap-node.ts



// src/bootstrap-node.ts
import * as path from "node:path";

import * as fs from "node:fs";
import * as os from "node:os";

import { Buffer as Buffer2 } from "node:buffer";

import { createRequire } from "node:module";

var require2 = createRequire(import.meta.url);

var isWindows = process.platform === "win32";

if (process.platform === "linux") {
  Buffer2.poolSize = 8 * 1024;
}

Error.stackTraceLimit = 100;

if (!process.env["VSCODE_HANDLES_SIGPIPE"]) {
  let didLogAboutSIGPIPE = false;
  process.on("SIGPIPE", () => {
    if (!didLogAboutSIGPIPE) {
      didLogAboutSIGPIPE = true;
      console.error(new Error(`Unexpected SIGPIPE`));
    }
  });
}

function setupCurrentWorkingDirectory() {
  try {
    if (typeof process.env["VSCODE_CWD"] !== "string") {
      process.env["VSCODE_CWD"] = process.cwd();
    }
    if (process.platform === "win32") {
      process.chdir(path.dirname(process.execPath));
    }
  } catch (err) {
    console.error(err);
  }
}

setupCurrentWorkingDirectory();

function enableASARSupport() {
  if (!process.env["ELECTRON_RUN_AS_NODE"] && !process.versions["electron"]) {
    return;
  }
  if (process.env["VSCODE_DEV"]) {
    return;
  }
  const normalizeDriveLetter = (p) => {
    if (isWindows && p.length >= 2 && p.charCodeAt(1) === 58) {
      const code = p.charCodeAt(0);
      if (code >= 65 && code <= 90 || code >= 97 && code <= 122) {
        return p[0].toLowerCase() + p.slice(1);
      }
    }
    return p;
  };
  const NODE_MODULES_PATH = normalizeDriveLetter(path.join(import.meta.dirname, "../node_modules"));
  const Module = require2("node:module");
  const originalResolveLookupPaths = Module._resolveLookupPaths;
  Module._resolveLookupPaths = function(request, parent) {
    const paths = originalResolveLookupPaths(request, parent);
    if (Array.isArray(paths)) {
      for (let i = 0, len = paths.length; i < len; i++) {
        if (normalizeDriveLetter(paths[i]) === NODE_MODULES_PATH) {
          paths.splice(i, 0, `${paths[i]}.asar`);
          break;
        }
      }
    }
    return paths;
  };
}

enableASARSupport();

function ocCliPointerFilePath() {
  if (process.platform === "win32") {
    const roaming = process.env["APPDATA"] || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(roaming, "OpenCode", "data-location.json");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "OpenCode", "data-location.json");
  }
  const xdgConfig = process.env["XDG_CONFIG_HOME"] || path.join(os.homedir(), ".config");
  return path.join(xdgConfig, "OpenCode", "data-location.json");
}

function ocCliDefaultDataRoot() {
  if (process.platform === "win32") {
    const local = process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local");
    return path.join(local, "OpenCode", "Data");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "OpenCode", "Data");
  }
  const xdgData = process.env["XDG_DATA_HOME"] || path.join(os.homedir(), ".local", "share");
  return path.join(xdgData, "OpenCode", "Data");
}

function configurePortable(product3) {
  const appRoot = path.dirname(import.meta.dirname);
  function getApplicationPath() {
    if (process.env["VSCODE_DEV"]) {
      return appRoot;
    }
    if (process.platform === "darwin") {
      return path.dirname(path.dirname(path.dirname(appRoot)));
    }
    if (process.platform === "win32" && product3.win32VersionedUpdate) {
      return path.dirname(path.dirname(path.dirname(appRoot)));
    }
    return path.dirname(path.dirname(appRoot));
  }
  function resolveCliDataRoot() {
    const application = getApplicationPath();
    const argv = process.argv.slice(1);
    const same = (a, b) => process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
    const recoveryData = path.join(application, ".recovery-profile");
    if (argv.includes("--recovery-profile") || (process.env["VSCODE_PORTABLE"] && same(process.env["VSCODE_PORTABLE"], recoveryData))) {
      fs.mkdirSync(path.join(recoveryData, "tmp"), { recursive: true });
      return recoveryData;
    }
    if (fs.existsSync(path.join(application, ".portable-isolated")) || argv.includes("--isolated") || process.env["OPENCODE_ISOLATED"] === "1") {
      const iso = path.join(application, "data");
      fs.mkdirSync(path.join(iso, "tmp"), { recursive: true });
      return iso;
    }
    const envHub = process.env["OPENCODE_DATA_ROOT"]?.trim();
    if (envHub) {
      const resolved = path.resolve(envHub);
      fs.mkdirSync(path.join(resolved, "tmp"), { recursive: true });
      return resolved;
    }
    const pointerPath = ocCliPointerFilePath();
    const defaultRoot = ocCliDefaultDataRoot();
    let target = defaultRoot;
    try {
      if (fs.existsSync(pointerPath)) {
        const parsed = JSON.parse(fs.readFileSync(pointerPath, "utf8"));
        if (parsed && typeof parsed.dataRoot === "string" && parsed.dataRoot.trim()) {
          target = path.resolve(parsed.dataRoot.trim());
        }
      }
    } catch {}
    try {
      fs.mkdirSync(path.join(target, "tmp"), { recursive: true });
    } catch {
      target = defaultRoot;
      fs.mkdirSync(path.join(target, "tmp"), { recursive: true });
    }
    process.env["OPENCODE_DATA_ROOT"] = target;
    process.env["OPENCODE_DEFAULT_DATA_ROOT"] = defaultRoot;
    process.env["OPENCODE_DATA_POINTER_FILE"] = pointerPath;
    if (!process.env["OPENCODE_AUTOMATION_HOME"]) process.env["OPENCODE_AUTOMATION_HOME"] = path.join(target, "shared-automation");
    if (!process.env["OPENCODE_MULTICA_HOME"]) process.env["OPENCODE_MULTICA_HOME"] = path.join(target, "shared-automation", "multica");
    if (!process.env["HARK_ASR_HOME"]) process.env["HARK_ASR_HOME"] = path.join(target, "hark-asr");
    return target;
  }
  const portableDataPath = resolveCliDataRoot();
  const isPortable = fs.existsSync(portableDataPath);
  const portableTempPath = path.join(portableDataPath, "tmp");
  const isTempPortable = isPortable && fs.existsSync(portableTempPath);
  if (isPortable) {
    process.env["VSCODE_PORTABLE"] = portableDataPath;
  } else {
    delete process.env["VSCODE_PORTABLE"];
  }
  if (isTempPortable) {
    if (!process.env["OPENCODE_ORIG_TEMP_ENV"]) {
      const ocOrig = {};
      for (const k of ["TEMP", "TMP", "TMPDIR"]) ocOrig[k] = process.env[k] ?? null;
      process.env["OPENCODE_ORIG_TEMP_ENV"] = JSON.stringify(ocOrig);
    }
    process.env["OPENCODE_PORTABLE_TEMP"] = portableTempPath;
  }
  return {
    portableDataPath,
    isPortable
  };
}
export { setupCurrentWorkingDirectory, enableASARSupport, configurePortable, path, fs, Buffer2, createRequire, require2, isWindows };
