// What the visitor does with books: take, open, carry, put down, move, tidy away.
import { THREE, ease } from "./kit.js";
import { OpenBook, BOOK } from "./books.js";
import { store } from "../../shared/util.js";

const SAVED = "starlight.room";
const DISTANCE = 2.6;
const COVER_TO_FRONT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
const lying = (turn) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, Math.PI / 2, "YXZ"));

export function createHands(world) {
  // Books in the hand are drawn in their own layer so they never poke through walls.
  const overlay = new THREE.Scene();
  const lens = new THREE.PerspectiveCamera(world.camera.fov, world.camera.aspect, 0.1, 20);
  overlay.add(new THREE.HemisphereLight("#fff6e0", "#5a4a7a", 2.2));
  const key = new THREE.DirectionalLight("#ffe2b0", 1.1); key.position.set(1, 2, 2); overlay.add(key);
  const shadeMaterial = new THREE.MeshBasicMaterial({ color: "#070a24", transparent: true, opacity: 0, depthWrite: false });
  const shadeSheet = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), shadeMaterial); shadeSheet.position.z = -6; overlay.add(shadeSheet);

  const tweens = [], loose = [];
  let held = null; // { entry, slot, mesh, home, state: 'reading' | 'carried', book3d }
  const listeners = [];
  const changed = () => listeners.forEach((fn) => fn());

  function tween(object, to, seconds, then, arc = 0) {
    const from = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
    const existing = tweens.findIndex((t) => t.object === object);
    if (existing >= 0) tweens.splice(existing, 1);
    tweens.push({ object, from, to, t: 0, seconds: world.calm ? 0.01 : seconds, then, arc });
  }

  /* Where the reading book sits on screen: left of (or above) the text panel. */
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    const narrow = w < 760;
    const panelW = narrow ? 0 : Math.min(400, w * 0.38), panelH = narrow ? h * 0.52 : 0, top = narrow ? 56 : 64;
    const unit = (2 * DISTANCE * Math.tan(THREE.MathUtils.degToRad(lens.fov / 2))) / h; // world units per pixel
    const freeW = (w - panelW) * unit, freeH = (h - panelH - top) * unit;
    const scale = Math.min(1.45, (freeW * 0.94) / 1.9, (freeH * 0.9) / 1.34);
    return { x: (-panelW / 2) * unit, y: ((panelH - top) / 2) * unit, scale, unit, w, h };
  }

  function carryPose() {
    const l = layout();
    return { p: new THREE.Vector3((l.w / 2 - 74) * l.unit, (-l.h / 2 + (l.w < 760 ? 210 : 120)) * l.unit, -DISTANCE), q: COVER_TO_FRONT.clone().premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, -0.3, 0.08))), s: new THREE.Vector3(1, 1, 1).setScalar((130 * l.unit) / BOOK.h) };
  }

  /* Convert a pose between the room and the hand layer. */
  function toHand(mesh) {
    world.camera.updateMatrixWorld();
    const m = world.camera.matrixWorldInverse.clone().multiply(mesh.matrixWorld);
    m.decompose(mesh.position, mesh.quaternion, mesh.scale);
    overlay.add(mesh);
  }
  function toRoom(mesh) {
    world.camera.updateMatrixWorld(); mesh.updateMatrix();
    world.camera.matrixWorld.clone().multiply(mesh.matrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
    world.scene.add(mesh);
  }

  function save() {
    store.set(SAVED, loose.map((t) => ({ id: t.entry.book.id, slot: t.slot, x: t.mesh.position.x, z: t.mesh.position.z, base: t.base, turn: t.turn })));
  }

  /* Stack books that overlap, in the order they were put down. */
  function settle(save_ = true) {
    const placed = [];
    for (const t of loose) {
      if (t === world.dragging) continue;
      let level = t.base;
      for (const other of placed) {
        if (Math.abs(other.base - t.base) < 0.3 && Math.hypot(other.x - t.rest.x, other.z - t.rest.z) < 0.42) level = Math.max(level, other.top);
      }
      t.rest.y = level + BOOK.t / 2 + 0.004;
      if (!tweens.some((w) => w.object === t.mesh)) t.mesh.position.y = t.rest.y;
      placed.push({ base: t.base, x: t.rest.x, z: t.rest.z, top: level + BOOK.t });
    }
    world.refreshShadows();
    if (save_) save();
  }

  function discard(token) {
    token.book3d?.group.removeFromParent(); token.book3d?.dispose(); token.book3d = null;
    token.mesh.removeFromParent();
  }

  function lay(token, x, base, z, turn) {
    token.state = "loose"; token.base = base; token.turn = turn;
    token.rest = new THREE.Vector3(x, base + BOOK.t / 2, z);
    token.mesh.userData.loose = token;
    loose.push(token);
  }

  function fromHandToRoom(token) {
    if (token.book3d) { token.mesh.visible = true; token.book3d.group.removeFromParent(); token.book3d.dispose(); token.book3d = null; }
    toRoom(token.mesh);
  }

  const api = {
    overlay, lens,
    get held() { return held; },
    get loose() { return loose; },
    onChange(fn) { listeners.push(fn); },
    reading: () => held?.state === "reading",

    /** Take a copy off the shelf. */
    take(entry, slot) {
      if (entry.slots[slot].taken) return;
      if (held) api.release();
      const mesh = world.looseBook(entry);
      entry.slots[slot].world.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.updateMatrixWorld();
      world.takeSlot(entry, slot);
      toHand(mesh);
      held = { entry, slot, mesh, home: null, state: "reading" };
      world.track("pick", entry.book.id);
      api.read();
    },

    /** Pick up a book that is lying in the room. */
    pickUp(token) {
      if (held) api.release();
      loose.splice(loose.indexOf(token), 1);
      token.home = { x: token.rest.x, z: token.rest.z, base: token.base, turn: token.turn };
      delete token.mesh.userData.loose;
      token.mesh.updateMatrixWorld();
      toHand(token.mesh);
      held = token; token.state = "reading";
      settle();
      api.read();
    },

    /** Bring the held book up to the eyes and open it. */
    read() {
      if (!held) return;
      const token = held, l = layout();
      token.state = "reading";
      token.mesh.visible = true;
      const closed = new THREE.Vector3(l.scale * 1.75, l.scale * 1.75, l.scale * 1.75);
      tween(token.mesh, { p: new THREE.Vector3(l.x, l.y, -DISTANCE), q: COVER_TO_FRONT, s: closed }, 0.7, () => {
        if (held !== token || token.state !== "reading") return;
        token.book3d = new OpenBook(token.entry.book, token.entry.genre, world.catalog.currency);
        token.book3d.group.userData.t = 0;
        const holder = new THREE.Group(); holder.add(token.book3d.group); holder.position.set(l.x, l.y, -DISTANCE); holder.scale.setScalar(l.scale);
        token.holder = holder; overlay.add(holder);
        token.mesh.visible = false;
        token.book3d.setOpen(true);
        world.audio.page(); world.track("open", token.entry.book.id);
        changed();
      });
      changed();
    },

    flip(direction) {
      if (held?.book3d?.flip(direction)) { world.audio.page(); changed(); return true; }
      return false;
    },

    carry() {
      if (!held) return;
      const token = held;
      token.state = "carried";
      if (token.book3d) { token.holder.removeFromParent(); token.book3d.dispose(); token.book3d = null; }
      token.mesh.visible = true;
      tween(token.mesh, carryPose(), 0.5);
      world.audio.hush(); changed();
    },

    /** Set the held book down at a spot in the room. */
    putDown(point, turn = world.controls.state.yaw + Math.PI) {
      if (!held) return;
      const token = held; held = null;
      token.holder?.removeFromParent();
      fromHandToRoom(token);
      lay(token, point.x, point.y, point.z, turn);
      settle(false);
      tween(token.mesh, { p: token.rest, q: lying(turn), s: new THREE.Vector3(1, 1, 1) }, 0.7, () => { world.audio.thud(); settle(); }, 0.6);
      save(); world.audio.hush(); changed();
    },

    toTable() {
      if (!held) return;
      const counts = world.tableSpots.map((s) => loose.filter((t) => Math.hypot(t.rest.x - s.x, t.rest.z - s.z) < 0.4).length);
      const spot = world.tableSpots[counts.indexOf(Math.min(...counts))];
      world.track("table", held.entry.book.id);
      api.putDown(new THREE.Vector3(spot.x, spot.y, spot.z), spot.turn);
    },

    /** Send a book (held or lying around) back to its place on the shelf. */
    shelve(token = held, delay = 0) {
      if (!token) return;
      if (token === held) { held = null; token.holder?.removeFromParent(); fromHandToRoom(token); world.audio.hush(); }
      else { loose.splice(loose.indexOf(token), 1); delete token.mesh.userData.loose; }
      const to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
      token.entry.slots[token.slot].world.decompose(to.p, to.q, to.s);
      world.track("return", token.entry.book.id);
      setTimeout(() => tween(token.mesh, to, 0.9, () => { world.returnSlot(token.entry, token.slot); discard(token); world.audio.thud(); world.refreshShadows(); }, 0.8), delay);
      settle(); changed();
    },

    /** Close the book: back to where it came from. */
    release() {
      if (!held) return;
      if (held.home) { const h = held.home; api.putDown(new THREE.Vector3(h.x, h.base, h.z), h.turn); }
      else api.shelve();
    },

    tidy() {
      if (held) api.shelve();
      const all = [...loose];
      all.forEach((t, i) => api.shelve(t, i * 120));
      return all.length;
    },

    startDrag(token) {
      world.dragging = token;
      loose.splice(loose.indexOf(token), 1); loose.push(token); // goes on top of any stack
      settle(false);
    },
    drag(point) {
      const t = world.dragging;
      if (!t) return;
      t.base = point.y; t.rest.set(point.x, point.y + 0.45, point.z); t.mesh.position.copy(t.rest);
    },
    endDrag() {
      if (!world.dragging) return;
      world.dragging = null; settle(); world.audio.thud(); changed();
    },

    restore() {
      for (const item of store.get(SAVED, [])) {
        const entry = world.books.get(item.id);
        if (!entry?.slots[item.slot] || entry.slots[item.slot].taken || ![item.x, item.z, item.base, item.turn].every(Number.isFinite)) continue;
        const mesh = world.looseBook(entry);
        world.takeSlot(entry, item.slot);
        const token = { entry, slot: item.slot, mesh };
        lay(token, item.x, item.base, item.z, item.turn);
        mesh.position.copy(token.rest); mesh.quaternion.copy(lying(item.turn)); world.scene.add(mesh);
      }
      settle(false); changed();
    },

    resize() {
      lens.fov = Math.min(world.camera.fov, 75); lens.aspect = window.innerWidth / window.innerHeight; lens.updateProjectionMatrix();
      if (held?.state === "carried") tween(held.mesh, carryPose(), 0.01);
      else if (held?.holder) { const l = layout(); held.holder.position.set(l.x, l.y, -DISTANCE); held.holder.scale.setScalar(l.scale); }
    },

    update(dt) {
      for (let i = tweens.length - 1; i >= 0; i--) {
        const w = tweens[i];
        w.t = Math.min(1, w.t + dt / w.seconds);
        const k = ease(w.t);
        w.object.position.lerpVectors(w.from.p, w.to.p, k);
        w.object.position.y += Math.sin(Math.PI * k) * w.arc;
        w.object.quaternion.slerpQuaternions(w.from.q, w.to.q, k);
        w.object.scale.lerpVectors(w.from.s, w.to.s, k);
        if (w.t === 1) { tweens.splice(i, 1); w.then?.(); }
      }
      held?.book3d?.update(dt, world.calm);
      const dim = held?.state === "reading" ? 0.62 : 0;
      shadeMaterial.opacity += (dim - shadeMaterial.opacity) * Math.min(1, dt * 7);
      shadeSheet.visible = shadeMaterial.opacity > 0.01;
    },
    get visible() { return overlay.children.length > 3 || shadeMaterial.opacity > 0.01; },
  };
  return api;
}
