import { contextFor, QUESTION_LIMIT } from "./context.js";
import { openHistory, allChats, saveTurn, eraseChat } from "./history.js";
import { readReply } from "./stream.js";
import { el, icon, action, markdown } from "./format.js";
import { lightFlame } from "./flame.js";

const $ = id => document.getElementById(id);
const form = $("composer"), prompt = $("prompt"), scrollArea = $("scroll-area");
const thread = $("thread"), sidebar = $("sidebar"), workspace = $("workspace");
const mobile = matchMedia("(max-width: 760px)");
const chats = new Map(), jobs = new Map(), drafts = new Map();
const starters = {
  email: "Γράψε μου ένα σύντομο, φιλικό email για να ζητήσω ενημέρωση για την πορεία ενός έργου.",
  code: "Εξήγησέ μου βήμα βήμα τι κάνει ο παρακάτω κώδικας:\n\n",
  ideas: "Πρότεινέ μου τρεις μικρές εφαρμογές που θα μου γλίτωναν χρόνο στη δουλειά. Πώς θα λειτουργούσε η καθεμία;"
};
let activeId = null, db = null, deleteId = null, noticeTimer = 0;
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("flamex-history") : null;

function notify(message) {
  $("notice").textContent = message;
  $("notice").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $("notice").hidden = true; }, 4200);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); notify("Αντιγράφηκε."); }
  catch { notify("Δεν έγινε αντιγραφή. Μπορείς να επιλέξεις το κείμενο."); }
}
function persist(chat, turn, create = false, broadcast = false) {
  if (!db) return;
  saveTurn(db, chat, turn, create)
    .then(() => { if (broadcast) channel?.postMessage({ id: chat.id }); })
    .catch(() => notify("Δεν έγινε αποθήκευση σε αυτόν τον browser."));
}
function remember(id) {
  try { sessionStorage.setItem("flamex.active", id ?? ""); localStorage.setItem("flamex.last", id ?? ""); } catch { /* Optional storage. */ }
}
function previousChat() {
  try { return sessionStorage.getItem("flamex.active") ?? localStorage.getItem("flamex.last"); } catch { return null; }
}

function drawer(open, focus = true) {
  open = open && mobile.matches;
  document.body.classList.toggle("menu-open", open);
  $("shade").hidden = !open;
  $("open-menu").setAttribute("aria-expanded", String(open));
  sidebar.inert = mobile.matches && !open;
  workspace.inert = open;
  if (focus && mobile.matches) (open ? $("close-menu") : $("open-menu")).focus();
}
function updateInput() {
  const running = jobs.has(activeId);
  const label = running ? "Διακοπή απάντησης" : "Αποστολή μηνύματος";
  const send = $("send");
  send.type = running ? "button" : "submit";
  send.disabled = !running && !prompt.value.trim();
  send.title = label; send.setAttribute("aria-label", label);
  $("send-icon").setAttribute("href", "/icons.svg#" + (running ? "stop" : "arrow"));
  prompt.style.height = "auto";
  prompt.style.height = Math.min(170, Math.max(activeId ? 26 : 46, prompt.scrollHeight)) + "px";
}
function focusInput() { prompt.focus({ preventScroll: true }); }
function historyList() {
  const list = $("history");
  const needle = $("search").value.trim().toLocaleLowerCase("el");
  const entries = [...chats.values()].sort((a, b) => b.updated - a.updated);
  const shown = entries.filter(chat => !needle || chat.title.toLocaleLowerCase("el").includes(needle) ||
    chat.turns.some(turn => (turn.question + "\n" + turn.answer).toLocaleLowerCase("el").includes(needle)));
  const part = document.createDocumentFragment();
  for (const chat of shown) {
    const row = el("div", "history-row" + (activeId === chat.id ? " active" : ""));
    const link = el("button", "history-link");
    link.type = "button"; link.title = chat.title;
    if (activeId === chat.id) link.setAttribute("aria-current", "page");
    link.append(icon("chat"), el("span", "", chat.title));
    link.addEventListener("click", () => { select(chat.id); drawer(false); });
    const remove = action("trash", "Διαγραφή συζήτησης", () => {
      deleteId = chat.id;
      $("delete-title").textContent = chat.title;
      $("delete-dialog").returnValue = "";
      $("delete-dialog").showModal();
    });
    remove.classList.add("remove-chat");
    row.append(link, remove); part.append(row);
  }
  if (!shown.length) part.append(el("p", "history-empty", needle ? "Δεν βρέθηκε συζήτηση." : "Καμία συζήτηση ακόμα."));
  list.replaceChildren(part);
}

