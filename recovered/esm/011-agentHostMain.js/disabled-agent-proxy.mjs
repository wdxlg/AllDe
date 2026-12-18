// The upstream host injects its model proxy even into native SDK agents. Keep
// the injection contract, not the client, account lookup, or network transport.
import { createDecorator } from "./module-0044.mjs";

export const ICopilotApiService = createDecorator("copilotApiService");
export const COPILOT_API_ERROR_STATUS_STREAMING = 520;

export class CopilotApiError extends Error {
  constructor() {
    super("This legacy model proxy is unavailable in AllDe. Select a configured model instead.");
    this.status = 501;
    this.envelope = { type: "error", error: { type: "api_error", message: this.message } };
  }
}

export const disabledAgentProxy = Object.freeze({
  async models() { return []; },
  async resolveApiEndpoint() { return undefined; },
  async resolveRestrictedTelemetryContext() {
    return { restrictedTelemetryEnabled: false, isInternal: false, isVscodeTeamMember: false };
  },
  messages() { throw new CopilotApiError(); },
  async responses() { throw new CopilotApiError(); },
  async utilityChatCompletion() { throw new CopilotApiError(); }
});
