import { $, api, el, money, toast } from "../shared/util.js";
import { barList, columnChart } from "./charts.js";

let currency = "KES";
const price = (n) => money(n, currency);
const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const main = $("#main");
const head = (title, ...extra) => el("header", { class: "head" }, el("h1", {}, title), el("div", {}, extra));
const panel = (title, ...children) => el("section", { class: "panel" }, title ? el("h2", {}, title) : null, children);
const table = (headings, rows, empty) => rows.length
  ? el("div", { class: "scroll-x" }, el("table", {}, el("thead", {}, el("tr", {}, headings.map((h) => el("th", {}, h)))), el("tbody", {}, rows)))
  : el("p", { class: "empty" }, empty);
const badge = (tone, text) => el("span", { class: `badge ${tone}` }, text);
const act = (button, work) => async () => {
  button.disabled = true;
  try { await work(); } catch (error) { toast(error.message); if (error.status === 401) showGate(); }
  button.disabled = false;
};
function button(text, work, cls = "") { const b = el("button", { type: "button", class: cls }, text); b.addEventListener("click", act(b, work)); return b; }

/* ------------------------------------------------ overview */
let range = 14;
async function overview() {
  const [s, c] = await Promise.all([api(`/api/office/summary?days=${range}`), api("/api/office/connections")]);
  currency = s.currency;
  const tile = (label, value, note) => el("div", { class: "tile" }, el("span", {}, label), el("strong", {}, value), note ? el("small", {}, note) : null);
  const picker = el("select", { "aria-label": "Period", onchange: (e) => { range = Number(e.target.value); route(); } },
    [7, 14, 30, 90].map((n) => el("option", { value: String(n), selected: n === range }, `Last ${n} days`)));
  const link = (name, on, onText, offText) => el("li", {}, badge(on ? "good" : "wait", on ? "On" : "Off"), el("div", {}, el("strong", {}, name), el("span", {}, on ? onText : offText)));
  return [
    head("Overview", picker, el("a", { class: "button", href: "/api/office/sales.csv" }, "Download sales (CSV)")),
    s.demo_revenue ? el("p", { class: "notice" }, `${price(s.demo_revenue)} of the revenue below is demo payments. No money moved for those orders.`) : null,
    el("div", { class: "tiles" },
      tile("Revenue today", price(s.revenue_today)),
      tile(`Revenue, ${s.days} days`, price(s.revenue), `${s.orders} paid ${s.orders === 1 ? "order" : "orders"}`),
      tile("Books sold", String(s.copies), s.orders ? `Average order ${price(s.average_order)}` : ""),
      tile("Waiting for payment", String(s.waiting_orders), price(s.waiting_value)),
      tile("Refunds to make", String(s.refunds_due), s.refunds_due ? "See Orders" : "None")),
    panel("Revenue by day", columnChart(s.daily.map((d) => ({ label: day(d.date), short: day(d.date), value: d.revenue })), price)),
    el("div", { class: "two" },
      panel("Revenue by shelf", barList(s.by_genre.filter((g) => g.revenue).sort((a, b) => b.revenue - a.revenue).map((g) => ({ label: g.genre, value: g.revenue })), price, "No paid sales in this period.")),
      panel("Best sellers", barList(s.top_books.map((b) => ({ label: b.title, value: b.copies })), String, "No paid sales in this period."))),
    el("div", { class: "two" },
      panel("Running low", table(["Book", "Left", ""], s.low_stock.map((b) => el("tr", {}, el("td", {}, b.title), el("td", {}, badge(b.stock ? "wait" : "stop", String(b.stock))), el("td", {}, el("a", { href: `#stock/${b.id}` }, "Restock")))), "Every book has more than 4 copies.")),
      panel("Connections", el("ul", { class: "links" },
        link("AI helper", c.ai, `Language model ${c.model}`, "Owl uses catalogue search. Set ANTHROPIC_API_KEY."),
        link("Hedera records", c.hedera, `Publishing to ${c.hedera_network}`, "Records are kept locally. Add Hedera keys."),
        link("M-Pesa", c.mpesa, `${c.mpesa_env} account`, "Add Daraja keys and an https address."),
        link("Demo payments", c.demo_payments, "Turn off before real selling.", "Disabled, as it should be for real selling.")))),
  ];
}

