// Shared building blocks for the 3D room.
import * as THREE from "../../vendor/three.module.min.js";

export { THREE };

export const EYE = 2.15;

export function canvasTexture(width, height, draw, { repeat, anisotropy = 4 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

const materials = new Map();
export function mat(color, { rough = 0.75, metal = 0, emissive, glow = 1, ...rest } = {}) {
  const key = JSON.stringify([color, rough, metal, emissive, glow, rest]);
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal, emissive: emissive ?? 0x000000, emissiveIntensity: glow, ...rest,
    }));
  }
  return materials.get(key);
}

export function add(parent, geometry, material, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

export const box = (parent, w, h, d, material, x, y, z, o) => add(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z, o);
export const cyl = (parent, top, bottom, h, material, x, y, z, seg = 20, o) => add(parent, new THREE.CylinderGeometry(top, bottom, h, seg), material, x, y, z, o);
export const ball = (parent, r, material, x, y, z, o) => add(parent, new THREE.SphereGeometry(r, 20, 14), material, x, y, z, o);

let glowMap;
export function glow(parent, color, size, x, y, z, opacity = 0.8) {
  glowMap ||= canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sprite.scale.set(size, size, 1); sprite.position.set(x, y, z);
  sprite.raycast = () => {};
  parent.add(sprite);
  return sprite;
}

/** A floating or wall sign with text. Returns a mesh facing +z. */
export function sign(text, { width = 3, height = 0.6, bg = "#2a1b12", fg = "#ffe7b0", sub } = {}) {
  const px = 220;
  const texture = canvasTexture(Math.round(width * px), Math.round(height * px), (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(3, 3, w - 6, h - 6, h * 0.28); ctx.fill();
    ctx.strokeStyle = "#f2b441"; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let size = h * (sub ? 0.42 : 0.52);
    do { ctx.font = `600 ${size}px Fredoka, sans-serif`; size -= 2; } while (ctx.measureText(text).width > w * 0.9 && size > 10);
    ctx.fillText(text, w / 2, sub ? h * 0.38 : h * 0.54);
    if (sub) { ctx.font = `600 ${h * 0.22}px Nunito, sans-serif`; ctx.fillText(sub, w / 2, h * 0.74, w * 0.92); }
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
  return mesh;
}

/** Mark an object (and its children) as something the player can use. */
export function usable(world, object, label, use) {
  object.userData.action = { label, use };
  world.targets.push(object);
  return object;
}

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
