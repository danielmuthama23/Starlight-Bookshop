import { $, api, el, money, randomId, store, toast } from "../shared/util.js";
import { basket } from "../shared/basket.js";
import { coverCanvas, fontsReady } from "../shared/art.js";
import { owlChat } from "../shared/owl.js";

let catalog = { books: [], genres: [], currency: "KES", payment_methods: [] };
let user = null;
const filters = { genre: "", q: "", age: "", sort: "shelf", inStock: false };
const price = (n) => money(n, catalog.currency);
const bookById = (id) => catalog.books.find((b) => b.id === id);
const genreName = (id) => catalog.genres.find((g) => g.id === id)?.name || id;

/* ------------------------------------------------ browsing */
function stockLine(book) {
  if (!book.stock) return el("span", { class: "stock out" }, "Sold out");
  if (book.stock <= 4) return el("span", { class: "stock few" }, `Only ${book.stock} left`);
  return el("span", { class: "stock" }, "In stock");
}

function addToBasket(book, qty = 1) {
  const already = basket.items().find((i) => i.book_id === book.id)?.qty || 0;
  if (already >= Math.min(10, book.stock)) return toast(`You already have all ${already} available in your basket.`);
  basket.add(book.id, Math.min(qty, book.stock - already));
  toast(`Added “${book.title}” to your basket.`);
}

function card(book) {
  return el("article", { class: "card" },
    el("button", { type: "button", class: "cover", "aria-label": `Read about ${book.title}`, onclick: () => openBook(book) }, coverCanvas(book, 300)),
    el("div", { class: "ledge", "aria-hidden": "true" }),
    el("h3", {}, el("button", { type: "button", onclick: () => openBook(book) }, book.title)),
    el("p", { class: "by" }, book.author),
    el("p", { class: "meta" }, el("span", {}, `Ages ${book.age_min} to ${book.age_max}`), stockLine(book)),
    el("div", { class: "buy" }, el("strong", {}, price(book.price)),
      el("button", { type: "button", class: "primary", disabled: !book.stock, onclick: () => addToBasket(book), "aria-label": `Add ${book.title} to basket` }, "Add")));
}

function renderBooks() {
  const q = filters.q.trim().toLowerCase();
  const list = catalog.books.filter((b) =>
    (!filters.genre || b.genre === filters.genre) &&
    (!filters.age || (b.age_min <= Number(filters.age) && b.age_max >= Number(filters.age))) &&
    (!filters.inStock || b.stock > 0) &&
    (!q || `${b.title} ${b.author} ${b.summary} ${genreName(b.genre)}`.toLowerCase().includes(q)));
  const sorters = { title: (a, b) => a.title.localeCompare(b.title), low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price, shelf: (a, b) => a.title.localeCompare(b.title) };
  list.sort(sorters[filters.sort]);
  $("#result-count").textContent = `${list.length} ${list.length === 1 ? "book" : "books"}`;
  const target = $("#books");
  if (!list.length) return target.replaceChildren(el("p", { class: "empty" }, "No books match. Clear the search or choose another shelf."));
  if (filters.sort !== "shelf") return target.replaceChildren(el("div", { class: "grid" }, list.map(card)));
  target.replaceChildren(...catalog.genres.map((g) => {
    const books = list.filter((b) => b.genre === g.id);
    if (!books.length) return null;
    const section = el("section", { class: "shelf" }, el("header", {}, el("h2", {}, g.name), el("p", {}, g.blurb)), el("div", { class: "grid" }, books.map(card)));
    section.style.setProperty("--shelf", g.color);
    return section;
  }).filter(Boolean));
}

function renderGenres() {
  const chips = [{ id: "", name: "All shelves", color: "#141b4d" }, ...catalog.genres].map((g) => {
    const chip = el("button", { type: "button", "aria-pressed": String(filters.genre === g.id), onclick: () => { filters.genre = g.id; renderGenres(); renderBooks(); } }, g.name);
    chip.style.setProperty("--shelf", g.color);
    return chip;
  });
  $("#genres").replaceChildren(...chips);
}