/* ------------------------------------------------ orders */
let orderFilter = "open";
async function ordersView() {
  const { orders } = await api("/api/office/orders");
  const open = (o) => ["reserved", "awaiting_payment", "paid"].includes(o.status) || o.payment_status === "refund_due";
  const shown = orders.filter((o) => orderFilter === "all" || open(o));
  const tones = { reserved: "wait", awaiting_payment: "wait", paid: "good", completed: "good", cancelled: "stop" };
  const label = (s) => s.replaceAll("_", " ");
  const run = (o, action, done) => async () => { const r = await api(`/api/office/orders/${o.id}`, { method: "POST", body: { action } }); toast(r.check ? `M-Pesa says: ${r.check}.` : done); await route(); };
  const filter = el("select", { "aria-label": "Show", onchange: (e) => { orderFilter = e.target.value; route(); } },
    [["open", "Needs attention"], ["all", "All orders"]].map(([v, t]) => el("option", { value: v, selected: v === orderFilter }, t)));
  return [head("Orders", filter), panel(null, table(["Order", "Customer", "Books", "Total", "Status", "Actions"], shown.map((o) => el("tr", {},
    el("td", {}, el("strong", {}, o.number), el("small", {}, when(o.created_at))),
    el("td", {}, o.customer, el("small", {}, o.email), o.phone ? el("small", {}, o.phone) : null, o.address ? el("small", {}, `Deliver to: ${o.address}`) : null),
    el("td", {}, o.items.map((i) => el("div", {}, `${i.qty} × ${i.title}`))),
    el("td", { class: "num" }, price(o.total), el("small", {}, label(o.payment_method))),
    el("td", {}, badge(tones[o.status], label(o.status)), el("small", {}, `payment: ${label(o.payment_status)}`)),
    el("td", { class: "actions" },
      ["reserved", "awaiting_payment"].includes(o.status) ? button("Cash received", run(o, "mark_paid", "Marked as paid."), "primary") : null,
      o.status === "awaiting_payment" && o.payment_method === "mpesa" ? button("Check M-Pesa", run(o, "check_payment", "")) : null,
      o.status === "paid" ? button("Handed over", run(o, "complete", "Order completed."), "primary") : null,
      o.payment_status === "refund_due" ? button("Refund sent", run(o, "mark_refunded", "Refund recorded."), "primary") : null,
      !["cancelled", "completed"].includes(o.status) ? button("Cancel", async () => { if (confirm(`Cancel order ${o.number} and return the books to stock?`)) await run(o, "cancel", "Order cancelled.")(); }) : null))),
    orderFilter === "open" ? "Nothing needs attention. New orders from the shop appear here." : "No orders yet."))];
}

