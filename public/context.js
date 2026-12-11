export const QUESTION_LIMIT = 6000;
export const MAX_MESSAGES = 21;
export const CONTEXT_BUDGET = 20000;
const encoder = new TextEncoder();
export const messageBytes = text => encoder.encode(text).byteLength;

// Keep complete exchanges: an answer alone is ambiguous to the model.
export function contextFor(turns, question) {
  const messages = [{ role: "user", content: question }];
  let size = messageBytes(question);
  for (let i = turns.length - 1; i >= 0 && messages.length + 2 <= MAX_MESSAGES; i--) {
    const turn = turns[i];
    if (turn.state !== "done" || !turn.answer) continue;
    const pairSize = messageBytes(turn.question) + messageBytes(turn.answer);
    if (size + pairSize > CONTEXT_BUDGET) break;
    messages.unshift({ role: "user", content: turn.question }, { role: "assistant", content: turn.answer });
    size += pairSize;
  }
  return messages;
}
