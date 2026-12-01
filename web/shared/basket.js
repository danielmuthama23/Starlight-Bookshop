// The basket is shared by the kids' room and the shop (same browser, same site).
import { store } from "./util.js";

const KEY = "starlight.basket";
let memory = store.get(KEY, {});
const listeners = new Set();

function save() { store.set(KEY, memory); listeners.forEach((fn) => fn()); }

export const basket = {
  items: () => Object.entries(memory).filter(([, q]) => q > 0).map(([book_id, qty]) => ({ book_id, qty })),
  count: () => Object.values(memory).reduce((sum, q) => sum + q, 0),
  has: (id) => memory[id] > 0,
  add(id, n = 1) { memory[id] = Math.min(10, (memory[id] || 0) + n); save(); },
  set(id, n) { if (n <= 0) delete memory[id]; else memory[id] = Math.min(10, n); save(); },
  clear() { memory = {}; save(); },
  onChange(fn) { listeners.add(fn); },
};

window.addEventListener("storage", (e) => {
  if (e.key === KEY) { memory = store.get(KEY, {}); listeners.forEach((fn) => fn()); }
});