/* ------------------------------------------------ stock */
async function stockView(focusId) {
  const { books, genres } = await api("/api/office/books");
  const rows = el("tbody");
  const search = el("input", { type: "search", placeholder: "Find a book", "aria-label": "Find a book", value: focusId ? books.find((b) => b.id === focusId)?.title || "" : "" });
  const render = () => {
    const q = search.value.toLowerCase();
    rows.replaceChildren(...books.filter((b) => !q || `${b.title} ${b.author}`.toLowerCase().includes(q)).map((b) => {
      const stock = el("input", { type: "number", min: "0", max: "100000", value: String(b.stock), "aria-label": `Stock of ${b.title}` });
      const cost = el("input", { type: "number", min: "1", max: "1000000", value: String(b.price), "aria-label": `Price of ${b.title}` });
      const selling = el("input", { type: "checkbox", checked: b.active, "aria-label": `Sell ${b.title}` });
      return el("tr", {}, el("td", {}, el("strong", {}, b.title), el("small", {}, b.author)), el("td", {}, genres.find((g) => g.id === b.genre)?.name),
        el("td", {}, cost), el("td", {}, stock), el("td", {}, selling),
        el("td", {}, button("Save", async () => {
          const saved = await api(`/api/office/books/${b.id}`, { method: "PATCH", body: { price: Number(cost.value), stock: Number(stock.value), active: selling.checked } });
          Object.assign(b, saved); toast(`Saved “${b.title}” and recorded the change.`);
        })));
    }));
  };
  search.addEventListener("input", render); render();

  const field = (label, name, props = {}, tag = "input") => el("label", { class: tag === "textarea" ? "wide" : "" }, label, el(tag, { name, ...props }));
  const form = el("form", { class: "grid-form", onsubmit: async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    for (const k of ["age_min", "age_max", "price", "stock"]) data[k] = Number(data[k]);
    try { await api("/api/office/books", { method: "POST", body: data }); toast("Book added. It is now in the shop and the 3D room."); route(); }
    catch (error) { toast(error.message); }
  } },
    field("Title", "title", { required: true, maxlength: "160" }), field("Author", "author", { required: true, maxlength: "120" }),
    el("label", {}, "Shelf", el("select", { name: "genre" }, genres.map((g) => el("option", { value: g.id }, g.name)))),
    field(`Price (${currency})`, "price", { type: "number", min: "1", required: true }), field("Copies", "stock", { type: "number", min: "0", required: true }),
    field("Youngest age", "age_min", { type: "number", min: "0", max: "17", required: true }), field("Oldest age", "age_max", { type: "number", min: "0", max: "18", required: true }),
    field("Search words", "tags", { maxlength: "300", placeholder: "pirates sea map" }),
    field("What it is about (write your own words)", "summary", { required: true, minlength: "10", maxlength: "1200", rows: 3 }, "textarea"),
    field("Why a child might love it", "why", { maxlength: "600", rows: 2 }, "textarea"),
    field("A question to think about", "question", { maxlength: "300", rows: 2 }, "textarea"),
    el("button", { type: "submit", class: "primary" }, "Add book"));

  return [head("Books and stock", search),
    panel(null, el("div", { class: "scroll-x tall" }, el("table", {}, el("thead", {}, el("tr", {}, ["Book", "Shelf", `Price (${currency})`, "Copies", "On sale", ""].map((h) => el("th", {}, h)))), rows))),
    el("details", { class: "panel" }, el("summary", {}, "Add a new book"), form)];
}

/* ------------------------------------------------ feedback and kids */
async function feedbackView() {
  const data = await api("/api/office/feedback");
  const by = (s) => data.summary.find((x) => x.source === s);
  const tile = (label, s) => el("div", { class: "tile" }, el("span", {}, label), el("strong", {}, s ? `${s.average} of 5` : "No ratings"), el("small", {}, s ? `${s.count} ${s.count === 1 ? "rating" : "ratings"}` : ""));
  return [head("Feedback"), el("div", { class: "tiles" }, tile("From the kids' room", by("kids")), tile("From shoppers", by("shop"))),
    panel(null, table(["Date", "From", "Book", "Rating", "Comment", ""], data.items.map((f) => el("tr", { class: f.reviewed ? "done" : "" },
      el("td", {}, day(f.date)), el("td", {}, f.source === "kids" ? "Kids' room" : "Shop"), el("td", {}, f.book || "The shop"),
      el("td", {}, badge(f.rating >= 4 ? "good" : f.rating === 3 ? "wait" : "stop", `${f.rating} of 5`)), el("td", { class: "comment" }, f.comment),
      el("td", {}, f.reviewed ? "Read" : button("Mark read", async () => { await api(`/api/office/feedback/${f.id}/reviewed`, { method: "POST" }); await route(); })))),
      "No feedback yet. Ratings from the 3D room and the shop appear here."))];
}

