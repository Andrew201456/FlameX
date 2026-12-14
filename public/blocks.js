// Match the opening delimiter and its language separately from optional file metadata.
const opening = /^\s*(`{3,}|~{3,})\s*(.*)$/;
const htmlLabel = /^(?:html5?|htm|text\/html|[\w.-]+\.html?)(?:[\s;:]|$)/i;
const documentStart = /^\s*(?:<!doctype\s+html\b|<(?:html|head|body)\b)/i;
const fragmentStart = /^\s*<(?:style|script|div|section|main|header|footer|article|nav|form|button|input|label|canvas|svg|table|img|h[1-6]|p|span|a|ul|ol|details|dialog|template)(?:\s|\/?>)/i;

export function startsBlock(line) {
  return opening.test(line) || documentStart.test(line) || fragmentStart.test(line);
}

// Return the first line after the block so the chat can render any surrounding prose.
export function readBlock(lines, start) {
  const match = lines[start].match(opening);
  if (!match) {
    if (!documentStart.test(lines[start]) && !fragmentStart.test(lines[start])) return null;
    let end = start;
    while (end < lines.length && !opening.test(lines[end])) {
      if (/<\/html\s*>\s*$/i.test(lines[end++])) break;
    }
    return { code: lines.slice(start, end).join("\n"), language: "html", html: true, end };
  }
  const [, delimiter, info] = match;
  const closing = new RegExp("^\\s*" + delimiter[0] + "{" + delimiter.length + ",}\\s*$");
  let end = start + 1;
  while (end < lines.length && !closing.test(lines[end])) end++;
  const code = lines.slice(start + 1, end).join("\n");
  const language = info.trim();
  const html = htmlLabel.test(language) || documentStart.test(code) || (!language && fragmentStart.test(code));
  return { code, language, html, end: end < lines.length ? end + 1 : end };
}

export function previewFromDraft(text) {
  const lines = text.trim().replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length;) {
    const block = readBlock(lines, i);
    if (block?.html) return block.code;
    i = block?.end ?? i + 1;
  }
  return "";
}
