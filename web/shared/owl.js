// "Ask Ollie" chat panel, used by the kids' room and the shop.
import { api, el } from "./util.js";

export function owlChat({ audience, books, onPick }) {
  const log = el("div", { class: "owl-log", "aria-live": "polite" });
  const input = el("input", { type: "text", maxlength: "300", placeholder: audience === "kids" ? "Tell me what you like" : "What are you looking for?", "aria-label": "Your question for Ollie" });
  const send = el("button", { type: "submit", class: "owl-send" }, "Ask");
  const ideas = (audience === "kids" ? ["Funny animal books", "I am 7 and I love space", "A mystery to solve"]
    : ["A gift for a 5 year old", "Books about the Swahili coast", "Adventure for a 12 year old"])
    .map((text) => el("button", { type: "button", class: "owl-idea", onclick: () => ask(text) }, text));
  const form = el("form", { class: "owl-form", onsubmit: (e) => { e.preventDefault(); ask(input.value); } }, input, send);
  const panel = el("section", { class: "owl-panel", hidden: true, "aria-label": "Ask Ollie the owl" },
    el("header", {}, el("h2", {}, "Ask Ollie"), el("button", { type: "button", class: "owl-close", onclick: () => { panel.hidden = true; } }, "Close")),
    log, el("div", { class: "owl-ideas" }, ideas), form,
    el("p", { class: "owl-note" }, audience === "kids" ? "Ollie is a computer helper. Please don't type your name or where you live." : "Ollie is an automated helper and can make mistakes."));

  const say = (who, text) => { const line = el("p", { class: `owl-msg ${who}` }, text); log.append(line); log.scrollTop = log.scrollHeight; return line; };

  async function ask(text) {
    const question = text.trim();
    if (!question || send.disabled) return;
    say("me", question); input.value = ""; send.disabled = true;
    const waiting = say("owl", "Looking along the shelves…");
    try {
      const reply = await api("/api/librarian", { method: "POST", body: { question, audience } });
      waiting.textContent = reply.answer;
      const picks = reply.book_ids.map((id) => books().find((b) => b.id === id)).filter(Boolean);
      if (picks.length) log.append(el("div", { class: "owl-picks" }, picks.map((b) => el("button", { type: "button", onclick: () => onPick(b) }, b.title))));
      log.scrollTop = log.scrollHeight;
    } catch (error) { waiting.textContent = error.message; }
    send.disabled = false;
  }

  say("owl", "Hoo hoo! I'm Ollie. Tell me what you enjoy and I'll find a book on our shelves.");
  document.body.append(panel);
  return { open() { panel.hidden = false; input.focus({ preventScroll: true }); }, close() { panel.hidden = true; }, get isOpen() { return !panel.hidden; } };
}
