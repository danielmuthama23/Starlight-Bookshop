// Starts the 3D bookshop.
import { THREE } from "./kit.js";
import { buildSky } from "./sky.js";
import { buildChandelier } from "./chandelier.js";
import { buildRoom } from "./room.js";
import { buildShelves } from "./books.js";
import { buildFurniture } from "./furniture.js";
import { createControls } from "./controls.js";
import { createHands } from "./hands.js";
import { bindPointer } from "./pointer.js";
import { createAudio } from "./audio.js";
import { buildUI } from "./ui.js";
import { $, api, randomId, toast } from "../../shared/util.js";
import { fontsReady } from "../../shared/art.js";

function fail(message) {
  $("#loading").hidden = true;
  $("#fallback-text").textContent = message;
  $("#fallback").hidden = false;
}

/* Anonymous play events, sent in small batches. */
function tracker() {
  const visit = randomId();
  let queue = [];
  const send = () => {
    if (!queue.length) return;
    const events = queue.splice(0, 50);
    api("/api/activity", { method: "POST", body: { visit, events }, keepalive: true }).catch(() => {});
  };
  setInterval(send, 6000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") send(); });
  return (kind, book_id = null) => { queue.push({ kind, book_id }); if (queue.length > 40) send(); };
}

function reflections(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color("#2a2456");
  for (const [colour, x, y, z, s] of [["#ffd9a0", 0, 6, 0, 5], ["#ff9a76", -6, 1, 2, 3], ["#7fd6e0", 6, 2, -3, 3], ["#fff4d6", 2, 2, 7, 2], ["#8a5a30", 0, -6, 0, 8]]) {
    const panel = new THREE.Mesh(new THREE.SphereGeometry(s / 2, 12, 8), new THREE.MeshBasicMaterial({ color: colour }));
    panel.position.set(x, y, z); studio.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(studio, 0.04).texture;
  pmrem.dispose();
  return map;
}

async function start() {
  const canvas = $("#room");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    return fail("This device cannot draw the 3D room. You can still browse every book in the shop.");
  }
  let catalog;
  try { [catalog] = await Promise.all([api("/api/catalog"), fontsReady()]); }
  catch (error) { return fail(error.message); }

  let ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#080b2a");
  scene.environment = reflections(renderer);
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(64, 1, 0.1, 80);

  const hemi = new THREE.HemisphereLight("#d5ddff", "#8a5c3a", 1.35);
  const sun = new THREE.DirectionalLight("#ffe6c2", 1.25);
  sun.position.set(5, 15, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 25, bottom: -25, near: 1, far: 45 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  scene.add(hemi, sun);
  const warm = [[-9, 4.4, -3], [9, 4.4, -3], [0, 4.2, 8]].map(([x, y, z]) => { const l = new THREE.PointLight("#ffc98a", 16, 15, 1.5); l.position.set(x, y, z); scene.add(l); return l; });

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const world = {
    scene, camera, renderer, ratio, catalog, calm: motion.matches,
    tick: [], targets: [], surfaces: [], obstacles: [], walkable: [], bookMeshes: [], dragging: null,
    audio: createAudio(), say: toast, track: tracker(),
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
    setMood(level) { hemi.intensity = 1.35 * level; sun.intensity = 1.25 * level; warm.forEach((l) => { l.intensity = 16 * level; }); scene.environmentIntensity = 0.5 * level; },
  };
  motion.addEventListener?.("change", () => { world.calm = motion.matches; });
  world.played = () => world.track("play");

  buildRoom(world);
  buildSky(world);
  const before = scene.children.length;
  buildChandelier(world);
  const chandelier = scene.children[before];
  buildShelves(world);
  buildFurniture(world);

  const controls = createControls(world);
  world.controls = controls;
  const hands = createHands(world);
  world.hands = hands;
  world.reading = hands.reading;
  world.sit = (seat) => { hands.held?.state === "reading" && hands.carry(); controls.sit(seat); world.track("sit"); toast(`You are sitting on the ${seat.name}. Drag to look around.`); };
  const pointer = bindPointer(world, canvas, $("#tip"));
  hands.onChange(() => pointer.unhover());
  const ui = buildUI(world);
  hands.restore();

  let stars = false;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.fov = stars ? (w < h ? 112 : 100) : w < h ? 76 : 62;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    hands.resize();
  }
  controls.onChange((state) => {
    const now = state.mode === "stars";
    if (now !== stars) { stars = now; chandelier.visible = !now; resize(); }
  });
  window.addEventListener("resize", resize);
  resize();

  world.refreshShadows();
  const clock = new THREE.Clock();
  let time = 0, slow = 0, frames = 0;
  renderer.autoClear = false;
  function frame() {
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
    time += dt;
    controls.update(dt);
    hands.update(dt);
    for (const fn of world.tick) fn(dt, time);
    renderer.clear();
    renderer.render(scene, camera);
    if (hands.visible) { renderer.clearDepth(); renderer.render(hands.overlay, hands.lens); }
    // If the device struggles, trade sharpness for smoothness.
    if (++frames < 240 && raw > 0.045) slow++;
    if (frames === 240 && slow > 120 && ratio > 1) { ratio = 1; renderer.setPixelRatio(1); resize(); }
  }
  renderer.setAnimationLoop(frame);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); fail("The 3D room stopped. Reload the page to come back in."); });

  $("#loading").hidden = true;
  const welcome = $("#welcome");
  $("#enter").onclick = () => { welcome.close(); world.audio.wake(); world.audio.chime(); };
  welcome.showModal();
  world.track("visit");

  const wanted = new URLSearchParams(location.search).get("book");
  const book = catalog.books.find((b) => b.id === wanted);
  if (book) { welcome.close(); ui.goToBook(book); }
  if (new URLSearchParams(location.search).has("debug")) window.starlight = { world, controls, hands, ui, THREE };
}

start().catch((error) => { console.error(error); fail("Something went wrong while opening the room. Please reload the page."); });
