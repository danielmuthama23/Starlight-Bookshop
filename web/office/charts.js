// Single-series bar charts in SVG, with hover detail and a table view.
import { el } from "../shared/util.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, props = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};
const nice = (max) => {
  if (max <= 0) return 100;
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= max);
};
const short = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
const dataTable = (headings, rows) => el("details", { class: "as-table" }, el("summary", {}, "Show as a table"),
  el("div", { class: "scroll-x" }, el("table", {}, el("thead", {}, el("tr", {}, headings.map((h) => el("th", {}, h)))), el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => el("td", {}, c))))))));

export function columnChart(data, format) {
  const wrap = el("div", { class: "chart" }), tip = el("div", { class: "tip", hidden: true });
  const render = () => {
    const W = Math.max(300, wrap.clientWidth || 800), H = 240, left = 46, bottom = 26, top = 18;
    const max = nice(Math.max(...data.map((d) => d.value))), plot = H - top - bottom, step = (W - left - 4) / data.length;
    const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": "Revenue for each day" });
    for (const f of [0, 0.5, 1]) {
      const y = top + plot * (1 - f);
      root.append(svg("line", { x1: left, x2: W, y1: y, y2: y, class: f ? "grid" : "axis" }));
      const t = svg("text", { x: left - 8, y: y + 4, "text-anchor": "end" }); t.textContent = short(max * f); root.append(t);
    }
    const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
    data.forEach((d, i) => {
      const w = Math.max(2, Math.min(24, step - 2)), x = left + i * step + (step - w) / 2, h = (d.value / max) * plot, r = Math.min(4, w / 2, h);
      const y = top + plot - h;
      const bar = svg("path", { class: "bar", d: h > 0 ? `M${x},${top + plot}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${top + plot}Z` : "" });
      const hit = svg("rect", { x: left + i * step, y: top, width: step, height: plot, fill: "transparent", tabindex: "0", "aria-label": `${d.label}: ${format(d.value)}` });
      const show = () => { tip.replaceChildren(el("strong", {}, format(d.value)), el("span", {}, d.label)); tip.hidden = false; tip.style.left = `${Math.min(W - 140, Math.max(0, x - 50))}px`; tip.style.top = `${Math.max(0, y - 52)}px`; bar.classList.add("on"); };
      const hide = () => { tip.hidden = true; bar.classList.remove("on"); };
      hit.addEventListener("pointerenter", show); hit.addEventListener("pointerleave", hide); hit.addEventListener("focus", show); hit.addEventListener("blur", hide);
      root.append(bar, hit);
      if (i === peak && d.value > 0) { const t = svg("text", { x: Math.min(W - 24, x + w / 2), y: y - 5, "text-anchor": "middle", class: "peak" }); t.textContent = short(d.value); root.append(t); }
      const every = Math.ceil(data.length / (W / 80));
      if ((data.length - 1 - i) % every === 0) { const t = svg("text", { x: Math.min(W - 20, x + w / 2), y: H - 8, "text-anchor": "middle" }); t.textContent = d.short; root.append(t); }
    });
    wrap.replaceChildren(root, tip);
  };
  new ResizeObserver(() => { if (wrap.clientWidth && Math.abs((wrap.querySelector("svg")?.clientWidth || 0) - wrap.clientWidth) > 2) render(); }).observe(wrap);
  requestAnimationFrame(render);
  return el("div", {}, wrap, dataTable(["Day", "Revenue"], data.map((d) => [d.label, format(d.value)])));
}

/** Horizontal bars with the value written beside each one. */
export function barList(data, format, empty = "Nothing yet.") {
  const max = Math.max(...data.map((d) => d.value), 0);
  if (!data.length || !max) return el("p", { class: "empty" }, empty);
  return el("ul", { class: "barlist" }, data.map((d) => {
    const fill = el("i"); fill.style.width = `${(d.value / max) * 100}%`;
    return el("li", { title: `${d.label}: ${format(d.value)}` }, el("span", {}, d.label), el("span", { class: "track" }, fill), el("b", {}, format(d.value)));
  }));
}
