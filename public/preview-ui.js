const $ = id => document.getElementById(id);
let html = "";
function render() {
  const old = $("preview-frame");
  const frame = old.cloneNode(false);
  frame.addEventListener("load", () => frame.contentWindow.postMessage({type:"flamex-preview",html}, "*"), {once:true});
  frame.src = "/api/preview"; old.replaceWith(frame);
}
export function showPreview(code) {
  html = code; $("preview-source").value = code;
  $("preview-source").hidden = true; $("preview-frame").hidden = false;
  $("preview-toggle").textContent = "Κώδικας";
  if (!$("preview-dialog").open) $("preview-dialog").showModal();
  render();
}
$("preview-toggle").addEventListener("click", () => {
  const source = $("preview-source"), editing = source.hidden;
  source.hidden = !editing; $("preview-frame").hidden = editing;
  $("preview-toggle").textContent = editing ? "Εκτέλεση" : "Κώδικας";
  if (!editing) { html = source.value; render(); }
});
$("preview-close").addEventListener("click", () => $("preview-dialog").close());
$("preview-dialog").addEventListener("close", () => { $("preview-frame").src = "about:blank"; html = ""; $("preview-source").value = ""; });
