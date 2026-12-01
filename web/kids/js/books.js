// Bookcases and books. Every copy on every shelf can be taken down.
import { THREE, add, box, mat, glow, sign, canvasTexture } from "./kit.js";
import { drawCover, drawSpine, drawMotif, bookColor, shade, wrap } from "../../shared/art.js";

export const BOOK = { t: 0.2, h: 0.72, d: 0.52 };

// Where each genre stands, in the order the scroll tour visits them.
const SPOTS = [
  { genre: "adventure", x: -13.55, z: 6.4, turn: Math.PI / 2 },
  { genre: "fairytales", x: -13.55, z: 0.7, turn: Math.PI / 2 },
  { genre: "animals", x: -13.55, z: -5.0, turn: Math.PI / 2 },
  { genre: "mystery", x: -7.4, z: -11.55, turn: 0 },
  { genre: "african", x: 7.4, z: -11.55, turn: 0 },
  { genre: "science", x: 13.55, z: -5.0, turn: -Math.PI / 2 },
  { genre: "poetry", x: 13.55, z: 0.7, turn: -Math.PI / 2 },
  { genre: "history", x: 13.55, z: 6.4, turn: -Math.PI / 2 },
];
const CASE_W = 5.2;

function bookGeometry() {
  const geometry = new THREE.BoxGeometry(BOOK.t, BOOK.h, BOOK.d);
  const W = 480, H = 450; // texture atlas: cover | spine | swatches
  const cover = [0, 0, 320, 450], spine = [320, 0, 125, 450], back = [452, 12, 20, 20], pages = [452, 220, 20, 20];
  const regions = [cover, back, pages, pages, spine, pages]; // +x -x +y -y +z -z
  const uv = geometry.attributes.uv;
  regions.forEach(([x, y, w, h], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, (x + uv.getX(i) * w) / W, 1 - (y + (1 - uv.getY(i)) * h) / H);
    }
  });
  return geometry;
}

function bookMaterial(book) {
  const texture = canvasTexture(480, 450, (ctx) => {
    drawCover(ctx, book, 0, 0, 320, 450);
    drawSpine(ctx, book, 320, 0, 125, 450);
    ctx.fillStyle = bookColor(book); ctx.fillRect(445, 0, 35, 100);
    ctx.fillStyle = "#f4e8cc"; ctx.fillRect(445, 180, 35, 100);
  });
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, emissiveMap: texture, emissive: "#ffffff", emissiveIntensity: 0.12 });
}

