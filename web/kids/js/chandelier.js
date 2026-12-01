// A three-tier brass chandelier with candles and cut-crystal drops.
import { THREE, add, mat, glow, cyl, ball, usable } from "./kit.js";

export function buildChandelier(world) {
  const root = new THREE.Group();
  root.position.set(0, 10.75, 0); // hangs from the top of the dome
  world.scene.add(root);
  const body = new THREE.Group();
  root.add(body);

  const brass = mat("#e0aa45", { metal: 0.9, rough: 0.22, emissive: "#4a2f08" });
  const wax = mat("#fff3da", { rough: 0.5, emissive: "#6a4a1c" });
  const flameMaterial = new THREE.MeshBasicMaterial({ color: "#ffd67a", toneMapped: false });
  const flames = [], halos = [], drops = [];

  // Chain
  for (let i = 0; i < 17; i++) {
    const link = add(body, new THREE.TorusGeometry(0.085, 0.022, 8, 16), brass, 0, -0.08 - i * 0.145, 0, { cast: false });
    link.scale.y = 1.25; link.rotation.y = (i % 2) * (Math.PI / 2);
  }

  cyl(body, 0.06, 0.06, 2.5, brass, 0, -3.65, 0, 12, { cast: false });
  ball(body, 0.2, brass, 0, -2.5, 0, { cast: false });
  ball(body, 0.28, brass, 0, -4.2, 0, { cast: false });

  const tiers = [{ y: -4.35, r: 1.75, n: 12 }, { y: -3.55, r: 1.08, n: 8 }, { y: -2.85, r: 0.58, n: 6 }];
  for (const [index, tier] of tiers.entries()) {
    const ring = add(body, new THREE.TorusGeometry(tier.r, 0.045, 10, 96), brass, 0, tier.y, 0, { cast: false });
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < tier.n; i++) {
      const a = (i / tier.n) * Math.PI * 2 + index * 0.3, x = Math.cos(a) * tier.r, z = Math.sin(a) * tier.r;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, tier.y + 0.05, 0), new THREE.Vector3(x * 0.55, tier.y - 0.55, z * 0.55), new THREE.Vector3(x, tier.y, z));
      add(body, new THREE.TubeGeometry(curve, 20, 0.028, 8), brass, 0, 0, 0, { cast: false });
      cyl(body, 0.12, 0.05, 0.08, brass, x, tier.y + 0.07, z, 14, { cast: false });
      cyl(body, 0.04, 0.04, 0.28, wax, x, tier.y + 0.24, z, 10, { cast: false });
      const flame = ball(body, 0.045, flameMaterial, x, tier.y + 0.45, z, { cast: false });
      flame.scale.y = 1.9; flames.push(flame);
      halos.push(glow(body, "#ffb74d", 0.62, x, tier.y + 0.45, z, 0.7));

      // A swag of beads to the next arm, and a pendant under each candle.
      const b = ((i + 1) / tier.n) * Math.PI * 2 + index * 0.3;
      const next = new THREE.Vector3(Math.cos(b) * tier.r, tier.y, Math.sin(b) * tier.r);
      for (let k = 1; k < 9; k++) {
        const t = k / 9;
        const p = new THREE.Vector3(x, tier.y, z).lerp(next, t);
        p.y -= Math.sin(Math.PI * t) * 0.3 + 0.03;
        drops.push({ p, s: 0.032 });
      }
      for (let k = 0; k < 3; k++) drops.push({ p: new THREE.Vector3(x, tier.y - 0.12 - k * 0.1, z), s: 0.028 });
      drops.push({ p: new THREE.Vector3(x, tier.y - 0.5, z), s: 0.085, tall: true });
    }
  }
  for (let k = 0; k < 26; k++) { // centre cascade
    const a = k * 2.4, r = 0.34 * (1 - k / 30);
    drops.push({ p: new THREE.Vector3(Math.cos(a) * r, -4.45 - k * 0.022, Math.sin(a) * r), s: 0.045, tall: k % 3 === 0 });
  }

  const crystalMaterial = new THREE.MeshStandardMaterial({ color: "#e8f6ff", metalness: 0.35, roughness: 0.05, transparent: true, opacity: 0.85, flatShading: true, emissive: "#8a6a38", emissiveIntensity: 0.45, envMapIntensity: 2.2 });
  const crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), crystalMaterial, drops.length);
  const dummy = new THREE.Object3D();
  drops.forEach((d, i) => {
    dummy.position.copy(d.p); dummy.scale.set(d.s, d.s * (d.tall ? 2.1 : 1.1), d.s); dummy.rotation.y = i; dummy.updateMatrix();
    crystals.setMatrixAt(i, dummy.matrix);
  });
  body.add(crystals);
  const orb = add(body, new THREE.IcosahedronGeometry(0.26, 1), crystalMaterial, 0, -5.15, 0, { cast: false });

  const sparkles = Array.from({ length: 14 }, (_, i) => {
    const d = drops[(i * 37) % drops.length];
    return glow(body, ["#ffffff", "#bfe6ff", "#ffd9f0"][i % 3], 0.3, d.p.x, d.p.y, d.p.z, 0);
  });
  const aura = glow(body, "#ffc66e", 5.2, 0, -3.8, 0, 0.28);

  const light = new THREE.PointLight("#ffd39a", 62, 34, 1.5);
  light.position.set(0, 5.6, 0);
  world.scene.add(light);

  const levels = [{ name: "bright", light: 62, scale: 1, sun: 1 }, { name: "cosy", light: 30, scale: 0.8, sun: 0.55 }, { name: "starry", light: 8, scale: 0.35, sun: 0.22 }];
  let level = 0;
  const hit = add(body, new THREE.CylinderGeometry(1.8, 1.8, 2.4, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, -3.8, 0, { cast: false, receive: false });
  usable(world, hit, "Chandelier: change the light", () => {
    level = (level + 1) % levels.length;
    world.setMood(levels[level].sun);
    world.say(`The room is now ${levels[level].name}.`);
    world.audio.chime();
  });

  world.tick.push((dt, time) => {
    const l = levels[level], t = world.calm ? 0 : time;
    root.rotation.z = Math.sin(t * 0.5) * 0.006;
    body.rotation.y = t * 0.025;
    light.intensity += (l.light * (1 + Math.sin(t * 7) * 0.012) - light.intensity) * Math.min(1, dt * 5);
    flames.forEach((f, i) => { f.scale.set(l.scale, 1.9 * l.scale * (1 + Math.sin(t * 9 + i * 1.7) * 0.12), l.scale); });
    halos.forEach((h, i) => h.scale.setScalar(0.62 * l.scale * (1 + Math.sin(t * 6 + i) * 0.07)));
    aura.material.opacity = 0.28 * l.scale;
    sparkles.forEach((s, i) => { s.material.opacity = Math.max(0, Math.sin(t * 1.7 + i * 2.2)) ** 12; });
    orb.rotation.y = -t * 0.3;
  });
}
