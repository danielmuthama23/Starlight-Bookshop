// Walking, looking, the scroll tour past every shelf, sitting down and star gazing.
import { THREE, EYE, ease } from "./kit.js";

const RADIUS = 0.42;
const START = { x: 0, z: 10.4, yaw: 0, pitch: 0.2 };
const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export function createControls(world) {
  const camera = world.camera;
  camera.rotation.order = "YXZ";
  const state = {
    mode: "walk", yaw: START.yaw, pitch: START.pitch,
    position: new THREE.Vector3(START.x, EYE, START.z),
    target: null, flight: null, tour: 0, tourGoal: 0, before: null, stop: -1,
  };
  const keys = new Set(), stick = { x: 0, y: 0 };
  const listeners = [];
  const changed = () => listeners.forEach((fn) => fn(state));

  world.canStand = (x, z, r = RADIUS) => {
    const grow = Math.max(0, r - 0.2);
    if (!world.walkable.some(([a, b, c, d]) => x >= a + grow && x <= b - grow && z >= c + grow && z <= d - grow)) return false;
    return !world.obstacles.some((o) => Array.isArray(o)
      ? x > o[0] - r && x < o[1] + r && z > o[2] - r && z < o[3] + r
      : (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + r) ** 2);
  };

  /** Move with sliding along whatever is in the way. */
  function step(dx, dz) {
    const p = state.position;
    if (!world.canStand(p.x, p.z)) { p.x += dx; p.z += dz; return true; } // let a visitor walk out of a tight spot
    if (world.canStand(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; return true; }
    if (Math.abs(dx) > 1e-4 && world.canStand(p.x + dx, p.z)) { p.x += dx; return true; }
    if (Math.abs(dz) > 1e-4 && world.canStand(p.x, p.z + dz)) { p.z += dz; return true; }
    return false;
  }

  function fly(position, yaw, pitch, seconds = 1.1, then) {
    state.flight = { from: state.position.clone(), to: position.clone(), fromYaw: state.yaw, toYaw: yaw, fromPitch: state.pitch, toPitch: pitch, t: 0, seconds: world.calm ? 0.01 : seconds, then };
    state.target = null;
  }

  function stopView(i) {
    const stop = world.stops[i];
    const halfWidth = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const distance = THREE.MathUtils.clamp(2.9 / Math.tan(halfWidth), 6.8, 9.8);
    return { position: stop.centre.clone().addScaledVector(stop.forward, distance).setY(2.6), yaw: stop.yaw, pitch: camera.aspect < 1 ? 0.02 : 0.06 };
  }

  function leaveSpecial() {
    if (state.mode === "sit" || state.mode === "stars") api.stand();
    else if (state.mode === "tour") { state.mode = "walk"; state.stop = -1; changed(); }
  }

  const api = {
    state,
    onChange(fn) { listeners.push(fn); },
    look(dx, dy) {
      const k = 0.0032;
      state.flight = null;
      state.yaw += dx * k;
      if (state.mode !== "stars") state.pitch = THREE.MathUtils.clamp(state.pitch + dy * k, -1.1, 1.25);
    },
    walkTo(x, z) {
      leaveSpecial();
      if (state.mode !== "walk") return;
      state.flight = null;
      state.target = { x, z, patience: 0 };
    },
    /** Glide to a genre shelf. Used by the shelf buttons. */
    visit(i, then) {
      if (state.mode === "sit" || state.mode === "stars") api.stand(true);
      const index = (i + world.stops.length) % world.stops.length, view = stopView(index);
      state.mode = "tour"; state.tour = state.tourGoal = index; state.stop = index;
      fly(view.position, view.yaw, view.pitch, 1.3, then);
      changed();
    },
    /** Scrolling walks along the shelves, one after another. */
    scroll(amount) {
      if (state.mode === "sit" || state.mode === "stars") return;
      const last = world.stops.length - 1;
      if (state.mode !== "tour") {
        let nearest = 0, best = Infinity;
        world.stops.forEach((_, i) => { const d = stopView(i).position.distanceToSquared(state.position); if (d < best) { best = d; nearest = i; } });
        api.visit(state.yaw === START.yaw && state.position.z > 9 ? (amount > 0 ? 0 : last) : nearest);
        return;
      }
      state.flight = null; state.target = null;
      state.tourGoal = THREE.MathUtils.clamp(state.tourGoal + amount, 0, last);
    },
    sit(seat) {
      if (state.mode !== "sit") state.before = { position: state.position.clone(), yaw: state.yaw, pitch: state.pitch, tour: state.mode === "tour" };
      const d = seat.look.clone().sub(seat.position);
      state.mode = "sit"; state.stop = -1;
      fly(seat.position, Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)), 1.1);
      changed();
    },
    starGaze() {
      if (state.mode === "stars") return;
      if (state.mode !== "sit") state.before = { position: state.position.clone(), yaw: state.yaw, pitch: state.pitch };
      state.mode = "stars"; state.stop = -1;
      fly(new THREE.Vector3(0, 1, 0.02), 0, Math.PI / 2 - 0.001, 1.4);
      changed();
    },
    stand(immediately = false) {
      if (state.mode !== "sit" && state.mode !== "stars") return;
      const back = state.before || { position: new THREE.Vector3(START.x, EYE, START.z), yaw: 0, pitch: 0.1 };
      state.mode = "walk";
      if (immediately) { state.position.copy(back.position); state.flight = null; }
      else fly(back.position.clone().setY(EYE), back.yaw, back.tour ? 0 : Math.min(back.pitch, 0.3), 0.9);
      changed();
    },
    home() {
      state.mode = "walk"; state.stop = -1;
      fly(new THREE.Vector3(START.x, EYE, START.z), START.yaw, START.pitch, 1.2);
      changed();
    },
    face(point) {
      const d = point.clone().sub(state.position);
      fly(state.position.clone(), Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)), 0.8);
    },
    stick(x, y) { stick.x = x; stick.y = y; },
    update(dt) {
      const forwardKey = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - stick.y;
      const side = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0) + stick.x * 0.7;
      const turn = (keys.has("arrowleft") || keys.has("q") ? 1 : 0) - (keys.has("arrowright") || keys.has("e") ? 1 : 0);
      if (turn) { state.flight = null; state.yaw += turn * dt * 1.8; }
      if (forwardKey || side) {
        leaveSpecial();
        if (state.mode === "walk") {
          state.flight = null; state.target = null;
          const speed = 4.4 * dt, sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
          step((-sin * forwardKey + cos * side) * speed, (-cos * forwardKey - sin * side) * speed);
        }
      }
      if (state.flight) {
        const f = state.flight;
        f.t = Math.min(1, f.t + dt / f.seconds);
        const k = ease(f.t);
        state.position.lerpVectors(f.from, f.to, k);
        state.yaw = angleLerp(f.fromYaw, f.toYaw, k);
        state.pitch = f.fromPitch + (f.toPitch - f.fromPitch) * k;
        if (f.t === 1) { state.flight = null; f.then?.(); }
      } else if (state.mode === "tour" && Math.abs(state.tourGoal - state.tour) > 0.0005) {
        state.tour += (state.tourGoal - state.tour) * Math.min(1, dt * (world.calm ? 60 : 4));
        const i = Math.floor(state.tour), t = state.tour - i;
        const a = stopView(i), b = stopView(Math.min(i + 1, world.stops.length - 1));
        const k = t * t * (3 - 2 * t);
        state.position.lerpVectors(a.position, b.position, k);
        state.yaw = angleLerp(a.yaw, b.yaw, k);
        state.pitch += (a.pitch - state.pitch) * Math.min(1, dt * 6);
        const stop = Math.round(state.tour);
        if (stop !== state.stop) { state.stop = stop; changed(); }
      } else if (state.target && state.mode === "walk") {
        const { x, z } = state.target, dx = x - state.position.x, dz = z - state.position.z, left = Math.hypot(dx, dz);
        const move = Math.min(left, 4.2 * dt);
        const was = left;
        if (left < 0.08 || !step((dx / left) * move, (dz / left) * move)) state.target = null;
        else if (was - Math.hypot(x - state.position.x, z - state.position.z) < move * 0.2 && ++state.target.patience > 40) state.target = null;
        state.position.y += (EYE - state.position.y) * Math.min(1, dt * 5);
      } else if (state.mode === "walk") {
        state.position.y += (EYE - state.position.y) * Math.min(1, dt * 5);
      }
      camera.position.copy(state.position);
      camera.rotation.set(state.pitch, state.yaw, 0);
    },
  };

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
    const key = e.key.toLowerCase();
    if (!["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key) || world.reading()) return;
    keys.add(key); e.preventDefault();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => { keys.clear(); stick.x = stick.y = 0; });
  return api;
}
