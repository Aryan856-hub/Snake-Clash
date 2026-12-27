import * as THREE from 'three';
import { ARENA_RADIUS, getObjectiveInfo, getRivalCount } from '../data/stages.js';
import { SKINS, getSkin } from '../data/skins.js';
import { Environment } from './environment.js';
import { FoodManager } from './Food.js';
import { Effects } from './Effects.js';
import { Snake, BODY_Y, START_LENGTH, PATH_BASE, LENGTH_SCALE, EAT_SIZE_GAP } from './Snake.js';
import { initAI, updateAI, aiWantsBoost, buildBodySamples } from './ai.js';
import { angleDelta, clamp, damp, rand, randInt, shuffle, lerp, TAU } from './utils.js';

const KILL_RADIUS = ARENA_RADIUS - 0.9;
// Bite rules
const MIN_BODY_LENGTH = 3.0; // smallest a snake can be chomped down to (keeps its head + a stub)
const BITE_COOLDOWN = 0.25; // a single head can land at most one bite per quarter second
const BITE_GRACE = 0.55; // a freshly chomped tail cannot be bitten again for a moment
const RIVAL_NAMES = [
  'Viper',
  'Cobra',
  'Mamba',
  'Krait',
  'Python',
  'Boa',
  'Rattler',
  'Adder',
  'Taipan',
  'Sidewinder',
  'Copperhead',
  'Basilisk',
  'Anaconda',
  'Asp',
  'Lancehead',
  'Bushmaster',
  'Habu',
  'Fer-de-Lance',
];

const SHOWCASE_LENGTH_CAP = 24;

export class Game {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
    this.camera.position.set(0, 36, 66);
    this.camLook = new THREE.Vector3(0, 2, 0);

    this.environment = new Environment(this.scene, this.renderer);
    this.food = new FoodManager(this.scene);
    this.effects = new Effects(this.scene, 700);

    this.snakes = [];
    this.rivals = [];
    this.showcaseSnakes = [];
    this.player = null;
    this.boss = null;
    this.bodySamples = [];
    this.stage = null;
    this.state = 'boot';
    this._prePauseState = 'playing';
    this.time = 0;
    this.rawDt = 0.016;
    this.cameraMode = 'orbit';
    this.camFollow = { x: 0, z: 0 };
    this.shake = 0;
    this.endTime = 0;
    this.timeLimit = null;
    this.elapsed = 0;
    this.endRequested = null;
    this.result = null;
    this.deathInfo = null;
    this.bossDefeated = false;
    this.bossHp = 0;
    this.bossMaxHp = 0;
    this.rankHold = 0;
    this.goTimer = 0;
    this.countdown = 0;
    this.edgeWarning = false;
    this._hudTick = 0;