export function buildShelves(world) {
  const geometry = bookGeometry();
  const walnut = mat("#6a4024", { rough: 0.5 }), dark = mat("#3d2415", { rough: 0.8 });
  const dummy = new THREE.Object3D(), white = new THREE.Color(1, 1, 1);
  world.books = new Map();
  world.stops = [];

  for (const spot of SPOTS) {
    const genre = world.catalog.genres.find((g) => g.id === spot.genre);
    const titles = world.catalog.books.filter((b) => b.genre === spot.genre);
    const unit = new THREE.Group();
    unit.position.set(spot.x, 0, spot.z); unit.rotation.y = spot.turn;
    world.scene.add(unit);

    const accent = mat(genre.color, { rough: 0.6, emissive: genre.color, glow: 0.18 });
    box(unit, CASE_W, 4.45, 0.06, mat(shade(genre.color, -0.45), { rough: 0.9 }), 0, 2.22, -0.36);
    for (const s of [-1, 1]) {
      box(unit, 0.16, 4.6, 0.8, walnut, s * (CASE_W / 2 + 0.04), 2.3, 0);
      add(unit, new THREE.SphereGeometry(0.14, 14, 10), mat("#d9a441", { metal: 0.8, rough: 0.3 }), s * (CASE_W / 2 + 0.04), 4.72, 0);
    }
    const levels = [0.28, 1.26, 2.24, 3.28];
    for (const y of [...levels, 4.38]) {
      box(unit, CASE_W, 0.09, 0.78, walnut, 0, y - 0.045, 0);
      box(unit, CASE_W, 0.045, 0.04, accent, 0, y - 0.045, 0.4, { cast: false });
    }
    box(unit, CASE_W + 0.4, 0.24, 0.9, walnut, 0, 0.11, 0);
    box(unit, CASE_W + 0.4, 0.2, 0.92, walnut, 0, 4.52, 0);
    const board = sign(genre.name, { width: 4.3, height: 0.86, bg: genre.color, fg: "#fff8e8", sub: genre.blurb });
    board.position.set(0, 5.12, 0.2); unit.add(board);
    box(unit, CASE_W - 0.4, 0.04, 0.08, new THREE.MeshBasicMaterial({ color: "#ffe6b3", toneMapped: false }), 0, 4.29, 0.3, { cast: false });
    for (const gx of [-1.6, 0, 1.6]) glow(unit, "#ffd590", 1.3, gx, 4.15, 0.35, 0.22);
    unit.updateMatrixWorld(true);

    // Slots: one row of covers facing out at eye height, the rest spine-out.
    const slots = titles.map(() => []);
    const facing = Math.min(titles.length, 8);
    const gap = Math.min(0.62, (CASE_W - 0.3) / Math.max(facing, 1));
    for (let i = 0; i < facing; i++) {
      slots[i].push({ p: [(i - (facing - 1) / 2) * gap, levels[2] + BOOK.h / 2, 0.22], r: [-0.08, -Math.PI / 2, 0], s: [0.8, 1.04, 1], order: "YXZ" });
    }
    // A big shelf gets slimmer spines, so that every title still has a place.
    const slim = Math.min(1, 52 / Math.max(titles.length, 1));
    let next = facing % Math.max(titles.length, 1); // titles without a front-facing copy come first
    [levels[1], levels[0], levels[3]].forEach((y) => {
      let x = -CASE_W / 2 + 0.22, guard = 0;
      while (x < CASE_W / 2 - 0.28 && titles.length && guard++ < 120) {
        const i = next % titles.length, n = next++;
        const thick = (0.9 + ((n * 7) % 5) * 0.12) * slim, tall = 0.9 + ((n * 11) % 4) * 0.055;
        const width = BOOK.t * thick;
        const leaning = n % 13 === 9;
        if (leaning) x += 0.12;
        slots[i].push({ p: [x + width / 2, y + (BOOK.h * tall) / 2, 0.06], r: [0, 0, leaning ? 0.2 : 0], s: [thick, tall, 1] });
        x += width + 0.012;
        if (n % 9 === 8) x += 0.2 * slim;
      }
    });

    titles.forEach((book, i) => {
      const material = bookMaterial(book);
      const mesh = new THREE.InstancedMesh(geometry, material, slots[i].length);
      mesh.castShadow = false; mesh.receiveShadow = true;
      const entry = { book, genre, mesh, material, slots: [], unit };
      slots[i].forEach((slot, k) => {
        dummy.position.set(...slot.p); dummy.rotation.set(...slot.r, slot.order || "XYZ"); dummy.scale.set(...slot.s); dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix); mesh.setColorAt(k, white);
        const matrix = dummy.matrix.clone(), worldMatrix = unit.matrixWorld.clone().multiply(matrix);
        entry.slots.push({ matrix, world: worldMatrix, taken: false });
      });
      mesh.userData.entry = entry;
      mesh.computeBoundingSphere();
      unit.add(mesh);
      world.books.set(book.id, entry);
      world.bookMeshes.push(mesh);
    });

    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), spot.turn);
    world.stops.push({ genre, centre: new THREE.Vector3(spot.x, 2.5, spot.z), forward, yaw: spot.turn });
    world.obstacles.push(spot.turn === 0 ? [spot.x - 2.85, spot.x + 2.85, spot.z - 0.6, spot.z + 0.55] : [spot.x - 0.55, spot.x + 0.55, spot.z - 2.85, spot.z + 2.85]);
  }

  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  world.takeSlot = (entry, index) => {
    entry.slots[index].taken = true;
    entry.mesh.setMatrixAt(index, zero); entry.mesh.instanceMatrix.needsUpdate = true;
  };
  world.returnSlot = (entry, index) => {
    entry.slots[index].taken = false;
    entry.mesh.setMatrixAt(index, entry.slots[index].matrix); entry.mesh.instanceMatrix.needsUpdate = true;
  };
  world.tint = (mesh, index, value) => {
    mesh.setColorAt(index, new THREE.Color(value, value, value)); mesh.instanceColor.needsUpdate = true;
  };
  /** A free-standing copy that can be carried, read or left on a table. */
  world.looseBook = (entry) => {
    const mesh = new THREE.Mesh(geometry, entry.material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  };
}