async function kidsView() {
  const a = await api("/api/office/activity?days=30");
  const tile = (label, n) => el("div", { class: "tile" }, el("span", {}, label), el("strong", {}, String(n || 0)));
  return [head("Kids' room, last 30 days"),
    el("p", { class: "muted" }, "Anonymous counts only. The room does not collect names, ages or typed messages."),
    el("div", { class: "tiles" }, tile("Visits", a.visits), tile("Books taken down", a.totals.pick), tile("Books opened", a.totals.open), tile("Wishes", a.totals.wish), tile("Sat down", a.totals.sit), tile("Played with things", a.totals.play)),
    el("div", { class: "two" },
      panel("Most opened", barList(a.most_opened.map((b) => ({ label: b.title, value: b.times })), String, "No books opened yet.")),
      panel("Most wished for", barList(a.most_wished.map((b) => ({ label: b.title, value: b.times })), String, "No wishes yet.")))];
}

/* ------------------------------------------------ records */
const KINDS = { "catalogue.opened": "Catalogue opened", "order.created": "Order placed", "order.paid": "Payment received", "order.completed": "Order handed over", "order.cancelled": "Order cancelled", "order.refunded": "Refund sent", "book.added": "Book added", "book.edited": "Book changed", "stock.restocked": "Stock delivered", "payment.mismatch": "Payment amount mismatch", "payment.after_cancel": "Payment after cancellation" };
async function recordsView() {
  const data = await api("/api/office/records");
  const result = el("div", { class: "verify", "aria-live": "polite" });
  const check = button("Check all records", async () => {
    const v = await api("/api/office/records/verify");
    result.className = `verify ${v.ok ? "good" : "stop"}`;
    result.replaceChildren(el("strong", {}, v.ok ? `✓ ${v.entries} records checked. Orders, prices and stock all match.` : `✕ Problems found in ${v.entries} records`),
      v.problems.length ? el("ul", {}, v.problems.map((p) => el("li", {}, p))) : el("small", {}, `Latest fingerprint ${v.head}`));
  }, "primary");
  return [head("Records", check),
    el("p", { class: "muted" }, data.hedera ? "Each record is fingerprinted, chained to the one before, and published to Hedera. Only the fingerprint leaves this computer."
      : "Each record is fingerprinted and chained to the one before, so edits show up. Connect Hedera to keep an independent public copy of every fingerprint."),
    result,
    panel(null, table(["No.", "When", "What happened", "About", "Fingerprint", "Hedera"], data.entries.map((e) => el("tr", {},
      el("td", {}, String(e.seq)), el("td", {}, when(e.at)), el("td", {}, KINDS[e.kind] || e.kind), el("td", {}, e.ref),
      el("td", {}, el("code", { title: e.hash }, `${e.hash.slice(0, 12)}…`)),
      el("td", {}, e.anchor === "anchored" ? button(`Verify #${e.hedera_sequence}`, async () => { const r = await api(`/api/office/records/${e.seq}/hedera`); toast(r.message); })
        : badge(e.anchor === "failed" ? "stop" : "wait", data.hedera ? e.anchor : "not connected"), e.error ? el("small", {}, e.error) : null))), "No records yet."))];
}

