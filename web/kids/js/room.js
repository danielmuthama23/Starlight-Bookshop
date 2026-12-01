// Walls, floor, windows, the rug and the doorway to the quiet garden.
import { THREE, add, box, cyl, ball, mat, glow, sign, canvasTexture, usable } from "./kit.js";
import { CEILING, starField } from "./sky.js";

export const HALF_W = 14, HALF_D = 12, ARCH = 4.4;

function planks(ctx, w, h) {
  ctx.fillStyle = "#8a5a32"; ctx.fillRect(0, 0, w, h);
  const tones = ["#9a6639", "#83522d", "#a97142", "#8f5c33", "#764826"];
  for (let row = 0; row < 8; row++) {
    let x = -((row * 173) % 200);
    while (x < w) {
      const len = 180 + ((row * 97 + x * 13) % 140 + 140) % 140;
      ctx.fillStyle = tones[Math.abs(Math.floor(x / 31) + row * 3) % tones.length];
      ctx.fillRect(x, (row * h) / 8, len, h / 8);
      ctx.strokeStyle = "rgba(60,30,10,.28)"; ctx.lineWidth = 1;
      for (let g = 0; g < 7; g++) { ctx.beginPath(); const y = (row * h) / 8 + 5 + g * 8; ctx.moveTo(x, y); ctx.bezierCurveTo(x + len * 0.3, y + (g % 3) * 3, x + len * 0.6, y - (g % 2) * 4, x + len, y); ctx.stroke(); }
      ctx.strokeStyle = "#4e2d16"; ctx.lineWidth = 3; ctx.strokeRect(x, (row * h) / 8, len, h / 8);
      x += len;
    }
  }
}

function wallpaper(ctx, w, h) {
  ctx.fillStyle = "#14666e"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,.045)"; for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 30, h);
  ctx.fillStyle = "rgba(246,199,101,.55)";
  const spark = (x, y, r) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); };
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) spark(x * 128 + (y % 2) * 64 + 32, y * 128 + 48, y % 2 ? 6 : 10);
}

function rug(ctx, w) {
  const c = w / 2, ring = (r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill(); };
  ring(c, "#7d2f5c"); ring(c * 0.95, "#f2b441"); ring(c * 0.91, "#c9482f"); ring(c * 0.76, "#fbe6bd"); ring(c * 0.72, "#1b2a6b"); ring(c * 0.42, "#2c8c86"); ring(c * 0.37, "#16235c");
  ctx.fillStyle = "#fbe6bd";
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; ctx.beginPath(); ctx.arc(c + Math.cos(a) * c * 0.835, c + Math.sin(a) * c * 0.835, w * 0.011, 0, Math.PI * 2); ctx.fill(); }
  const star = (x, y, r, points, inner, color) => { ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < points * 2; i++) { const a = (i * Math.PI) / points - Math.PI / 2, d = i % 2 ? r * inner : r; ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath(); ctx.fill(); };
  star(c, c, c * 0.68, 16, 0.62, "rgba(232,102,79,.55)");
  star(c, c, c * 0.5, 8, 0.45, "#f2b441"); star(c, c, c * 0.28, 8, 0.5, "#fbe6bd");
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; star(c + Math.cos(a) * c * 0.59, c + Math.sin(a) * c * 0.59, w * 0.028, 5, 0.45, "#fbe6bd"); }
}