function showAnswer(node, turn, chat) {
  const running = jobs.get(chat.id)?.turnId === turn.id;
  const answer = node.querySelector(".answer"), actions = node.querySelector(".actions"), status = node.querySelector(".turn-status");
  if (turn.answer) answer.replaceChildren(markdown(turn.answer, copy, running));
  else if (running) {
    const dots = el("span", "thinking");
    dots.setAttribute("aria-label", "Το FlameX γράφει");
    dots.append(el("i"), el("i"), el("i")); answer.replaceChildren(dots);
  } else answer.replaceChildren();
  let note = "";
  if (turn.state === "error") note = turn.error || "Η απάντηση διακόπηκε.";
  else if (turn.state !== "done" && !running) note = "Η απάντηση διακόπηκε.";
  else if (turn.limited) note = "Η απάντηση έφτασε το όριο μήκους. Μπορείς να ζητήσεις συνέχεια.";
  status.textContent = note; status.hidden = !note;
  actions.replaceChildren();
  if (turn.answer && !running) actions.append(action("copy", "Αντιγραφή απάντησης", () => copy(turn.answer)));
  if (!running && turn.state !== "done" && chat.turns.at(-1)?.id === turn.id) {
    const retry = el("button", "retry"); retry.type = "button"; retry.append(icon("retry"), "Νέα προσπάθεια");
    retry.addEventListener("click", () => generate(chat, turn));
    actions.append(retry);
  }
  actions.hidden = !actions.childElementCount;
}
function turnNode(chat, turn) {
  const article = el("article", "turn"); article.id = "turn-" + turn.id;
  const question = el("div", "question", turn.question);
  const label = el("div", "assistant-label"), mark = el("img");
  mark.src = "/mark.svg"; mark.alt = "";
  label.append(mark, "FlameX");
  article.append(question, label, el("div", "answer"), el("span", "turn-status"), el("div", "actions"));
  showAnswer(article, turn, chat);
  return article;
}
function layout() {
  const chat = chats.get(activeId);
  const hasChat = Boolean(chat);
  $("welcome").hidden = hasChat; thread.hidden = !hasChat; $("dock").hidden = !hasChat;
  const slot = hasChat ? $("dock") : $("home-composer");
  if (form.parentElement !== slot) slot.append(form);
  prompt.rows = hasChat ? 1 : 2;
  $("title").textContent = chat?.title ?? "Νέα συζήτηση";
  document.title = chat ? chat.title + " · FlameX" : "FlameX";
  thread.replaceChildren(...(chat?.turns.map(turn => turnNode(chat, turn)) ?? []));
  historyList(); updateInput();
}
function select(id) {
  if (id !== activeId) {
    drafts.set(activeId, prompt.value);
    activeId = id;
    prompt.value = drafts.get(id) ?? "";
  }
  remember(id); layout();
  scrollArea.scrollTop = id ? scrollArea.scrollHeight : 0;
}
function newChat() {
  select(null);
  drawer(false, false);
  focusInput();
}

