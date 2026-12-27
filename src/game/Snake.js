import * as THREE from 'three';
import { angleDelta, clamp, damp, makeLabelSprite } from './utils.js';

export const PATH_STEP = 0.27;
export const BODY_Y = 0.5;
// 1100 rings is enough spine for a single snake to swallow every other snake and
// all the food in the arena (≈700 length), so length and drawn body never diverge.
const MAX_PATH = 1100;
const RADIAL = 10;
const RING_VERTS = RADIAL + 1;
export const START_LENGTH = 4;
/** Spine length (world units) = PATH_BASE + length * LENGTH_SCALE. */
export const PATH_BASE = 2.0;
export const LENGTH_SCALE = 0.42;
const MAX_LENGTH = (MAX_PATH * PATH_STEP - PATH_BASE) / LENGTH_SCALE;
/** Head-on: a snake must out-size the other by at least this much (length units) to swallow it. */
export const EAT_SIZE_GAP = 0.5;

// Shared geometries (created lazily so document is ready)
let GEO = null;
function geometries() {
  if (GEO) return GEO;
  GEO = {
    head: new THREE.SphereGeometry(1, 28, 20),
    eyeWhite: new THREE.SphereGeometry(1, 16, 12),
    pupil: new THREE.SphereGeometry(1, 12, 10),
    glint: new THREE.SphereGeometry(1, 8, 6),
    box: new THREE.BoxGeometry(1, 1, 1),
    crownBand: new THREE.CylinderGeometry(1, 1.05, 1, 14, 1, true),
    spike: new THREE.ConeGeometry(1, 1, 6),
    jewel: new THREE.SphereGeometry(1, 10, 8),
  };
  return GEO;
}

let SHARED = null;
function sharedMaterials() {
  if (SHARED) return SHARED;
  SHARED = {
    eyeWhite: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 0.25,
    }),
    pupil: new THREE.MeshStandardMaterial({ color: 0x080a14, roughness: 0.1, metalness: 0.2 }),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    tongue: new THREE.MeshStandardMaterial({
      color: 0xff4d7d,
      roughness: 0.4,
      emissive: 0xff2d6a,
      emissiveIntensity: 0.35,
    }),
    crownGold: new THREE.MeshStandardMaterial({
      color: 0xffd166,
      roughness: 0.22,
      metalness: 0.85,
      emissive: 0xffb703,
      emissiveIntensity: 0.35,
      envMapIntensity: 1.6,
      side: THREE.DoubleSide,
    }),
    crownJewel: new THREE.MeshStandardMaterial({
      color: 0xff3b6b,
      roughness: 0.12,
      metalness: 0.3,
      emissive: 0xff2a5c,
      emissiveIntensity: 0.8,
    }),
  };
  return SHARED;
}

