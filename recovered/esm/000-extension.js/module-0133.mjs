// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/build-info.ts
import { define_ALLDE_BUILD_INFO_default, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { ALLDE_BEHAVIOR_VERSION } from "./module-0134.mjs";


// src/build-info.ts
init_define_ALLDE_BUILD_INFO();


// src/build-info.ts
function injectedBuildInfo() {
  if (typeof define_ALLDE_BUILD_INFO_default === "undefined") return {};
  return define_ALLDE_BUILD_INFO_default ?? {};
}

function asNonEmptyString(value) {
  return typeof value === "string" && value.length > 0 ? value : void 0;
}

function getBuildInfo() {
  const injected = injectedBuildInfo();
  return {
    version: asNonEmptyString(injected.version) ?? ALLDE_BEHAVIOR_VERSION,
    gitSha: asNonEmptyString(injected.gitSha) ?? "unknown",
    builtAt: asNonEmptyString(injected.builtAt) ?? "unknown",
    release: injected.release === true
  };
}
export { injectedBuildInfo, asNonEmptyString, getBuildInfo };
