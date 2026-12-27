import * as THREE from 'three';
import { ARENA_RADIUS } from '../data/stages.js';
import { clamp, rand, TAU } from './utils.js';

export const FOOD_TYPES = {
  common: { key: 'common', value: 1, radius: 0.27, color: 0x5ffbf1, weight: 0.74 },
  rare: { key: 'rare', value: 2, radius: 0.345, color: 0xff5bd8, weight: 0.21 },
  gold: { key: 'gold', value: 5, radius: 0.44, color: 0xffd447, weight: 0.05 },
};

const DROP_WEIGHTS = { common: 0.16, rare: 0.7, gold: 0.14 };
const MAX_INSTANCES = 480;
const SPAWN_RADIUS = ARENA_RADIUS - 3.6;

export function pickFoodType(weights = null) {
  const w = weights || {
    common: FOOD_TYPES.common.weight,
    rare: FOOD_TYPES.rare.weight,
    gold: FOOD_TYPES.gold.weight,
  };
  const total = w.common + w.rare + w.gold;
  let r = Math.random() * total;
  if ((r -= w.common) < 0) return 'common';
  if ((r -= w.rare) < 0) return 'rare';
  return 'gold';
}

/**
 * Instanced food field: three draw calls for hundreds of glowing orbs.
 */
export class FoodManager {
  constructor(scene) {
    this.scene = scene;
    this.foods = [];
    this.pending = [];
    this.density = 140;
    this.clearCheck = null;
    this.time = 0;
    this.max = MAX_INSTANCES;

    const coreGeo = new THREE.IcosahedronGeometry(1, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      roughness: 0.14,
      metalness: 0.18,
      envMapIntensity: 1.5,
      emissive: 0xffffff,
      emissiveIntensity: 0.1,
    });
    this.core = new THREE.InstancedMesh(coreGeo, coreMat, MAX_INSTANCES);
    this.core.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.core.frustumCulled = false;
    this.core.count = 0;
    scene.add(this.core);

    const glowGeo = new THREE.SphereGeometry(1, 14, 10);
    const glowMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.glow = new THREE.InstancedMesh(glowGeo, glowMat, MAX_INSTANCES);
    this.glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glow.frustumCulled = false;
    this.glow.count = 0;
    this.glow.renderOrder = 3;
    scene.add(this.glow);

    const haloGeo = new THREE.TorusGeometry(1, 0.05, 6, 30);
    const haloMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.halo = new THREE.InstancedMesh(haloGeo, haloMat, MAX_INSTANCES);
    this.halo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.halo.frustumCulled = false;
    this.halo.count = 0;
    this.halo.renderOrder = 4;
    scene.add(this.halo);

    this._dummy = new THREE.Object3D();
  }

  reset(density, clearCheck) {
    this.density = Math.max(30, density || 140);
    this.clearCheck = clearCheck || null;
    this.foods.length = 0;
    this.pending.length = 0;
    for (let i = 0; i < this.density; i++) {
      this._spawnRandom(true);
    }
    this.sync(this.time);
  }

  _spawnRandom(initial = false) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const a = rand(0, TAU);
      const r = Math.sqrt(Math.random()) * SPAWN_RADIUS;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (this.clearCheck && !this.clearCheck(x, z, 2.4)) continue;
      return this.addFood(x, z, pickFoodType(), initial ? rand(0.1, 1.2) : 0);
    }
    // Fallback: spawn in the centre ring if the arena is unusually crowded
    const a = rand(0, TAU);
    return this.addFood(Math.cos(a) * 18, Math.sin(a) * 18, pickFoodType(), initial ? rand(0.1, 1.2) : 0);
  }

  addFood(x, z, kind = 'common', age = 0) {
    if (this.foods.length >= this.max) return null;
    const def = FOOD_TYPES[kind] || FOOD_TYPES.common;
    const f = {
      x,
      z,
      kind: def.key,
      value: def.value,
      radius: def.radius,
      color: new THREE.Color(def.color),
      phase: rand(0, TAU),
      age,
      dead: false,
    };
    this.foods.push(f);
    return f;
  }

  addDrop(x, z, kind = null) {
    const k = kind || pickFoodType(DROP_WEIGHTS);
    // small random scatter around the drop point
    const a = rand(0, TAU);
    const r = rand(0.1, 0.65);
    return this.addFood(x + Math.cos(a) * r, z + Math.sin(a) * r, k, 0);
  }

  queueRespawn(delay = 1.4) {
    if (this.pending.length < this.density * 2) this.pending.push(delay);
  }

  /** Removes a food by index and schedules a replacement. */
  consumeAt(index) {
    const food = this.foods[index];
    if (!food) return null;
    food.dead = true;
    this.foods.splice(index, 1);
    this.queueRespawn(rand(0.9, 2.0));
    return food;
  }

  update(dt, time, density = this.density) {
    this.time = time;
    this.density = density;
    for (let i = 0; i < this.pending.length; i++) {
      this.pending[i] -= dt;
      if (this.pending[i] <= 0) {
        if (this.foods.length < density) {
          if (this._spawnRandom(false)) {
            this.pending.splice(i, 1);
            i--;
            continue;
          }
          this.pending[i] = 0.15;
        } else {
          this.pending[i] = 0;
        }
      }
    }
    for (const f of this.foods) f.age += dt;
    this.sync(time);
  }

  sync(time) {
    const count = Math.min(this.foods.length, this.max);
    const dummy = this._dummy;
    this.core.count = count;
    this.glow.count = count;
    this.halo.count = count;

    for (let i = 0; i < count; i++) {
      const f = this.foods[i];
      const popT = clamp(f.age / 0.32, 0, 1);
      const bounce = 1 + 0.38 * Math.sin(popT * Math.PI);
      const r = f.radius * popT * bounce;
      const bob = Math.sin(time * 2.1 + f.phase) * 0.12;
      const y = 0.62 + bob;
      const pulse = 1 + 0.08 * Math.sin(time * 3.2 + f.phase);

      // Core gem
      dummy.position.set(f.x, y, f.z);
      dummy.rotation.set(time * 0.8 + f.phase, time * 1.35 + f.phase, 0);
      dummy.scale.set(r, r, r);
      dummy.updateMatrix();
      this.core.setMatrixAt(i, dummy.matrix);
      this.core.setColorAt(i, f.color);

      // Additive glow
      dummy.position.set(f.x, y, f.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(r * 2.25 * pulse);
      dummy.updateMatrix();
      this.glow.setMatrixAt(i, dummy.matrix);
      this.glow.setColorAt(i, f.color);

      // Orbiting energy ring
      dummy.position.set(f.x, 0.42 + bob * 0.25, f.z);
      dummy.rotation.set(Math.PI / 2 + Math.sin(time * 1.7 + f.phase) * 0.26, time * 0.7 + f.phase, 0.2);
      dummy.scale.setScalar(r * 1.6 * pulse);
      dummy.updateMatrix();
      this.halo.setMatrixAt(i, dummy.matrix);
      this.halo.setColorAt(i, f.color);
    }

    this.core.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
    this.halo.instanceMatrix.needsUpdate = true;
    if (this.core.instanceColor) this.core.instanceColor.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
    if (this.halo.instanceColor) this.halo.instanceColor.needsUpdate = true;
  }
}
