// Tables, seats, toys and friends: everything a visitor can play with, plus the quiet garden.
import { THREE, add, box, cyl, ball, mat, glow, sign, canvasTexture, usable } from "./kit.js";
import { starField } from "./sky.js";

const walnut = () => mat("#6a4024", { rough: 0.45 });
const brass = () => mat("#d9a441", { metal: 0.85, rough: 0.28, emissive: "#3d2808" });
const circleBlock = (world, x, z, r) => world.obstacles.push({ x, z, r });

function table(world, x, z, radius, height, label) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  const top = cyl(g, radius, radius, 0.12, walnut(), 0, height - 0.06, 0, 48);
  cyl(g, radius + 0.02, radius + 0.02, 0.04, brass(), 0, height - 0.12, 0, 48);
  cyl(g, 0.16, 0.24, height - 0.18, walnut(), 0, (height - 0.18) / 2, 0);
  cyl(g, radius * 0.55, radius * 0.6, 0.09, walnut(), 0, 0.05, 0, 32);
  top.userData.surface = label; world.surfaces.push(top);
  circleBlock(world, x, z, radius + 0.05);
  return g;
}

function seat(world, object, name, x, y, z, lookX, lookY, lookZ) {
  usable(world, object, `Sit on the ${name}`, () => world.sit({ position: new THREE.Vector3(x, y, z), look: new THREE.Vector3(lookX, lookY, lookZ), name }));
}

function chair(world, x, z, colour, faceX, faceZ) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(faceX - x, faceZ - z); world.scene.add(g);
  const paint = mat(colour, { rough: 0.5 });
  box(g, 0.8, 0.12, 0.78, paint, 0, 0.68, 0);
  cyl(g, 0.36, 0.36, 0.07, mat("#fbe6bd", { rough: 0.9 }), 0, 0.76, 0.02);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(g, 0.045, 0.035, 0.66, paint, a * 0.33, 0.33, b * 0.32, 8);
  for (const a of [-0.33, 0.33]) cyl(g, 0.045, 0.045, 0.9, paint, a, 1.15, -0.34, 8);
  add(g, new THREE.TorusGeometry(0.33, 0.07, 10, 24, Math.PI), paint, 0, 1.55, -0.34);
  box(g, 0.66, 0.16, 0.06, paint, 0, 1.22, -0.34);
  seat(world, g, "chair", x + (x - faceX) * 0.2, 2.1, z + (z - faceZ) * 0.2, faceX, 1.15, faceZ);
  circleBlock(world, x, z, 0.4);
}

function beanbag(world, x, z, colour, lookX, lookZ) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  const cloth = mat(colour, { rough: 0.98 });
  const base = ball(g, 0.82, cloth, 0, 0.35, 0); base.scale.set(1, 0.52, 1);
  const away = new THREE.Vector2(x - lookX, z - lookZ).normalize();
  const back = ball(g, 0.55, cloth, away.x * 0.4, 0.66, away.y * 0.4); back.scale.set(1, 0.85, 1);
  const dent = ball(g, 0.42, mat(colour, { rough: 1, emissive: colour, glow: 0.08 }), -away.x * 0.12, 0.62, -away.y * 0.12); dent.scale.y = 0.28;
  seat(world, g, "bean bag", x, 1.45, z, lookX, 1.35, lookZ);
  circleBlock(world, x, z, 0.75);
}

