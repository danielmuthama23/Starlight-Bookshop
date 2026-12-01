// The ceiling: a painted night dome carrying real constellations (simplified star maps).
import { THREE, glow, mat, add, usable, sign } from "./kit.js";

export const CEILING = 7.4;
const RIM = 9.4, RISE = 3.4;
const RADIUS = (RIM * RIM + RISE * RISE) / (2 * RISE);
const CENTRE_Y = CEILING + RISE - RADIUS;

// Points are drawn in a -1..1 box; [x, y, brightness]. Lines join point numbers.
export const CONSTELLATIONS = [
  { name: "Orion the Hunter", at: [-3.1, -5.4], size: 2.1,
    fact: "Look for three bright stars in a straight row. That is Orion's Belt. Orion sits near the middle of the sky's equator, so it climbs high over Kenya.",
    stars: [[-0.38, 0.55, 3], [0.32, 0.48, 2], [-0.14, -0.02, 2], [0, 0.03, 2], [0.14, 0.08, 2], [-0.28, -0.6, 2], [0.42, -0.55, 3], [-0.02, 0.8, 1]],
    lines: [[0, 7], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
  { name: "The Southern Cross", at: [3.2, -5.4], size: 1.35,
    fact: "Its proper name is Crux. It is the smallest of the 88 constellations, and sailors have used it to find south.",
    stars: [[0, 0.75, 2], [0.04, -0.8, 3], [-0.55, 0.08, 3], [0.46, 0.22, 2], [0.22, -0.2, 1]],
    lines: [[0, 1], [2, 3]] },
  { name: "The Big Dipper", at: [6.15, -1.0], size: 1.8,
    fact: "These seven stars are part of the Great Bear, Ursa Major. The two stars at the end of the bowl point towards the North Star.",
    stars: [[-1, 0.12, 2], [-0.62, 0.26, 2], [-0.34, 0.16, 2], [0, 0.04, 1], [0.1, -0.3, 2], [0.66, -0.3, 2], [0.74, 0.14, 3]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
  { name: "Cassiopeia the Queen", at: [4.5, 4.3], size: 1.5,
    fact: "Cassiopeia looks like a letter W, or an M when it turns upside down.",
    stars: [[-0.9, 0.25, 2], [-0.42, -0.25, 2], [0, 0.08, 2], [0.42, -0.2, 2], [0.86, 0.38, 1]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  { name: "Leo the Lion", at: [-0.4, 6.15], size: 1.85,
    fact: "A backwards question mark makes the lion's head and mane. The bright star at the bottom of it is Regulus.",
    stars: [[0.46, -0.34, 3], [0.42, 0.02, 1], [0.26, 0.22, 2], [0.32, 0.46, 1], [0.56, 0.58, 1], [0.72, 0.38, 1], [-0.42, 0.18, 2], [-0.88, -0.18, 2], [-0.4, -0.2, 1]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7], [7, 8], [8, 0], [6, 8]] },
  { name: "Scorpius the Scorpion", at: [-5.15, 3.5], size: 1.75,
    fact: "Follow the curly tail. The red star near the front is Antares, a giant star far bigger than our Sun.",
    stars: [[0.72, 0.8, 2], [0.8, 0.55, 2], [0.72, 0.3, 1], [0.36, 0.3, 3], [0.16, 0.08, 1], [0, -0.24, 1], [-0.04, -0.52, 1], [-0.26, -0.7, 1], [-0.58, -0.7, 2], [-0.74, -0.48, 1], [-0.56, -0.32, 2]],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10]] },
  { name: "Cygnus the Swan", at: [-6.1, -1.5], size: 1.6,
    fact: "The swan is also called the Northern Cross. The star at its tail, Deneb, is one of the brightest in the sky.",
    stars: [[0, 0.8, 3], [0, 0.15, 2], [0, -0.78, 1], [-0.72, 0.02, 1], [-0.36, 0.1, 2], [0.36, 0.22, 2], [0.72, 0.38, 1]],
    lines: [[0, 1], [1, 2], [3, 4], [4, 1], [1, 5], [5, 6]] },
];

const onDome = (x, z, lift = 0.06) => new THREE.Vector3(x, CENTRE_Y + Math.sqrt(RADIUS * RADIUS - x * x - z * z) - lift, z);

const starShader = {
  vertexShader: `attribute float size; attribute float phase; attribute vec3 tint; uniform float time; uniform float ratio;
    varying vec3 vTint; varying float vTwinkle;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vTint = tint;
      vTwinkle = 0.78 + 0.22 * sin(time * (1.2 + fract(phase) * 2.0) + phase * 6.28);
      gl_PointSize = size * ratio * vTwinkle * (16.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vTint; varying float vTwinkle;
    void main() { vec2 p = gl_PointCoord - 0.5; float d = length(p);
      float core = smoothstep(0.22, 0.04, d); float halo = smoothstep(0.5, 0.0, d) * 0.45;
      float rays = max(0.0, 0.5 - d) * (smoothstep(0.035, 0.0, abs(p.x)) + smoothstep(0.035, 0.0, abs(p.y)));
      float a = (core + halo + rays) * vTwinkle; if (a < 0.02) discard; gl_FragColor = vec4(vTint, a); }`,
};

export function starField(list, ratio) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap((s) => [s.p.x, s.p.y, s.p.z]), 3));
  geometry.setAttribute("size", new THREE.Float32BufferAttribute(list.map((s) => s.size), 1));
  geometry.setAttribute("phase", new THREE.Float32BufferAttribute(list.map(() => Math.random() * 10), 1));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(list.flatMap((s) => new THREE.Color(s.color).toArray()), 3));
  const material = new THREE.ShaderMaterial({ ...starShader, uniforms: { time: { value: 0 }, ratio: { value: ratio } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geometry, material);
  points.raycast = () => {};
  return points;
}

export function buildSky(world) {
  const { scene, ratio } = world;
  const group = new THREE.Group();
  scene.add(group);

  // Painted dome, deep indigo overhead fading to violet and teal at the rim.
  const cap = new THREE.SphereGeometry(RADIUS, 96, 32, 0, Math.PI * 2, 0, Math.asin(RIM / RADIUS));
  const colours = [], top = new THREE.Color("#070b2e"), middle = new THREE.Color("#1b2368"), rim = new THREE.Color("#3a2a72");
  const pos = cap.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), t = Math.hypot(x, z) / RIM;
    const c = t < 0.6 ? top.clone().lerp(middle, t / 0.6) : middle.clone().lerp(rim, (t - 0.6) / 0.4);
    const cloud = Math.max(0, Math.sin(x * 0.55 + z * 0.3) * Math.sin(z * 0.45 - x * 0.2));
    c.lerp(new THREE.Color("#2b6c8f"), cloud * 0.22);
    colours.push(c.r, c.g, c.b);
  }
  cap.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  const dome = add(group, cap, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false }), 0, CENTRE_Y, 0, { cast: false, receive: false });
  dome.raycast = () => {};

  // Brass rings round the dome.
  for (const [r, thick] of [[RIM, 0.2], [RIM + 0.42, 0.07]]) {
    const ring = add(group, new THREE.TorusGeometry(r, thick, 10, 120), mat("#d9a441", { metal: 0.85, rough: 0.28, emissive: "#5a3c0c" }), 0, CEILING - 0.05, 0, { cast: false });
    ring.rotation.x = Math.PI / 2;
  }

  // Faint background stars.
  const background = [];
  for (let i = 0; i < 900; i++) {
    const r = Math.sqrt(Math.random()) * (RIM - 0.25), a = Math.random() * Math.PI * 2;
    background.push({ p: onDome(Math.cos(a) * r, Math.sin(a) * r), size: 1.5 + Math.random() ** 3 * 5, color: ["#ffffff", "#cfe0ff", "#ffe9bf"][i % 3] });
  }
  const bright = [];
  world.constellations = CONSTELLATIONS.map((c) => {
    // Turn each picture so that its top points towards the middle of the dome.
    const [cx, cz] = c.at, angle = Math.atan2(cx, -cz);
    const place = ([x, y]) => {
      const lx = x * c.size, lz = -y * c.size;
      return [cx + lx * Math.cos(angle) - lz * Math.sin(angle), cz + lx * Math.sin(angle) + lz * Math.cos(angle)];
    };
    const flat = c.stars.map((s) => place(s));
    flat.forEach(([x, z], i) => bright.push({ p: onDome(x, z, 0.12), size: 7 + c.stars[i][2] * 4.5, color: c.name.startsWith("Scorp") && i === 3 ? "#ff9b7a" : "#fff3cf" }));
    const segments = [];
    for (const [a, b] of c.lines) {
      for (let i = 0; i < 10; i++) {
        for (const t of [i / 10, (i + 1) / 10]) {
          const v = onDome(flat[a][0] + (flat[b][0] - flat[a][0]) * t, flat[a][1] + (flat[b][1] - flat[a][1]) * t, 0.1);
          segments.push(v.x, v.y, v.z);
        }
      }
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: "#f2c15c", transparent: true, opacity: 0.55, toneMapped: false }));
    lines.raycast = () => {};
    group.add(lines);

    const label = sign(c.name, { width: 2.2, height: 0.38, bg: "rgba(10,14,50,.72)" });
    const [lx, lz] = [cx * (1 + (c.size * 0.95) / Math.hypot(cx, cz)), cz * (1 + (c.size * 0.95) / Math.hypot(cx, cz))];
    const clamp = Math.min(1, (RIM - 1.45) / Math.hypot(lx, lz));
    label.position.copy(onDome(lx * clamp, lz * clamp, 0.35));
    label.lookAt(0, 2, 0);
    const resting = label.quaternion.clone(), restingAt = label.position.clone();
    const inward = 1 - (c.size * 0.95) / Math.hypot(cx, cz);
    const gazingAt = onDome(cx * inward, cz * inward, 0.35);
    group.add(label);

    const hit = add(group, new THREE.SphereGeometry(c.size * 0.9, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, 0, 0, { cast: false, receive: false });
    hit.position.copy(onDome(cx, cz, 0.5));
    hit.scale.y = 0.35;
    hit.lookAt(0, CENTRE_Y, 0); hit.rotateX(Math.PI / 2);
    const item = { ...c, lines, hit, label, resting, restingAt, gazingAt, centre: hit.position.clone() };
    usable(world, hit, c.name, () => world.showConstellation(item));
    return item;
  });

  const stars = [starField(background, ratio), starField(bright, ratio)];
  stars.forEach((s) => group.add(s));

  // A crescent moon.
  const moonAt = onDome(7.0, -4.4, 0.35);
  const moon = new THREE.Shape();
  moon.absarc(0, 0, 0.55, Math.PI * 0.42, Math.PI * 1.58, false);
  moon.absarc(0.3, 0, 0.55, Math.PI * 1.36, Math.PI * 0.64, true);
  const moonMesh = add(group, new THREE.ShapeGeometry(moon, 32), new THREE.MeshBasicMaterial({ color: "#ffeab0", side: THREE.DoubleSide, toneMapped: false }), moonAt.x, moonAt.y, moonAt.z, { cast: false });
  moonMesh.lookAt(0, 2, 0);
  glow(group, "#ffe3a0", 2.6, moonAt.x, moonAt.y - 0.1, moonAt.z, 0.35);

  let highlighted = null;
  world.highlight = (item) => { highlighted = item; };
  world.tick.push((dt, time) => {
    stars.forEach((s) => { s.material.uniforms.time.value = world.calm ? 0 : time; });
    for (const c of world.constellations) {
      c.lines.material.opacity = c === highlighted ? 1 : 0.55;
      // In the star view the names turn to face the reader the right way up.
      const gazing = world.controls?.state.mode === "stars";
      c.label.quaternion.copy(gazing ? world.camera.quaternion : c.resting);
      c.label.position.copy(gazing ? c.gazingAt : c.restingAt);
      c.label.material.depthTest = !gazing; // so the curve of the dome cannot cut a name in half
      c.label.renderOrder = gazing ? 5 : 0;
      c.label.scale.setScalar(gazing && world.camera.aspect < 1 ? 1.45 : 1); // bigger on a phone held upright
    }
  });
}
