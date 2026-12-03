import * as vscode from "vscode";

export function registerAllDeCustomAgents(context: vscode.ExtensionContext): vscode.Disposable {
  const askUri = vscode.Uri.joinPath(context.extensionUri, "agents", "allde-ask.agent.md");
  const planUri = vscode.Uri.joinPath(context.extensionUri, "agents", "allde-plan.agent.md");
  const codeUri = vscode.Uri.joinPath(context.extensionUri, "agents", "allde-code.agent.md");

  return vscode.chat.registerCustomAgentProvider({
    provideCustomAgents: () => [
      { uri: askUri },
      { uri: planUri },
      { uri: codeUri },
    ],
  });
}
