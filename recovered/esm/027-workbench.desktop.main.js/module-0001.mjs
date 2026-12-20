// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/nls.ts



// src/vs/nls.ts
function getNLSMessages() {
  return globalThis._VSCODE_NLS_MESSAGES;
}

function getNLSLanguage() {
  return globalThis._VSCODE_NLS_LANGUAGE;
}

var isPseudo = getNLSLanguage() === "pseudo" || typeof document !== "undefined" && document.location && typeof document.location.hash === "string" && document.location.hash.indexOf("pseudo=true") >= 0;

function _format(message, args2) {
  let result;
  if (args2.length === 0) {
    result = message;
  } else {
    result = message.replace(/\{(\d+)\}/g, (match2, rest) => {
      const index2 = parseInt(rest, 10);
      const arg = args2[index2];
      let result2 = match2;
      if (typeof arg === "string") {
        result2 = arg;
      } else if (typeof arg === "number" || typeof arg === "boolean" || arg === void 0 || arg === null) {
        result2 = String(arg);
      }
      return result2;
    });
  }
  if (isPseudo) {
    result = "\uFF3B" + result.replace(/[aouei]/g, "$&$&") + "\uFF3D";
  }
  return result;
}

function localize(data, message, ...args2) {
  if (typeof data === "number") {
    return _format(lookupMessage(data, message), args2);
  }
  return _format(message, args2);
}

/* AllDe zh-nls */
var OC_ZH_FILL = {"Archive":"归档","Archive All":"全部归档","Unarchive":"取消归档","Unarchive All":"全部取消归档","Archived":"已归档","Mark as Done":"标记为完成","Mark All as Done":"全部标记为完成","Done":"已完成","Restore":"恢复","Restore All":"全部恢复","Are you sure you want to mark {0} agent sessions as done?":"确定将 {0} 个对话标记为完成吗？","Are you sure you want to mark 1 agent session as done?":"确定将 1 个对话标记为完成吗？","You can restore sessions later if needed from the sessions view.":"之后可在对话列表中恢复。","Are you sure you want to mark {0} agent sessions from '{1}' as done?":"确定将“{1}”中的 {0} 个对话标记为完成吗？","Are you sure you want to mark 1 agent session from '{0}' as done?":"确定将“{0}”中的 1 个对话标记为完成吗？","Mark chat as done with pending edits?":"有未保存的更改，仍标记为完成吗？","Are you sure you want to restore {0} agent sessions?":"确定恢复 {0} 个对话吗？","Are you sure you want to archive 1 session from '{0}'?":"确定归档“{0}”中的 1 个对话吗？","Are you sure you want to archive 1 pinned session?":"确定归档 1 个已置顶的对话吗？","Are you sure you want to mark 1 session from '{0}' as done?":"确定将“{0}”中的 1 个对话标记为完成吗？","Are you sure you want to mark {0} sessions from '{1}' as done?":"确定将“{1}”中的 {0} 个对话标记为完成吗？","Are you sure you want to mark 1 pinned session as done?":"确定将 1 个已置顶的对话标记为完成吗？","Are you sure you want to mark {0} pinned sessions as done?":"确定将 {0} 个已置顶的对话标记为完成吗？","Delete Chat":"删除对话","Rename...":"重命名...","Title cannot be empty":"标题不能为空","New chat title":"新的对话标题","Open to the Side":"在侧边打开","Reopen Closed Chat or Session":"重新打开已关闭的对话","needs input":"等待输入","unread":"未读","Untitled Chat":"未命名对话","No session":"没有对话","More Actions":"更多操作","No workspace":"无工作区","Delete Group":"删除分组","Mark All as Read":"全部标为已读","Side Chats":"侧边对话","Opening chat…":"正在打开对话…","Chat":"聊天","Switch to Chat":"切换到聊天","Pin":"置顶","Unpin":"取消置顶","Mark as Read":"标为已读","Mark as Unread":"标为未读","New Session":"新建对话","Delete":"删除","Rename":"重命名","Layout Density":"布局密度","Default":"默认","Compact":"紧凑","Controls the spacing density of the workbench layout. Only applies when {0} is enabled.":"控制工作台布局的间距密度（默认 / 紧凑）。仅在启用 {0} 时生效。","Uses the standard spacing between workbench parts.":"在工作台各面板之间使用标准间距（浮动卡片留白）。","Removes the gaps between workbench parts and reduces their internal spacing to provide more room for content.":"移除工作台各面板之间的间隙并缩小内部间距，为内容提供更大空间。"};
function ocZh(message) {
  const lang = getNLSLanguage();
  if (typeof message === "string" && typeof lang === "string" && lang.toLowerCase().startsWith("zh") && Object.prototype.hasOwnProperty.call(OC_ZH_FILL, message)) return OC_ZH_FILL[message];
  return message;
}
function lookupMessage(index2, fallback2) {
  const message = ocZh(getNLSMessages()?.[index2]);
  if (typeof message !== "string") {
    if (typeof fallback2 === "string") {
      return fallback2;
    }
    throw new Error(`!!! NLS MISSING: ${index2} !!!`);
  }
  return message;
}

function localize2(data, originalMessage, ...args2) {
  let message;
  if (typeof data === "number") {
    message = lookupMessage(data, originalMessage);
  } else {
    message = originalMessage;
  }
  const value2 = _format(message, args2);
  return {
    value: value2,
    original: originalMessage === message ? value2 : _format(originalMessage, args2)
  };
}
export { getNLSMessages, getNLSLanguage, _format, localize, lookupMessage, localize2, isPseudo };
