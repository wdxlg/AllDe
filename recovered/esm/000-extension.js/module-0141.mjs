// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/bridge-conversation-overview-prompt.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// extensions/allde/src/bridge-conversation-overview-prompt.ts
init_define_ALLDE_BUILD_INFO();
var BRIDGE_CONVERSATION_OVERVIEW_PROMPT = `Conversation overview:
- Generate one UUID v4 \`overview_session_id\` per conversation and pass it on every \`set_todos\` (after \`handoff\`, reuse the predecessor's \`overview_session_id\` from the receipt).
- On the first update, pass \`overview_model\` (actual model name) if known, else \`overview_provider\`; never infer from client/URL/task or ask the user (unverified display hint only).`;
export { BRIDGE_CONVERSATION_OVERVIEW_PROMPT };