function renderDisplay() {
  // One in-stock book from each of several shelves, standing in the window.
  const picks = catalog.genres.map((g) => catalog.books.find((b) => b.genre === g.id && b.stock > 0)).filter(Boolean).slice(0, 6);
  $("#display").replaceChildren(...picks.map((b) => el("button", { type: "button", "aria-label": b.title, onclick: () => openBook(b) }, coverCanvas(b, 220))));
}

/* ------------------------------------------------ one book */
function openBook(book) {
  const dialog = $("#book-dialog");
  const qty = el("select", { "aria-label": "Copies" }, Array.from({ length: Math.min(10, book.stock) }, (_, i) => el("option", { value: String(i + 1) }, String(i + 1))));
  const comment = el("textarea", { rows: 2, maxlength: "1000", placeholder: "What did you or your child think?" });
  const rating = el("select", { "aria-label": "Rating" }, [["5", "Loved it"], ["4", "Liked it"], ["3", "It was all right"], ["2", "Not much"], ["1", "Not at all"]].map(([v, t]) => el("option", { value: v }, t)));
  dialog.replaceChildren(
    el("button", { type: "button", class: "close", onclick: () => dialog.close() }, "Close"),
    el("div", { class: "detail" },
      el("div", { class: "detail-cover" }, coverCanvas(book, 340)),
      el("div", {},
        el("h2", { id: "dialog-title" }, book.title),
        el("p", { class: "by" }, book.author),
        book.sample ? el("p", { class: "demo" }, "Demonstration title: invented for this example shop.") : null,
        el("p", { class: "meta" }, el("span", {}, genreName(book.genre)), el("span", {}, `Ages ${book.age_min} to ${book.age_max}`), stockLine(book)),
        el("p", {}, book.summary),
        book.why ? [el("h3", {}, "Why you might love it"), el("p", {}, book.why)] : null,
        book.question ? [el("h3", {}, "Something to think about"), el("p", {}, book.question)] : null,
        el("div", { class: "buy-row" }, el("strong", {}, price(book.price)), book.stock ? qty : null,
          el("button", { type: "button", class: "primary", disabled: !book.stock, onclick: () => { addToBasket(book, Number(qty.value)); dialog.close(); } }, book.stock ? "Add to basket" : "Sold out")),
        el("p", {}, el("a", { href: `/play?book=${encodeURIComponent(book.id)}` }, "Find it on the shelf in the 3D room")),
        el("details", {}, el("summary", {}, "Review this book"),
          el("form", { class: "review", onsubmit: async (e) => {
            e.preventDefault();
            try { await api("/api/feedback", { method: "POST", body: { source: "shop", book_id: book.id, rating: Number(rating.value), comment: comment.value } }); toast("Thank you. Your review was sent to the shop."); dialog.close(); }
            catch (error) { toast(error.message); }
          } }, rating, comment, el("button", { type: "submit" }, "Send review"))))));
  dialog.showModal();
}

/* ------------------------------------------------ accounts */
function renderAccount() {
  $("#account").textContent = user ? `Sign out (${user.name.split(" ")[0]})` : "Sign in";
}

