// The on-screen buttons and panels around the 3D room.
import { $, api, el, money, toast } from "../../shared/util.js";
import { basket } from "../../shared/basket.js";
import { coverCanvas } from "../../shared/art.js";
import { owlChat } from "../../shared/owl.js";
import { pagesFor } from "./books.js";

export function buildUI(world) {
  const { hands, controls, catalog, audio } = world;
  const genreOf = (id) => catalog.genres.find((g) => g.id === id);
  const bookPanel = $("#book-panel"), findPanel = $("#find-panel"), basketPanel = $("#basket-panel"), skyCard = $("#sky-card"), carryBar = $("#carry-bar");
  const drawers = [findPanel, basketPanel];

  const owl = owlChat({ audience: "kids", books: () => catalog.books, onPick: (book) => { owl.close(); goToBook(book); } });
  world.openOwl = () => { closeDrawers(); hands.release(); owl.open(); world.track("ask"); };

  function closeDrawers(except) { drawers.forEach((d) => { if (d !== except) d.hidden = true; }); }
  function toggle(panel, render) {
    const open = panel.hidden;
    closeDrawers(); owl.close();
    if (open) { hands.release(); render(); panel.hidden = false; panel.querySelector("input, button")?.focus({ preventScroll: true }); }
  }

  /* ---------------- shelf buttons ---------------- */
  const shelfBar = $("#shelves");
  const chips = world.stops.map((stop, i) => el("button", { type: "button", class: "shelf-chip", onclick: () => { closeDrawers(); hands.release(); controls.visit(i); } }, stop.genre.name));
  chips.forEach((chip, i) => chip.style.setProperty("--shelf", world.stops[i].genre.color));
  shelfBar.append(...chips);

  /* ---------------- go to a particular book ---------------- */
  function goToBook(book) {
    const entry = world.books.get(book.id);
    if (!entry) return;
    closeDrawers(); hands.release();
    const stop = world.stops.findIndex((s) => s.genre.id === book.genre);
    controls.visit(stop, () => {
      const slot = entry.slots.findIndex((s) => !s.taken);
      if (slot >= 0) hands.take(entry, slot);
      else {
        const lying = hands.loose.find((t) => t.entry === entry);
        if (lying) hands.pickUp(lying);
      }
    });
  }

  /* ---------------- find a book: every book, shelf by shelf ---------------- */
  const results = $("#find-list"), query = $("#find-input");
  function renderFind() {
    const q = query.value.trim().toLowerCase();
    const sections = world.stops.map(({ genre }) => {
      const found = catalog.books.filter((b) => b.genre === genre.id && (!q || `${b.title} ${b.author} ${genre.name}`.toLowerCase().includes(q)));
      if (!found.length) return null;
      const heading = el("h3", {}, genre.name); heading.style.setProperty("--shelf", genre.color);
      return el("section", {}, heading, el("ul", {}, found.map((b) => el("li", {}, el("button", { type: "button", onclick: () => goToBook(b) },
        coverCanvas(b, 46), el("span", {}, el("strong", {}, b.title), el("small", {}, `Ages ${b.age_min} to ${b.age_max}`)))))));
    }).filter(Boolean);
    results.replaceChildren(...(sections.length ? sections : [el("p", { class: "empty" }, "No book matches that. Try fewer letters, or ask Ollie.")]));
  }
  query.addEventListener("input", renderFind);

  /* ---------------- wish basket ---------------- */
  function renderBasket() {
    const rows = basket.items().map(({ book_id, qty }) => {
      const book = catalog.books.find((b) => b.id === book_id);
      if (!book) return null;
      return el("li", {}, coverCanvas(book, 46), el("span", {}, el("strong", {}, book.title), el("small", {}, `${qty} × ${money(book.price, catalog.currency)}`)),
        el("button", { type: "button", class: "link", onclick: () => basket.set(book_id, 0) }, "Remove"));
    }).filter(Boolean);
    $("#basket-list").replaceChildren(...(rows.length ? rows : [el("li", { class: "empty" }, "Your wish basket is empty. Open a book and tap “I want this”.")]));
    $("#basket-go").hidden = !rows.length;
  }
  const countBadges = () => {
    $("#basket-count").textContent = basket.count();
    if (!basketPanel.hidden) renderBasket();
  };
  basket.onChange(countBadges);
  world.openBasket = () => toggle(basketPanel, renderBasket);

  /* ---------------- the open book's panel ---------------- */
  let shownBook = null;
  function renderBook() {
    const held = hands.held;
    const reading = held?.state === "reading";
    bookPanel.hidden = !reading;
    carryBar.hidden = !(held && held.state === "carried");
    $("#table-count").textContent = hands.loose.length;
    $("#tidy").disabled = !hands.loose.length && !held;
    document.body.classList.toggle("reading", reading);
    if (held?.state === "carried") $("#carry-title").textContent = held.entry.book.title;
    if (!reading) { shownBook = null; return; }

    const { book, genre } = held.entry;
    const pages = pagesFor(book, genre, catalog.currency);
    const spread = held.book3d ? (held.book3d.turn ? held.book3d.turn.next : held.book3d.spread) : 0;
    const visible = pages.slice(spread * 2, spread * 2 + 2);
    $("#book-title").textContent = book.title;
    $("#book-author").textContent = book.sample ? "A made-up sample book for this demo shop" : `by ${book.author}`;
    const chip = $("#book-genre"); chip.textContent = genre.name; chip.style.setProperty("--shelf", genre.color);
    $("#book-text").replaceChildren(...visible.flatMap((p) => [el("h3", {}, p.title), ...p.body.map((t) => el("p", {}, t))]));
    $("#page-number").textContent = `Pages ${spread * 2 + 1} and ${spread * 2 + 2} of ${pages.length}`;
    $("#page-back").disabled = spread === 0;
    $("#page-next").disabled = spread * 2 + 2 >= pages.length;
    const want = $("#want");
    want.textContent = basket.has(book.id) ? "In your wish basket ✓" : book.stock ? "I want this" : "Sold out for now";
    want.disabled = basket.has(book.id) || !book.stock;
    if (shownBook !== book.id) {
      shownBook = book.id;
      document.querySelectorAll("#faces button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      $("#book-text").scrollTop = 0;
    }
  }
  hands.onChange(renderBook);

  $("#page-back").onclick = () => hands.flip(-1);
  $("#page-next").onclick = () => hands.flip(1);
  $("#aloud").onclick = () => {
    const { book } = hands.held.entry;
    if (!audio.speak(`${book.title}. ${$("#book-text").innerText}`)) toast(audio.muted ? "Turn sound on to hear the book." : "This browser cannot read aloud.");
  };
  $("#want").onclick = () => { const id = hands.held.entry.book.id; basket.add(id); world.track("wish", id); audio.chime(); toast("Added to your wish basket. A grown-up can buy it for you."); renderBook(); };
  $("#to-table").onclick = () => { hands.toTable(); toast("It's on your table in the middle of the rug."); };
  $("#carry").onclick = () => hands.carry();
  $("#put-back").onclick = () => hands.shelve();
  $("#book-close").onclick = () => hands.release();
  $("#carry-look").onclick = () => hands.read();
  $("#carry-shelf").onclick = () => hands.shelve();
  document.querySelectorAll("#faces button").forEach((button) => {
    button.onclick = async () => {
      const book_id = hands.held.entry.book.id;
      document.querySelectorAll("#faces button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      audio.pop(Number(button.dataset.rating));
      try { await api("/api/feedback", { method: "POST", body: { source: "kids", book_id, rating: Number(button.dataset.rating) } }); toast("Thank you! The shop keeper will see your face."); }
      catch (error) { toast(error.message); }
    };
  });

  /* ---------------- constellations and star view ---------------- */
  world.showConstellation = (item) => {
    hands.release(); closeDrawers();
    world.highlight(item);
    $("#sky-name").textContent = item.name; $("#sky-fact").textContent = item.fact; skyCard.hidden = false;
    if (controls.state.mode !== "stars") controls.face(item.centre);
    audio.chime(); world.track("play");
  };
  $("#sky-close").onclick = () => { skyCard.hidden = true; world.highlight(null); };
  $("#sky-aloud").onclick = () => audio.speak(`${$("#sky-name").textContent}. ${$("#sky-fact").textContent}`);
  world.lookUp = () => { hands.release(); closeDrawers(); owl.close(); controls.starGaze(); world.say("Look at the stars! Tap a constellation to learn about it."); };

  /* ---------------- buttons ---------------- */
  $("#btn-find").onclick = () => toggle(findPanel, renderFind);
  $("#btn-basket").onclick = () => world.openBasket();
  $("#btn-stars").onclick = () => (controls.state.mode === "stars" ? controls.stand() : world.lookUp());
  $("#btn-owl").onclick = () => (owl.isOpen ? owl.close() : world.openOwl());
  $("#btn-sound").onclick = (e) => { const muted = audio.toggle(); e.currentTarget.textContent = muted ? "Sound off" : "Sound on"; e.currentTarget.setAttribute("aria-pressed", String(!muted)); };
  $("#btn-help").onclick = () => $("#welcome").showModal();
  $("#btn-door").onclick = () => { hands.release(); controls.home(); };
  $("#tidy").onclick = () => { const n = hands.tidy(); toast(n ? "All the books are flying home to their shelves." : "The room is tidy."); };
  $("#stand").onclick = () => controls.stand();
  $("#prev-shelf").onclick = () => controls.visit(controls.state.stop - 1);
  $("#next-shelf").onclick = () => controls.visit(controls.state.stop + 1);
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => { $(`#${b.dataset.close}`).hidden = true; }; });

  controls.onChange((state) => {
    const seated = state.mode === "sit" || state.mode === "stars";
    document.body.classList.toggle("stargazing", state.mode === "stars");
    $("#stand").hidden = !seated;
    $("#stand").textContent = state.mode === "stars" ? "Back to the shop" : "Stand up";
    $("#tour-bar").hidden = state.mode !== "tour";
    if (state.mode === "tour" && world.stops[state.stop]) $("#tour-name").textContent = `${world.stops[state.stop].genre.name}, shelf ${state.stop + 1} of ${world.stops.length}`;
    chips.forEach((chip, i) => {
      const current = state.mode === "tour" && state.stop === i;
      chip.setAttribute("aria-current", String(current));
      if (current) shelfBar.scrollTo({ left: chip.offsetLeft - shelfBar.clientWidth / 2 + chip.offsetWidth / 2, behavior: "smooth" });
    });
    $("#btn-stars").setAttribute("aria-pressed", String(state.mode === "stars"));
    if (state.mode !== "stars" && state.mode !== "walk") { skyCard.hidden = true; world.highlight(null); }
  });

  window.addEventListener("keydown", (e) => {
    if ($("#welcome").open) return;
    if (e.key === "Escape") {
      if (hands.reading()) hands.release();
      else if (drawers.some((d) => !d.hidden) || owl.isOpen || !skyCard.hidden) { closeDrawers(); owl.close(); skyCard.hidden = true; world.highlight(null); }
      else controls.stand();
    } else if (hands.reading() && (e.key === "ArrowRight" || e.key === "ArrowLeft")) hands.flip(e.key === "ArrowRight" ? 1 : -1);
  });

  /* ---------------- touch joystick ---------------- */
  const pad = $("#joystick"), knob = $("#knob");
  let finger = null;
  const move = (e) => {
    const r = pad.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const k = Math.max(1, Math.hypot(x, y));
    controls.stick(x / k, y / k); knob.style.transform = `translate(${(x / k) * 30}px, ${(y / k) * 30}px)`;
  };
  pad.addEventListener("pointerdown", (e) => { finger = e.pointerId; pad.setPointerCapture(finger); move(e); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === finger) move(e); });
  const release = () => { finger = null; controls.stick(0, 0); knob.style.transform = ""; };
  pad.addEventListener("pointerup", release); pad.addEventListener("pointercancel", release);

  countBadges(); renderBook();
  return { goToBook, owl };
}