/* ------------------------------------------------------------ the open book */
const PW = 512, PH = 720;

function paperPage(draw) {
  return canvasTexture(PW, PH, (ctx, w, h) => {
    ctx.fillStyle = "#fdf6e3"; ctx.fillRect(0, 0, w, h);
    const edge = ctx.createLinearGradient(0, 0, w, 0);
    edge.addColorStop(0, "rgba(120,80,30,.16)"); edge.addColorStop(0.09, "rgba(120,80,30,0)"); edge.addColorStop(0.91, "rgba(120,80,30,0)"); edge.addColorStop(1, "rgba(120,80,30,.16)");
    ctx.fillStyle = edge; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2b2438"; ctx.textAlign = "left";
    draw(ctx, w, h);
  });
}

function textBlock(ctx, text, x, y, width, size, { bold = false, colour = "#2b2438", gap = 1.42, font = "Nunito" } = {}) {
  ctx.fillStyle = colour; ctx.font = `${bold ? 700 : 600} ${size}px ${font}, sans-serif`;
  for (const line of wrap(ctx, text, width)) { ctx.fillText(line, x, y); y += size * gap; }
  return y;
}

/** Four pages in reading order. The same words are shown as plain text beside the book. */
export function pagesFor(book, genre, currency) {
  const stock = book.stock > 0 ? "On the shelf now" : "Sold out for now";
  return [
    { title: "What it's about", body: [book.summary] },
    { title: "Why you might love it", body: [book.why, book.question ? `Think about it: ${book.question}` : ""].filter(Boolean) },
    { title: "About this book", body: [`By ${book.author}`, `Shelf: ${genre.name}`, `For ages ${book.age_min} to ${book.age_max}`, `Price: ${currency} ${book.price.toLocaleString("en-KE")}`, stock] },
    { title: "Your turn", body: ["Did you like the sound of this book? Tap a face.", "You can leave it on your table, put it back, or add it to your wish basket for a grown-up."] },
  ];
}

export function pageTexture(book, page, number) {
  return paperPage((ctx, w, h) => {
    let y = textBlock(ctx, page.title, 52, 98, w - 104, 44, { bold: true, colour: shade(bookColor(book), -0.15), font: "Fredoka", gap: 1.15 });
    ctx.fillStyle = "#f2b441"; ctx.fillRect(52, y - 24, 90, 7); y += 30;
    const long = page.body.join(" ").length > 260;
    for (const paragraph of page.body) y = textBlock(ctx, paragraph, 52, y, w - 104, long ? 29 : 33) + 20;
    if (number % 2 === 0 && y < h - 240) drawMotifCard(ctx, book, w / 2 - 120, h - 262, 240);
    ctx.fillStyle = "#8a7d64"; ctx.font = "600 22px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.fillText(String(number), w / 2, h - 34);
  });
}

function drawMotifCard(ctx, book, x, y, w) {
  ctx.fillStyle = bookColor(book); ctx.beginPath(); ctx.roundRect(x, y, w, w * 0.78, 18); ctx.fill();
  drawMotif(ctx, book, x + 10, y + 10, w - 20);
}