function globe(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  cyl(g, 0.42, 0.52, 0.1, walnut(), 0, 0.05, 0);
  cyl(g, 0.07, 0.1, 1.1, walnut(), 0, 0.62, 0);
  const map = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#2f8fc4"; ctx.fillRect(0, 0, w, h);
    const land = (points, colour) => { ctx.fillStyle = colour; ctx.beginPath(); points.forEach(([lon, lat], i) => ctx[i ? "lineTo" : "moveTo"](((lon + 180) / 360) * w, ((90 - lat) / 180) * h)); ctx.closePath(); ctx.fill(); };
    // Rough, storybook outlines of the continents.
    land([[-17, 15], [-10, 32], [10, 37], [32, 31], [43, 12], [51, 11], [40, -3], [40, -15], [33, -26], [19, -35], [12, -17], [9, 4], [-8, 5]], "#f2b441");
    land([[-10, 36], [-9, 44], [2, 51], [8, 58], [25, 71], [60, 70], [110, 77], [170, 66], [140, 50], [122, 38], [120, 22], [105, 9], [90, 22], [78, 8], [66, 25], [48, 29], [35, 32], [26, 40], [10, 44]], "#7ac36a");
    land([[-168, 66], [-125, 72], [-80, 73], [-55, 50], [-76, 35], [-81, 25], [-97, 26], [-87, 15], [-78, 8], [-105, 20], [-123, 40], [-150, 60]], "#e8664f");
    land([[-78, 8], [-50, 0], [-35, -7], [-48, -26], [-66, -55], [-75, -40], [-71, -18], [-81, -4]], "#a8d46f");
    land([[114, -22], [130, -12], [142, -11], [153, -28], [146, -39], [116, -34]], "#e59ac4");
    land([[-180, -72], [180, -72], [180, -90], [-180, -90]], "#eef6fb");
  });
  const tilt = new THREE.Group(); tilt.position.y = 1.65; tilt.rotation.z = 0.41; g.add(tilt);
  const sphere = add(tilt, new THREE.SphereGeometry(0.52, 40, 28), new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
  add(tilt, new THREE.TorusGeometry(0.58, 0.025, 8, 64, Math.PI * 1.15), brass()).rotation.z = Math.PI * 0.9;
  let speed = 0.1;
  usable(world, g, "Spin the globe", () => { speed = 9; world.audio.tick(); world.say("Round and round! The golden land is Africa. Kenya sits right on the equator, on the east side."); world.played("globe"); });
  world.tick.push((dt) => { if (!world.calm || speed > 0.2) sphere.rotation.y += speed * dt; speed += (0.1 - speed) * Math.min(1, dt * 0.8); });
  circleBlock(world, x, z, 0.65);
}

function fishTank(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -Math.PI * 0.8; world.scene.add(g);
  box(g, 2.3, 0.9, 0.9, walnut(), 0, 0.45, 0);
  box(g, 2.12, 0.14, 0.76, mat("#d8b779", { rough: 1 }), 0, 0.97, 0);
  const water = box(g, 2.16, 1.15, 0.8, new THREE.MeshStandardMaterial({ color: "#59c7e8", transparent: true, opacity: 0.24, roughness: 0.05, depthWrite: false }), 0, 1.5, 0, { cast: false });
  box(g, 2.3, 0.1, 0.9, brass(), 0, 2.14, 0);
  glow(g, "#8fe3ff", 2.6, 0, 1.55, 0, 0.18);
  for (let i = 0; i < 9; i++) { const weed = cyl(g, 0.005, 0.035, 0.35 + (i % 4) * 0.15, mat("#2f9d5b"), -0.95 + i * 0.23, 1.2 + (i % 4) * 0.07, -0.2 + (i % 2) * 0.3, 6, { cast: false }); weed.rotation.z = Math.sin(i) * 0.2; }
  const fish = ["#ff8c3a", "#ffd23f", "#ff5d8f", "#7bdff2", "#ff8c3a", "#b28dff"].map((colour, i) => {
    const f = new THREE.Group(); g.add(f);
    const paint = mat(colour, { emissive: colour, glow: 0.35 });
    ball(f, 0.1, paint, 0, 0, 0, { cast: false }).scale.set(1.5, 0.85, 0.55);
    const tail = add(f, new THREE.ConeGeometry(0.085, 0.14, 4), paint, -0.19, 0, 0, { cast: false }); tail.rotation.z = -Math.PI / 2; tail.scale.z = 0.3;
    ball(f, 0.018, mat("#111"), 0.1, 0.025, 0.055, { cast: false });
    return { f, tail, phase: i * 1.37, y: 1.25 + (i % 4) * 0.19, z: -0.2 + (i % 3) * 0.2, speed: 0.35 + (i % 3) * 0.12 };
  });
  const flakes = Array.from({ length: 24 }, (_, i) => { const m = ball(g, 0.016, mat("#c46a2c"), (Math.random() - 0.5) * 1.4, 2.0, (Math.random() - 0.5) * 0.5, { cast: false }); m.visible = false; return m; });
  let feeding = 0;
  usable(world, g, "Feed the fish", () => { feeding = 5; flakes.forEach((f) => { f.visible = true; f.position.y = 1.95 + Math.random() * 0.12; }); world.audio.bubbles(); world.say("Nibble nibble! The fish say thank you."); world.played("fish"); });
  water.userData.noShadow = true;
  world.tick.push((dt, t) => {
    const time = world.calm ? 0 : t;
    feeding = Math.max(0, feeding - dt);
    flakes.forEach((f) => { if (f.visible) { f.position.y -= dt * 0.14; if (feeding === 0) f.visible = false; } });
    for (const s of fish) {
      const a = time * s.speed + s.phase;
      s.f.position.set(Math.sin(a) * 0.85, s.y + Math.sin(a * 2.3) * 0.06 + (feeding > 0 ? (1.9 - s.y) * Math.min(1, feeding / 2) : 0), s.z + Math.sin(a * 1.7) * 0.08);
      s.f.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI;
      s.tail.rotation.y = Math.sin(time * 9 + s.phase) * 0.45;
    }
  });
  circleBlock(world, x, z, 1.15);
}

