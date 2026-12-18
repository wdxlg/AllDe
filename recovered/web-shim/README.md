# AllDe web (web-shim)

Runs the **unchanged** AllDe desktop workbench (`allde/resources/app/out/vs/workbench/workbench.desktop.main.{js,css}`)
in a normal browser tab. Real DOM, no video streaming. The web follows the desktop automatically because every page
load reads the same build files; a web-only overlay (`overlay/`) is the place for browser-specific tweaks.

The hand-written phone UI (`/web/`, served by the AllDe extension's web remote) is separate and unchanged.

## Start

```
allde\Start-AllDe-Web.cmd                  # this PC: http://localhost:8750/ (opens the browser)
allde\Stop-AllDe-Web.cmd
node allde\web-shim\server.cjs [options]      # same thing by hand (Node.js 22.5+ on PATH)
```

First start downloads the official VS Code server of the same version (1.136.1, commit `a44adf7f`, ~70 MB) into
`allde\data\web-shim\server\` unless `--server <dir>` / `"server"` points to one. All state lives in
`allde\data\web-shim\` (user data; publishing never touches it).

| option / `web-shim.json` key | default | |
|---|---|---|
| `--port` / `port` | 8750 | uses port+1 (VS Code server, 127.0.0.1 only) and port+2 (webviews for remote browsers) |
| `--host` / `host` | 127.0.0.1 | any non-loopback address also needs `--allow-remote` / `"allowRemote": true` |
| `--https-cert f --https-key f`, `--https-pfx f [--https-passphrase p]`, `--https self-signed` / `https` | off | e.g. `tailscale cert <name>` output; self-signed is generated with PowerShell |
| `--folder` / `folder` | home folder | `?folder=E:\path` in the URL opens another folder |
| `--locale` / `locale` | desktop's | otherwise argv.json `locale`, else the Windows UI language |
| `--no-loopback-login` / `loopbackAutoLogin:false` | auto sign-in on localhost | |
| `--open` | | open the page in the default browser as soon as the server listens (right away if this home already runs one); used by `Start-AllDe-Web.cmd` |
| `--print-token`, `--print-url`, `--stop`, `--server`, `--home` | | |

## Startup speed

- The signed-in shell and assets can load during first-run server preparation. The browser waits for the
  authenticated `/__shim/remote-status` before starting the remote workbench; the server commit may only
  become available after installation. Preparation errors are shown in the splash, not an empty explorer.
- Both the workspace URI and the remote extension host use the public `hostname:port` (including `:443`
  for HTTPS and `:80` for HTTP). A reverse proxy must forward WebSocket upgrades on that same origin.
- `index.html` registers the file import map before preloading the versioned workbench. Packaged builds
  include Brotli and gzip representations under `web-shim/prebuilt/`. A missing/stale representation or
  custom desktop build falls back to the existing worker and per-version disk cache. Concurrent requests
  for a build and encoding share one job; a matching ETag avoids loading the bundle.
- The UI message table (~1 MB) is served once per version under `/__shim/nls/<hash>.json` (immutable); `config.json`
  carries only `nls.messagesUrl` and `web/shim.js` puts the messages back into the configuration.
- Not done (needs your OK): starting the server at Windows sign-in, so the first page load skips the server start.

## Full and restricted access

The authenticated full workbench uses the desktop UI except for AllDe's desktop-only
MCP page and connection controls (`mcp-page` and `mcp-connection`). Screen viewing
and input still have their own permissions. A restricted account uses the lite UI;
model choices require both `chat.view` and `chat.mode`. Managing providers there
also needs `webviews`, `ide.commands` and `ide.settings`.

With the desktop open, the full extension host merges the live desktop catalog
and groups with Web-only entries, preferring desktop IDs. Manage desktop providers
on the desktop; the Web profile remains separate. The shim renews a short lease
only for authenticated full IPC connections. The desktop supplies the provider
credential on a fixed upstream route, not in the picker, Web storage or browser.
Closing the desktop removes these routes; Web-only providers still work.

## Web-only customisation

The shipped Web profiles leave AllDe's MCP management and connection UI to the desktop.
Both desktop viewers share `overlay/desktop-controls.js` and `.css`; after changing them,
run `node scripts/gen-web-remote-ui.cjs` to update the lite shell and its cache key.

One file decides what the web version leaves out of the desktop workbench: **`overlay/customize.json`**
(published as `allde\web-shim\overlay\customize.json`). The desktop app never reads it. `"hide"` lists the
feature groups that are hidden; each group under `"features"` names what belongs to it:

| key | hides |
|---|---|
| `commands` / `commandTitles` | commands by id / by shown title: gone from the command palette and every menu, toolbar and context menu; a status bar item that runs one is hidden too |
| `menus` | whole menus / submenus (MenuId) |
| `statusbar` | status bar items by entry id or name |
| `views` | views or view containers by id |
| `settings` | setting keys, left out of the Settings editor (their values still apply) |
| `sections` | AllDe settings editor (AI customization) sections |
| `css` | workbench elements by CSS selector |
| `webviews` | `{ "<extension id>": [selectors] }`, elements inside that extension's webviews |
| `editorNames` | `{ "<editor input type id>": "tab title" }` |
| `editors` | editor input type ids that never open in the web (any route: commands, buttons, links, the extension, the last session's tabs) |
| `redirects` | `{ "<command id>": ["<other command id>", ...args] }`: the command runs the other one instead |
| `renames` | `{ "<command id>": "title" }`: its title in the command palette and menus |

Ids and keys are exact or use `*` as a wildcard, case-insensitive; prefer exact ids (a broad pattern also catches
unrelated features that merely share a word). Example, also hiding the Outline view:

```jsonc
"hide": ["mcp-connection", "mcp-page", "mine"],
"features": { "mine": { "views": ["outline"] }, "mcp-connection": { ... } }
```

The shipped group `mcp-connection` hides only what makes or manages MCP connections to AllDe's own Bridge MCP
endpoint (the one external MCP clients connect to), by explicit ids: the Bridge commands (start/stop, tunnel /
cloudflared / named tunnel, health, log, clean-up, rotate endpoint, open session, "Switch to Bridge", the Bridge page
toggles), the Bridge page (connected MCP clients) view and its container, the "MCP 权限与记忆模式" status bar item and
its toggle command (the endpoint's temporary/project mode), the Bridge walkthrough ("AllDe：Bridge"), the Bridge
endpoint cards (hero / connection; in "Advanced settings" only the endpoint parts) of the AllDe settings page, and the MCP address row in the
workspace hub.

The shipped group `mcp-page` hides AllDe's "MCP" page itself (the AllDe settings editor,
`aiCustomization.openManagementEditor`, editor `workbench.input.aiCustomizationManagement`; in this build it only holds
the Bridge connection section): the editor never opens in the web, whoever asks (the "MCP" button at the top of the
window `allde.pageToggle.mcp`, `allde.mcp.open`, Help > "AllDe：Bridge", the page the extension opens on start,
notification / chat links, its tab from the last session), and its commands are gone from the palette and menus.
"打开 Skill 与 MCP 管理页" (`allde.skills.center`, shown as "打开 Skill 页") and Skill search / refresh open the
market page on its Skill tab instead. Everything else that only mentions MCP stays in the web: VS Code's MCP server
commands and views, MCP settings, chat MCP server prompts, the market's MCP 服务 tab, the collaboration MCP tools
button, the "外部 MCP 代理" member kind and the employee MCP fields.

How: `server.cjs` puts small hooks into the workbench bundle it serves to the browser (menu registry, status bar,
views registry, settings model, AllDe settings sections, that editor's title, editor open / restore, command
service; patched once and cached on disk
with the bundle) and flattens the file into `config.json` (`_shim.customize`); `web/shim.js` answers the hooks
(`window.__ocWebHide`) and adds the CSS selectors as a constructed stylesheet before the workbench renders (no inline
styles, no extra request). Webview selectors are put into the webview host page (`pre/index.html`, re-hashed for its
CSP) and applied the same way inside the content document. Editing the file shows the reload bar.

The browser tab icon is AllDe's own product icon: `/favicon.ico` serves the desktop build's
`resources/app/resources/win32/code.ico` (the icon of `AllDe.exe`), linked from the page and the sign-in page.

## Signing in

- On this PC (direct `localhost` / `127.0.0.1` requests) you are signed in automatically.
- From anything else (another device, or through a reverse proxy/tunnel, which adds forwarding headers) the page
  shows a sign-in form. Use the **desktop web-remote access password** (the same one as the phone `/web/` UI), or the
  access token from `allde\data\web-shim\web-shim.json` (`node allde\web-shim\server.cjs --print-token`).
  A link `https://host:8750/?tkn=<token>` signs in once and drops the token from the address.
- Sessions: HttpOnly SameSite=Strict cookie, 30 days (7 days idle); only hashes are stored.
- Remote access example (Tailscale, real certificate):
  `tailscale cert your-pc.your-tailnet.ts.net` then
  `Start-AllDe-Web.cmd --host 0.0.0.0 --allow-remote --https-cert your-pc.your-tailnet.ts.net.crt --https-key your-pc.your-tailnet.ts.net.key`
  and open `https://your-pc.your-tailnet.ts.net:8750/`. Plain http on a non-loopback address works but the browser
  then disables clipboard access and webviews (service workers need a secure context).

## Through the desktop's web remote (the usual web address)

When the desktop's 网页端 switch is on, the bridge HTTP server (the same tunnel address as `/web/`, e.g.
`https://<tunnel host>/web/`) serves this UI too (`web-remote.mjs`, `ocWrCreateFullWeb`):

