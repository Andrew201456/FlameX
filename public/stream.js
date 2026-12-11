// Workers AI sends UTF-8 SSE. A network chunk can split a line, an event or a Greek letter.
export async function readReply(stream, onToken) {
  if (!stream) throw new Error("Δεν παραλήφθηκε απάντηση.");
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "", ended = false, finishReason = null, hasText = false;

  function event(block) {
    const lines = block.split(/\r?\n/);
    const data = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
    if (lines.some(line => /^event:\s*error\s*$/.test(line))) throw new Error("Η υπηρεσία AI διέκοψε την απάντηση.");
    if (!data) return;
    if (data.trim() === "[DONE]") { ended = true; return; }
    const item = JSON.parse(data);
    if (item.error || item.errors?.length || item.success === false) throw new Error("Η υπηρεσία AI διέκοψε την απάντηση.");
    const first = item.choices?.[0];
    const token = item.response ?? first?.delta?.content;
    if (typeof token === "string" && token) {
      hasText = true;
      onToken(token);
    }
    finishReason = first?.finish_reason ?? item.finish_reason ?? finishReason;
  }
  try {
    while (!ended) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let separator;
      while (!ended && (separator = /\r?\n\r?\n/.exec(buffer))) {
        event(buffer.slice(0, separator.index));
        buffer = buffer.slice(separator.index + separator[0].length);
      }
      if (done) {
        if (buffer.trim() && !ended) event(buffer);
        break;
      }
    }
    if (!ended && !finishReason) throw new Error("Η σύνδεση διακόπηκε πριν ολοκληρωθεί η απάντηση.");
    if (!hasText) throw new Error("Το FlameX επέστρεψε κενή απάντηση. Δοκίμασε ξανά.");
    return finishReason;
  } finally {
    try { await reader.cancel(); } catch { /* The connection may already have closed. */ }
    reader.releaseLock();
  }
}