function cat(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -2.3; world.scene.add(g);
  cyl(g, 0.75, 0.8, 0.14, mat("#6a45a0", { rough: 1 }), 0, 0.07, 0);
  const fur = mat("#e8923f", { rough: 1 }), pale = mat("#ffe2bd", { rough: 1 }), dark = mat("#3a1d10");
  const body = ball(g, 0.38, fur, 0, 0.4, 0); body.scale.set(1.35, 0.78, 1.05);
  const head = new THREE.Group(); head.position.set(0.42, 0.52, 0.22); g.add(head);
  ball(head, 0.23, fur, 0, 0, 0);
  ball(head, 0.1, pale, 0.04, -0.07, 0.18).scale.set(1.2, 0.75, 0.8);
  for (const s of [-1, 1]) {
    const ear = add(head, new THREE.ConeGeometry(0.085, 0.18, 4), fur, s * 0.13, 0.22, 0); ear.rotation.z = -s * 0.3;
    const eye = add(head, new THREE.TorusGeometry(0.045, 0.01, 6, 12, Math.PI), dark, s * 0.09, 0.03, 0.215, { cast: false }); eye.rotation.z = Math.PI;
  }
  ball(head, 0.025, mat("#d9626b"), 0.02, -0.035, 0.265, { cast: false });
  const tailCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.45, 0.34, 0), new THREE.Vector3(-0.62, 0.24, 0.3), new THREE.Vector3(-0.28, 0.2, 0.5), new THREE.Vector3(0.18, 0.2, 0.52)]);
  const tail = add(g, new THREE.TubeGeometry(tailCurve, 24, 0.075, 10), fur);
  let awake = 0;
  usable(world, g, "Stroke the cat", () => { awake = 4; world.audio.purr(); world.say("Prrrr. The shop cat likes a gentle stroke."); world.played("cat"); });
  world.tick.push((dt, t) => {
    awake = Math.max(0, awake - dt);
    const time = world.calm ? 0 : t;
    body.scale.y = 0.78 + Math.sin(time * (awake ? 7 : 2)) * (awake ? 0.015 : 0.03);
    head.position.y = 0.52 + (awake ? 0.12 : 0);
    tail.rotation.y = awake ? Math.sin(time * 5) * 0.12 : 0;
  });
  circleBlock(world, x, z, 0.8);
}

