// Markup a reader never sees (D-17), shared by what is stored (plainText) and what is sent
// (visibleText), so both agree on what is hidden.
// A comment or raw-text element is removed only when it is closed; an unclosed one stays text, so
// a headline that mentions `<script>` keeps the rest of its words. The tag name must be followed by
// whitespace, `/` or `>`, so `<style-guide>` is not a style element. Each scan knows the last
// closer up front, so an opener without one is skipped without searching and a hostile title stays
// linear. The opening tag cannot cross a `<`.
const RAW_OPEN = /<(script|style|template)(?=[\s/>])[^<>]*>/gi;
const RAW_CLOSE = /<\/(script|style|template)\s*>/gi;
const CLOSER: Record<string, RegExp> = {
  script: /<\/script\s*>/gi,
  style: /<\/style\s*>/gi,
  template: /<\/template\s*>/gi,
};

// Replaces each closed comment `<!-- … -->` by a space.
function withoutComments(text: string): string {
  const lastEnd = text.lastIndexOf('-->');
  let out = '';
  let from = 0;
  for (let start = text.indexOf('<!--'); start >= 0 && lastEnd >= start + 4; ) {
    const end = text.indexOf('-->', start + 4);
    out += `${text.slice(from, start)} `;
    from = end + 3;
    start = text.indexOf('<!--', from);
  }
  return out + text.slice(from);
}

// Replaces each closed script, style or template element with its body by a space.
function withoutRawBodies(text: string): string {
  const lastClose = new Map<string, number>();
  for (const close of text.matchAll(RAW_CLOSE)) {
    lastClose.set(close[1].toLowerCase(), close.index);
  }
  let out = '';
  let from = 0;
  RAW_OPEN.lastIndex = 0;
  for (let open = RAW_OPEN.exec(text); open; open = RAW_OPEN.exec(text)) {
    const name = open[1].toLowerCase();
    const bodyStart = open.index + open[0].length;
    if ((lastClose.get(name) ?? -1) < bodyStart) {
      continue;
    }
    const closer = CLOSER[name];
    closer.lastIndex = bodyStart;
    const close = closer.exec(text) as RegExpExecArray;
    out += `${text.slice(from, open.index)} `;
    from = close.index + close[0].length;
    RAW_OPEN.lastIndex = from;
  }
  return out + text.slice(from);
}

// Replaces closed comments, then closed script, style and template elements with their bodies,
// by a space.
export function withoutHiddenMarkup(text: string): string {
  return withoutRawBodies(withoutComments(text));
}
