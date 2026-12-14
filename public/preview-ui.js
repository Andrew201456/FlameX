import { previewFromDraft } from "./blocks.js";

const $ = id => document.getElementById(id);
const dialog = $("preview-dialog");
const source = $("preview-source");
const toggle = $("preview-toggle");
const note = dialog.querySelector(".agent-note");
const defaultNote = note.textContent;
let pending;

function clearFrame() {
  pending?.abort();
  pending = null;
  const old = $("preview-frame");
  const frame = old.cloneNode(false);
  frame.removeAttribute("src");
  frame.hidden = true;
  old.replaceWith(frame);
  return frame;
}

function edit(message = defaultNote) {
  clearFrame();
  toggle.textContent = "Εκτέλεση";
  source.hidden = false;
  note.textContent = message;
  source.focus();
}

function render() {
  if (!source.value.trim()) return edit("Βάλε πρώτα τον κώδικα HTML.");
  const frame = clearFrame();
  const controller = new AbortController();
  pending = controller;
  source.hidden = true;
  frame.hidden = false;
  toggle.textContent = "Κώδικας";
  note.textContent = "Φόρτωση προεπισκόπησης…";
  const timer = setTimeout(() => edit("Η προεπισκόπηση δεν φορτώθηκε. Πάτησε Εκτέλεση για νέα προσπάθεια."), 12000);
  controller.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  // Only the fresh sandbox can request this document. Its opaque origin requires '*'.
  window.addEventListener("message", event => {
    if (event.source !== frame.contentWindow || event.origin !== "null" || event.data?.type !== "flamex-preview-ready") return;
    controller.abort();
    frame.contentWindow.postMessage({ type: "flamex-preview", html: source.value }, "*");
    note.textContent = defaultNote;
  }, { signal: controller.signal });
  frame.src = "/api/preview";
}

export function showPreview(code) {
  source.value = code;
  if (!dialog.open) dialog.showModal();
  if (code.trim()) render();
  else edit();
}

$("open-preview")?.addEventListener("click", () => showPreview(previewFromDraft($("prompt").value)));
toggle.addEventListener("click", () => source.hidden ? edit() : render());
$("preview-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  clearFrame();
  source.value = "";
  note.textContent = defaultNote;
});