function authForms(done) {
  let mode = "in";
  const box = el("div", { class: "auth" });
  const render = () => {
    const joining = mode === "up";
    const error = el("p", { class: "error", role: "alert" });
    const field = (label, props) => el("label", {}, label, el("input", { required: true, ...props }));
    const form = el("form", { onsubmit: async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const button = form.querySelector("[type=submit]"); button.disabled = true; error.textContent = "";
      try {
        if (joining) data.grown_up = data.grown_up === "on";
        user = await api(joining ? "/api/auth/register" : "/api/auth/login", { method: "POST", body: data });
        renderAccount(); done();
      } catch (problem) { error.textContent = problem.message; button.disabled = false; }
    } },
      joining ? field("Your name", { name: "name", autocomplete: "name", maxlength: "80" }) : null,
      field("Email", { name: "email", type: "email", autocomplete: "email" }),
      field(joining ? "Password (at least 10 characters)" : "Password", { name: "password", type: "password", minlength: joining ? "10" : "1", autocomplete: joining ? "new-password" : "current-password" }),
      joining ? el("label", { class: "check" }, el("input", { type: "checkbox", name: "grown_up", required: true }), "I am a grown-up (18 or over)") : null,
      error,
      el("button", { type: "submit", class: "primary" }, joining ? "Create account" : "Sign in"));
    box.replaceChildren(el("h2", {}, joining ? "Create a grown-up account" : "Sign in"), form,
      el("button", { type: "button", class: "plain-link", onclick: () => { mode = joining ? "in" : "up"; render(); } }, joining ? "I already have an account" : "New here? Create an account"));
  };
  render();
  return box;
}

/* ------------------------------------------------ basket and checkout */
const METHOD = { mpesa: ["M-Pesa", "A payment request is sent to your phone."], pay_at_shop: ["Pay at the shop", "We hold your books. Pay when you collect."], demo: ["Demo payment", "For testing only. No money moves."] };
const draft = { delivery_method: "pickup", payment_method: "", phone: "", address: "" };
let attempt = { signature: "", key: "" };

function renderBasket() {
  const page = $("#view-basket");
  const lines = basket.items().map((i) => ({ ...i, book: bookById(i.book_id) }));
  lines.filter((l) => !l.book).forEach((l) => basket.set(l.book_id, 0));
  const known = lines.filter((l) => l.book);
  if (!known.length) return page.replaceChildren(el("h1", {}, "Your basket"), el("p", { class: "empty" }, "Your basket is empty. ", el("a", { href: "#books" }, "Choose a book")));
  const total = known.reduce((s, l) => s + l.qty * l.book.price, 0);
  const problem = known.some((l) => l.qty > l.book.stock);

  const items = el("ul", { class: "lines" }, known.map(({ book, qty }) => el("li", {},
    coverCanvas(book, 90),
    el("div", {}, el("strong", {}, book.title), el("span", {}, `${price(book.price)} each`),
      qty > book.stock ? el("span", { class: "error" }, book.stock ? `Only ${book.stock} left. Lower the number.` : "Sold out. Please remove it.") : null),
    el("div", { class: "stepper" },
      el("button", { type: "button", "aria-label": `One fewer ${book.title}`, onclick: () => basket.set(book.id, qty - 1) }, "−"),
      el("span", { "aria-live": "polite" }, String(qty)),
      el("button", { type: "button", "aria-label": `One more ${book.title}`, disabled: qty >= Math.min(10, book.stock), onclick: () => basket.set(book.id, qty + 1) }, "+")),
    el("strong", { class: "line-total" }, price(qty * book.price)),
    el("button", { type: "button", class: "plain-link", onclick: () => basket.set(book.id, 0) }, "Remove"))));

  page.replaceChildren(el("h1", {}, "Your basket"), el("div", { class: "checkout" },
    el("div", {}, items, el("p", { class: "total" }, "Total ", el("strong", {}, price(total)))),
    el("div", { class: "panel" }, user ? checkoutForm(known, total, problem) : [el("p", {}, "A grown-up needs to sign in to finish this order."), authForms(renderBasket)])));
}