function owl(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(-x, 9 - z); g.scale.setScalar(0.78); world.scene.add(g);
  cyl(g, 0.45, 0.55, 0.12, walnut(), 0, 0.06, 0);
  cyl(g, 0.08, 0.1, 1.15, walnut(), 0, 0.65, 0);
  cyl(g, 0.09, 0.09, 0.9, walnut(), 0, 1.24, 0, 12).rotation.z = Math.PI / 2;
  const feather = mat("#8d5a3b", { rough: 1 }), cream = mat("#f6e1b8", { rough: 1 });
  const bird = new THREE.Group(); bird.position.y = 1.32; g.add(bird);
  ball(bird, 0.42, feather, 0, 0.44, 0).scale.set(1, 1.2, 0.9);
  ball(bird, 0.3, cream, 0, 0.34, 0.18).scale.set(1, 1.2, 0.75);
  const head = new THREE.Group(); head.position.y = 1.02; bird.add(head);
  ball(head, 0.36, feather, 0, 0, 0).scale.set(1.08, 0.92, 0.95);
  const eyes = [-1, 1].map((s) => {
    const eye = new THREE.Group(); eye.position.set(s * 0.15, 0.02, 0.29); head.add(eye);
    ball(eye, 0.15, cream, 0, 0, 0).scale.z = 0.35;
    ball(eye, 0.082, mat("#f2b441", { emissive: "#7a5200" }), 0, 0, 0.045).scale.z = 0.45;
    ball(eye, 0.045, mat("#141018", { rough: 0.2 }), 0, 0, 0.078).scale.z = 0.4;
    const rim = add(eye, new THREE.TorusGeometry(0.155, 0.014, 8, 32), brass(), 0, 0, 0.07, { cast: false }); rim.castShadow = false;
    const tuft = add(head, new THREE.ConeGeometry(0.08, 0.24, 6), feather, s * 0.26, 0.32, 0); tuft.rotation.z = -s * 0.5;
    const wing = ball(bird, 0.24, mat("#6f422b", { rough: 1 }), s * 0.38, 0.42, 0); wing.scale.set(0.45, 1.35, 0.8); wing.rotation.z = s * 0.2;
    ball(bird, 0.07, mat("#e79a2d"), s * 0.14, -0.03, 0.18).scale.set(1, 0.55, 1.5);
    return eye;
  });
  const beak = add(head, new THREE.ConeGeometry(0.065, 0.17, 4), mat("#e79a2d"), 0, -0.1, 0.38); beak.rotation.x = Math.PI * 0.8;
  const tag = sign("Ask Ollie", { width: 1.3, height: 0.36 }); tag.position.set(0, 0.95, 0.5); g.add(tag);
  usable(world, g, "Ask Ollie the owl for a book", () => { world.audio.hoot(); world.openOwl(); });
  world.tick.push((dt, t) => {
    const time = world.calm ? 0 : t;
    head.rotation.y = Math.sin(time * 0.6) * 0.35;
    const blink = time % 4.2 > 4.05 ? 0.08 : 1;
    eyes.forEach((e) => { e.scale.y = blink; });
  });
  circleBlock(world, x, z, 0.65);
}

function counter(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  box(g, 3.6, 1.15, 1.1, mat("#2c8c86", { rough: 0.55 }), 0, 0.575, 0);
  for (const px of [-1.15, 0, 1.15]) box(g, 0.9, 0.75, 0.04, mat("#fbe6bd"), px, 0.6, -0.57, { cast: false });
  const top = box(g, 3.9, 0.12, 1.3, walnut(), 0, 1.21, 0); top.userData.surface = "counter"; world.surfaces.push(top);
  const title = sign("Counter", { width: 1.8, height: 0.42 }); title.position.set(0, 0.62, -0.61); title.rotation.y = Math.PI; g.add(title);
  const till = new THREE.Group(); till.position.set(-1.1, 1.27, 0); g.add(till);
  box(till, 0.8, 0.36, 0.6, mat("#c9482f", { rough: 0.4 }), 0, 0.18, 0);
  box(till, 0.7, 0.3, 0.1, mat("#16235c", { emissive: "#2a4bb0", glow: 0.7 }), 0, 0.55, 0.05).rotation.x = -0.25;
  for (let i = 0; i < 9; i++) cyl(till, 0.045, 0.045, 0.04, brass(), -0.2 + (i % 3) * 0.2, 0.38, -0.24 + Math.floor(i / 3) * 0.12, 10, { cast: false });
  usable(world, till, "Till: see your wish basket", () => world.openBasket());
  const bell = new THREE.Group(); bell.position.set(0.9, 1.27, -0.2); g.add(bell);
  cyl(bell, 0.24, 0.26, 0.05, walnut(), 0, 0.025, 0);
  const dome = add(bell, new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), brass(), 0, 0.05, 0);
  ball(bell, 0.045, brass(), 0, 0.28, 0);
  let ring = 0;
  usable(world, bell, "Ring the bell", () => { ring = 1; world.audio.bell(); world.say("Ding! Someone will be right with you."); world.played("bell"); });
  world.tick.push((dt) => { ring = Math.max(0, ring - dt * 1.4); dome.rotation.z = Math.sin(ring * 40) * ring * 0.2; });
  world.obstacles.push([x - 2, x + 2, z - 0.75, z + 0.75]);
}

