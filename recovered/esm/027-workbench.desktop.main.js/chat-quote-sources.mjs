// Keep source resolution independent of DOM recycling and of model-supplied IDs.
export const quoteKey = 'allde.messageQuote.v1';
export const compact = text => typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : '';

export function isMessageQuote(entry) {
  return entry?.kind === 'paste' && entry.id?.startsWith?.('chat-paste-quote-') && typeof entry._meta?.[quoteKey] === 'string';
}

export function readQuote(entry) {
  if (!isMessageQuote(entry)) return;
  try {
    const { source, excerpt, type } = JSON.parse(entry.value ?? entry.code);
    if (type === 'chat_quote' && typeof excerpt === 'string' && excerpt.trim() && typeof source?.requestId === 'string' && ['user', 'assistant'].includes(source.role)) {
      return { ...source, text: excerpt, session: entry._meta[quoteKey] };
    }
  } catch { /* A damaged attachment is not a navigation target. */ }
}

export function quoteContextForSession(entries, session) {
  if (!Array.isArray(entries) || !entries.some(isMessageQuote)) return entries;
  return entries.filter(entry => !isMessageQuote(entry) || (session && readQuote(entry)?.session === session.toString()));
}

// Only compare text actually present in user messages. An explicit attachment
// can disambiguate a repeated phrase; otherwise prefer no link to a wrong one.
export function uniqueQuoteSource(users, text, attached, session) {
  if (!text || text.length > 4000) return;
  const matches = users.filter(u => !u.isSystemInitiated && !u.isHiddenFromTranscript &&
    !u.shouldBeRemovedOnSend && compact(u.message?.text || '').includes(text));
  if (matches.length === 1) return matches[0];
  if (matches.length < 2) return;
  const selected = new Set((Array.isArray(attached) ? attached : []).map(readQuote).filter(q => q?.session === session && q.role === 'user' && compact(q.text).includes(text)).map(q => q.requestId));
  const preferred = matches.filter(u => selected.has(u.id));
  return preferred.length === 1 ? preferred[0] : undefined;
}

// Store just the quoted excerpt and its source binding. A subsequent
// deletion, edit or branch switch must not silently redirect a citation.
export function withReplySources(result, request, history) {
  const parts = request?.response?.response?.value;
  const session = request?.session?.sessionResource?.toString();
  if (!result || result.errorDetails?.responseIsFiltered || !session || !Array.isArray(parts)) return result;
  const refs = [];
  let users;
  for (const part of parts) {
    if (part.kind !== 'markdownContent' && part.kind !== 'markdownVuln') continue;
    const md = part.content?.value;
    if (typeof md !== 'string' || !md.includes('>')) continue;
    // A single blockquote may have several source lines or paragraphs.
    for (const match of md.matchAll(/^ {0,3}>[^\r\n]*(?:\r?\n {0,3}>[^\r\n]*)*/gm)) {
      const text = compact(match[0].replace(/^ {0,3}>[ \t]?/gm, ''));
      if (!text || text.length > 4000 || refs.some(r => r.text === text)) continue;
      users ??= [...history.filter(u => u.id !== request.id), request].filter(u => u.session?.sessionResource?.toString() === session);
      const source = uniqueQuoteSource(users, text, request.attachedContext, session);
      refs.push({ text, requestId: source?.id || null });
      if (refs.length >= 32) break;
    }
    if (refs.length >= 32) break;
  }
  return refs.length ? { ...result, metadata: { ...result.metadata, alldeQuoteSources: refs } } : result;
}