/* ------------------------------------------------ assistant */
const REPORTS = [["Sales, last 30 days", "sales_summary", { days: 30 }], ["Low stock", "low_stock", {}], ["Latest orders", "recent_orders", { limit: 10 }], ["Customer feedback", "customer_feedback", { limit: 15 }], ["Kids' room activity", "kids_room_activity", { days: 30 }], ["Check records", "verify_records", {}]];
function readable(value, key = "") {
  if (Array.isArray(value)) {
    if (!value.length) return el("em", {}, "none");
    if (key === "daily") return readable(value.filter((d) => d.revenue), "");
    return el("ul", {}, value.map((v) => el("li", {}, typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k.replaceAll("_", " ")}: ${Array.isArray(x) ? x.join(", ") : x}`).join("  |  ") : String(v))));
  }
  if (value && typeof value === "object") return el("dl", {}, Object.entries(value).flatMap(([k, v]) => [el("dt", {}, k.replaceAll("_", " ")), el("dd", {}, readable(v, k))]));
  return String(value);
}
async function assistantView() {
  const { ai, tools } = await api("/api/office/assistant/tools");
  const output = el("div", { class: "answers", "aria-live": "polite" });
  const input = el("input", { type: "text", maxlength: "1000", placeholder: "Which books should I reorder this week?", "aria-label": "Question", disabled: !ai });
  const ask = el("button", { type: "submit", class: "primary", disabled: !ai }, "Ask");
  const form = el("form", { class: "ask", onsubmit: async (e) => {
    e.preventDefault(); const question = input.value.trim(); if (!question) return;
    ask.disabled = true; ask.textContent = "Thinking…";
    try { const r = await api("/api/office/assistant/ask", { method: "POST", body: { question } });
      output.prepend(panel(question, el("p", { class: "answer" }, r.answer), r.tools_used.length ? el("small", {}, `Looked at: ${[...new Set(r.tools_used)].join(", ").replaceAll("_", " ")}`) : null)); input.value = "";
    } catch (error) { toast(error.message); }
    ask.disabled = false; ask.textContent = "Ask";
  } }, input, ask);
  return [head("Assistant"),
    el("p", { class: "muted" }, ai ? "Ask in your own words. The assistant reads the shop through read-only tools (Model Context Protocol) and cannot change anything."
      : "Questions in your own words need an AI key (ANTHROPIC_API_KEY in .env). The reports below already run through the same Model Context Protocol tools."),
    form,
    el("div", { class: "reports" }, REPORTS.map(([label, name, args]) => button(label, async () => {
      const r = await api("/api/office/assistant/tool", { method: "POST", body: { name, arguments: args } });
      output.prepend(panel(label, r.error ? el("p", { class: "error" }, String(r.result)) : readable(r.result)));
    }))), output,
    el("details", { class: "panel" }, el("summary", {}, `${tools.length} tools available over MCP`), el("ul", {}, tools.map((t) => el("li", {}, el("code", {}, t.name), ` ${t.description}`))))];
}

/* ------------------------------------------------ shell */
const VIEWS = { overview, orders: ordersView, stock: stockView, feedback: feedbackView, kids: kidsView, records: recordsView, assistant: assistantView };
let turn = 0;
async function route() {
  const [name, arg] = (location.hash.slice(1) || "overview").split("/");
  const view = VIEWS[name] ? name : "overview";
  const mine = ++turn;
  document.querySelectorAll(".side a").forEach((a) => a.setAttribute("aria-current", a.hash === `#${view}` ? "page" : "false"));
  try {
    const content = await VIEWS[view](arg);
    if (mine === turn) main.replaceChildren(...content.filter(Boolean));
  } catch (error) {
    if (error.status === 401 || error.status === 403) return showGate(error.status === 403 ? "That account is not the shop owner." : "");
    main.replaceChildren(el("p", { class: "error" }, error.message), button("Try again", route));
  }
}
function showGate(message = "") {
  $("#app").hidden = true; $("#gate").hidden = false; $("#login .error").textContent = message; main.replaceChildren();
}
async function enter() {
  $("#gate").hidden = true; $("#app").hidden = false;
  const c = await api("/api/catalog"); currency = c.currency;
  await route();
}
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const error = $("#login .error"); error.textContent = "";
  try {
    const user = await api("/api/auth/login", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
    if (user.role !== "owner") { error.textContent = "That account is not the shop owner."; return; }
    e.target.reset(); await enter();
  } catch (problem) { error.textContent = problem.message; }
};
$("#logout").onclick = async () => { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); showGate(); };
window.addEventListener("hashchange", () => { if (!$("#app").hidden) route(); });
api("/api/auth/me").then(({ user }) => (user?.role === "owner" ? enter() : showGate())).catch((e) => showGate(e.message));