function telescope(world, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.scene.add(g);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const leg = cyl(g, 0.035, 0.045, 1.55, walnut(), Math.cos(a) * 0.32, 0.72, Math.sin(a) * 0.32, 8); leg.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42); }
  const tube = new THREE.Group(); tube.position.y = 1.55; tube.rotation.set(0.75, -0.55, 0); g.add(tube);
  cyl(tube, 0.19, 0.14, 1.5, mat("#1f4e9c", { metal: 0.4, rough: 0.3 }), 0, 0, 0).rotation.x = Math.PI / 2;
  for (const p of [-0.75, -0.2, 0.5, 0.75]) add(tube, new THREE.TorusGeometry(0.15 + (0.75 - p) * 0.028, 0.025, 8, 28), brass(), 0, 0, p);
  usable(world, g, "Look through the telescope", () => { world.audio.chime(); world.lookUp(); });
  circleBlock(world, x, z, 0.65);
}

function musicBox(world, x, z) {
  table(world, x, z, 0.55, 1.0, "side table");
  const g = new THREE.Group(); g.position.set(x, 1.0, z); world.scene.add(g);
  box(g, 0.56, 0.24, 0.4, mat("#7b4bb7", { rough: 0.35 }), 0, 0.12, 0);
  box(g, 0.6, 0.04, 0.44, brass(), 0, 0.25, 0);
  const dancer = new THREE.Group(); dancer.position.y = 0.27; g.add(dancer);
  add(dancer, new THREE.ConeGeometry(0.11, 0.18, 16), mat("#ff8fb1"), 0, 0.12, 0); ball(dancer, 0.06, mat("#c98a5b"), 0, 0.26, 0);
  box(dancer, 0.34, 0.025, 0.025, mat("#c98a5b"), 0, 0.2, 0);
  let playing = 0;
  usable(world, g, "Wind up the music box", () => { playing = world.audio.tune(); world.say("A little tune from the music box."); world.played("music"); });
  world.tick.push((dt) => { if (playing > 0) { playing -= dt; dancer.rotation.y += dt * 3.4; } });
}

function blocksAndBall(world, x, z) {
  const letters = ["A", "B", "C", "D", "E", "F"], colours = ["#e8664f", "#f2b441", "#2c8c86", "#7b4bb7", "#2f7d4f", "#2f4a9c"];
  letters.forEach((letter, i) => {
    const face = canvasTexture(128, 128, (ctx) => { ctx.fillStyle = colours[i]; ctx.fillRect(0, 0, 128, 128); ctx.strokeStyle = "#fff6e0"; ctx.lineWidth = 10; ctx.strokeRect(9, 9, 110, 110); ctx.fillStyle = "#fff6e0"; ctx.font = "700 78px Fredoka, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(letter, 64, 68); });
    const home = new THREE.Vector3(x + [0, 0.42, 0.84, 0.2, 0.63, 0.42][i], [0.2, 0.2, 0.2, 0.6, 0.6, 1.0][i], z);
    const cube = add(world.scene, new THREE.BoxGeometry(0.38, 0.38, 0.38), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), home.x, home.y, home.z);
    let hop = 0;
    usable(world, cube, `Block ${letter}`, () => { hop = 1; world.audio.pop(i); world.say(`${letter} is for ${["adventure", "book", "constellation", "dragon", "elephant", "friend"][i]}.`); });
    world.tick.push((dt) => { if (hop > 0) { hop = Math.max(0, hop - dt * 1.5); cube.position.y = home.y + Math.sin(hop * Math.PI) * 0.6; cube.rotation.y = hop * Math.PI * 2; } });
  });
  circleBlock(world, x + 0.42, z, 0.75);

  const skin = canvasTexture(256, 128, (ctx) => ["#e8664f", "#fbf3e1", "#f2b441", "#fbf3e1", "#2c8c86", "#fbf3e1"].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * 43, 0, 44, 128); }));
  const toy = add(world.scene, new THREE.SphereGeometry(0.34, 32, 20), new THREE.MeshStandardMaterial({ map: skin, roughness: 0.35 }), 4.4, 0.34, 6.2);
  const velocity = new THREE.Vector3();
  usable(world, toy, "Roll the ball", () => { const away = toy.position.clone().sub(world.camera.position); away.y = 0; velocity.copy(away.normalize().multiplyScalar(5)); world.audio.pop(2); world.played("ball"); });
  world.tick.push((dt) => {
    if (velocity.lengthSq() < 0.01) return;
    const next = toy.position.clone().addScaledVector(velocity, dt);
    if (world.canStand(next.x, toy.position.z, 0.34)) toy.position.x = next.x; else velocity.x *= -0.75;
    if (world.canStand(toy.position.x, next.z, 0.34)) toy.position.z = next.z; else velocity.z *= -0.75;
    toy.rotateOnWorldAxis(new THREE.Vector3(velocity.z, 0, -velocity.x).normalize(), (velocity.length() * dt) / 0.34);
    velocity.multiplyScalar(Math.max(0, 1 - dt * 0.9));
  });
}