    this._raycaster = new THREE.Raycaster();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BODY_Y - 0.08));
    this._groundHit = new THREE.Vector3();

    this.input = {
      mode: 'idle',
      ndc: new THREE.Vector2(0, 0),
      pointerInside: false,
      keys: new Set(),
      keyDirX: 0,
      keyDirZ: 0,
      mouseDown: false,
      keyBoost: false,
      touchBoost: false,
      touch: { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0, mag: 0 },
    };

    this._clearCheck = (x, z, minDist = 2.4) => this._isFoodSpotClear(x, z, minDist);

    this._bindEvents();
    this._resize();
    this._initShowcase();

    this._lastTime = performance.now();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  // -------------------------------------------------------------------------
  // Setup helpers
  // -------------------------------------------------------------------------

  _bindEvents() {
    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);

    this._onPointerMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.input.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.input.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.input.pointerInside = true;
      if (e.pointerType === 'touch') {
        const t = this.input.touch;
        if (t.active && t.id === e.pointerId) {
          t.dx = e.clientX - t.ox;
          t.dy = e.clientY - t.oy;
          const len = Math.hypot(t.dx, t.dy);
          const maxLen = 62;
          if (len > maxLen) {
            t.dx = (t.dx / len) * maxLen;
            t.dy = (t.dy / len) * maxLen;
          }
          t.mag = Math.min(1, len / 46);
          this.callbacks.onJoystick?.({ active: true, ox: t.ox, oy: t.oy, dx: t.dx, dy: t.dy });
        }
        return;
      }
      if (this.state === 'playing' || this.state === 'countdown') {
        if (this.input.mode !== 'keyboard' || Math.hypot(e.movementX || 0, e.movementY || 0) > 0.5) {
          this.input.mode = 'mouse';
        }
      }
    };
    this.canvas.addEventListener('pointermove', this._onPointerMove);

    this._onPointerDown = (e) => {
      if (this.state !== 'playing' && this.state !== 'countdown') return;
      if (e.pointerType === 'touch') {
        if (this.input.touch.active) return;
        const t = this.input.touch;
        t.active = true;
        t.id = e.pointerId;
        t.ox = e.clientX;
        t.oy = e.clientY;
        t.dx = 0;
        t.dy = 0;
        t.mag = 0;
        this.input.mode = 'touch';
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
        this.callbacks.onJoystick?.({ active: true, ox: t.ox, oy: t.oy, dx: 0, dy: 0 });
        e.preventDefault();
      } else if (e.button === 0) {
        this.input.mouseDown = true;
        this.input.mode = 'mouse';
      }
    };
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this._onPointerUp = (e) => {
      if (e.pointerType === 'touch') {
        const t = this.input.touch;
        if (t.active && t.id === e.pointerId) {
          t.active = false;
          t.id = null;
          t.dx = 0;
          t.dy = 0;
          t.mag = 0;
          this.callbacks.onJoystick?.({ active: false });
        }
      } else {
        this.input.mouseDown = false;
      }
    };
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    this.canvas.addEventListener('lostpointercapture', this._onPointerUp);

    this._onKeyDown = (e) => {
      if (this.state !== 'playing' && this.state !== 'countdown') return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const code = e.code;
      const moveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
      if (moveKeys.includes(code)) {
        this.input.keys.add(code);
        this.input.mode = 'keyboard';
        e.preventDefault();
        return;
      }
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.input.keyBoost = true;
        e.preventDefault();
        return;
      }
      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        this.callbacks.onPauseRequest?.();
      }
    };
    this._onKeyUp = (e) => {
      this.input.keys.delete(e.code);
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.input.keyBoost = false;
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this._onBlur = () => {
      this._clearHeldInput();
      if (this.state === 'playing' || this.state === 'countdown') {
        this.callbacks.onAutoPause?.();
      }
    };
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._onBlur();
    });
  }

  _clearHeldInput() {
    this.input.keys.clear();
    this.input.mouseDown = false;
    this.input.keyBoost = false;
    this.input.touchBoost = false;
    this.input.touch.active = false;
    this.input.touch.id = null;
    this.callbacks.onJoystick?.({ active: false });
  }

  _resetInput() {
    this._clearHeldInput();
    this.input.mode = 'idle';
    this.input.keyDirX = 0;
    this.input.keyDirZ = 0;
    this.input.touch.dx = 0;
    this.input.touch.dy = 0;
    this.input.touch.mag = 0;
  }

  _resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------------------
  // Showcase / menu background
  // -------------------------------------------------------------------------

  _isFoodSpotClear(x, z, minDist = 2.4) {
    const list = this.snakes;
    for (let s = 0; s < list.length; s++) {
      const snake = list[s];
      if (!snake.alive) continue;
      const min = minDist + snake.headRadius;
      const hx = snake.x - x;
      const hz = snake.z - z;
      if (hx * hx + hz * hz < min * min) return false;
      const path = snake.path;
      const md2 = minDist * minDist;
      for (let i = 2; i < path.length; i += 2) {
        const dx = path[i].x - x;
        const dz = path[i].z - z;
        if (dx * dx + dz * dz < md2) return false;
      }
    }
    return true;
  }

  _clearArena() {
    for (const s of this.snakes) s.destroy();
    this.snakes = [];
    this.rivals = [];
    this.player = null;
    this.boss = null;
    this.showcaseSnakes = [];
    this.effects.clear();
  }

  _initShowcase(selectedSkinId = 'emerald') {
    this._clearArena();
    this.stage = null;
    this.player = null;
    this.boss = null;
    this.endRequested = null;
    this.result = null;
    this.state = 'menu';
    this.cameraMode = 'orbit';
    this.environment.applyTheme('ocean');

    const ids = [selectedSkinId, 'ember', 'frost', 'neon', 'royal', 'midnight'].filter(
      (v, i, a) => a.indexOf(v) === i && SKINS.some((s) => s.id === v),
    );
    const count = 5;
    const lengths = [10, 8, 12, 9, 11];
    const a0 = rand(0, TAU);
    for (let i = 0; i < count; i++) {
      const a = a0 + (i / count) * TAU + rand(-0.2, 0.2);
      const radius = 22 + rand(-2, 4);
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const heading = Math.atan2(-x, -z) + Math.PI / 2 + rand(-0.35, 0.35);
      const skin = getSkin(ids[i % ids.length]);
      const snake = new Snake({
        scene: this.scene,
        id: `show-${i}`,
        name: `Show${i}`,
        skin,
        x,
        z,
        heading,
        length: lengths[i % lengths.length],
        baseSpeed: rand(7.3, 8.5),
        turnRate: rand(3.1, 3.8),
        boostFactor: 1.28,
        girth: 1.0,
        boostEnergy: 0.6,
        boostDrain: 0.2,
        boostRegen: 0.14,
      });
      initAI(snake, { aggression: 0.15, skill: 0.55, huntRange: 0 });
      this.showcaseSnakes.push(snake);
      this.snakes.push(snake);
    }

    this.food.clearCheck = this._clearCheck;
    this.food.reset(150, this._clearCheck);
    // Pre-warm the paths so showcase snakes look natural immediately
    for (let step = 0; step < 30; step++) this._updateShowcase(0.05, true);
    this.food.sync(this.time);
  }

  _updateShowcase(dt, silent = false) {
    if (silent) this.time += dt;
    const ctx = {
      snakes: this.showcaseSnakes,
      foods: this.food.foods,
      arenaRadius: ARENA_RADIUS,
      player: null,
      bodySamples: this.bodySamples,
      time: this.time,
    };
    buildBodySamples(this.showcaseSnakes, this.bodySamples);
    for (const s of this.showcaseSnakes) {
      if (!s.alive) continue;
      updateAI(s, ctx, dt);
      s.updateBoost(dt, aiWantsBoost(s) && s.ai.mode !== 'food');
      s.updateMotion(dt);
      // Soft safety net so showcase snakes never leave the arena
      const r = Math.hypot(s.x, s.z);
      if (r > ARENA_RADIUS - 1.4) {
        const nx = -s.x / r;
        const nz = -s.z / r;
        s.desiredHeading = Math.atan2(nx, nz);
        s.x += nx * (r - (ARENA_RADIUS - 2.0));
        s.z += nz * (r - (ARENA_RADIUS - 2.0));
      }
      if (s.isBoosting) {
        s._trailAcc = (s._trailAcc || 0) + dt;
        if (s._trailAcc > 0.06) {
          s._trailAcc = 0;
          const p = s.path[Math.min(3, s.path.length - 1)];
          this.effects.trail(p.x, BODY_Y + 0.25, p.z, s.skin.glow, 1);
        }
      }
    }

    // Eat food
    if (!silent || true) {
      for (const s of this.showcaseSnakes) {
        if (!s.alive) continue;
        const reach = s.headRadius * 0.95;
        for (let i = this.food.foods.length - 1; i >= 0; i--) {
          const f = this.food.foods[i];
          if (f.dead) continue;
          const dx = s.x - f.x;
          const dz = s.z - f.z;
          const rr = reach + f.radius;
          if (dx * dx + dz * dz < rr * rr) {
            this.food.consumeAt(i);
            if (s.length < SHOWCASE_LENGTH_CAP) s.addFood(f);
            else s.score += f.value * 10;
            this.effects.burst(f.x, 0.7, f.z, f.color, 4, {
              speedMax: 3.5,
              upMax: 2.6,
              sizeMax: 0.1,
              lifeMax: 0.45,
            });
          }
        }
      }
    }

    if (!silent) {
      this.food.update(dt, this.time, 150);
      this.effects.update(dt);
      for (const s of this.showcaseSnakes) {
        if (s.alive) s.syncMesh(this.time, dt);
      }
    }
  }

  /** Return to the animated menu background. */
  showMenu(selectedSkinId = 'emerald') {
    this._initShowcase(selectedSkinId);
  }

  // -------------------------------------------------------------------------
  // Stage setup
  // -------------------------------------------------------------------------

  startStage(stage, save) {
    this._clearArena();
    this._resetInput();
    this.stage = stage;
    this.timeLimit = stage.timeLimit || null;
    this.elapsed = 0;
    this.goTimer = 0;
    this.countdown = 3.0;
    this.endRequested = null;
    this.result = null;
    this.deathInfo = null;
    this.bossDefeated = false;
    this.bossHp = 0;
    this.bossMaxHp = 0;
    this.rankHold = 0;
    this.edgeWarning = false;
    this.shake = 0;
    this.endTime = 0;
    this._hudTick = 0;
    this._biteFeedTime = -9;
    this._elimFeedTime = -9;
    this._clashFeedTime = -9;
    this.cameraMode = 'follow';
    this.environment.applyTheme(stage.theme || 'ocean');

    const playerSkin = getSkin(save?.selectedSkin || 'emerald');

    // ---- Player ----
    const player = new Snake({
      scene: this.scene,
      id: 'player',
      name: 'You',
      isPlayer: true,
      skin: playerSkin,
      x: 0,
      z: 11,
      heading: Math.PI, // facing toward the arena center
      length: START_LENGTH,
      baseSpeed: 10.5,
      turnRate: 4.45,
      boostFactor: 1.68,
      girth: 1.0,
      boostEnergy: 1,
      boostDrain: 0.3,
      boostRegen: 0.16,
      labelText: 'YOU',
      labelStyle: { bg: 'rgba(5, 22, 34, 0.86)', border: '#5ffbf1', color: '#eaffff' },
    });
    this.player = player;
    this.snakes.push(player);

    // ---- Rivals ----
    const names = shuffle(RIVAL_NAMES);
    const namePool = names.slice();
    const bossSkinId = stage.boss?.skin || 'ember';
    const rivalSkinIds = shuffle(SKINS.map((s) => s.id).filter((id) => id !== bossSkinId));
    let skinCursor = 0;
    const rivalCfg = stage.rivals || { count: 0, difficulty: 0.3 };
    const total = getRivalCount(stage);
    const startAngle = rand(0, TAU);

    // Spawn helper — guarantees breathing room between a new snake (head +
    // initial body) and every snake that is already on the field.
    const placed = [player];
    const pickSpawn = (baseAngle, angleJitter, length, girthMul = 1, headingJitter = 0.8) => {
      const headR = 0.44 * girthMul * 1.18;
      const back = 2.0 + length * 0.42;
      let best = null;
      for (let attempt = 0; attempt < 20; attempt++) {
        const spread = attempt < 10 ? 1 : 2.6;
        const a = baseAngle + rand(-angleJitter, angleJitter) * spread;
        const r = rand(24, 34);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const heading = Math.atan2(-x, -z) + rand(-headingJitter, headingJitter) * (attempt < 14 ? 1 : 0.35);
        const dx = Math.sin(heading);
        const dz = Math.cos(heading);
        let ok = true;
        let minGap = Infinity;
        for (const other of placed) {
          const path = other.path;
          for (let k = 0; k <= 7 && ok; k++) {
            const t = (k / 7) * back;
            const cx = x - dx * t;
            const cz = z - dz * t;
            const need = 2.4 + headR + other.bodyRadius + (k === 0 ? 1.2 : 0);
            for (let i = 0; i < path.length; i += 2) {
              const gap = Math.hypot(path[i].x - cx, path[i].z - cz) - need;
              if (gap < minGap) minGap = gap;
              if (gap < 0) {
                ok = false;
                break;
              }
            }
          }
          if (ok) {
            const gap = Math.hypot(other.x - x, other.z - z) - 11;
            if (gap < minGap) minGap = gap;
            if (gap < 0) ok = false;
          }
          if (!ok) break;
        }
        if (!best || minGap > best.gap) best = { x, z, heading, gap: minGap };
        if (ok) break;
      }
      return best;
    };

    for (let i = 0; i < rivalCfg.count; i++) {
      const d = clamp(rivalCfg.difficulty + rand(-0.04, 0.04), 0.05, 1.15);
      // Rivals start only slightly ahead of the player (who starts at 4) so an
      // early accidental head-on touch is a danger, not an instant death sentence.
      const length = 4 + Math.round(d * 4.6) + randInt(0, 1);
      const angle = startAngle + (i / Math.max(1, total)) * TAU;
      const pos = pickSpawn(angle, 0.18, length);
      const skin = getSkin(rivalSkinIds[skinCursor++ % rivalSkinIds.length]);
      const aggression = clamp(0.18 + d * 0.78 + rand(-0.05, 0.07), 0.08, 1);
      const skill = clamp(0.35 + d * 0.65, 0.1, 1);
      const rival = new Snake({
        scene: this.scene,
        id: `rival-${i}`,
        name: namePool.shift() || `Rival ${i + 1}`,
        skin,
        x: pos.x,
        z: pos.z,
        heading: pos.heading,
        length,
        baseSpeed: 8.85 + d * 1.75 + rand(-0.15, 0.15),
        turnRate: 2.95 + d * 1.3 + rand(-0.1, 0.1),
        boostFactor: 1.52,
        girth: rand(0.96, 1.04),
        boostEnergy: rand(0.65, 1),
        boostDrain: 0.27,
        boostRegen: 0.16,
      });
      initAI(rival, { aggression, skill, huntRange: 8 + aggression * 16 });
      this.rivals.push(rival);
      this.snakes.push(rival);
      placed.push(rival);
    }

    // ---- Boss ----
    if (stage.boss) {
      const b = stage.boss;
      const bd = clamp(b.difficulty, 0.2, 1.2);
      // Boss takes the next free angular slot (never on top of a rival).
      const angle = startAngle + (rivalCfg.count / Math.max(1, total)) * TAU;
      const pos = pickSpawn(angle, 0.22, b.length, 1.2, 0.35);
      const boss = new Snake({
        scene: this.scene,
        id: 'boss',
        name: b.name,
        isBoss: true,
        skin: getSkin(b.skin || 'inferno'),
        x: pos.x,
        z: pos.z,
        heading: pos.heading,
        length: b.length,
        baseSpeed: 8.8 + bd * 1.5,
        turnRate: 2.82 + bd * 0.95,
        boostFactor: 1.5,
        girth: 1.2,
        boostEnergy: 1,
        boostDrain: 0.2,
        boostRegen: 0.2,
        labelText: 'BOSS',
        labelStyle: { bg: 'rgba(45, 12, 4, 0.86)', border: '#ffd166', color: '#fff0c2', height: 1.2 },
      });
      initAI(boss, { aggression: 1, skill: 0.72 + bd * 0.27, huntRange: 42 });
      this.boss = boss;
      this.bossMaxHp = Math.max(1, Math.round(b.hp ?? 3));
      this.bossHp = this.bossMaxHp;
      this.rivals.push(boss);
      this.snakes.push(boss);
    }

    // ---- Food ----
    this.food.clearCheck = this._clearCheck;
    this.food.reset(stage.food, this._clearCheck);

    // Camera starts from current orbit location and eases in during the countdown
    this.camFollow.x = player.x * 0.3;
    this.camFollow.z = player.z * 0.3 - 2;
    if (this.camLook) {
      this.camLook.x *= 0.35;
      this.camLook.z *= 0.35;
    }

    this.state = 'countdown';
    this._syncAllSnakes(0.016);
    this.food.sync(this.time);
    this._emitSnapshot();
  }

  // -------------------------------------------------------------------------
  // Pause / resume / teardown API
  // -------------------------------------------------------------------------

  pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return false;
    this._prePauseState = this.state;
    this.state = 'paused';
    this._clearHeldInput();
    return true;
  }

  resume() {
    if (this.state !== 'paused') return false;
    this.state = this._prePauseState || 'playing';
    this._lastTime = performance.now();
    return true;
  }

  setTouchBoost(active) {
    this.input.touchBoost = !!active;
  }

  /** Debug helper used by automated simulations. */
  setPlayerDesiredHeading(h) {
    if (this.player && this.player.alive) {
      this.input.mode = 'debug';
      this.player.desiredHeading = h;
    }
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  _loop(now) {
    this._raf = requestAnimationFrame(this._loop);
    const rawDt = clamp((now - this._lastTime) / 1000, 0.001, 0.05);
    this._lastTime = now;
    this.time += rawDt;
    this.rawDt = rawDt;

    this.environment.update(rawDt, this.time);

    switch (this.state) {
      case 'menu':
        this._updateShowcase(rawDt);
        break;
      case 'paused':
        break;
      case 'countdown':
        this._handleCountdown(rawDt);
        break;
      case 'playing':
        this._handlePlaying(rawDt);
        break;
      case 'ended':
        this._handleEnded(rawDt);
        break;
      default:
        break;
    }

    this._updateCamera(rawDt);
    this.renderer.render(this.scene, this.camera);
  }

  _handleCountdown(dt) {
    this.countdown -= dt;
    this._updatePlayerSteering(dt, false);
    this.food.update(dt, this.time, this.stage.food);
    this.effects.update(dt);
    this._syncAllSnakes(dt);
    if (this.countdown <= 0) {
      this.countdown = 0;
      this.state = 'playing';
      this.goTimer = 0.85;
      this.callbacks.onGo?.();
    }
    this._emitSnapshot();
  }

  _handlePlaying(dt) {
    // Ending delay (slow-motion aftermath) — simulation is frozen for clarity
    if (this.endRequested) {
      this.endRequested.timer -= dt;
      this.effects.update(dt);
      this.food.sync(this.time);
      this._updateBoostTrails(dt);
      this._syncAllSnakes(dt);
      this._emitSnapshot();
      if (this.endRequested.timer <= 0) this._finish();
      return;
    }

    this.elapsed += dt;
    if (this.goTimer > 0) this.goTimer = Math.max(0, this.goTimer - dt);

    this._updatePlayerSteering(dt, true);

    // AI thinking context
    buildBodySamples(this.snakes, this.bodySamples);
    const ctx = {
      snakes: this.snakes,
      foods: this.food.foods,
      arenaRadius: ARENA_RADIUS,
      player: this.player,
      bodySamples: this.bodySamples,
      time: this.time,
    };

    for (const s of this.rivals) {
      if (!s.alive) continue;
      updateAI(s, ctx, dt);
      s.updateBoost(dt, aiWantsBoost(s));
      s.updateMotion(dt);
    }
    if (this.player.alive) this.player.updateMotion(dt);

    this._handleFood();
    this._handleBoundaries();
    this._processCollisions();
    this._updateObjectiveTrackers(dt);

    if (!this.endRequested && this._objectiveMet()) {
      this._beginVictory();
    }
    if (!this.endRequested && this.timeLimit != null && this.elapsed >= this.timeLimit) {
      this._beginDefeat('time');
    }

    this.food.update(dt, this.time, this.stage.food);
    this.effects.update(dt);
    this._updateBoostTrails(dt);
    this._syncAllSnakes(dt);

    // Edge warning for the HUD
    if (this.player.alive) {
      this.edgeWarning = Math.hypot(this.player.x, this.player.z) > ARENA_RADIUS - 8.5;
    } else {
      this.edgeWarning = false;
    }

    this._emitSnapshot();
  }

  _handleEnded(dt) {
    this.endTime += dt;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.effects.update(dt);
    this.food.sync(this.time);
    this.environment.update(dt, this.time);
  }

  _syncAllSnakes(dt) {
    for (const s of this.snakes) {
      if (s.alive) s.syncMesh(this.time, dt);
    }
  }

  _updateBoostTrails(dt) {
    const snakes = this.state === 'playing' || this.state === 'countdown' ? this.snakes : [];
    for (const s of snakes) {
      if (!s.alive || !s.isBoosting) {
        s._trailAcc = 0;
        continue;
      }
      s._trailAcc = (s._trailAcc || 0) + dt;
      if (s._trailAcc > 0.035) {
        s._trailAcc = 0;
        const idx = Math.min(s.path.length - 1, 3 + Math.floor(Math.random() * 3));
        const p = s.path[idx];
        this.effects.trail(p.x + rand(-0.15, 0.15), BODY_Y + 0.25, p.z + rand(-0.15, 0.15), s.skin.glow, 1);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Player controls
  // -------------------------------------------------------------------------

  _updatePlayerSteering(dt, allowBoost = true) {
    const p = this.player;
    if (!p || !p.alive) return;
    const input = this.input;
    const k = input.keys;

    // Keyboard direction takes priority while keys are held
    let ix = 0;
    let iz = 0;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iz += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) iz -= 1;
    if (ix !== 0 || iz !== 0) {
      input.keyDirX = ix;
      input.keyDirZ = iz;
      input.mode = 'keyboard';
    }

    let desired = p.desiredHeading;
    if (input.mode === 'touch' && input.touch.active && input.touch.mag > 0.18) {
      desired = Math.atan2(input.touch.dx, input.touch.dy);
    } else if (input.mode === 'keyboard') {
      if (input.keyDirX !== 0 || input.keyDirZ !== 0) {
        desired = Math.atan2(input.keyDirX, input.keyDirZ);
      }
    } else if (input.mode === 'mouse') {
      this._raycaster.setFromCamera(input.ndc, this.camera);
      const ray = this._raycaster.ray;
      if (Math.abs(ray.direction.y) > 0.02) {
        const hit = ray.intersectPlane(this._groundPlane, this._groundHit);
        if (hit) {
          const dx = hit.x - p.x;
          const dz = hit.z - p.z;
          if (dx * dx + dz * dz > 0.45) desired = Math.atan2(dx, dz);
        }
      }
    }
    p.desiredHeading = desired;

    if (allowBoost) {
      const want = input.mouseDown || input.keyBoost || input.touchBoost;
      const was = p.isBoosting;
      p.updateBoost(dt, want);
      if (!was && p.isBoosting) this.callbacks.onSfx?.('boost');
    } else {
      p.updateBoost(dt, false);
    }
  }

  // -------------------------------------------------------------------------
  // Gameplay rules
  // -------------------------------------------------------------------------

  _handleFood() {
    const foods = this.food.foods;
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const reach = s.headRadius * 0.95;
      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i];
        if (f.dead) continue;
        const dx = s.x - f.x;
        const dz = s.z - f.z;
        const rr = reach + f.radius;
        if (dx * dx + dz * dz < rr * rr) {
          this.food.consumeAt(i);
          s.addFood(f);
          const count = f.kind === 'gold' ? 12 : f.kind === 'rare' ? 8 : 5;
          this.effects.burst(f.x, 0.72, f.z, f.color, count, {
            speedMin: 1.2,
            speedMax: 4.8,
            upMin: 0.8,
            upMax: 3.8,
            sizeMin: 0.05,
            sizeMax: 0.13,
            lifeMin: 0.25,
            lifeMax: 0.55,
          });
          if (s.isPlayer) {
            this.callbacks.onSfx?.(f.kind === 'gold' ? 'gold' : f.kind === 'rare' ? 'rare' : 'eat');
            this.callbacks.onEvent?.({ type: 'eat', value: f.value, kind: f.kind });
            if (f.kind === 'gold') {
              this.effects.ring(f.x, f.z, f.color, { maxScale: 4.2, duration: 0.42, startScale: 0.3 });
            }
          }
        }
      }
    }
  }

  _handleBoundaries() {
    for (const s of this.snakes) {
      if (!s.alive) continue;
      if (Math.hypot(s.x, s.z) > KILL_RADIUS) {
        this._eliminate(s, null, 'wall');
      }
    }
  }

  /** Push a snake by (dx, dz) while making sure the nudge can never shove it over the rim. */
  _nudgeInside(snake, dx, dz) {
    let nx = snake.x + dx;
    let nz = snake.z + dz;
    const r = Math.hypot(nx, nz);
    const limit = KILL_RADIUS - 0.6;
    if (r > limit) {
      const k = limit / r;
      const tx = -nz / (r || 1);
      const tz = nx / (r || 1);
      const tang = dx * tx + dz * tz;
      nx = nx * k + tx * tang;
      nz = nz * k + tz * tang;
      const r2 = Math.hypot(nx, nz);
      if (r2 > limit) {
        nx *= limit / r2;
        nz *= limit / r2;
      }
    }
    snake.x = nx;
    snake.z = nz;
  }

  _processCollisions() {
    const alive = this.snakes.filter((s) => s.alive);
    if (alive.length < 2) return;
    const deaths = new Map();
    const mark = (snake, killer, reason) => {
      if (!deaths.has(snake)) deaths.set(snake, { killer, reason });
    };

    // Head-to-head bite: the clearly longer snake swallows the shorter one
    // whole. Snakes of similar size (and any clash involving a boss) bounce
    // apart — the CLASH! rule. Boss crown armor cracks when the player clashes.
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      if (!a.alive || deaths.has(a)) continue;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        if (!b.alive || deaths.has(b)) continue;
        let dx = a.x - b.x;
        let dz = a.z - b.z;
        const rr = (a.headRadius + b.headRadius) * 0.98;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const pairHasBoss = a.isBoss || b.isBoss;
        // Size decides a head-on bite: the bigger snake eats the smaller one.
        const sizeDiff = a.length - b.length;
        if (!pairHasBoss && Math.abs(sizeDiff) >= EAT_SIZE_GAP) {
          this._swallowWhole(sizeDiff > 0 ? a : b, sizeDiff > 0 ? b : a, deaths, mark);
          continue;
        }
        let d = Math.sqrt(d2);
        if (d < 1e-4) {
          const ang = rand(0, TAU);
          dx = Math.cos(ang);
          dz = Math.sin(ang);
          d = 1e-4;
        }
        const nx = dx / d;
        const nz = dz / d;
        // Separate the heads so they can never tunnel through each other.
        const push = (rr - d) * 0.55 + 0.04;
        this._nudgeInside(a, nx * push, nz * push);
        this._nudgeInside(b, -nx * push, -nz * push);
        // A "fresh" clash only fires once per 0.3 s. Keeping the swerve, stagger
        // and armor logic inside this gate means heads resting against each other
        // can never stun-lock a rival (or the boss) and shove it around.
        const fresh = this.time - (a._lastClash || -9) > 0.3 && this.time - (b._lastClash || -9) > 0.3;
        let bossClash = false;
        if (fresh) {
          a._lastClash = this.time;
          b._lastClash = this.time;
          // Swerve both snakes sideways so a clash reads as a pass-by "bump".
          const tx = -nz;
          const tz = nx;
          const fa = Math.sin(a.heading) * tx + Math.cos(a.heading) * tz;
          const fb = Math.sin(b.heading) * tx + Math.cos(b.heading) * tz;
          const signA = fa >= 0 ? 1 : -1;
          const signB = fb >= 0 ? 1 : -1;
          const swerve = pairHasBoss ? 1.5 : 0.6;
          this._nudgeInside(a, tx * signA * swerve, tz * signA * swerve);
          this._nudgeInside(b, tx * signB * swerve, tz * signB * swerve);
          // Deflect the AI snakes away from the impact (the player stays in control).
          // They also stagger for a moment, which gives the player room to breathe.
          const stagger = pairHasBoss ? (a.isPlayer || b.isPlayer ? 0.95 : 0.6) : 0.5;
          if (!a.isPlayer) {
            if (a.ai) {
              a.ai.desiredHeading = Math.atan2(nx, nz);
              a.ai.lastOffset = 0;
              a.ai.staggerTimer = Math.max(a.ai.staggerTimer || 0, stagger);
            }
            a.desiredHeading = Math.atan2(nx, nz);
          }
          if (!b.isPlayer) {
            if (b.ai) {
              b.ai.desiredHeading = Math.atan2(-nx, -nz);
              b.ai.lastOffset = 0;
              b.ai.staggerTimer = Math.max(b.ai.staggerTimer || 0, stagger);
            }
            b.desiredHeading = Math.atan2(-nx, -nz);
          }
          // Short mutual bite grace so the bounce itself can never chain into
          // an instant chomp. Boss clashes get a longer window so the player
          // can steer clear of the boss's huge coils.
          const grace = pairHasBoss ? (a.isPlayer || b.isPlayer ? 0.7 : 0.45) : 0.45;
          a._clashGraceWith = b;
          a._clashGraceUntil = this.time + grace;
          b._clashGraceWith = a;
          b._clashGraceUntil = this.time + grace;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          this.effects.ring(mx, mz, 0xfff3c4, { maxScale: 5.2, duration: 0.36, startScale: 0.35 });
          this.effects.burst(mx, 0.85, mz, 0xffe08a, 12, {
            speedMin: 2,
            speedMax: 6.5,
            upMin: 1,
            upMax: 4.2,
            sizeMin: 0.05,
            sizeMax: 0.14,
            lifeMin: 0.25,
            lifeMax: 0.5,
          });
          if (a.isPlayer || b.isPlayer) {
            this.addShake(0.35);
            const boss = a.isBoss && b.isPlayer ? a : b.isBoss && a.isPlayer ? b : null;
            if (boss && this.bossHp > 0) {
              // A head-on clash with the boss cracks its crown armor.
              bossClash = true;
              this.bossHp = Math.max(0, this.bossHp - 1);
              const other = boss === a ? b : a;
              this.effects.ring(mx, mz, 0xffd166, { maxScale: 8.5, duration: 0.5, startScale: 0.4 });
              this.effects.burst(mx, 0.95, mz, 0xffd166, 26, {
                speedMin: 2.5,
                speedMax: 8.5,
                upMin: 1.2,
                upMax: 6,
                sizeMin: 0.07,
                sizeMax: 0.2,
                lifeMin: 0.35,
                lifeMax: 0.75,
              });
              this.addShake(0.7);
              if (this.bossHp <= 0) {
                deaths.set(boss, { killer: other, reason: 'clash' });
                this.callbacks.onSfx?.('kill');
              } else {
                this.callbacks.onSfx?.('clash');
                this.callbacks.onFeed?.({
                  text: `CLASH! ${boss.name}'s crown cracks — ${this.bossHp}/${this.bossMaxHp} armor left`,
                  type: 'boss',
                });
              }
            } else {
              this.callbacks.onSfx?.('clash');
              if (this.time - (this._clashFeedTime || -9) > 1.6) {
                this._clashFeedTime = this.time;
                this.callbacks.onFeed?.({ text: 'CLASH! Evenly matched heads bounce off each other', type: 'info' });
              }
            }
          }
        }
        if (bossClash) {
          // Make sure the boss's own clash FX never double-fires in the same frame.
          a._lastClash = this.time;
          b._lastClash = this.time;
        }
      }
    }

    // Head vs. another snake's body: CHOMP! Everything from the bite point to
    // the tail is severed and added to the biting snake's length.
    // Boss bodies shrug off rival bites — only the player can chomp a boss.
    for (const a of alive) {
      if (!a.alive || deaths.has(a)) continue;
      if (this.time < (a._biteLockUntil || 0)) continue;
      const rA = a.headRadius * 0.62;
      let victim = null;
      let biteIdx = -1;
      for (const b of alive) {
        if (b === a || !b.alive || deaths.has(b)) continue;
        if (b.isBoss && !a.isPlayer) continue;
        // Just bounced off each other head-on: let them slide clear first.
        if (a._clashGraceWith === b && this.time < a._clashGraceUntil) continue;
        if (this.time < (b._biteGraceUntil || 0)) continue;
        const path = b.path;
        const n = path.length;
        if (n < 5) continue;
        const tailStart = n * 0.82;
        for (let i = 3; i < n; i++) {
          let rB = b.bodyRadius * 0.84;
          if (i > tailStart) rB *= 0.6;
          const dx = a.x - path[i].x;
          const dz = a.z - path[i].z;
          const rr = rA + rB;
          if (dx * dx + dz * dz < rr * rr) {
            victim = b;
            biteIdx = i;
            break;
          }
        }
        if (victim) break;
      }
      if (victim) this._chomp(a, victim, biteIdx);
    }

    for (const [snake, info] of deaths) {
      this._eliminate(snake, info.killer, info.reason);
    }
  }

  /** Head-on gulp: `eater` swallows `prey` whole (eliminated with the `eaten` reason). */
  _swallowWhole(eater, prey, deaths, mark) {
    if (deaths.has(prey)) return;
    eater._biteLockUntil = this.time + BITE_COOLDOWN;
    const gx = prey.x;
    const gz = prey.z;
    const big = prey.isBoss ? 1.7 : 1;
    this.effects.ring(gx, gz, prey.skin.glow, {
      maxScale: (5 + Math.min(7, prey.length * 0.28)) * big,
      duration: 0.5,
      startScale: 0.4,
    });
    this.effects.burst(gx, BODY_Y + 0.35, gz, prey.skin.glow, 18, {
      speedMin: 2.2,
      speedMax: 8 * big,
      upMin: 1,
      upMax: 6,
      sizeMin: 0.07,
      sizeMax: 0.2 * big,
      lifeMin: 0.4,
      lifeMax: 0.85,
    });
    this.effects.burst(gx, BODY_Y + 0.45, gz, 0xfff3c4, 10, {
      speedMin: 1.5,
      speedMax: 5.5,
      upMin: 1.2,
      upMax: 5,
      sizeMin: 0.05,
      sizeMax: 0.14,
      lifeMin: 0.3,
      lifeMax: 0.6,
    });
    if (eater.isPlayer || prey.isPlayer) {
      this.addShake(prey.isBoss ? 1.1 : 0.8);
      this.callbacks.onSfx?.('gulp');
    }
    mark(prey, eater, 'eaten');
  }

  /**
   * Head bites another snake's body: sever the tail from the bite point and
   * grow by the removed amount. The victim survives with at least MIN_BODY_LENGTH
   * (only a head-on gulp, a clash or the wall can finish a snake off).
   */
  _chomp(biter, victim, idx) {
    const oldLen = victim.length;
    const minKeepArc = PATH_BASE + MIN_BODY_LENGTH * LENGTH_SCALE;
    // Can't trim a snake that's already down to its last few segments.
    if (oldLen <= MIN_BODY_LENGTH + 0.05 || victim.pathLength <= minKeepArc + 0.05) {
      biter._biteLockUntil = this.time + BITE_COOLDOWN;
      return;
    }
    // Tail from the bite point backwards is on the menu — but the victim keeps
    // its head and the first MIN_BODY_LENGTH of body no matter how deep we bite.
    const rawKeep = victim.arcToIndex(idx);
    const keepArc = clamp(rawKeep, minKeepArc, victim.pathLength);
    const newLen = clamp((keepArc - PATH_BASE) / LENGTH_SCALE, MIN_BODY_LENGTH, oldLen);
    if (oldLen - newLen < 0.05) {
      biter._biteLockUntil = this.time + BITE_COOLDOWN;
      return;
    }
    const bite = victim.path[Math.min(idx, victim.path.length - 1)];
    const bx = bite.x;
    const bz = bite.z;
    biter._biteLockUntil = this.time + BITE_COOLDOWN;
    victim._biteGraceUntil = this.time + BITE_GRACE;

    const gained = victim.severTail(keepArc);
    biter.addLength(gained);
    biter.score += Math.round(gained * 10);
    biter.bites = (biter.bites || 0) + 1;

    // Juice: a colourful pop where the tail was bitten off.
    this.effects.ring(bx, bz, victim.skin.glow, {
      maxScale: 2.4 + Math.min(5, gained * 0.45),
      duration: 0.36,
      startScale: 0.25,
    });
    this.effects.burst(bx, BODY_Y + 0.22, bz, victim.skin.glow, 12, {
      speedMin: 1.6,
      speedMax: 5.2,
      upMin: 0.6,
      upMax: 3.6,
      sizeMin: 0.05,
      sizeMax: 0.15,
      lifeMin: 0.28,
      lifeMax: 0.62,
    });
    this.effects.burst(bx, BODY_Y + 0.28, bz, biter.skin.glow, 6, {
      speedMin: 1.2,
      speedMax: 4,
      upMin: 0.8,
      upMax: 3,
      sizeMin: 0.04,
      sizeMax: 0.11,
      lifeMin: 0.24,
      lifeMax: 0.5,
    });

    const gainText = Math.max(0.1, gained).toFixed(1);
    if (biter.isPlayer) {
      this.addShake(Math.min(0.45, 0.18 + gained * 0.03));
      this.callbacks.onSfx?.('bite');
      this.callbacks.onFeed?.({
        text: `CHOMP! You bit ${victim.name}'s tail — +${gainText} length`,
        type: 'kill',
      });
    } else if (victim.isPlayer) {
      this.addShake(Math.min(0.6, 0.24 + gained * 0.035));
      this.callbacks.onSfx?.('bite');
      this.callbacks.onFeed?.({
        text: `${biter.name} bit off your tail — lost ${gainText} length!`,
        type: 'danger',
      });
    } else if (this.time - (this._biteFeedTime || -9) > 1.2) {
      this._biteFeedTime = this.time;
      this.callbacks.onFeed?.({
        text: `${biter.name} bit ${victim.name}'s tail (+${gainText})`,
        type: 'info',
      });
    }
  }

  _eliminate(snake, killer, reason) {
    if (!snake.alive) return;
    snake.alive = false;
    snake.isBoosting = false;
    snake.group.visible = false;

    // A swallowed snake transfers its whole size to the eater. (Wall deaths
    // and cracked-corona boss kills scatter food instead.)
    if (reason === 'eaten' && killer && killer !== snake && killer.alive) {
      killer.addLength(snake.length);
    }

    const glowColor = snake.skin.glow;
    const primaryColor = snake.skin.primary;

    // Explosion FX
    const big = snake.isBoss ? 1.7 : 1;
    this.effects.ring(snake.x, snake.z, glowColor, {
      maxScale: (8 + Math.min(10, snake.length * 0.22)) * big,
      duration: 0.7,
      startScale: 0.5,
    });
    this.effects.burst(snake.x, BODY_Y + 0.35, snake.z, glowColor, 20, {
      speedMin: 2.5,
      speedMax: 9 * big,
      upMin: 1,
      upMax: 7,
      sizeMin: 0.08,
      sizeMax: 0.22 * big,
      lifeMin: 0.45,
      lifeMax: 0.95,
    });
    this.effects.burst(snake.x, BODY_Y + 0.35, snake.z, primaryColor, 14, {
      speedMin: 1.8,
      speedMax: 7 * big,
      upMin: 0.8,
      upMax: 5.5,
      sizeMin: 0.07,
      sizeMax: 0.17 * big,
      lifeMin: 0.4,
      lifeMax: 0.85,
    });

    // Scatter the snake's mass as food along its body. A snake that was
    // swallowed whole is already in the eater's belly, so it leaves no food.
    if (reason !== 'eaten') {
      const drops = clamp(Math.round(snake.length * 0.36), snake.isPlayer ? 4 : 5, 28);
      const path = snake.path;
      const n = path.length;
      for (let d = 0; d < drops; d++) {
        const idx = Math.min(n - 1, Math.floor(((d + 0.5) / drops) * (n - 1)));
        const p = path[idx];
        const f = this.food.addDrop(p.x, p.z, null);
        if (f && (d % 4 === 0 || snake.isBoss)) {
          this.effects.burst(p.x, 0.55, p.z, f.color, 3, {
            speedMax: 2.6,
            upMax: 2.2,
            sizeMin: 0.04,
            sizeMax: 0.1,
            lifeMax: 0.45,
          });
        }
      }
    }

    // Credit
    if (killer && killer !== snake) {
      killer.kills = (killer.kills || 0) + 1;
      killer.score += killer.isPlayer ? 150 : 100;
    }

    if (snake.isPlayer) {
      const deathReason = reason || (killer ? 'eaten' : 'wall');
      this.deathInfo = {
        reason: deathReason,
        killerName: killer ? killer.name : null,
      };
      this.endRequested = { victory: false, timer: 1.2, reason: deathReason };
      this.addShake(1.25);
      this.callbacks.onSfx?.('death');
      if (killer) {
        this.callbacks.onFeed?.({
          text: deathReason === 'eaten' ? `${killer.name} swallowed you whole!` : `${killer.name} took you down!`,
          type: 'danger',
        });
      }
      return;
    }

    if (snake.isBoss) {
      this.bossDefeated = true;
      this.bossHp = 0;
      this.effects.ring(snake.x, snake.z, 0xffd166, {
        maxScale: 22,
        duration: 1.0,
        startScale: 1,
      });
      this.effects.burst(snake.x, 1.1, snake.z, 0xffd166, 36, {
        speedMin: 3.5,
        speedMax: 12,
        upMin: 1.5,
        upMax: 9,
        sizeMin: 0.1,
        sizeMax: 0.28,
        lifeMin: 0.6,
        lifeMax: 1.2,
      });
    }

    if (killer && killer.isPlayer) {
      this.player.kills = this.player.kills || 0;
      this.addShake(snake.isBoss ? 1.2 : 0.55);
      this.callbacks.onSfx?.('kill');
      if (snake.isBoss) {
        this.callbacks.onFeed?.({ text: `BOSS DEFEATED — ${snake.name} is down!`, type: 'boss' });
      } else {
        const grown = Math.max(1, Math.round(snake.length));
        this.callbacks.onFeed?.({ text: `You ate ${snake.name}! +${grown} length`, type: 'kill' });
      }
    } else if (killer) {
      // AI vs AI
      if (this.time - (this._elimFeedTime || -9) > 0.8) {
        this._elimFeedTime = this.time;
        const verb = reason === 'eaten' ? 'ate' : 'eliminated';
        this.callbacks.onFeed?.({ text: `${killer.name} ${verb} ${snake.name}!`, type: 'info' });
      }
    } else {
      if (snake.isBoss) {
        this.callbacks.onFeed?.({ text: `BOSS DOWN — ${snake.name} hit the energy wall!`, type: 'boss' });
      } else if (reason === 'wall') {
        this.callbacks.onFeed?.({ text: `${snake.name} hit the energy wall!`, type: 'info' });
      }
    }
  }

  _getAliveSorted() {
    const ranking = [];
    for (const s of this.snakes) {
      if (s.alive) ranking.push(s);
    }
    ranking.sort((a, b) => b.length - a.length || b.score - a.score);
    return ranking;
  }

  _getPlayerRank() {
    const ranking = this._getAliveSorted();
    const idx = ranking.findIndex((s) => s.isPlayer);
    return idx >= 0 ? idx + 1 : 0;
  }

  /** Per-frame trackers that objectives depend on (e.g. holding rank #1). */
  _updateObjectiveTrackers(dt) {
    const o = this.stage?.objective;
    const p = this.player;
    if (o?.type === 'rank' && p?.alive && !this.endRequested) {
      const holding = this._getPlayerRank() === 1 && p.length >= (o.minLength || 0);
      this.rankHold = holding ? this.rankHold + dt : 0;
    } else {
      this.rankHold = 0;
    }
  }

  _objectiveMet() {
    const p = this.player;
    if (!p || !p.alive) return false;
    const o = this.stage.objective;
    switch (o.type) {
      case 'length':
        return p.length >= o.target;
      case 'food':
        return p.foodCollected >= o.target;
      case 'eliminate':
        return (p.kills || 0) >= o.target;
      case 'rank':
        return (
          this._getPlayerRank() === 1 &&
          p.length >= (o.minLength || 0) &&
          this.rankHold >= (o.hold || 0)
        );
      case 'survive':
        return this.elapsed >= o.target;
      case 'boss':
        return this.bossDefeated;
      case 'timeTrial':
        if (this.timeLimit != null && this.elapsed > this.timeLimit) return false;
        return o.metric === 'food' ? p.foodCollected >= o.target : p.length >= o.target;
      default:
        return false;
    }
  }

  _beginVictory() {
    if (this.endRequested) return;
    const p = this.player;
    p.score += 500; // victory bonus
    this.endRequested = { victory: true, timer: 1.25, reason: 'objective' };
    const glow = p.skin.glow;
    this.effects.ring(p.x, p.z, glow, { maxScale: 24, duration: 1.05, startScale: 1 });
    this.effects.ring(p.x, p.z, 0xffd166, { maxScale: 16, duration: 0.85, startScale: 0.5 });
    this.effects.burst(p.x, 1.0, p.z, glow, 42, {
      speedMin: 3,
      speedMax: 11,
      upMin: 1.5,
      upMax: 8.5,
      sizeMin: 0.08,
      sizeMax: 0.24,
      lifeMin: 0.6,
      lifeMax: 1.25,
    });
    this.effects.burst(p.x, 1.0, p.z, 0xffd166, 24, {
      speedMin: 2.5,
      speedMax: 9,
      upMin: 1.5,
      upMax: 8,
      sizeMin: 0.07,
      sizeMax: 0.2,
      lifeMin: 0.6,
      lifeMax: 1.2,
    });
    this.callbacks.onFeed?.({ text: 'OBJECTIVE COMPLETE!', type: 'victory' });
  }

  _beginDefeat(reason) {
    if (this.endRequested) return;
    this.deathInfo = { reason, killerName: null };
    this.endRequested = { victory: false, timer: 0.85, reason };
    this.callbacks.onFeed?.({ text: "TIME'S UP!", type: 'danger' });
  }

  _finish() {
    const victory = !!this.endRequested?.victory;
    const p = this.player;
    this.state = 'ended';
    this.endTime = 0;
    this.deathInfo = this.deathInfo || { reason: this.endRequested?.reason || null, killerName: null };
    const timeLeft = this.timeLimit != null ? Math.max(0, this.timeLimit - this.elapsed) : null;
    const stats = {
      score: Math.max(0, Math.round(p.score)),
      length: Math.round(p.length * 10) / 10,
      foodCollected: p.foodCollected,
      kills: p.kills || 0,
      elapsed: this.elapsed,
      timeLeft,
      timeLimit: this.timeLimit,
      rank: this._getPlayerRank(),
      bossDefeated: this.bossDefeated,
    };
    this.result = {
      victory,
      stage: this.stage,
      stats,
      reason: this.endRequested?.reason || null,
      deathInfo: this.deathInfo,
    };
    this.callbacks.onSfx?.(victory ? 'win' : 'lose');
    this.callbacks.onFinish?.(this.result);
  }

  addShake(amount) {
    this.shake = Math.max(this.shake, amount);
  }

  // -------------------------------------------------------------------------
  // HUD snapshot
  // -------------------------------------------------------------------------

  _objectiveProgress() {
    const o = this.stage.objective;
    const p = this.player;
    switch (o.type) {
      case 'length':
        return {
          value: Math.floor(p.length),
          target: o.target,
          text: `${Math.floor(p.length)} / ${o.target}`,
          ratio: clamp(p.length / o.target, 0, 1),
        };
      case 'food':
        return {
          value: p.foodCollected,
          target: o.target,
          text: `${p.foodCollected} / ${o.target}`,
          ratio: clamp(p.foodCollected / o.target, 0, 1),
        };
      case 'eliminate':
        return {
          value: p.kills || 0,
          target: o.target,
          text: `${p.kills || 0} / ${o.target}`,
          ratio: clamp((p.kills || 0) / o.target, 0, 1),
        };
      case 'rank': {
        const rank = this._getPlayerRank();
        const total = this.snakes.length;
        const minLen = o.minLength || 0;
        const hold = o.hold || 0;
        const others = Math.max(1, total - 1);
        if (rank !== 1) {
          const rankPart = clamp(1 - (rank - 1) / others, 0, 1);
          const lenPart = minLen > 0 ? clamp(p.length / minLen, 0, 1) : 1;
          return {
            value: rank,
            target: 1,
            text: minLen > 0 ? `Rank #${rank}/${total} · Length ${Math.floor(p.length)}/${minLen}` : `Rank #${rank} of ${total}`,
            ratio: clamp(0.35 * rankPart + 0.45 * lenPart, 0, 0.8),
          };
        }
        if (minLen > 0 && p.length < minLen) {
          return {
            value: rank,
            target: 1,
            text: `Rank #1 · Grow to ${minLen} (${Math.floor(p.length)})`,
            ratio: clamp(0.4 + 0.4 * (p.length / minLen), 0, 0.8),
          };
        }
        if (hold > 0 && this.rankHold < hold) {
          return {
            value: rank,
            target: 1,
            text: `Rank #1 · Hold on ${Math.max(0, hold - this.rankHold).toFixed(1)}s`,
            ratio: clamp(0.82 + 0.16 * (this.rankHold / hold), 0, 0.98),
          };
        }
        return { value: 1, target: 1, text: 'Rank #1 secured!', ratio: 1 };
      }
      case 'survive': {
        const t = Math.min(this.elapsed, o.target);
        return {
          value: Math.floor(t),
          target: o.target,
          text: `${Math.floor(t)}s / ${o.target}s`,
          ratio: clamp(t / o.target, 0, 1),
        };
      }
      case 'boss': {
        const max = Math.max(1, this.bossMaxHp);
        const hp = this.bossDefeated ? 0 : this.bossHp;
        return {
          value: this.bossDefeated ? 1 : 0,
          target: 1,
          text: this.bossDefeated
            ? 'Boss defeated!'
            : hp > 0
              ? `Crown armor ${hp}/${max} · clash / chomp`
              : `${this.stage.boss?.name || 'Boss'} is still alive`,
          ratio: this.bossDefeated ? 1 : clamp((max - hp) / max, 0, 0.9),
        };
      }
      case 'timeTrial': {
        const cur = o.metric === 'food' ? p.foodCollected : Math.floor(p.length);
        return {
          value: cur,
          target: o.target,
          text: `${cur} / ${o.target}`,
          ratio: clamp(cur / o.target, 0, 1),
        };
      }
      default:
        return { value: 0, target: 1, text: '', ratio: 0 };
    }
  }

  _emitSnapshot() {
    if (!this.stage) return;
    const p = this.player;
    if (!p) return;
    const o = this.stage.objective;
    const ranking = this._getAliveSorted();
    const leaderboard = ranking.map((s, i) => ({
      rank: i + 1,
      id: s.id,
      name: s.name,
      length: Math.floor(s.length),
      score: s.score,
      isPlayer: s.isPlayer,
      isBoss: s.isBoss,
      hp: s.isBoss ? this.bossHp : undefined,
      maxHp: s.isBoss ? this.bossMaxHp : undefined,
      color: s.skin.css[0],
      colorSoft: s.skin.css[1],
    }));
    const playerRank = ranking.findIndex((s) => s.isPlayer) + 1;
    const playerDist = Math.hypot(p.x, p.z);
    const timerMode = this.timeLimit != null ? 'down' : 'up';
    const timerValue = this.timeLimit != null ? Math.max(0, this.timeLimit - this.elapsed) : this.elapsed;
    const snap = {
      state: this.state,
      stage: this.stage,
      objective: getObjectiveInfo(this.stage),
      progress: this._objectiveProgress(),
      elapsed: this.elapsed,
      countdown: this.countdown,
      goTimer: this.goTimer,
      timeLimit: this.timeLimit,
      timeLeft: this.timeLimit != null ? Math.max(0, this.timeLimit - this.elapsed) : null,
      timerMode,
      timerValue,
      score: Math.round(p.score),
      player: {
        alive: p.alive,
        length: Math.floor(p.length),
        kills: p.kills || 0,
        boostEnergy: p.boostEnergy,
        isBoosting: p.isBoosting,
        rank: playerRank,
        x: p.x,
        z: p.z,
        heading: p.heading,
        radius: p.headRadius,
      },
      leaderboard,
      foods: this.food.foods,
      arenaRadius: ARENA_RADIUS,
      edgeWarning: this.edgeWarning && p.alive,
      bossDefeated: this.bossDefeated,
      bossHp: this.bossHp,
      bossMaxHp: this.bossMaxHp,
      boss: this.boss
        ? { name: this.boss.name, x: this.boss.x, z: this.boss.z, alive: this.boss.alive }
        : null,
    };
    this.callbacks.onHud?.(snap);
  }

  // -------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------

  _orbitPose(time) {
    const angle = 0.62 + time * 0.05;
    const radius = 70;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 31.5 + Math.sin(time * 0.13) * 1.8, Math.sin(angle) * radius);
    const center = new THREE.Vector3(0, 1.6, 0);
    const fwd = center.clone().sub(pos);
    fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);

    // On wide screens push the arena slightly right so the hero panel has room
    let shift = 0;
    if (this.width >= 1020) shift = this.width >= 1500 ? 13.5 : 11.5;
    else if (this.width >= 760) shift = 6.0;
    const look = center.clone().addScaledVector(right, -shift);
    look.y = 2.2;
    return { pos, look };
  }

  _updateCamera(dt) {
    if (this.cameraMode === 'orbit' || !this.player) {
      const { pos, look } = this._orbitPose(this.time);
      const a = 1 - Math.exp(-dt * 2.8);
      this.camera.position.lerp(pos, a);
      this.camLook.lerp(look, a);
      this.camera.lookAt(this.camLook);
      return;
    }

    const p = this.player;
    const aspect = this.width / Math.max(1, this.height);
    const narrow = aspect < 0.8 ? 1.22 : aspect < 1.1 ? 1.1 : 1.0;
    const ended = this.state === 'ended';
    const zoom = clamp((p.length - START_LENGTH) * 0.24, 0, 12) + (ended ? 2.5 : 0);
    const baseH = (43 + zoom * 1.05) * narrow;
    const baseD = (32 + zoom * 0.78) * narrow;

    // Smooth focus point leads the player a little in their heading direction
    const pdx = Math.sin(p.heading);
    const pdz = Math.cos(p.heading);
    const wantX = p.x + pdx * 2.2;
    const wantZ = p.z + pdz * 2.2 - 2.4;
    if (!ended) {
      this.camFollow.x = damp(this.camFollow.x, wantX, 4.8, dt);
      this.camFollow.z = damp(this.camFollow.z, wantZ, 4.8, dt);
    }

    let desiredX = this.camFollow.x;
    let desiredZ = this.camFollow.z + baseD;
    let desiredY = baseH;

    if (ended) {
      const orb = this.endTime || 0;
      desiredX = this.camFollow.x + Math.sin(orb * 0.22) * 6;
      desiredZ = this.camFollow.z + baseD * 0.98 + 3;
    }

    // Screen shake
    this.shake = Math.max(0, this.shake - dt * 2.6 * Math.max(0.4, this.shake));
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 1.5;
      desiredX += (Math.random() - 0.5) * s;
      desiredY += (Math.random() - 0.5) * s * 0.6;
      desiredZ += (Math.random() - 0.5) * s;
    }

    const a = 1 - Math.exp(-dt * (ended ? 2.2 : 4.6));
    this.camera.position.x = lerp(this.camera.position.x, desiredX, a);
    this.camera.position.y = lerp(this.camera.position.y, desiredY, a);
    this.camera.position.z = lerp(this.camera.position.z, desiredZ, a);

    if (!this.camLook) this.camLook = new THREE.Vector3();
    this.camLook.x = damp(this.camLook.x, this.camFollow.x, 6, dt);
    this.camLook.y = 0.5;
    this.camLook.z = damp(this.camLook.z, this.camFollow.z, 6, dt);
    this.camera.lookAt(this.camLook.x, 0.5, this.camLook.z - 0.5);
  }

  /** Clean up (mostly for tests / HMR). */
  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    this._clearArena();
    this.renderer.dispose();
  }
}
