// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/api/worker/extensionHostWorkerMain.js
// Original module marker: src/vs/workbench/contrib/mcp/common/allDeMcpLaunchOptions.ts



// src/vs/workbench/contrib/mcp/common/allDeMcpLaunchOptions.ts
var ALLDE_MANAGED_HTTP_HEADER = "x-allde-managed-streamable-http";

var ALLDE_MCP_OAUTH_HEADER = "x-allde-mcp-oauth";

var ALLDE_MCP_TIMEOUT_HEADER = "x-allde-mcp-timeout-ms";

var ALLDE_MCP_TIMEOUT_ENV = "ALLDE_MCP_TIMEOUT_MS";

function allDeMcpLaunchOptions(launch) {
  const headers = [...launch.headers ?? []];
  const marker = headers.find(([name2]) => name2.toLowerCase() === ALLDE_MANAGED_HTTP_HEADER)?.[1];
  const managed = marker !== void 0 || launch.env?.["ALLDE_MCP_MANAGED"] === "1";
  const rawTimeout = marker !== void 0 ? headers.find(([name2]) => name2.toLowerCase() === ALLDE_MCP_TIMEOUT_HEADER)?.[1] : launch.env?.[ALLDE_MCP_TIMEOUT_ENV];
  const value = typeof rawTimeout === "string" || typeof rawTimeout === "number" ? Number(rawTimeout) : NaN;
  return {
    managed,
    httpTransport: marker === "auto" || marker === "sse" ? marker : "streamable-http",
    timeoutMs: managed && Number.isFinite(value) && value >= 1e3 && value <= 36e5 ? Math.round(value) : void 0
  };
}
export { allDeMcpLaunchOptions, ALLDE_MANAGED_HTTP_HEADER, ALLDE_MCP_OAUTH_HEADER, ALLDE_MCP_TIMEOUT_HEADER, ALLDE_MCP_TIMEOUT_ENV };