export class OpenBook {
  constructor(book, genre, currency) {
    this.pages = pagesFor(book, genre, currency).map((p, i) => pageTexture(book, p, i + 1));
    this.spread = 0;
    this.group = new THREE.Group();
    const w = 0.9, h = 1.26;
    const colour = bookColor(book);
    const board = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6 });
    const coverMap = canvasTexture(512, 717, (ctx, cw, ch) => drawCover(ctx, book, 0, 0, cw, ch));
    const flat = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false });
    const plane = (material) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.06, 0.04), board);
    backBoard.position.set(w / 2 + 0.01, 0, -0.07);
    const block = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, h - 0.02, 0.045), new THREE.MeshStandardMaterial({ color: "#efe0bd" }));
    block.position.set(w / 2, 0, -0.028);
    this.right = plane(flat(this.pages[1])); this.right.position.set(w / 2, 0, 0);

    this.front = new THREE.Group();
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.06, 0.03), board);
    lid.position.set(w / 2 + 0.01, 0, 0.035);
    const outside = plane(flat(coverMap)); outside.position.set(w / 2, 0, 0.052);
    this.left = plane(flat(this.pages[0])); this.left.position.set(w / 2, 0, 0.018); this.left.rotation.y = Math.PI;
    this.front.add(lid, outside, this.left);

    this.sheet = new THREE.Group(); this.sheet.visible = false;
    this.sheetFront = plane(flat(this.pages[1])); this.sheetFront.position.set(w / 2, 0, 0.012);
    this.sheetBack = plane(flat(this.pages[2])); this.sheetBack.position.set(w / 2, 0, 0.011); this.sheetBack.rotation.y = Math.PI;
    this.sheet.add(this.sheetFront, this.sheetBack);

    this.group.add(backBoard, block, this.right, this.front, this.sheet);
    this.open = 0; this.target = 0; this.turn = null;
  }

  setOpen(value) { this.target = value ? 1 : 0; if (!value) { this.show(0); this.turn = null; this.sheet.visible = false; } }
  get isOpen() { return this.target === 1; }
  get spreads() { return Math.ceil(this.pages.length / 2); }

  show(spread) { this.spread = spread; this.left.material.map = this.pages[spread * 2]; this.right.material.map = this.pages[spread * 2 + 1]; }

  flip(direction) {
    const next = this.spread + direction;
    if (this.turn || !this.isOpen || next < 0 || next >= this.spreads) return false;
    const forward = direction > 0;
    this.sheetFront.material.map = this.pages[forward ? this.spread * 2 + 1 : next * 2 + 1];
    this.sheetBack.material.map = this.pages[forward ? next * 2 : this.spread * 2];
    if (forward) this.right.material.map = this.pages[next * 2 + 1]; else this.left.material.map = this.pages[next * 2];
    this.sheet.rotation.y = forward ? 0 : -Math.PI;
    this.sheet.visible = true;
    this.turn = { t: 0, next, forward };
    return true;
  }

  update(dt, instant) {
    this.open += Math.sign(this.target - this.open) * Math.min(Math.abs(this.target - this.open), instant ? 1 : dt * 1.9);
    const k = this.open * this.open * (3 - 2 * this.open);
    this.front.rotation.y = -Math.PI * k;
    this.group.position.x = -0.45 * (1 - k);
    if (this.turn) {
      this.turn.t = Math.min(1, this.turn.t + (instant ? 1 : dt * 2.1));
      const e = this.turn.t * this.turn.t * (3 - 2 * this.turn.t);
      this.sheet.rotation.y = -Math.PI * (this.turn.forward ? e : 1 - e);
      if (this.turn.t === 1) { this.show(this.turn.next); this.sheet.visible = false; this.turn = null; }
    }
  }

  dispose() {
    const seen = new Set();
    this.group.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); const m = o.material; if (!seen.has(m)) { seen.add(m); if (m.map && !this.pages.includes(m.map)) m.map.dispose(); m.dispose(); } });
    this.pages.forEach((p) => p.dispose());
  }
}