- A computer browser opening `/web/` is sent to `/`, which is this desktop-identical UI. Phones (by user agent) and
  `/web/?lite=1` keep the lightweight UI without pre-starting the full workbench.
- In **网页端 → 访问账号与权限**, `desktop.view` and `desktop.control` are preselected for new accounts and
  independent of `full` for edited accounts (`permsVersion: 2`). Legacy full accounts retain both, and other
  legacy accounts keep their existing allowlist. These gates apply to the web desktop viewer and controls,
  not to general-purpose tools such as the terminal already included in `full`.
- Everything outside `/web/`, `/mcp/`, `/healthz/`, `/.well-known/` (http and websockets) is proxied to this server on
  127.0.0.1:`port` (from `data/web-shim/web-shim.json`, default 8750). If nothing answers there, the extension starts
  `allde/web-shim/server.cjs` itself (Node 22.5+ on PATH, else AllDe's own runtime) and stops it again when it
  closes; one started with `Start-AllDe-Web.cmd` is used as is.
- Sign-in is this server's page; the password is the same desktop 网页端 access password. The proxy adds
  `x-oc-proxy: <access token>` (loopback only) and `x-forwarded-for`, so it is never auto signed in; the server takes
  the client address for rate limiting from `x-oc-client-ip` and puts webviews on the same origin under
  `/__webview/<id>/` (a tunnel has one port; the pre/ files there need no session, like the webview port).
- Test: `test/webremote-proxy.cjs` runs the real proxy code in front of a test instance; `smoke.cjs --proxy <url>`.

## How it works

| piece | file | role |
|---|---|---|
| launcher | `server.cjs` | one origin: sign-in, the shim, the desktop build (`/__app/`, incl. `node_modules.asar`), webview `pre/`, `/__ipc` (Electron IPC emulation over WebSocket), change events (`/__shim/events`), everything else proxied to the VS Code server |
| access control | `lib/auth.cjs` | sessions, loopback auto sign-in, desktop password (read-only from `data/user-data/User/globalStorage/state.vscdb`), rate limit, Origin checks on WebSockets and sign-in |
| secrets | `lib/secrets.cjs` | the Electron `encryption` channel: AES-256-GCM, key file protected with DPAPI (CurrentUser) |
| language | `lib/nls.cjs` | builds the message table from the built-in language pack like the desktop main process does |
| file watching | `lib/watch.cjs` | universal watcher + `fileChange` events for local files (user settings, keybindings, …) |
| preload stand-in | `web/shim.js` | `window.vscode` (ipcRenderer, ipcMessagePort, process, context…); maps Electron URL schemes; answers clipboard / external links / new windows / dialog fallbacks in the browser; swaps the handshake token+commit; update bar |
| main-process emulation | `channels.cjs` | file system, storage, keyboard layout, sign, nativeHost, checksum, watcher, encryption, …; unknown calls counted into `<home>/stubbed-calls.json` |
| overlay | `overlay/web.css`, `overlay/web.js`, `overlay/customize.json` | web-only customisation under `.oc-web`; CSS changes apply live; `customize.json` = what the web hides (`lib/customize.cjs`) |
| smoke test | `test/smoke.cjs` | headless Chromium: security, commit, language, menus, title, dialogs, clipboard, links, new windows, file watching, webviews/images/icons, auto-follow, sign-in page, remote webview mode |
| launchers | `launch/*.cmd` | published as `allde\Start-AllDe-Web.cmd` / `Stop-AllDe-Web.cmd` by `scripts/copy-web-shim.cjs` (an `update.cjs` step) |

Remote side: the official VS Code **server-web** build of the same version runs the extension host (the repo's
AllDe extension and the language pack are linked into its `--extensions-dir` as junctions), file system,
terminals and search. It listens on 127.0.0.1 only, with a connection token that only `server.cjs` knows: the proxy
adds it as a cookie, and the shim swaps it into the handshake (the desktop client has no resolver to supply it).

Commit/version: the window reports AllDe's own commit and version. The official server refuses other commits in
the handshake and in the extension-host init message, so the shim swaps the commit there (same length, in place), and
the proxy maps `/<quality>-<commit>/` resource paths. Update checks are off (`update.mode: none`, no `updateUrl`,
the `update` channel reports *disabled*); the marketplace is AllDe's own gallery setting.

Auto-follow: page loads revalidate the build files (ETag = size+mtime); the server watches the build, the AllDe
extension and the overlay and pushes a one-click "reload" bar (a reload also starts a fresh remote extension host with
the new extension code; a changed extension manifest triggers a server rescan even at the same version).

Before each managed server start, `lib/extension-profile.cjs` checks the packaged entry point, repairs
misdirected junctions, reconciles the managed entries in `server-ext/extensions.json` and clears only their
current removal flags in `.obsolete`. A stale pre-rename profile can otherwise discard AllDe at startup.
Other extensions and model settings are not reset. The browser waits for the server's `/version` response;
the workbench excludes the upstream assistant extensions from activation, including remote built-ins.
After updating the shim itself, restart the full web service once; a tab reload alone cannot update Node code.

## Known gaps

- Local (Node) extension host is faked: `extensionKind: ui`-only extensions do nothing (workspace extensions incl. AllDe run on the server).
- Markdown preview: text renders and webview resources load (an image fetched in the preview webview loads), but the preview drops `src` from `<img>` it renders itself; cause not found yet.
- Native file dialogs are replaced by the in-page path picker (`files.simpleDialog.enable`); a native-style message box falls back to `confirm()` only when `window.dialogStyle` is not `custom`.
- Webviews for a non-localhost browser use one extra port (port+2, all webviews share that origin, separate from the workbench).
- Ctrl+V in text fields uses the browser's own paste; the menu "Paste" asks for clipboard permission once.
- Relies on VS Code internal IPC channel names (unknown calls are logged to `stubbed-calls.json`); each VS Code base upgrade needs the matching official server commit (`serverCommit`).

## Licences

No code was copied from other projects. Ideas (channel list, fake extension-host handshake) come from
netsnek/cursor-web (MIT per its spec file). The IPC format and `web/kbd-win-us.json` are derived from VS Code (MIT).
