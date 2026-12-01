// Original cover art, drawn in code so every book looks the same in 3D and in the shop.
function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
}

export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

const PALETTES = {
  adventure: ["#b83b27", "#d4622b", "#1f6f78", "#8f2f3f"],
  fairytales: ["#5b3a99", "#8d4fb0", "#2f4b9c", "#a03d78"],
  animals: ["#23704a", "#4d7c2a", "#1d6d6a", "#8a5a24"],
  mystery: ["#1f3563", "#2b2f55", "#124d5c", "#4a2d5e"],
  science: ["#0d6f86", "#16508c", "#103a5c", "#0f7a6a"],
  african: ["#a85412", "#8c2f1d", "#7a5a10", "#1e6b4f"],
  poetry: ["#a8336a", "#c04b52", "#6a45a0", "#b25a1f"],
  history: ["#6d4b2c", "#5d3535", "#4c5230", "#35506a"],
};

export function bookColor(book) {
  const list = PALETTES[book.genre] || PALETTES.history;
  return list[Math.floor(seeded(book.id)() * list.length)];
}

function star(ctx, x, y, r, points = 5, inner = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2, d = i % 2 ? r * inner : r;
    ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath(); ctx.fill();
}

const circle = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
const poly = (ctx, pts) => {
  ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x, y)); ctx.closePath(); ctx.fill();
};

// Each motif draws inside a 200 x 150 box.
const MOTIFS = {
  adventure(ctx, rnd) {
    ctx.fillStyle = "#ffe1a3"; circle(ctx, 55 + rnd() * 90, 38, 24);
    ctx.fillStyle = "rgba(255,255,255,.9)"; poly(ctx, [[102, 30], [102, 100], [52, 100]]); poly(ctx, [[108, 46], [108, 100], [146, 100]]);
    ctx.fillStyle = "#4a2412"; poly(ctx, [[42, 106], [162, 106], [140, 124], [64, 124]]);
    ctx.strokeStyle = "#bde7ee"; ctx.lineWidth = 4;
    for (let row = 0; row < 2; row++) { ctx.beginPath(); for (let x = 0; x <= 200; x += 5) ctx.lineTo(x, 130 + row * 12 + Math.sin(x / 11 + row * 2) * 4); ctx.stroke(); }
  },
  fairytales(ctx, rnd) {
    ctx.fillStyle = "#ffe9a8"; circle(ctx, 150, 36, 22);
    ctx.fillStyle = "#1d1442";
    for (const [x, w, h] of [[55, 26, 62], [87, 34, 90], [127, 24, 52]]) {
      ctx.fillRect(x, 140 - h, w, h); poly(ctx, [[x - 6, 140 - h], [x + w / 2, 108 - h], [x + w + 6, 140 - h]]);
    }
    ctx.fillStyle = "#ffd166"; for (const x of [64, 100, 136]) ctx.fillRect(x, 108, 7, 11);
    ctx.fillStyle = "#fff"; for (let i = 0; i < 12; i++) star(ctx, rnd() * 200, rnd() * 70, 2 + rnd() * 5, 4, 0.3);
  },
  animals(ctx, rnd) {
    ctx.fillStyle = "#f6d977"; circle(ctx, 100, 62, 40);
    ctx.fillStyle = "#0f3d27";
    for (let i = 0; i < 9; i++) { const x = i * 25 + rnd() * 8, h = 28 + rnd() * 34; poly(ctx, [[x - 18, 140], [x, 140 - h], [x + 18, 140]]); }
    ctx.fillStyle = "#fff4de";
    circle(ctx, 100, 98, 17); circle(ctx, 76, 74, 8); circle(ctx, 92, 65, 8); circle(ctx, 110, 65, 8); circle(ctx, 126, 74, 8);
  },
  mystery(ctx, rnd) {
    ctx.fillStyle = "rgba(255,236,170,.28)"; poly(ctx, [[96, 66], [200, 20], [200, 120]]);
    ctx.strokeStyle = "#f4e6b8"; ctx.lineWidth = 11; ctx.beginPath(); ctx.arc(80, 66, 36, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = "round"; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(108, 94); ctx.lineTo(145, 130); ctx.stroke();
    ctx.fillStyle = "#fff"; for (let i = 0; i < 4; i++) { const x = 18 + i * 20, y = 138 - (i % 2) * 10 - rnd() * 3; ctx.beginPath(); ctx.ellipse(x, y, 5, 8, 0.7, 0, Math.PI * 2); ctx.fill(); }
  },
  science(ctx, rnd) {
    ctx.fillStyle = "#fff"; for (let i = 0; i < 26; i++) circle(ctx, rnd() * 200, rnd() * 150, 0.8 + rnd() * 1.8);
    ctx.fillStyle = "#ffb454"; circle(ctx, 100, 74, 34);
    ctx.fillStyle = "#e8664f"; circle(ctx, 88, 64, 9); circle(ctx, 113, 86, 6);
    ctx.strokeStyle = "#cdeff5"; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(100, 74, 72, 20, -0.3, -0.25, Math.PI + 0.25); ctx.stroke();
    ctx.fillStyle = "#cdeff5"; circle(ctx, 168, 34, 8);
  },
  african(ctx) {
    ctx.fillStyle = "#ffd27a"; circle(ctx, 140, 52, 34);
    ctx.fillStyle = "#3a1a0c";
    poly(ctx, [[72, 140], [82, 72], [104, 72], [118, 140]]);
    ctx.lineCap = "round"; ctx.strokeStyle = "#3a1a0c";
    for (const [x, y, w] of [[50, 40, 9], [78, 30, 10], [108, 28, 9], [135, 48, 7], [38, 66, 6]]) {
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(93, 78); ctx.lineTo(x, y); ctx.stroke(); circle(ctx, x, y, w + 3);
    }
    ctx.fillRect(0, 136, 200, 14);
  },
  poetry(ctx, rnd) {
    ctx.strokeStyle = "#ffe7c2"; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); for (let x = 5; x <= 195; x += 5) ctx.lineTo(x, 46 + i * 18 + Math.sin(x / 27 + i * 0.5) * 14); ctx.stroke(); }
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 6; i++) { const x = 22 + i * 31, y = 50 + rnd() * 52; ctx.beginPath(); ctx.ellipse(x, y, 9, 7, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(x + 6, y - 32, 3, 32); }
  },
  history(ctx) {
    ctx.fillStyle = "#f3dfb6";
    poly(ctx, [[34, 48], [100, 14], [166, 48]]); ctx.fillRect(34, 50, 132, 9); ctx.fillRect(34, 126, 132, 8); ctx.fillRect(26, 136, 148, 9);
    for (let i = 0; i < 5; i++) ctx.fillRect(43 + i * 27, 64, 13, 58);
    ctx.fillStyle = "#e0a83a"; star(ctx, 100, 36, 10);
  },
};

