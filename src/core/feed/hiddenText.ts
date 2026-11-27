// Markup a reader never sees (D-17), shared by what is stored (plainText) and what is sent
// (visibleText), so both agree on what is hidden.
// Comments and raw-text elements run to the end of the string when unterminated. The opening tag
// cannot cross a `<`, so each start scans no further than the next tag and a hostile title stays
// linear.
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const RAW_BODY = /<(script|style|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

// Replaces comments, then script, style and template elements with their bodies, by a space.
export function withoutHiddenMarkup(text: string): string {
  return text.replace(COMMENT, ' ').replace(RAW_BODY, ' ');
}