async function generate(chat, turn, create = false) {
  if (jobs.has(chat.id)) return;
  const messages = contextFor(chat.turns.slice(0, chat.turns.indexOf(turn)), turn.question);
  const controller = new AbortController();
  const job = { turnId: turn.id, controller };
  jobs.set(chat.id, job);
  Object.assign(turn, { state: "pending", answer: "", error: "", limited: false });
  chat.updated = Date.now();
  persist(chat, turn, create, true);
  if (activeId === chat.id) {
    layout();
    scrollArea.scrollTop = scrollArea.scrollHeight;
  }
  let timer = 0, timedOut = false, animation = 0, saved = performance.now();
  const resetTimeout = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, 90000);
  };
  function refresh() {
    animation = 0;
    if (activeId !== chat.id) return;
    const node = $("turn-" + turn.id);
    if (!node) return;
    const follow = scrollArea.scrollHeight - scrollArea.clientHeight - scrollArea.scrollTop < 110;
    showAnswer(node, turn, chat);
    if (follow) scrollArea.scrollTop = scrollArea.scrollHeight;
  }
  try {
    resetTimeout();
    const response = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ messages })
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      throw new Error(problem.error ?? "Η υπηρεσία AI δεν είναι διαθέσιμη. Δοκίμασε ξανά.");
    }
    const reason = await readReply(response.body, token => {
      resetTimeout(); turn.answer += token;
      if (!animation && activeId === chat.id) animation = requestAnimationFrame(refresh);
      if (performance.now() - saved > 1300 && chats.has(chat.id)) { persist(chat, turn); saved = performance.now(); }
    });
    if (!turn.answer.trim()) throw new Error("Το FlameX επέστρεψε κενή απάντηση.");
    turn.state = "done"; turn.limited = reason === "length";
  } catch (reason) {
    if (controller.signal.aborted && !timedOut) turn.state = "stopped";
    else {
      turn.state = "error";
      turn.error = timedOut ? "Η υπηρεσία AI άργησε να απαντήσει." :
        reason instanceof TypeError ? "Δεν έγινε σύνδεση με το FlameX. Έλεγξε το δίκτυό σου." :
        reason instanceof SyntaxError ? "Η απάντηση διακόπηκε κατά τη μετάδοση." : String(reason.message);
    }
  } finally {
    clearTimeout(timer); cancelAnimationFrame(animation);
    jobs.delete(chat.id);
    if (chats.has(chat.id)) {
      persist(chat, turn, false, true);
      if (activeId === chat.id) {
        refresh(); updateInput();
        $("announce").textContent = turn.state === "done" ? "Το FlameX απάντησε." : (turn.error || "Η απάντηση διακόπηκε.");
      }
    }
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const question = prompt.value.trim();
  if (!question || question.length > QUESTION_LIMIT || jobs.has(activeId)) return;
  let chat = chats.get(activeId);
  const create = !chat;
  if (create) {
    const title = Array.from(question.replace(/\s+/g, " ")).slice(0, 68).join("");
    chat = { id: crypto.randomUUID(), title, updated: Date.now(), turns: [] };
    chats.set(chat.id, chat);
  }
  const turn = { id: crypto.randomUUID(), question, answer: "", state: "pending" };
  chat.turns.push(turn);
  prompt.value = ""; drafts.delete(activeId); activeId = chat.id; remember(activeId);
  generate(chat, turn, create);
  if (!mobile.matches) focusInput();
});
$("send").addEventListener("click", event => {
  const running = jobs.get(activeId);
  if (running) { event.preventDefault(); running.controller.abort(); }
});
prompt.addEventListener("input", updateInput);
prompt.addEventListener("keydown", event => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  if (mobile.matches && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  if (!jobs.has(activeId)) form.requestSubmit();
});
$("new-chat").addEventListener("click", newChat);
$("brand").addEventListener("click", newChat);
$("open-menu").addEventListener("click", () => drawer(true));
$("close-menu").addEventListener("click", () => drawer(false));
$("shade").addEventListener("click", () => drawer(false));
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && document.body.classList.contains("menu-open") && !$("delete-dialog").open) drawer(false);
});
mobile.addEventListener("change", () => drawer(false, false));
$("search-toggle").addEventListener("click", () => {
  const field = $("search"); field.hidden = !field.hidden;
  $("search-toggle").setAttribute("aria-expanded", String(!field.hidden));
  if (field.hidden) { field.value = ""; historyList(); } else field.focus();
});
$("search").addEventListener("input", historyList);
document.querySelectorAll("[data-starter]").forEach(button => button.addEventListener("click", () => {
  prompt.value = starters[button.dataset.starter];
  updateInput(); focusInput(); prompt.setSelectionRange(prompt.value.length, prompt.value.length);
}));
$("delete-dialog").addEventListener("close", async () => {
  const id = deleteId; deleteId = null;
  if ($("delete-dialog").returnValue !== "delete" || !id) return;
  try {
    if (db) await eraseChat(db, id);
    chats.delete(id); drafts.delete(id); jobs.get(id)?.controller.abort();
    if (id === activeId) select(null); else historyList();
    channel?.postMessage({ id });
  } catch { notify("Δεν έγινε διαγραφή. Δοκίμασε ξανά."); }
});
if (channel) channel.onmessage = async ({ data }) => {
  if (!db || !data?.id || jobs.has(data.id)) return;
  try {
    const rows = await allChats(db);
    if (jobs.has(data.id)) return;
    const chat = rows.find(row => row.id === data.id);
    if (chat) chats.set(chat.id, chat); else { chats.delete(data.id); drafts.delete(data.id); }
    if (data.id === activeId) {
      if (!chat) select(null); else layout();
    } else historyList();
  } catch { /* An active chat remains usable when history storage is unavailable. */ }
};
lightFlame($("flame"));
drawer(false, false);
try {
  db = await openHistory();
  for (const chat of await allChats(db)) chats.set(chat.id, chat);
} catch { notify("Σε αυτόν τον browser το ιστορικό θα κρατηθεί μόνο μέχρι να κλείσεις την καρτέλα."); }
const last = previousChat();
select(chats.has(last) ? last : null);
