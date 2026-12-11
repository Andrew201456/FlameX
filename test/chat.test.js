import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { CONTEXT_BUDGET, contextFor, messageBytes } from "../public/context.js";
import { readReply } from "../public/stream.js";

const encoder = new TextEncoder();
const endpoint = "https://flamex.example/api/chat";
const question = content => ({ role: "user", content });
function request(messages) {
  return new Request(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages }) });
}
function streamText(text, step = 5) {
  const bytes = encoder.encode(text);
  return new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i += step) controller.enqueue(bytes.slice(i, i + step));
    controller.close();
  } });
}
function environment() {
  return {
    CHAT_LIMITER: { limit: async () => ({ success: true }) },
    AI: { run: async () => streamText('data: {"response":"Αθήνα"}\r\n\r\ndata: [DONE]\r\n\r\n') },
    ASSETS: { fetch: async () => new Response("asset") }
  };
}

test("the Worker places its own instructions before the whole conversation and streams the reply", async () => {
  const old = [{ question: "Ποια πόλη;", answer: "Αθήνα", state: "done" }];
  const context = contextFor(old, "Σε ποια χώρα βρίσκεται;");
  const env = environment(), infer = env.AI.run;
  env.AI.run = (model, options) => {
    assert.match(model, /^@cf\//); assert.equal(options.stream, true);
    assert.equal(options.messages[0].role, "system"); assert.deepEqual(options.messages.slice(1), context);
    return infer();
  };
  const res = await worker.fetch(request(context), env);
  assert.equal(res.status, 200); assert.match(res.headers.get("content-type"), /text\/event-stream/);
  let output = ""; await readReply(res.body, part => { output += part; }); assert.equal(output, "Αθήνα");
});
test("validates roles, size, content, origin and method before inference", async () => {
  const env = environment(); env.AI.run = () => assert.fail("unexpected inference");
  for (const messages of [[question("   ")], [question("x".repeat(6001))], [{ role: "system", content: "hi" }],
    [question("a"), question("b"), question("c")], [question("x"), { role: "assistant", content: "z".repeat(CONTEXT_BUDGET) }, question("y")]]) {
    assert.equal((await worker.fetch(request(messages), env)).status, 400);
  }
  const badOrigin = request([question("OK")]); badOrigin.headers.set("origin", "https://elsewhere.example");
  assert.equal((await worker.fetch(badOrigin, env)).status, 403);
  assert.equal((await worker.fetch(new Request(endpoint), env)).status, 405);
  assert.equal((await worker.fetch(new Request(endpoint + "s"), env)).status, 404);
  assert.equal(await (await worker.fetch(new Request("https://flamex.example/"), env)).text(), "asset");
});
test("rate limiting and provider failures return recoverable errors", async () => {
  const env = environment(), input = () => request([question("Γεια")]);
  env.CHAT_LIMITER.limit = async () => ({ success: false });
  env.AI.run = () => assert.fail("unexpected inference");
  const limited = await worker.fetch(input(), env);
  assert.equal(limited.status, 429); assert.equal(limited.headers.get("retry-after"), "60");
  const failed = environment(); failed.AI.run = () => { throw Object.assign(new Error("unavailable"), { code: 503 }); };
  assert.equal((await worker.fetch(input(), failed)).status, 502);
});
test("context retains complete recent pairs within the budget, excludes unfinished turns", () => {
  const turns = Array.from({ length: 22 }, (_, i) => ({ state: "done", question: "Ω".repeat(480) + i, answer: "Λ".repeat(680) + i }));
  turns.push({ state: "error", question: "failed", answer: "partial" });
  const result = contextFor(turns, "κι άλλο");
  assert.ok(result.length < 21); assert.equal(result.length % 2, 1);
  assert.ok(result.reduce((sum, m) => sum + messageBytes(m.content), 0) <= CONTEXT_BUDGET);
  assert.equal(result.at(-2).content, turns[21].answer); assert.equal(result.at(-1).content, "κι άλλο");
});
test("handles UTF-8 token boundaries, comments, alternate deltas and final metadata", async () => {
  let answer = "";
  const input = ': ping\r\n\r\ndata: {"choices":[{"delta":{"content":"Καλά"}}]}\r\n\r\ndata: {"choices":[{"finish_reason":"stop"}]}\r\n\r\n';
  assert.equal(await readReply(streamText(input, 1), value => { answer += value; }), "stop");
  assert.equal(answer, "Καλά");
});
test("empty and interrupted streams remain retryable and never become a completed turn", async () => {
  for (const data of ['data: [DONE]\n\n', 'data: {"response":"μισό"}\n\n', 'event: error\ndata: {"error":true}\n\n', 'data: {"error":"busy"}\n\n']) {
    await assert.rejects(readReply(streamText(data, 2), () => {}));
  }
});


test("health checks bindings without consuming AI quota", async () => {
  const url = "https://flamex.example/api/health";
  const env = environment();
  env.AI.run = () => assert.fail("health must not call AI");
  env.CHAT_LIMITER.limit = () => assert.fail("health must not consume rate limit");
  const res = await worker.fetch(new Request(url), env);
  assert.equal(res.status, 200);
  const info = await res.json();
  assert.equal(info.app, "FlameX");
  assert.equal(info.status, "ready");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await worker.fetch(new Request(url), { ...env, AI: undefined })).status, 503);
  assert.equal((await worker.fetch(new Request(url, { method: "POST" }), env)).status, 405);
});
test("rejects unexpected non-stream provider responses", async () => {
  const env = environment();
  env.AI.run = async () => ({ response: "not a stream" });
  const res = await worker.fetch(request([question("Γεια")]), env);
  assert.equal(res.status, 502);
  assert.match(res.headers.get("content-type"), /application\/json/);
});