function checkoutForm(lines, total, problem) {
  const available = catalog.payment_methods.filter((m) => !(draft.delivery_method === "delivery" && m === "pay_at_shop"));
  if (!available.includes(draft.payment_method)) draft.payment_method = available[0] || "";
  const radio = (name, value, title, hint) => el("label", { class: "choice" },
    el("input", { type: "radio", name, value, checked: draft[name] === value, onchange: () => { draft[name] = value; renderBasket(); } }),
    el("span", {}, el("strong", {}, title), el("small", {}, hint)));
  const needsPhone = draft.payment_method === "mpesa" || draft.delivery_method === "delivery";
  const input = (label, name, props, tag = "input") => el("label", {}, label, el(tag, { name, required: true, value: draft[name], oninput: (e) => { draft[name] = e.target.value; }, ...props }, tag === "textarea" ? draft[name] : null));
  const error = el("p", { class: "error", role: "alert" });
  const button = el("button", { type: "submit", class: "primary big", disabled: problem || !draft.payment_method }, `Place order · ${price(total)}`);
  return el("form", { onsubmit: async (e) => {
    e.preventDefault();
    const body = { items: lines.map((l) => ({ book_id: l.book.id, qty: l.qty })), ...draft };
    if (!needsPhone) body.phone = "";
    if (draft.delivery_method !== "delivery") body.address = "";
    const signature = JSON.stringify(body);
    // The same basket keeps the same key, so a retry can never create a second order.
    if (attempt.signature !== signature) attempt = { signature, key: randomId() };
    body.idempotency_key = attempt.key;
    button.disabled = true; button.textContent = "Placing your order…"; error.textContent = "";
    try {
      const order = await api("/api/orders", { method: "POST", body });
      attempt = { signature: "", key: "" };
      store.set("starlight.lastOrder", order.number);
      basket.clear(); await loadCatalog();
      location.hash = "#orders";
    } catch (failure) {
      if (failure.status === 401) { user = null; renderAccount(); return renderBasket(); }
      attempt = failure.status === 0 ? attempt : { signature: "", key: "" };
      await loadCatalog(); renderBasket();
      $("#view-basket .panel form")?.prepend(el("p", { class: "error", role: "alert" }, failure.message));
    }
  } },
    el("fieldset", {}, el("legend", {}, "How would you like your books?"),
      radio("delivery_method", "pickup", "Pick up at the shop", "Collect from the counter."),
      radio("delivery_method", "delivery", "Delivery", "The shop will call to arrange it.")),
    el("fieldset", {}, el("legend", {}, "How would you like to pay?"), available.map((m) => radio("payment_method", m, ...METHOD[m]))),
    needsPhone ? input(draft.payment_method === "mpesa" ? "M-Pesa phone number" : "Phone number", "phone", { type: "tel", inputmode: "tel", placeholder: "0712 345 678", autocomplete: "tel", maxlength: "20" }) : null,
    draft.delivery_method === "delivery" ? input("Delivery address", "address", { rows: 3, minlength: "8", maxlength: "300", autocomplete: "street-address" }, "textarea") : null,
    error, button);
}

/* ------------------------------------------------ orders */
const STATUS = { reserved: ["Reserved for you", "wait"], awaiting_payment: ["Waiting for payment", "wait"], paid: ["Paid", "good"], completed: ["Collected or delivered", "good"], cancelled: ["Cancelled", "stop"] };
let poll;