function plant(world, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); world.scene.add(g);
  cyl(g, 0.36, 0.26, 0.6, mat("#c9663f", { rough: 0.9 }), 0, 0.3, 0);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, leaf = ball(g, 0.3, mat(i % 2 ? "#2f8a52" : "#3da565", { rough: 0.8 }), Math.cos(a) * 0.26, 0.85 + (i % 5) * 0.17, Math.sin(a) * 0.26);
    leaf.scale.set(0.42, 1.1, 0.18); leaf.rotation.set(Math.sin(a) * 0.7, a, -Math.cos(a) * 0.7);
  }
  circleBlock(world, x, z, 0.45 * s);
}

function garden(world) {
  const { scene } = world;
  const grass = canvasTexture(256, 256, (ctx) => { ctx.fillStyle = "#1f5b45"; ctx.fillRect(0, 0, 256, 256); for (let i = 0; i < 2200; i++) { ctx.strokeStyle = ["#2d7a58", "#18503c", "#358a63"][i % 3]; ctx.beginPath(); const x = (i * 83) % 256, y = (i * 137) % 256; ctx.moveTo(x, y); ctx.lineTo(x + ((i % 5) - 2), y - 7); ctx.stroke(); } }, { repeat: [6, 5] });
  const lawn = add(scene, new THREE.PlaneGeometry(16.4, 11.4), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }), 0, 0.002, -17.7, { cast: false });
  lawn.rotation.x = -Math.PI / 2; lawn.userData.ground = true; world.surfaces.push(lawn);
  for (let i = 0; i < 9; i++) { const stone = cyl(scene, 0.42, 0.45, 0.05, mat("#9aa3ad", { rough: 1 }), Math.sin(i * 0.9) * 0.8, 0.025, -12.3 - i * 0.8, 9, { cast: false }); stone.scale.z = 0.7; }
  // Hedges
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), mat("#1c6b48", { rough: 1, flatShading: true }), 220);
  const dummy = new THREE.Object3D(); let n = 0;
  const hedge = (x, z) => { if (n >= 220) return; for (const y of [0.45, 1.15, 1.8]) { dummy.position.set(x + Math.sin(n * 7) * 0.12, y, z + Math.cos(n * 5) * 0.12); dummy.rotation.set(n, n * 2, 0); dummy.scale.setScalar(0.85 + (n % 4) * 0.08); dummy.updateMatrix(); leaves.setMatrixAt(n++, dummy.matrix); } };
  for (let z = -12.6; z >= -23; z -= 0.72) { hedge(-8.2, z); hedge(8.2, z); }
  for (let x = -7.6; x <= 7.6; x += 0.72) hedge(x, -23.1);
  leaves.count = n; scene.add(leaves);
  // Night sky, moon and fireflies
  const stars = [];
  for (let i = 0; i < 700; i++) { const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.35; stars.push({ p: new THREE.Vector3(Math.cos(a) * Math.cos(e) * 30, Math.sin(e) * 30, -17 + Math.sin(a) * Math.cos(e) * 30), size: 2 + Math.random() ** 3 * 12, color: i % 4 ? "#ffffff" : "#ffe6a8" }); }
  const outside = new THREE.Group(); outside.add(starField(stars.filter((s) => s.p.z < -13), world.ratio)); scene.add(outside);
  const moon = add(outside, new THREE.SphereGeometry(1.15, 32, 24), new THREE.MeshBasicMaterial({ color: "#fff1c4", toneMapped: false }), -6, 9.4, -27, { cast: false });
  glow(outside, "#fff0c0", 7, moon.position.x, moon.position.y, moon.position.z + 0.4, 0.4);
  const flies = Array.from({ length: 34 }, (_, i) => ({ s: glow(outside, "#d8ff8a", 0.2, 0, 0, 0, 0.9), x: -7 + ((i * 41) % 140) / 10, y: 0.5 + ((i * 17) % 30) / 10, z: -13.5 - ((i * 29) % 90) / 10, p: i * 0.7 }));

  // Story tree with lanterns
  const tree = new THREE.Group(); tree.position.set(4.6, 0, -19.6); scene.add(tree);
  cyl(tree, 0.34, 0.6, 3.2, mat("#5b3b25", { rough: 1 }), 0, 1.6, 0, 10);
  for (let i = 0; i < 12; i++) { const a = i * 2.4; ball(tree, 0.8 + (i % 3) * 0.22, mat(i % 2 ? "#2c7d55" : "#3a9469", { rough: 1, flatShading: true }), Math.cos(a) * (0.5 + (i % 4) * 0.35), 3.4 + (i % 5) * 0.34, Math.sin(a) * (0.5 + (i % 3) * 0.4)); }
  const lanterns = [];
  for (const [x, y, z, c] of [[-1.5, 2.9, 0.6, "#ffb347"], [0.4, 2.6, 1.5, "#ff7ca8"], [-0.6, 3.0, 1.7, "#7fe0d0"], [-2.0, 3.3, -0.4, "#ffe066"]]) {
    cyl(tree, 0.008, 0.008, 0.6, mat("#222"), x, y + 0.45, z, 4, { cast: false });
    lanterns.push({ body: ball(tree, 0.17, new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), x, y, z, { cast: false }), halo: glow(tree, c, 1.4, x, y, z, 0.6) });
  }
  circleBlock(world, 4.6, -19.6, 0.75);

  // Reading tent
  const tent = new THREE.Group(); tent.position.set(-4.5, 0, -20.2); tent.rotation.y = 0.5; scene.add(tent);
  const stripes = canvasTexture(512, 128, (ctx) => { for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? "#fbe6bd" : "#c9482f"; ctx.fillRect(i * 32, 0, 32, 128); } });
  add(tent, new THREE.ConeGeometry(2, 3.1, 24, 1, true, 0.62, Math.PI * 2 - 1.24), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.95, emissive: "#4a2410" }), 0, 1.55, 0);
  ball(tent, 0.13, brass(), 0, 3.15, 0);
  for (const [x, z, c] of [[-0.6, -0.4, "#f2b441"], [0.55, -0.55, "#2c8c86"], [0, 0.05, "#b83f6f"]]) ball(tent, 0.45, mat(c, { rough: 1 }), x, 0.2, z).scale.y = 0.4;
  glow(tent, "#ffbf66", 2.6, 0, 0.9, 0, 0.45);
  usable(world, tent, "Sit in the reading tent", () => world.sit({ position: new THREE.Vector3(-4.5, 1.15, -20.2), look: new THREE.Vector3(-0.5, 2.2, -15.5), name: "tent" }));
  circleBlock(world, -4.5, -20.2, 1.9);

  // Pond
  const pond = new THREE.Group(); pond.position.set(-4.2, 0, -15.2); scene.add(pond);
  const water = cyl(pond, 1.5, 1.5, 0.05, mat("#2f7fb0", { metal: 0.4, rough: 0.08, emissive: "#0c2c52" }), 0, 0.03, 0, 40, { cast: false });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ball(pond, 0.22, mat("#8a929c", { rough: 1, flatShading: true }), Math.cos(a) * 1.55, 0.07, Math.sin(a) * 1.55).scale.y = 0.55; }
  for (const [x, z] of [[-0.6, 0.3], [0.5, -0.55], [0.35, 0.65]]) { cyl(pond, 0.28, 0.28, 0.03, mat("#2f9d5b"), x, 0.075, z, 20, { cast: false }); ball(pond, 0.09, mat("#ff9ec4", { emissive: "#7a2a4c" }), x + 0.06, 0.14, z); }
  const ripple = add(pond, new THREE.TorusGeometry(1, 0.012, 6, 48), new THREE.MeshBasicMaterial({ color: "#cfefff", transparent: true, opacity: 0 }), 0, 0.075, 0, { cast: false }); ripple.rotation.x = Math.PI / 2;
  let wave = 0;
  usable(world, water, "Make a ripple in the pond", () => { wave = 1; world.audio.bubbles(); world.played("pond"); });
  circleBlock(world, -4.2, -15.2, 1.75);

  // Rain cloud: soft rain sound for quiet reading
  const cloud = new THREE.Group(); cloud.position.set(4.7, 3.3, -14.6); scene.add(cloud);
  for (const [x, y, r] of [[-0.45, 0, 0.36], [0, 0.18, 0.48], [0.48, 0.02, 0.38], [0.1, -0.08, 0.4]]) ball(cloud, r, mat("#cfd8f5", { rough: 1, emissive: "#39457a" }), x, y, 0, { cast: false });
  const note = sign("Tap for rain sounds", { width: 1.9, height: 0.34 }); note.position.set(0, -0.72, 0); cloud.add(note);
  let raining = false;
  const drops = Array.from({ length: 40 }, (_, i) => { const d = box(cloud, 0.014, 0.12, 0.014, mat("#9fd4ff", { emissive: "#3b7bb5" }), -0.7 + (i % 10) * 0.15, 0, -0.25 + (i % 4) * 0.16, { cast: false }); d.visible = false; d.raycast = () => {}; return d; });
  usable(world, cloud, "Rain sounds on or off", () => { raining = world.audio.rain(!raining); drops.forEach((d) => { d.visible = raining; }); world.say(raining ? "Soft rain. Perfect for reading." : "The rain has stopped."); });

  // Garden seats and lights
  beanbag(world, 1.9, -20.4, "#e8664f", -1, -14);
  beanbag(world, -0.7, -21.2, "#f2b441", 1, -14);
  const lamp = new THREE.PointLight("#ffc680", 14, 11, 1.6); lamp.position.set(3.4, 2.6, -17.8); scene.add(lamp);
  const cool = new THREE.PointLight("#8fb0ff", 20, 15, 1.4); cool.position.set(-2.5, 4.6, -17); scene.add(cool);
  const hush = sign("Shhh. Quiet reading", { width: 2.6, height: 0.44 }); hush.position.set(0, 2.3, -22.6); scene.add(hush);

  world.tick.push((dt, t) => {
    const time = world.calm ? 0 : t;
    outside.children[0].material.uniforms.time.value = time;
    flies.forEach((f) => { f.s.position.set(f.x + Math.sin(time * 0.4 + f.p) * 0.5, f.y + Math.sin(time * 0.9 + f.p * 2) * 0.25, f.z + Math.cos(time * 0.3 + f.p) * 0.5); f.s.material.opacity = 0.35 + 0.6 * Math.abs(Math.sin(time * 1.4 + f.p)); });
    lanterns.forEach((l, i) => { l.halo.material.opacity = 0.5 + Math.sin(time * 2 + i) * 0.12; });
    if (wave > 0) { wave = Math.max(0, wave - dt * 0.6); ripple.scale.setScalar(0.2 + (1 - wave) * 1.2); ripple.material.opacity = wave; }
    if (raining) drops.forEach((d, i) => { d.position.y = -0.35 - ((t * 2.2 + i * 0.137) % 1) * 2.4; });
  });
}