export function buildRoom(world) {
  const { scene } = world;
  const walnut = mat("#5d391f", { rough: 0.55 }), gold = mat("#d9a441", { metal: 0.8, rough: 0.3, emissive: "#3d2808" });

  const floor = add(scene, new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2), new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 512, planks, { repeat: [3, 5], anisotropy: 8 }), roughness: 0.55 }), 0, 0, 0, { cast: false });
  floor.rotation.x = -Math.PI / 2; floor.userData.ground = true; world.surfaces.push(floor);

  const carpet = add(scene, new THREE.CircleGeometry(5.4, 72), new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 1024, rug, { anisotropy: 8 }), roughness: 0.95 }), 0, 0.012, 0.6, { cast: false });
  carpet.rotation.x = -Math.PI / 2; carpet.userData.ground = true; world.surfaces.push(carpet);

  const paper = canvasTexture(512, 512, wallpaper, { repeat: [0.22, 0.22] });
  const wallMaterial = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.9 });
  const wall = (width, x, z, turn, holes = []) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(width / 2, CEILING); shape.lineTo(-width / 2, CEILING); shape.closePath();
    shape.holes.push(...holes);
    const mesh = add(scene, new THREE.ShapeGeometry(shape, 24), wallMaterial, x, 0, z, { cast: false });
    mesh.rotation.y = turn;
    return mesh;
  };
  const arch = new THREE.Path();
  arch.moveTo(-ARCH / 2, 0.001); arch.lineTo(-ARCH / 2, 3.2); arch.absarc(0, 3.2, ARCH / 2, Math.PI, 0, true); arch.lineTo(ARCH / 2, 0.001); arch.closePath();
  wall(HALF_W * 2, 0, -HALF_D, 0, [arch]);
  wall(HALF_W * 2, 0, HALF_D, Math.PI);
  wall(HALF_D * 2, -HALF_W, 0, Math.PI / 2);
  wall(HALF_D * 2, HALF_W, 0, -Math.PI / 2);

  // Skirting boards, dado panels and crown moulding.
  const trim = (w, x, z, turn) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; scene.add(g);
    box(g, w, 1.05, 0.08, walnut, 0, 0.52, 0.05, { cast: false });
    box(g, w, 0.1, 0.14, gold, 0, 1.1, 0.07, { cast: false });
    for (let px = -w / 2 + 0.8; px < w / 2 - 0.3; px += 1.5) box(g, 1.15, 0.65, 0.04, mat("#6f4526", { rough: 0.5 }), px, 0.52, 0.11, { cast: false });
    box(g, w, 0.28, 0.2, gold, 0, CEILING - 0.16, 0.1, { cast: false });
  };
  const side = HALF_W - ARCH / 2;
  trim(side, -(ARCH / 2 + side / 2), -HALF_D, 0); trim(side, ARCH / 2 + side / 2, -HALF_D, 0);
  trim(HALF_W * 2, 0, HALF_D, Math.PI); trim(HALF_D * 2, -HALF_W, 0, Math.PI / 2); trim(HALF_D * 2, HALF_W, 0, -Math.PI / 2);

  // Flat ceiling around the dome.
  const lid = new THREE.Shape();
  lid.moveTo(-HALF_W, -HALF_D); lid.lineTo(HALF_W, -HALF_D); lid.lineTo(HALF_W, HALF_D); lid.lineTo(-HALF_W, HALF_D); lid.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, 9.4, 0, Math.PI * 2, true); lid.holes.push(hole);
  const ceiling = add(scene, new THREE.ShapeGeometry(lid, 96), mat("#232a6e", { rough: 0.9, emissive: "#0d1138" }), 0, CEILING, 0, { cast: false, receive: false });
  ceiling.rotation.x = Math.PI / 2;
  const corners = [];
  for (let i = 0; i < 420; i++) {
    const x = (Math.random() - 0.5) * (HALF_W * 2 - 0.6), z = (Math.random() - 0.5) * (HALF_D * 2 - 0.6);
    if (Math.hypot(x, z) > 10.1) corners.push({ p: new THREE.Vector3(x, CEILING - 0.04, z), size: 2 + Math.random() * 6, color: "#ffe3a3" });
  }
  const cornerStars = starField(corners, world.ratio); scene.add(cornerStars);
  world.tick.push((dt, t) => { cornerStars.material.uniforms.time.value = world.calm ? 0 : t; });

  // Archway frame and sign.
  const frame = add(scene, new THREE.TorusGeometry(ARCH / 2 + 0.08, 0.14, 12, 48, Math.PI), gold, 0, 3.2, -HALF_D + 0.06, { cast: false });
  frame.castShadow = false;
  for (const sx of [-1, 1]) cyl(scene, 0.17, 0.2, 3.2, gold, sx * (ARCH / 2 + 0.08), 1.6, -HALF_D + 0.06);
  const garden = sign("Quiet garden", { width: 3, height: 0.62 }); garden.position.set(0, 6.05, -HALF_D + 0.12); scene.add(garden);

  // Night windows on the front wall.
  const nightSky = canvasTexture(256, 384, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#0b1448"); g.addColorStop(1, "#4b4690"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff"; for (let i = 0; i < 70; i++) ctx.fillRect((i * 97) % w, (i * 61) % (h * 0.75), 1 + (i % 3 === 0), 1 + (i % 3 === 0));
    ctx.fillStyle = "#0c1130"; for (let x = 0; x < w; x += 34) { const rh = 30 + ((x * 7) % 60); ctx.fillRect(x, h - rh, 30, rh); ctx.fillStyle = "#ffd77a"; ctx.fillRect(x + 8, h - rh + 10, 5, 7); ctx.fillStyle = "#0c1130"; }
  });
  for (const x of [-6.2, 6.2]) {
    const g = new THREE.Group(); g.position.set(x, 3.2, HALF_D - 0.05); g.rotation.y = Math.PI; scene.add(g);
    add(g, new THREE.PlaneGeometry(2.8, 3.4), new THREE.MeshBasicMaterial({ map: nightSky }), 0, 0, 0.02, { cast: false });
    for (const [w, h, px, py] of [[3, 0.14, 0, 1.75], [3, 0.2, 0, -1.75], [0.14, 3.5, -1.45, 0], [0.14, 3.5, 1.45, 0], [0.07, 3.4, 0, 0], [2.8, 0.07, 0, 0.3]]) box(g, w, h, 0.16, walnut, px, py, 0.06, { cast: false });
    for (const s of [-1, 1]) {
      const curtain = add(g, new THREE.PlaneGeometry(0.9, 4.2, 24, 1), mat("#b3365a", { rough: 0.85, side: THREE.DoubleSide }), s * 1.8, -0.15, 0.2, { cast: false });
      const p = curtain.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 22) * 0.07);
      curtain.geometry.computeVertexNormals();
    }
    cyl(g, 0.05, 0.05, 5, gold, 0, 2.05, 0.2, 8).rotation.z = Math.PI / 2;
  }

  // Front door.
  const door = new THREE.Group(); door.position.set(0, 0, HALF_D - 0.1); door.rotation.y = Math.PI; scene.add(door);
  box(door, 2.5, 4.1, 0.14, mat("#a8392f", { rough: 0.5 }), 0, 2.05, 0);
  for (const y of [1.1, 2.9]) box(door, 1.8, 1.3, 0.05, mat("#8c2c25"), 0, y, 0.09, { cast: false });
  ball(door, 0.1, gold, 0.85, 2, 0.18);
  const name = sign(world.catalog.shop, { width: 4.6, height: 0.8 }); name.position.set(0, 4.75, 0.14); door.add(name);
  usable(world, door, "Front door: go to the shop counter online", () => { location.href = "/shop"; });

  // Strings of coloured lights along the top of the walls.
  const bulbs = [];
  const colours = ["#ff6b6b", "#ffd166", "#6ee7b7", "#7cc8ff", "#d7a6ff"];
  const wire = [];
  const run = (from, to, count) => {
    for (let i = 0; i <= count; i++) {
      const t = i / count, p = from.clone().lerp(to, t);
      p.y -= Math.abs(Math.sin(t * Math.PI * Math.round(count / 7))) * 0.34;
      wire.push(p);
      if (i % 1 === 0) bulbs.push(p);
    }
  };
  const y = CEILING - 0.45, w = HALF_W - 0.22, d = HALF_D - 0.22;
  run(new THREE.Vector3(-w, y, -d), new THREE.Vector3(w, y, -d), 49);
  run(new THREE.Vector3(w, y, -d), new THREE.Vector3(w, y, d), 42);
  run(new THREE.Vector3(w, y, d), new THREE.Vector3(-w, y, d), 49);
  run(new THREE.Vector3(-w, y, d), new THREE.Vector3(-w, y, -d), 42);
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: "#2c1c10" })));
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs.length);
  const dummy = new THREE.Object3D();
  bulbs.forEach((p, i) => { dummy.position.copy(p); dummy.updateMatrix(); lights.setMatrixAt(i, dummy.matrix); lights.setColorAt(i, new THREE.Color(colours[i % colours.length])); if (i % 3 === 0) glow(scene, colours[i % colours.length], 0.55, p.x, p.y, p.z, 0.45); });
  scene.add(lights);

  // Walkable floor areas: main room, doorway, garden.
  world.walkable.push([-HALF_W + 0.2, HALF_W - 0.2, -HALF_D + 0.2, HALF_D - 0.2], [-ARCH / 2 + 0.15, ARCH / 2 - 0.15, -HALF_D - 1.4, -HALF_D + 1.4], [-7.6, 7.6, -22.6, -HALF_D - 0.4]);
}
