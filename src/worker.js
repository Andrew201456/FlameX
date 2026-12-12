import { githubAgent, AGENT_MODEL } from "./github.js";
import { previewResponse } from "./preview.js";
import { QUESTION_LIMIT, MAX_MESSAGES, CONTEXT_BUDGET, messageBytes } from "../public/context.js";

const MODEL = AGENT_MODEL;
const APP_VERSION = "1.2.0";
const BODY_LIMIT = 96 * 1024;
const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const INSTRUCTIONS = [
  "You are FlameX, a practical, friendly AI assistant. Default to natural modern Greek.",
  "Understand Greeklish. Reply in Greek to Greeklish, otherwise match the user's language or their explicit preference.",
  "Use the conversation for context and answer follow-up questions directly. Be concise unless the user asks for depth.",
  "When useful, format answers with short paragraphs, lists and fenced code blocks.",
  "You can reason and write using the text supplied. You have no live web, file access or external actions in this chat.",
  "Be honest about uncertain facts and only claim to have performed actions you actually performed.",
  "For coding tasks, identify requirements, inspect provided code, consider edge cases, choose the simplest robust solution, provide complete runnable code when useful, and explain how to verify it. Never claim tests ran unless actually executed. For HTML demos return a complete self-contained html fenced block with inline CSS and JavaScript. The user can preview it in a sandbox. For repository work direct the user to the GitHub Agent button; this chat cannot modify repositories."
].join(" ");

function error(status, message, headers = {}) {
  return Response.json({ error: message }, { status, headers: { ...PRIVATE_HEADERS, ...headers } });
}

async function readMessages(request) {
  if (Number(request.headers.get("content-length")) > BODY_LIMIT) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > BODY_LIMIT) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  const input = JSON.parse(text + decoder.decode());
  const messages = input?.messages;
  if (!Array.isArray(messages) || messages.length % 2 !== 1 || messages.length > MAX_MESSAGES) return null;
  const clean = [];
  let size = 0;
  for (const [index, item] of messages.entries()) {
    const role = index % 2 === 0 ? "user" : "assistant";
    if (item?.role !== role || typeof item.content !== "string") return null;
    const content = item.content.trim();
    if (!content || (role === "user" && content.length > QUESTION_LIMIT)) return null;
    size += messageBytes(content);
    if (size > CONTEXT_BUDGET) return null;
    clean.push({ role, content });
  }
  return clean;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (url.pathname === "/api/preview") return previewResponse(request);
    if (url.pathname.startsWith("/api/github/")) return githubAgent(request, env);
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return error(405, "Χρειάζεται αίτημα GET.", { Allow: "GET" });
      const ready = typeof env.AI?.run === "function" && typeof env.CHAT_LIMITER?.limit === "function";
      return Response.json({ app: "FlameX", version: APP_VERSION, status: ready ? "ready" : "unavailable", model: MODEL }, {
        status: ready ? 200 : 503, headers: PRIVATE_HEADERS
      });
    }
    if (url.pathname !== "/api/chat") return error(404, "Η διαδρομή δεν βρέθηκε.");
    if (request.method !== "POST") return error(405, "Χρειάζεται αίτημα POST.", { Allow: "POST" });
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return error(403, "Άνοιξε τη συζήτηση μέσα από το FlameX.");
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return error(415, "Το αίτημα πρέπει να είναι JSON.");
    }

    const messages = await readMessages(request).catch(() => null);
    if (!messages) return error(400, "Το μήνυμα είναι υπερβολικά μεγάλο ή έχει μη έγκυρη μορφή.");
    if (!env.AI || !env.CHAT_LIMITER) return error(503, "Η υπηρεσία AI δεν είναι ακόμη διαθέσιμη.");

    try {
      const { success } = await env.CHAT_LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
      if (!success) return error(429, "Έστειλες αρκετά μηνύματα. Δοκίμασε ξανά σε ένα λεπτό.", { "Retry-After": "60" });
      const today = new Intl.DateTimeFormat("el-GR", { dateStyle: "long", timeZone: "Europe/Athens" }).format(new Date());
      const stream = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: INSTRUCTIONS + " Today's date in Athens is " + today + "." }, ...messages],
        stream: true,
        max_tokens: 8192,
        temperature: 0.6
      });
      if (!(stream instanceof ReadableStream)) return error(502, "Η υπηρεσία AI επέστρεψε μη έγκυρη απάντηση. Δοκίμασε ξανά.");
      return new Response(stream, {
        headers: { ...PRIVATE_HEADERS, "Content-Type": "text/event-stream; charset=utf-8" }
      });
    } catch (reason) {
      // Record only the service error code, never conversation text.
      const code = String(reason?.code ?? reason?.status ?? "");
      console.error("Workers AI request failed", code || "unknown");
      if (code === "429" || /quota|rate limit|capacity|daily limit|neurons/i.test(reason?.message ?? "")) {
        return error(429, "Η υπηρεσία AI έφτασε το όριο χρήσης της. Δοκίμασε ξανά αργότερα.");
      }
      return error(502, "Το FlameX δεν μπόρεσε να απαντήσει. Δοκίμασε ξανά.");
    }
  }
};
