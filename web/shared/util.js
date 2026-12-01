// Small helpers shared by all three interfaces. Text from the server is only ever
// inserted as text nodes (never as HTML), so a book title or comment cannot run code.
export async function api(path, { method = "GET", body, keepalive = false } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method, keepalive, credentials: "same-origin",
      headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-Bookshop": "1" },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw Object.assign(new Error("The shop could not be reached. Check your connection."), { status: 0 });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    let detail = data?.detail;
    if (Array.isArray(detail)) {
      detail = detail.map((d) => `${String(d.loc?.at(-1) ?? "field").replaceAll("_", " ")}: ${d.msg}`).join(". ");
    }
    throw Object.assign(new Error(detail || "Something went wrong. Please try again."), { status: response.status });
  }
  return data;
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export const money = (amount, currency) => `${currency} ${Number(amount).toLocaleString("en-KE")}`;

export function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: keep going */ }
  },
};

let toastTimer;
export function toast(message) {
  let box = document.getElementById("toast");
  if (!box) {
    box = el("div", { id: "toast", role: "status", "aria-live": "polite" });
    document.body.append(box);
  }
  box.textContent = message;
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 3600);
}
