import * as THREE from 'three';

export const TAU = Math.PI * 2;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Signed shortest difference from angle b to angle a (a - b) in (-PI, PI]. */
export function angleDelta(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Frame-rate independent smoothing factor. */
export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

export function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function formatNumber(n) {
  return Math.round(n).toLocaleString('en-US');
}

export function cssHex(hex) {
  return `#${Number(hex).toString(16).padStart(6, '0')}`;
}

let _glowTexture = null;
export function getGlowTexture() {
  if (_glowTexture) return _glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _glowTexture = new THREE.CanvasTexture(c);
  _glowTexture.colorSpace = THREE.SRGBColorSpace;
  return _glowTexture;
}

/** Creates a crisp billboard pill label (YOU / BOSS). */
export function makeLabelSprite(text, opts = {}) {
  const {
    bg = 'rgba(5, 22, 34, 0.82)',
    border = '#5ffbf1',
    color = '#eaffff',
    fontSize = 58,
    worldHeight = 1.15,
    font = 'Bungee',
  } = opts;
  const padX = 34;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${fontSize}px ${font}, "Arial Black", sans-serif`;
  const textW = Math.ceil(ctx.measureText(text).width);
  const w = textW + padX * 2;
  const h = fontSize + 42;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  // pill
  const r = h / 2;
  g.beginPath();
  g.moveTo(r, 2);
  g.lineTo(w - r, 2);
  g.arc(w - r, h / 2, r - 2, -Math.PI / 2, Math.PI / 2);
  g.lineTo(r, h - 2);
  g.arc(r, h / 2, r - 2, Math.PI / 2, Math.PI * 1.5);
  g.closePath();
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = border;
  g.stroke();
  g.font = `${fontSize}px ${font}, "Arial Black", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.shadowColor = border;
  g.shadowBlur = 14;
  g.fillText(text, w / 2, h / 2 + 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set((w / h) * worldHeight, worldHeight, 1);
  sprite.renderOrder = 20;
  sprite.userData.isLabel = true;
  sprite.userData.texture = tex;
  return sprite;
}
