import { showPreview } from "./preview-ui.js";
const SVG = "http://www.w3.org/2000/svg";
export function el(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", "/icons.svg#" + name);
  svg.append(use);
  return svg;
}
export function action(name, label, handler) {
  const button = el("button", "icon-btn");
  button.type = "button";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(icon(name));
  button.addEventListener("click", handler);
  return button;
}
function inline(text) {
  const nodes = document.createDocumentFragment();
  const tokens = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
  let start = 0;
  for (const match of text.matchAll(tokens)) {
    nodes.append(text.slice(start, match.index));
    const part = match[0];
    if (part.startsWith("`")) nodes.append(el("code", "", part.slice(1, -1)));
    else if (part.startsWith("**")) nodes.append(el("strong", "", part.slice(2, -2)));
    else {
      const split = part.indexOf("](");
      const link = el("a", "", part.slice(1, split));
      link.href = part.slice(split + 2, -1); link.target = "_blank"; link.rel = "noopener noreferrer";
      nodes.append(link);
    }
    start = match.index + part.length;
  }
  nodes.append(text.slice(start));
  return nodes;
}

// Model output only becomes text nodes or the small set of elements constructed here.
export function markdown(text, copy) {
  const out = document.createDocumentFragment();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const fence = /^\s*```(.*)$/;
  const heading = /^\s*(#{1,6})\s+(.+)$/;
  const listItem = /^\s*([-*+]\s+|\d+[.)]\s+)(.+)$/;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++];
    if (!line.trim()) continue;
    const block = line.match(fence), title = line.match(heading), item = line.match(listItem);
    if (block) {
      const contents = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) contents.push(lines[i++]);
      const complete = i < lines.length;
      if (complete) i++;
      const code = contents.join("\n");
      const box = el("div", "code-block"), bar = el("div", "code-head"), pre = el("pre");
      bar.append(el("span", "", block[1].trim().slice(0, 40) || "Κώδικας"), action("copy", "Αντιγραφή κώδικα", () => copy(code)));
      if (complete && /^(html|htm)$/i.test(block[1].trim())) {
        const preview = el("button", "agent-button", "Προεπισκόπηση"); preview.type = "button";
        preview.addEventListener("click", () => showPreview(code)); bar.append(preview);
      }
      pre.append(el("code", "", code)); box.append(bar, pre); out.append(box);
    } else if (title) {
      const h = el(title[1].length < 3 ? "h3" : "h4"); h.append(inline(title[2])); out.append(h);
    } else if (item) {
      const ordered = /^\d/.test(item[1]);
      const list = el(ordered ? "ol" : "ul");
      if (ordered) list.start = parseInt(item[1], 10);
      let current = item;
      for (;;) {
        const li = el("li"); li.append(inline(current[2])); list.append(li);
        current = lines[i]?.match(listItem);
        if (!current || /^\d/.test(current[1]) !== ordered) break;
        i++;
      }
      out.append(list);
    } else {
      const paragraph = [line];
      while (i < lines.length && lines[i].trim() && !fence.test(lines[i]) && !heading.test(lines[i]) && !listItem.test(lines[i])) paragraph.push(lines[i++]);
      const p = el("p"); p.append(inline(paragraph.join("\n"))); out.append(p);
    }
  }
  return out;
}