function createTubeGeometry() {
  const geo = new THREE.BufferGeometry();
  const vertCount = MAX_PATH * RING_VERTS;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices = new Uint32Array((MAX_PATH - 1) * RADIAL * 6);
  let ptr = 0;
  for (let i = 0; i < MAX_PATH - 1; i++) {
    for (let j = 0; j < RADIAL; j++) {
      const a = i * RING_VERTS + j;
      const b = (i + 1) * RING_VERTS + j;
      const c = a + 1;
      const d = b + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
      indices[ptr++] = b;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 400);
  geo.setDrawRange(0, 0);
  return geo;
}

/**
 * A single snake: smooth controllable path, procedural tube body, expressive head,
 * boost energy and cosmetic skin. Movement + rendering only — AI and rules live elsewhere.
 */
export class Snake {
  constructor(opts) {
    const {
      scene,
      id = 'snake',
      name = 'Snake',
      isPlayer = false,
      isBoss = false,
      skin,
      x = 0,
      z = 0,
      heading = 0,
      length = START_LENGTH,
      baseSpeed = 10,
      turnRate = 4.2,
      boostFactor = 1.62,
      girth = 1,
      labelText = null,
      labelStyle = null,
      boostDrain = 0.3,
      boostRegen = 0.16,
    } = opts;

    this.scene = scene;
    this.id = id;
    this.name = name;
    this.isPlayer = !!isPlayer;
    this.isBoss = !!isBoss;
    this.skin = skin;
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.desiredHeading = heading;
    this.baseSpeed = baseSpeed;
    this.turnRate = turnRate;
    this.boostFactor = boostFactor;
    this.boostDrain = boostDrain;
    this.boostRegen = boostRegen;
    this.girth = girth;
    this.radius = 0.44 * girth;
    this.bodyRadius = this.radius;
    this.headRadius = this.radius * 1.18;

    this.length = length;
    this.score = 0;
    this.foodCollected = 0;
    this.kills = 0;
    this.alive = true;
    this.aliveTime = 0;
    this.isBoosting = false;
    this.boostEnergy = opts.boostEnergy ?? 1;
    this.turnDelta = 0;
    this.turnVisual = 0;
    this.phase = Math.random() * Math.PI * 2;

    this.colorPrimary = new THREE.Color(skin.primary);
    this.colorSecondary = new THREE.Color(skin.secondary);
    this.colorAccent = new THREE.Color(skin.accent);
    this.colorGlow = new THREE.Color(skin.glow);

    // path points, index 0 = head -> last = tail
    this.path = [];
    this.pathLength = 0;
    this._initPath();

    this._buildMesh(labelText, labelStyle);
    this.syncMesh(0);
  }

  get targetPathLength() {
    return PATH_BASE + this.length * LENGTH_SCALE;
  }

  _initPath() {
    const total = this.targetPathLength;
    const n = Math.max(2, Math.ceil(total / PATH_STEP));
    const dirX = Math.sin(this.heading);
    const dirZ = Math.cos(this.heading);
    this.path = [];
    for (let i = 0; i <= n; i++) {
      const d = Math.min(total, i * PATH_STEP);
      this.path.push({ x: this.x - dirX * d, z: this.z - dirZ * d });
    }
    this.pathLength = 0;
    for (let i = 1; i < this.path.length; i++) {
      this.pathLength += Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].z - this.path[i - 1].z);
    }
  }

  _addPathPoint(nx, nz) {
    const from = this.path[0];
    const dx = nx - from.x;
    const dz = nz - from.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-5) return;
    const steps = Math.max(1, Math.ceil(d / PATH_STEP));
    // Unshift from the point nearest the old head to the new head so that the
    // final order is [newHead, ..., midpoint, oldHead].
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      this.path.unshift({ x: from.x + dx * t, z: from.z + dz * t });
    }
    this.pathLength += d;
    // Safety cap (should never be reached with normal lengths)
    while (this.path.length > MAX_PATH) {
      const a = this.path[this.path.length - 2];
      const b = this.path.pop();
      this.pathLength -= Math.hypot(b.x - a.x, b.z - a.z);
    }
  }

  _trimPath() {
    const target = this.targetPathLength;
    if (this.path.length < 2) return;
    while (this.path.length > 2) {
      const a = this.path[this.path.length - 2];
      const b = this.path[this.path.length - 1];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (this.pathLength - seg >= target - 1e-7) {
        this.path.pop();
        this.pathLength -= seg;
      } else {
        break;
      }
    }
    if (this.path.length >= 2) {
      const a = this.path[this.path.length - 2];
      const b = this.path[this.path.length - 1];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      const keep = target - (this.pathLength - seg);
      if (keep < seg - 1e-7) {
        const k = clamp(keep / seg, 0, 1);
        b.x = a.x + (b.x - a.x) * k;
        b.z = a.z + (b.z - a.z) * k;
        this.pathLength = this.pathLength - seg + seg * k;
      }
    }
  }

  _buildMesh(labelText, labelStyle) {
    const G = geometries();
    const S = sharedMaterials();
    const rs = this.radius;

    this.group = new THREE.Group();
    this.group.name = `snake-${this.id}`;
    this.scene.add(this.group);

    // ---- Body tube ----
    this.tubeGeo = createTubeGeometry();
    this.tubeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.1,
      envMapIntensity: 1.25,
      emissive: new THREE.Color(this.skin.glow),
      emissiveIntensity: 0,
    });
    this.tube = new THREE.Mesh(this.tubeGeo, this.tubeMat);
    this.tube.frustumCulled = false;
    this.tube.castShadow = true;
    this.tube.receiveShadow = false;
    this.group.add(this.tube);

    // ---- Head ----
    this.headGroup = new THREE.Group();
    this.headMat = new THREE.MeshStandardMaterial({
      color: this.skin.primary,
      roughness: 0.2,
      metalness: 0.08,
      envMapIntensity: 1.35,
      emissive: new THREE.Color(this.skin.glow),
      emissiveIntensity: 0.06,
    });
    this.headMesh = new THREE.Mesh(G.head, this.headMat);
    this.headMesh.scale.set(rs * 1.18, rs * 0.94, rs * 1.38);
    this.headMesh.castShadow = true;
    this.headGroup.add(this.headMesh);

    // Cheek / jaw pads add a friendly silhouette
    this.jawMat = new THREE.MeshStandardMaterial({
      color: this.skin.secondary,
      roughness: 0.35,
      metalness: 0.05,
      envMapIntensity: 1.0,
    });
    const jawL = new THREE.Mesh(G.head, this.jawMat);
    jawL.scale.set(rs * 0.34, rs * 0.26, rs * 0.48);
    jawL.position.set(-rs * 0.42, -rs * 0.24, rs * 0.66);
    const jawR = jawL.clone();
    jawR.position.x = rs * 0.42;
    this.headGroup.add(jawL, jawR);

    // Eyes
    const eyeX = rs * 0.56;
    const eyeY = rs * 0.42;
    const eyeZ = rs * 0.55;
    for (const side of [-1, 1]) {
      const white = new THREE.Mesh(G.eyeWhite, S.eyeWhite);
      white.position.set(side * eyeX, eyeY, eyeZ);
      white.scale.setScalar(rs * 0.33);
      this.headGroup.add(white);
      const pupil = new THREE.Mesh(G.pupil, S.pupil);
      pupil.position.set(side * (eyeX - rs * 0.045), eyeY + rs * 0.025, eyeZ + rs * 0.235);
      pupil.scale.set(rs * 0.175, rs * 0.235, rs * 0.105);
      this.headGroup.add(pupil);
      const glint = new THREE.Mesh(G.glint, S.glint);
      glint.position.set(side * (eyeX - rs * 0.01), eyeY + rs * 0.095, eyeZ + rs * 0.32);
      glint.scale.setScalar(rs * 0.055);
      this.headGroup.add(glint);
      // Brow gives rivals a determined look
      const brow = new THREE.Mesh(G.box, this.jawMat);
      brow.scale.set(rs * 0.36, rs * 0.08, rs * 0.16);
      brow.position.set(side * eyeX, eyeY + rs * 0.35, eyeZ + rs * 0.06);
      brow.rotation.z = side * -0.28;
      brow.rotation.x = -0.25;
      this.headGroup.add(brow);
    }

    // Nostrils
    for (const side of [-1, 1]) {
      const n = new THREE.Mesh(G.jewel, S.pupil);
      n.position.set(side * rs * 0.14, rs * 0.16, rs * 1.34);
      n.scale.setScalar(rs * 0.045);
      this.headGroup.add(n);
    }

    // Forked tongue
    this.tongue = new THREE.Group();
    for (const side of [-1, 1]) {
      const half = new THREE.Mesh(G.box, S.tongue);
      half.scale.set(rs * 0.055, rs * 0.04, rs * 0.42);
      half.position.set(side * rs * 0.055, 0, rs * 0.18);
      half.rotation.y = side * -0.24;
      this.tongue.add(half);
    }
    this.tongue.position.set(0, -rs * 0.16, rs * 1.36);
    this.headGroup.add(this.tongue);

    // Boss crown
    if (this.isBoss) {
      const crown = new THREE.Group();
      const band = new THREE.Mesh(G.crownBand, S.crownGold);
      band.scale.set(rs * 0.5, rs * 0.22, rs * 0.5);
      crown.add(band);
      const spikeCount = 6;
      for (let i = 0; i < spikeCount; i++) {
        const a = (i / spikeCount) * Math.PI * 2;
        const spike = new THREE.Mesh(G.spike, S.crownGold);
        spike.scale.set(rs * 0.13, rs * 0.42, rs * 0.13);
        spike.position.set(Math.cos(a) * rs * 0.43, rs * 0.3, Math.sin(a) * rs * 0.43);
        crown.add(spike);
        if (i % 2 === 0) {
          const jewel = new THREE.Mesh(G.jewel, S.crownJewel);
          jewel.position.set(Math.cos(a) * rs * 0.53, rs * 0.02, Math.sin(a) * rs * 0.53);
          jewel.scale.setScalar(rs * 0.09);
          crown.add(jewel);
        }
      }
      crown.position.set(0, rs * 0.86, -rs * 0.15);
      crown.rotation.x = -0.12;
      this.headGroup.add(crown);
      this.crown = crown;
    }

    this.group.add(this.headGroup);

    // Floating pill label (YOU / BOSS)
    if (labelText) {
      this.label = makeLabelSprite(labelText, {
        bg: labelStyle?.bg || 'rgba(5, 22, 34, 0.84)',
        border: labelStyle?.border || '#5ffbf1',
        color: labelStyle?.color || '#eaffff',
        worldHeight: labelStyle?.height || 1.08,
      });
      this.labelBaseScale = this.label.scale.clone();
      this.group.add(this.label);
    } else {
      this.label = null;
    }
  }

  addFood(food) {
    const value = food.value || 1;
    this.length = Math.min(MAX_LENGTH, this.length + value);
    this.score += value * 10;
    this.foodCollected += 1;
  }

  /** Add size from chomping a rival's tail or swallowing a rival whole. */
  addLength(amount) {
    if (amount > 0) this.length = Math.min(MAX_LENGTH, this.length + amount);
  }

  /** World distance along the spine from the head to path point `index`. */
  arcToIndex(index) {
    const path = this.path;
    const last = Math.min(index, path.length - 1);
    let arc = 0;
    for (let i = 1; i <= last; i++) {
      arc += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    }
    return arc;
  }

  /** Point on the spine at world distance `arc` from the head (clamped to the body). */
  pathPointAtArc(arc) {
    const path = this.path;
    let remain = Math.max(0, arc);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (remain <= seg || i === path.length - 1) {
        const k = seg > 1e-6 ? clamp(remain / seg, 0, 1) : 0;
        return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
      }
      remain -= seg;
    }
    return { x: this.x, z: this.z };
  }

  /**
   * Chomp the tail off: keep only `keepArc` world units of spine behind the head
   * and shrink the snake's length to match. Returns the removed size (length units).
   */
  severTail(keepArc) {
    const path = this.path;
    const oldLength = this.length;
    if (path.length < 2) return 0;
    const keep = clamp(keepArc, 0, this.pathLength);
    let arc = 0;
    let cut = path.length - 1;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (arc + seg >= keep) {
        const k = seg > 1e-6 ? clamp((keep - arc) / seg, 0, 1) : 0;
        path[i] = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
        cut = i;
        break;
      }
      arc += seg;
    }
    const nextLen = Math.max(2, Math.min(path.length, cut + 1));
    if (path.length > nextLen) path.length = nextLen;
    this.pathLength = keep;
    this.length = Math.max(0, (keep - PATH_BASE) / LENGTH_SCALE);
    return Math.max(0, oldLength - this.length);
  }

  updateBoost(dt, want) {
    if (!this.alive) {
      this.isBoosting = false;
      return;
    }
    if (want && this.boostEnergy > 0 && (this.isBoosting || this.boostEnergy > 0.1)) {
      this.isBoosting = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - this.boostDrain * dt);
      if (this.boostEnergy <= 0) this.isBoosting = false;
    } else {
      this.isBoosting = false;
      this.boostEnergy = Math.min(1, this.boostEnergy + this.boostRegen * dt);
    }
  }

  getCurrentSpeed() {
    let s = this.baseSpeed;
    if (this.isBoosting) s *= this.boostFactor;
    s *= 1 - Math.min(0.08, Math.max(0, this.length - 8) * 0.0015);
    return s;
  }

  updateMotion(dt) {
    if (!this.alive) return;
    const diff = angleDelta(this.desiredHeading, this.heading);
    const maxTurn = this.turnRate * (this.isBoosting ? 0.9 : 1.0);
    const step = clamp(diff, -maxTurn * dt, maxTurn * dt);
    this.heading += step;
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;
    this.turnDelta = step / Math.max(dt, 1e-4);
    const speed = this.getCurrentSpeed();
    this.x += Math.sin(this.heading) * speed * dt;
    this.z += Math.cos(this.heading) * speed * dt;
    this._addPathPoint(this.x, this.z);
    this._trimPath();
    this.aliveTime += dt;
  }

  /** Update the procedural geometry, head pose and animations. */
  syncMesh(time, dt = 0.016) {
    if (!this.alive) return;
    const n = this.path.length;
    if (n < 2) return;
    const pos = this.tubeGeo.attributes.position.array;
    const nor = this.tubeGeo.attributes.normal.array;
    const col = this.tubeGeo.attributes.color.array;
    const totalLen = Math.max(0.001, this.pathLength);
    const rBase = this.radius;
    const cp = this.colorPrimary;
    const cs = this.colorSecondary;
    const ca = this.colorAccent;
    const BAND = 2.35;

    let arc = 0;
    for (let i = 0; i < n; i++) {
      const p = this.path[i];
      if (i > 0) {
        const prev = this.path[i - 1];
        arc += Math.hypot(p.x - prev.x, p.z - prev.z);
      }
      // Tangent pointing head -> tail
      let ax, az;
      if (i === 0 || i >= n - 1) {
        const a = this.path[i === 0 ? 0 : n - 2];
        const b = this.path[i === 0 ? 1 : n - 1];
        ax = b.x - a.x;
        az = b.z - a.z;
      } else {
        ax = this.path[i + 1].x - this.path[i - 1].x;
        az = this.path[i + 1].z - this.path[i - 1].z;
      }
      const al = Math.hypot(ax, az) || 1;
      const tx = ax / al;
      const tz = az / al;
      // right vector = up × T  => (tz, 0, -tx)
      const rx = tz;
      const rz = -tx;

      const s = arc / totalLen;
      let taper = 1;
      if (s > 0.78) {
        const t = (s - 0.78) / 0.22;
        taper = 1 - t * t * (3 - 2 * t) * 0.88;
      }
      const neck = 1.02 + 0.06 * Math.max(0, 1 - arc / 0.9);
      const r = rBase * neck * taper * (1 + 0.032 * Math.sin(arc * 2.7 + this.phase));

      // Banded skin colours
      const bp = (((arc + 0.5 * BAND) % BAND) + BAND) % BAND / BAND;
      let cr, cg, cb;
      if (bp < 0.5) {
        cr = cs.r;
        cg = cs.g;
        cb = cs.b;
      } else {
        cr = cp.r;
        cg = cp.g;
        cb = cp.b;
      }
      if (bp > 0.45 && bp < 0.55) {
        // thin luminous accent ring between bands
        cr = ca.r;
        cg = ca.g;
        cb = ca.b;
      }

      const baseIdx = i * RING_VERTS;
      for (let j = 0; j < RING_VERTS; j++) {
        const a = (j / RADIAL) * Math.PI * 2;
        const c = Math.cos(a);
        const s2 = Math.sin(a);
        const nx = rx * c;
        const ny = s2;
        const nz = rz * c;
        const idx = (baseIdx + j) * 3;
        pos[idx] = p.x + nx * r;
        pos[idx + 1] = BODY_Y + ny * r;
        pos[idx + 2] = p.z + nz * r;
        nor[idx] = nx;
        nor[idx + 1] = ny;
        nor[idx + 2] = nz;
        col[idx] = cr;
        col[idx + 1] = cg;
        col[idx + 2] = cb;
      }
    }
    this.tubeGeo.attributes.position.needsUpdate = true;
    this.tubeGeo.attributes.normal.needsUpdate = true;
    this.tubeGeo.attributes.color.needsUpdate = true;
    this.tubeGeo.setDrawRange(0, (n - 1) * RADIAL * 6);

    // Boost glow
    const boostGlow = this.isBoosting ? 0.42 + 0.15 * Math.sin(time * 22 + this.phase) : 0;
    this.tubeMat.emissiveIntensity = damp(this.tubeMat.emissiveIntensity, boostGlow, 10, dt);
    this.headMat.emissiveIntensity = damp(
      this.headMat.emissiveIntensity,
      this.isBoosting ? 0.55 : 0.06,
      10,
      dt,
    );

    // Head pose & secondary motion
    const bob = Math.sin(time * 4.2 + this.phase) * (this.isBoosting ? 0.038 : 0.018);
    this.headGroup.position.set(this.x, BODY_Y + 0.015 + bob, this.z);
    const targetRoll = clamp(this.turnDelta * 0.07, -0.26, 0.26);
    this.turnVisual = damp(this.turnVisual, targetRoll, 9, dt);
    this.headGroup.rotation.set(this.isBoosting ? 0.08 : 0, this.heading, -this.turnVisual);

    const flick = Math.sin(time * 5.5 + this.phase) > 0.55 || (this.isBoosting && Math.sin(time * 16) > -0.2);
    this.tongue.visible = flick;
    if (flick) {
      const k = 0.85 + 0.22 * Math.sin(time * 19 + this.phase);
      this.tongue.scale.set(1, 1, k);
      this.tongue.position.z = this.radius * (1.36 + 0.1 * k);
    }

    if (this.crown) {
      this.crown.rotation.y = Math.sin(time * 1.4 + this.phase) * 0.08;
    }

    if (this.label) {
      this.label.position.set(this.x, 2.35 + bob * 1.6 + Math.sin(time * 2.3 + this.phase) * 0.06, this.z);
    }
  }

  /** Remove from scene and dispose per-instance GPU resources. */
  destroy() {
    this.scene.remove(this.group);
    this.tubeGeo.dispose();
    this.tubeMat.dispose();
    this.headMat.dispose();
    this.jawMat.dispose();
    if (this.label) {
      if (this.label.material.map) this.label.material.map.dispose();
      this.label.material.dispose();
    }
    this.alive = false;
  }
}
