// Mouse, touch and scroll: point at something to see its name, tap to use it.
import { THREE } from "./kit.js";

export function bindPointer(world, canvas, tip) {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let press = null, hovered = null, last = 0;
  const pointers = new Map();

  const aim = (e, camera) => {
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };

  /** The nearest thing under the pointer, and what can be done with it. */
  function pick(e, skip) {
    aim(e, world.camera);
    for (const hit of ray.intersectObjects(world.scene.children, true)) {
      let object = hit.object;
      if (object === skip || !shown(object)) continue;
      const token = object.userData.loose;
      if (token) return { kind: "loose", token, hit, label: `Pick up “${token.entry.book.title}” (or drag to move it)` };
      const entry = object.userData.entry;
      if (entry && hit.instanceId !== undefined) {
        if (entry.slots[hit.instanceId]?.taken) continue;
        return { kind: "book", entry, slot: hit.instanceId, hit, label: `${entry.book.title}` };
      }
      while (object && !object.userData.action) object = object.parent;
      if (object) return { kind: "thing", action: object.userData.action, hit, label: object.userData.action.label };
      const { surface, ground } = hit.object.userData;
      if (surface) return { kind: "surface", hit, label: world.hands.held ? `Put the book on the ${surface}` : "" };
      if (ground) return { kind: "ground", hit, label: world.hands.held ? "Put the book on the floor" : "" };
      return { kind: "wall", hit, label: "" };
    }
    return null;
  }
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

  function unhover() {
    if (hovered?.kind === "book") world.tint(hovered.entry.mesh, hovered.slot, 1);
    hovered = null; tip.hidden = true; canvas.style.cursor = "grab";
  }

  function hover(e) {
    const found = pick(e);
    if (hovered?.kind === "book") world.tint(hovered.entry.mesh, hovered.slot, 1);
    hovered = found;
    const useful = found && found.label;
    if (found?.kind === "book") world.tint(found.entry.mesh, found.slot, 1.75);
    canvas.style.cursor = useful ? "pointer" : "grab";
    tip.hidden = !useful;
    if (useful) {
      tip.textContent = found.label;
      tip.style.left = `${Math.min(e.clientX + 16, window.innerWidth - tip.offsetWidth - 8)}px`;
      tip.style.top = `${Math.max(8, e.clientY - 38)}px`;
    }
  }

  function tap(e) {
    const found = pick(e);
    if (!found) return;
    const { kind, hit } = found;
    if (kind === "book") world.hands.take(found.entry, found.slot);
    else if (kind === "loose") world.hands.pickUp(found.token);
    else if (kind === "thing") found.action.use();
    else if (kind === "surface" || kind === "ground") {
      const upward = hit.face && hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y > 0.7;
      if (world.hands.held && upward) world.hands.putDown(hit.point);
      else if (kind === "ground") world.controls.walkTo(hit.point.x, hit.point.z);
    }
  }

  /* A tap while reading turns the page. */
  function tapBook(e) {
    const held = world.hands.held;
    if (!held?.holder) return;
    aim(e, world.hands.lens);
    const hit = ray.intersectObject(held.holder, true)[0];
    if (hit) world.hands.flip(hit.point.x >= held.holder.position.x ? 1 : -1);
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    world.audio.wake();
    if (pointers.size > 1) { press = null; return; }
    const found = world.reading() ? null : pick(e);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, token: found?.kind === "loose" ? found.token : null };
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!press || press.id !== e.pointerId) {
      if (!press && e.pointerType === "mouse" && !world.reading() && performance.now() - last > 60) { last = performance.now(); hover(e); }
      return;
    }
    const dx = e.clientX - press.lx, dy = e.clientY - press.ly;
    press.lx = e.clientX; press.ly = e.clientY;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < (e.pointerType === "mouse" ? 5 : 12)) return;
    if (!press.moved) { press.moved = true; unhover(); if (press.token) world.hands.startDrag(press.token); }
    if (world.reading()) return;
    if (press.token) {
      const found = pick(e, press.token.mesh);
      if (found && (found.kind === "surface" || found.kind === "ground")) world.hands.drag(found.hit.point);
      canvas.style.cursor = "grabbing";
    } else {
      world.controls.look(dx, dy); canvas.style.cursor = "grabbing";
    }
  });

  const up = (e) => {
    pointers.delete(e.pointerId);
    if (!press || press.id !== e.pointerId) return;
    const was = press; press = null;
    canvas.style.cursor = "grab";
    if (was.moved) {
      if (was.token) world.hands.endDrag();
      else if (world.reading() && Math.abs(e.clientX - was.x) > 40) world.hands.flip(e.clientX < was.x ? 1 : -1);
    } else if (e.type === "pointerup") {
      if (world.reading()) tapBook(e); else tap(e);
    }
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", () => { if (!press) unhover(); });

  let wheelPage = 0;
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault(); unhover();
    const pixels = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    if (world.reading()) {
      if (performance.now() - wheelPage > 500 && Math.abs(pixels) > 8) { wheelPage = performance.now(); world.hands.flip(Math.sign(pixels)); }
      return;
    }
    world.controls.scroll(THREE.MathUtils.clamp(pixels / 380, -0.6, 0.6));
  }, { passive: false });

  return { pick, unhover };
}