export function buildFurniture(world) {
  // The reading table in the middle of the rug, where "my books" are stacked.
  const main = table(world, 0, 0.6, 1.55, 1.05, "my table");
  const plate = sign("My table", { width: 1.1, height: 0.28 }); plate.position.set(0, 0.8, 1.58); main.add(plate);
  world.tableSpots = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return { x: Math.cos(a) * 0.95, y: 1.05, z: 0.6 + Math.sin(a) * 0.95, turn: -a + Math.PI / 2 }; });
  chair(world, -2.35, 0.6, "#e8664f", 0, 0.6); chair(world, 2.35, 0.6, "#f2b441", 0, 0.6);
  chair(world, -1.15, -1.55, "#2c8c86", 0, 0.6); chair(world, 1.15, -1.55, "#7b4bb7", 0, 0.6);

  beanbag(world, -8.8, -8.2, "#c9482f", -2, 0); beanbag(world, -7.0, -8.9, "#f2b441", -2, 0);
  table(world, 8.6, -7.6, 0.8, 0.85, "small table");
  chair(world, 7.2, -7.2, "#2f7d4f", 8.6, -7.6); chair(world, 9.2, -6.2, "#b83f6f", 8.6, -7.6);

  globe(world, -4.6, -8.2);
  telescope(world, 4.4, -8.4);
  owl(world, 4.9, 3.1);
  counter(world, -8.6, 9.2);
  fishTank(world, 8.7, 9.6);
  cat(world, -5.2, 3.9);
  musicBox(world, -4.9, 6.6);
  blocksAndBall(world, 4.6, 7.7);
  plant(world, -12.9, 11, 1.4); plant(world, 12.9, 11, 1.4); plant(world, -3.2, -11, 1.15); plant(world, 3.2, -11, 1.15);
  plant(world, -12.9, -10.9, 1.3); plant(world, 12.9, -10.9, 1.3); plant(world, 2.2, 11.1); plant(world, -2.2, 11.1);
  garden(world);
}
