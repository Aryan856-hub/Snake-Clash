import * as THREE from 'three';
import { clamp, rand, TAU } from './utils.js';

/**
 * Lightweight VFX: instanced additive particles + pooled expanding rings.
 */
export class Effects {
  constructor(scene, maxParticles = 650) {
    this.scene = scene;
    this.max = maxParticles;
    this.particles = [];
    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();

    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    scene.add(this.mesh);

    // Ring pool
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 72);
    for (let i = 0; i < 12; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, rMat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.rings.push({
        mesh,
        mat: rMat,
        active: false,
        life: 0,
        duration: 0.6,
        startScale: 1,
        maxScale: 10,
        y: 0.15,
      });
    }
  }

  /** Radial pop of glowing shards. */
  burst(x, y, z, color, count = 12, opts = {}) {
    const c = color && color.isColor ? color : new THREE.Color(color ?? 0xffffff);
    const speedMin = opts.speedMin ?? 2.0;
    const speedMax = opts.speedMax ?? 7.5;
    const sizeMin = opts.sizeMin ?? 0.07;
    const sizeMax = opts.sizeMax ?? 0.19;
    const lifeMin = opts.lifeMin ?? 0.35;
    const lifeMax = opts.lifeMax ?? 0.85;
    const upMin = opts.upMin ?? 0.5;
    const upMax = opts.upMax ?? 4.5;
    const gravity = opts.gravity ?? 9.0;
    const drag = opts.drag ?? 1.4;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.max) this.particles.shift();
      const a = rand(0, TAU);
      const sp = rand(speedMin, speedMax);
      const life = rand(lifeMin, lifeMax);
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * sp,
        vy: rand(upMin, upMax),
        vz: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: rand(sizeMin, sizeMax),
        gravity,
        drag,
        color: c.clone(),
        spin: rand(-6, 6),
        rot: rand(0, TAU),
      });
    }
  }

  /** Small engine-like trail behind boosting snakes. */
  trail(x, y, z, color, count = 1) {
    this.burst(x, y, z, color, count, {
      speedMin: 0.2,
      speedMax: 1.6,
      sizeMin: 0.06,
      sizeMax: 0.15,
      lifeMin: 0.22,
      lifeMax: 0.5,
      upMin: 0.1,
      upMax: 1.0,
      gravity: -0.8,
      drag: 1.8,
    });
  }

  /** Horizontal shockwave ring. */
  ring(x, z, color, opts = {}) {
    const slot = this.rings.find((r) => !r.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.duration = opts.duration ?? 0.62;
    slot.startScale = opts.startScale ?? 0.6;
    slot.maxScale = opts.maxScale ?? 11;
    slot.y = opts.y ?? 0.16;
    slot.mesh.position.set(x, slot.y, z);
    slot.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mat.color.set(opts.color ?? color ?? 0xffffff);
    slot.mat.opacity = 0.95;
    slot.mesh.visible = true;
  }

  update(dt) {
    // Particles
    const dummy = this._dummy;
    let write = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.y < 0.07) {
        p.y = 0.07;
        p.vy = Math.abs(p.vy) * 0.32;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      if (write !== i) this.particles[write] = p;
      const k = clamp(p.life / p.maxLife, 0, 1);
      const s = p.size * (0.35 + 0.65 * k) * (0.75 + 0.25 * Math.sin(p.life * 30 + p.rot));
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rot, p.rot * 0.7, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(write, dummy.matrix);
      this._tmpColor.copy(p.color);
      // fade toward white-hot as they die
      this._tmpColor.lerp(new THREE.Color(1, 1, 1), (1 - k) * 0.3);
      this.mesh.setColorAt(write, this._tmpColor);
      write++;
    }
    this.particles.length = write;
    this.mesh.count = write;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    // Rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      const t = clamp(r.life / r.duration, 0, 1);
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - t, 3);
      const scale = r.startScale + (r.maxScale - r.startScale) * e;
      r.mesh.scale.setScalar(scale);
      r.mat.opacity = Math.pow(1 - t, 1.5) * 0.95;
    }
  }

  clear() {
    this.particles.length = 0;
    this.mesh.count = 0;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
      r.mat.opacity = 0;
    }
  }
}