export function wrap(ctx, text, maxWidth) {
  const lines = []; let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function fit(ctx, text, width, maxLines, size, family) {
  let lines;
  do {
    ctx.font = `700 ${size}px ${family}`;
    lines = wrap(ctx, text, width);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= width)) break;
    size -= 1;
  } while (size > 9);
  return { lines, size };
}

export function drawMotif(ctx, book, x, y, w) {
  const rnd = seeded(book.id + "art");
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 200, w / 200);
  ctx.beginPath(); ctx.rect(0, 0, 200, 150); ctx.clip();
  if (rnd() > 0.5) { ctx.translate(200, 0); ctx.scale(-1, 1); } // half the covers face the other way
  (MOTIFS[book.genre] || MOTIFS.history)(ctx, rnd);
  ctx.restore();
}

// Three jacket layouts, so neighbours on one shelf do not look alike.
function jacket(ctx, book, base, H) {
  const style = Math.floor(seeded(book.id + "jacket")() * 3);
  if (style === 1) { // an arched window onto the picture
    ctx.fillStyle = shade(base, -0.5); ctx.beginPath(); ctx.moveTo(38, H - 48); ctx.lineTo(38, H - 134); ctx.arc(128, H - 134, 90, Math.PI, 0); ctx.lineTo(218, H - 48); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#f6c765"; ctx.lineWidth = 4; ctx.stroke();
    drawMotif(ctx, book, 40, H - 184, 176);
  } else if (style === 2) { // a round medallion over stripes
    ctx.fillStyle = "rgba(255,255,255,.09)"; for (let x = 20; x < 236; x += 36) ctx.fillRect(x, 16, 16, H - 32);
    ctx.fillStyle = shade(base, -0.45); circle(ctx, 128, H - 132, 90);
    ctx.strokeStyle = "#fbe6bd"; ctx.lineWidth = 5; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(128, H - 132, 86, 0, Math.PI * 2); ctx.clip(); drawMotif(ctx, book, 48, H - 192, 160); ctx.restore();
  } else {
    drawMotif(ctx, book, 28, H - 200, 200);
  }
}

export function drawCover(ctx, book, x, y, w, h) {
  const base = bookColor(book), k = w / 256;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  const H = h / k;
  const g = ctx.createLinearGradient(0, 0, 256, H);
  g.addColorStop(0, shade(base, 0.12)); g.addColorStop(1, shade(base, -0.3));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, H);
  ctx.strokeStyle = "#f6c765"; ctx.lineWidth = 3; ctx.strokeRect(12, 12, 232, H - 24);
  jacket(ctx, book, base, H);
  ctx.fillStyle = "#fffaf0"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 6;
  const title = fit(ctx, book.title, 208, 4, 34, "Fredoka, sans-serif");
  title.lines.forEach((line, i) => ctx.fillText(line, 128, 28 + title.size + i * title.size * 1.08));
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffe6b0";
  const author = fit(ctx, book.author, 208, 1, 17, "Nunito, sans-serif");
  ctx.fillText(author.lines[0], 128, H - 25);
  ctx.restore();
}

export function drawSpine(ctx, book, x, y, w, h) {
  const base = bookColor(book);
  ctx.save(); ctx.translate(x, y);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, shade(base, -0.28)); g.addColorStop(0.45, shade(base, 0.12)); g.addColorStop(1, shade(base, -0.28));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#f6c765"; ctx.fillRect(0, h * 0.05, w, h * 0.018); ctx.fillRect(0, h * 0.93, w, h * 0.018);
  ctx.translate(w / 2, h / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#fffaf0"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const t = fit(ctx, book.title, h * 0.8, 2, Math.round(w * 0.4), "Fredoka, sans-serif");
  t.lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, 0, (i - (Math.min(t.lines.length, 2) - 1) / 2) * t.size * 1.05));
  ctx.restore();
}

export function coverCanvas(book, width = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = Math.round(width * 1.4);
  drawCover(canvas.getContext("2d"), book, 0, 0, canvas.width, canvas.height);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Cover of ${book.title}`);
  return canvas;
}

export const fontsReady = () => Promise.all([
  document.fonts.load("700 30px Fredoka"), document.fonts.load("600 20px Nunito"),
]).catch(() => {});