async function renderOrders() {
  clearTimeout(poll);
  const page = $("#view-orders");
  if (!user) return page.replaceChildren(el("h1", {}, "My orders"), el("div", { class: "panel narrow" }, authForms(renderOrders)));
  let orders;
  try { ({ orders } = await api("/api/orders")); } catch (error) { return page.replaceChildren(el("h1", {}, "My orders"), el("p", { class: "error" }, error.message)); }
  const latest = store.get("starlight.lastOrder", "");
  page.replaceChildren(el("h1", {}, "My orders"),
    orders.length ? el("div", { class: "orders" }, orders.map((o) => {
      const [label, tone] = STATUS[o.status] || [o.status, "wait"];
      const next = o.status === "reserved" ? `Show order number ${o.number} at the counter and pay there.`
        : o.status === "awaiting_payment" ? "Enter your M-Pesa PIN on your phone. This page updates by itself."
        : o.status === "paid" ? (o.delivery_method === "delivery" ? "We will call you to arrange delivery." : `Show order number ${o.number} at the counter to collect.`)
        : o.payment_status === "refund_due" ? "The shop owes you a refund and will be in touch." : "";
      return el("article", { class: `order ${o.number === latest ? "latest" : ""}` },
        el("header", {}, el("h2", {}, o.number), el("span", { class: `status ${tone}` }, label)),
        o.number === latest && o.status !== "cancelled" ? el("p", { class: "thanks" }, "Thank you. Your order is in.") : null,
        el("ul", {}, o.items.map((i) => el("li", {}, el("span", {}, `${i.qty} × ${i.title}`), el("span", {}, price(i.qty * i.unit_price))))),
        el("p", { class: "total" }, `${new Date(o.created_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" })} · ${METHOD[o.payment_method]?.[0] || o.payment_method}`, el("strong", {}, price(o.total))),
        o.mpesa_receipt ? el("p", {}, `M-Pesa receipt ${o.mpesa_receipt}`) : null,
        next ? el("p", { class: "next" }, next) : null,
        o.status === "reserved" ? el("button", { type: "button", onclick: async () => {
          try { await api(`/api/orders/${o.id}/cancel`, { method: "POST" }); toast("Order cancelled."); await loadCatalog(); renderOrders(); } catch (error) { toast(error.message); }
        } }, "Cancel order") : null);
    })) : el("p", { class: "empty" }, "No orders yet. ", el("a", { href: "#books" }, "Choose a book")));
  if (orders.some((o) => o.status === "awaiting_payment") && location.hash === "#orders") poll = setTimeout(renderOrders, 5000);
}

/* ------------------------------------------------ routing and start */
function route() {
  const view = ["#basket", "#orders"].includes(location.hash) ? location.hash.slice(1) : "books";
  for (const name of ["books", "basket", "orders"]) $(`#view-${name}`).hidden = name !== view;
  if (view === "basket") renderBasket();
  if (view === "orders") renderOrders(); else clearTimeout(poll);
  if (view !== "books") window.scrollTo(0, 0);
}

async function loadCatalog() {
  catalog = await api("/api/catalog");
  renderDisplay(); renderGenres(); renderBooks();
}

async function start() {
  await fontsReady();
  try { await loadCatalog(); ({ user } = await api("/api/auth/me")); }
  catch (error) { $("#books").replaceChildren(el("p", { class: "error" }, error.message)); return; }
  renderAccount();
  $("#age").append(...Array.from({ length: 15 }, (_, i) => el("option", { value: String(i + 2) }, `Age ${i + 2}`)));
  $("#filters").addEventListener("submit", (e) => e.preventDefault());
  $("#filters").addEventListener("input", () => {
    Object.assign(filters, { q: $("#q").value, age: $("#age").value, sort: $("#sort").value, inStock: $("#in-stock").checked });
    renderBooks();
  });
  const owl = owlChat({ audience: "shop", books: () => catalog.books, onPick: (b) => { owl.close(); openBook(b); } });
  $("#ask-ollie").onclick = () => owl.open();
  $("#account").onclick = async () => {
    const dialog = $("#auth-dialog");
    if (user) {
      await api("/api/auth/logout", { method: "POST" }).catch(() => {});
      user = null; renderAccount(); route(); return toast("You are signed out.");
    }
    dialog.replaceChildren(el("button", { type: "button", class: "close", onclick: () => dialog.close() }, "Close"), authForms(() => { dialog.close(); route(); toast(`Welcome, ${user.name}.`); }));
    dialog.showModal();
  };
  $("#shop-feedback").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form);
    try { await api("/api/feedback", { method: "POST", body: { source: "shop", rating: Number(data.get("rating")), comment: data.get("comment") } }); form.reset(); toast("Thank you. Your feedback was sent."); }
    catch (error) { toast(error.message); }
  };
  const count = () => { $("#basket-count").textContent = basket.count(); };
  basket.onChange(() => { count(); if (!$("#view-basket").hidden) renderBasket(); });
  count();
  window.addEventListener("hashchange", route);
  route();
}

start();
