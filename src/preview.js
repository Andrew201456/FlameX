// The response is a distinct, opaque-origin sandbox. No credentials or application storage.
export function previewResponse(request) {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  return new Response(`<!doctype html><meta charset="utf-8"><script>
  addEventListener("message", function load(event) {
    if (event.source !== parent || !event.data || event.data.type !== "flamex-preview" || typeof event.data.html !== "string") return;
    removeEventListener("message", load);
    document.open(); document.write(event.data.html); document.close();
  });
  if (parent !== window) parent.postMessage({type: "flamex-preview-ready"}, "*");
  <\/script>`, {headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'self'",
    "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff"
  }});
}
