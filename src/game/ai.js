import { angleDelta, clamp, rand, TAU } from './utils.js';
import { EAT_SIZE_GAP } from './Snake.js';

// Candidate steering directions relative to the snake's current heading.
const OFFSETS = [];
for (let i = -8; i <= 8; i++) OFFSETS.push(i * 0.35);

/**
 * Initialise brain state on a rival snake.
 * @param {Snake} snake
 * @param {{aggression:number, skill:number, huntRange?:number}} params
 */
export function initAI(snake, params = {}) {
  const aggression = clamp(params.aggression ?? 0.4, 0, 1);
  const skill = clamp(params.skill ?? 0.5, 0, 1);
  snake.ai = {
    aggression,
    skill,
    huntRange: params.huntRange ?? 9 + aggression * 15,
    mode: 'food',
    food: null,
    retargetTimer: rand(0, 0.4),
    huntTimer: rand(0.6, 1.8),
    thinkTimer: rand(0, 0.05),
    desiredHeading: snake.heading,
    lastOffset: 0,
    goalX: snake.x,
    goalZ: snake.z,
    wantBoost: false,
    boostFactor: snake.boostFactor,
    huntSide: Math.random() < 0.5 ? 1 : -1,
    straightDanger: 0,
    lastMode: 'food',
    staggerTimer: 0,
    // Bosses periodically commit to a telegraphed head-on charge.
    charging: false,
    chargeUntil: 0,
    chargeCooldown: params.chargeDelay ?? rand(1.6, 3.2),
  };
  return snake.ai;
}

function chooseFood(ai, st, ctx) {
  let best = null;
  let bestScore = -Infinity;
  const foods = ctx.foods;
  for (let i = 0; i < foods.length; i++) {
    const f = foods[i];
    if (f.dead) continue;
    const dx = f.x - ai.x;
    const dz = f.z - ai.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 58) continue;
    let score = (f.value * (0.95 + st.skill * 0.35)) / (dist + 3.8);
    // Prefer staying away from the deadly edge
    const fr = Math.hypot(f.x, f.z);
    if (fr > 33) score *= 1 - ((fr - 33) / 12) * 0.45;
    if (f === st.food) score *= 1.14;
    score *= 0.9 + Math.random() * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  st.food = best;
}

/**
 * Bite target: the tail tip sweeps forward along the target's trail at its
 * current speed, so aim at the point on the trail the tail will reach when
 * we get there. This turns a chase into a clean intercept.
 */
function computeTailTarget(ai, target) {
  const dist = Math.hypot(target.x - ai.x, target.z - ai.z);
  const mySpeed = Math.max(4, ai.baseSpeed * (ai.isBoosting ? ai.boostFactor : 1));
  const arrive = clamp(dist / mySpeed, 0.05, 1.4);
  const arc = Math.max(0.7, target.pathLength - target.getCurrentSpeed() * arrive);
  return target.pathPointAtArc(arc);
}

/** Head-on hunt: meet a smaller snake nose-to-nose and swallow it whole. */
function computeHeadTarget(ai, target) {
  const dist = Math.hypot(target.x - ai.x, target.z - ai.z);
  const mySpeed = Math.max(4, ai.baseSpeed * (ai.isBoosting ? ai.boostFactor : 1));
  const lead = clamp(dist / (mySpeed + 4), 0, 0.7) * target.getCurrentSpeed();
  return {
    x: target.x + Math.sin(target.heading) * lead,
    z: target.z + Math.cos(target.heading) * lead,
  };
}

function think(ai, st, ctx) {
  const snakes = ctx.snakes;
  const player = ctx.player;
  const isBoss = ai.isBoss;
  const R = ctx.arenaRadius;

  // ---------- 1. Choose target / mode ----------
  st.retargetTimer -= 0.05;
  if (st.retargetTimer <= 0 || !st.food || st.food.dead) {
    chooseFood(ai, st, ctx);
    st.retargetTimer = rand(0.65, 1.25) - st.skill * 0.25;
  }

  st.huntTimer -= 0.05;
  const playerAlive = !!(player && player.alive);
  if (playerAlive) {
    const distToPlayer = Math.hypot(player.x - ai.x, player.z - ai.z);
    if (st.huntTimer <= 0) {
      st.huntTimer = rand(1.4, 2.6);
      if (isBoss) {
        st.mode = distToPlayer < 34 ? 'hunt' : 'food';
      } else if (distToPlayer < st.huntRange) {
        const chance = 0.22 + st.aggression * 0.62;
        st.mode = Math.random() < chance ? 'hunt' : 'food';
      } else {
        st.mode = 'food';
      }
    } else if (st.mode !== 'hunt') {
      st.mode = 'food';
    }
    // Bosses commit to the hunt while the player is in range
    if (isBoss && distToPlayer < 30) st.mode = 'hunt';
    if (st.mode === 'hunt' && distToPlayer > 42) st.mode = 'food';
  } else {
    st.mode = 'food';
  }

  // ---- Boss charge cycle ----
  // A boss spends most of its time hunting the player's tail, but every few
  // seconds it lowers its crown and charges straight at the player's head.
  // That charge is the player's clean opening: meet it head-on to crack the
  // armor, or swerve away and let it overshoot.
  let charging = false;
  if (isBoss && playerAlive) {
    const distToPlayer = Math.hypot(player.x - ai.x, player.z - ai.z);
    if (st.charging) {
      if (ctx.time >= st.chargeUntil || distToPlayer < 2.2) {
        st.charging = false;
        st.chargeCooldown = ctx.time + rand(4.0, 5.8);
      }
    } else if (
      st.mode === 'hunt' &&
      distToPlayer > 4 &&
      distToPlayer < 30 &&
      ctx.time >= (st.chargeCooldown || 0)
    ) {
      st.charging = true;
      st.chargeUntil = ctx.time + 1.45;
    }
    charging = st.charging;
  }

  let goalX;
  let goalZ;
  if (st.mode === 'hunt' && playerAlive) {
    // During a boss charge (and for a clearly bigger rival) go nose-to-nose to
    // ram / swallow the player's head; otherwise chase the tail to bite it off.
    const goForHead = charging || (!isBoss && ai.length - player.length >= EAT_SIZE_GAP);
    const t = goForHead ? computeHeadTarget(ai, player) : computeTailTarget(ai, player);
    goalX = t.x;
    goalZ = t.z;
  } else if (st.food && !st.food.dead) {
    goalX = st.food.x;
    goalZ = st.food.z;
  } else {
    goalX = 0;
    goalZ = 0;
  }
  st.goalX = goalX;
  st.goalZ = goalZ;
  st.lastMode = st.mode;

  let gx = goalX - ai.x;
  let gz = goalZ - ai.z;
  const gl = Math.hypot(gx, gz) || 1;
  gx /= gl;
  gz /= gl;
  const goalHeading = Math.atan2(gx, gz);

  // ---------- 2. Gather nearby heads ----------
  // Bodies are food now, not hazards: only enemy heads can hurt us. A head
  // belonging to a clearly smaller snake is an opportunity (we can swallow it
  // nose-to-nose), a clearly bigger one is a lethal threat, and evenly sized
  // heads are a moderate threat because a clash leaves us staggered.
  const nearby = [];
  const nearR = 19;
  const nearR2 = nearR * nearR;
  for (let i = 0; i < snakes.length; i++) {
    const other = snakes[i];
    if (other === ai || !other.alive) continue;
    const dx = other.x - ai.x;
    const dz = other.z - ai.z;
    if (dx > nearR || dx < -nearR || dz > nearR || dz < -nearR) continue;
    if (dx * dx + dz * dz >= nearR2) continue;
    let w;
    if (isBoss) {
      // Rival heads can't hurt a boss; only the player's head can crack its crown,
      // and even that only staggers it. The boss doesn't flinch — it lowers its
      // head and keeps ramming straight at the player, so head-on clashes are
      // something the player can actually force (or dodge, and get its tail bitten).
      w = other.isPlayer ? 0.02 : 0.03;
    } else if (other.isBoss) w = 1.5; // never trade head-on blows with a boss
    else if (ai.length - other.length >= EAT_SIZE_GAP) w = 0.15; // free lunch
    else if (other.length - ai.length >= EAT_SIZE_GAP) w = 1.55; // we'd be lunch
    else w = 1.0; // even clash: bounce and stagger
    nearby.push({ x: other.x, z: other.z, r: other.headRadius, w, snake: other });
  }

  // ---------- 3. Evaluate candidate steering directions ----------
  const baseHeading = ai.heading;
  const speedNow = ai.baseSpeed * (ai.isBoosting ? ai.boostFactor : 1.0);
  const turnRate = ai.turnRate;
  // Sub-step the lookahead so fast or boosting snakes can never "jump over" a
  // thin head between two simulated samples. Bosses look ahead for less time:
  // they are huge, fast and overconfident, so a well-timed turn can make them
  // miss and eat wall or tail.
  const lookAhead = 0.17;
  const stepT = clamp(1.12 / Math.max(4, speedNow), 0.055, lookAhead);
  const lookTime = isBoss ? 0.62 : 1.55;
  const steps = Math.min(28, Math.ceil(lookTime / stepT));
  // Bosses keep a wider safety margin from the rim so they don't stumble into
  // the wall by accident — but a well-timed bait can still push them past it.
  const safeR = R - (isBoss ? 7.2 : 4.6);
  const killR = R - (isBoss ? 2.3 : 1.25);
  const edgeMult = isBoss ? 60 : 22;
  const headR = ai.headRadius * (isBoss ? 0.78 : 0.9) + 0.16;
  const goalWeight = st.mode === 'hunt' ? (isBoss ? (st.charging ? 1.9 : 1.42) : 1.28) : 1.0;
  const wander = Math.sin(ctx.time * 0.7 + ai.phase * 3.1) * 0.05;

  let bestScore = -Infinity;
  let bestOffset = 0;
  let straightDanger = 0;
  let bestDanger = Infinity;

  for (let c = 0; c < OFFSETS.length; c++) {
    const off = OFFSETS[c];
    const targetH = baseHeading + off;
    let simH = baseHeading;
    let px = ai.x;
    let pz = ai.z;
    let danger = 0;
    let boundary = 0;

    for (let s = 1; s <= steps; s++) {
      const diff = angleDelta(targetH, simH);
      const maxT = turnRate * stepT;
      simH += clamp(diff, -maxT, maxT);
      px += Math.sin(simH) * speedNow * stepT;
      pz += Math.cos(simH) * speedNow * stepT;

      const pr = Math.hypot(px, pz);
      if (pr > safeR) {
        boundary += (pr - safeR) * edgeMult * (1 + s * 0.12);
      }
      if (pr > killR) {
        boundary += 30000;
      }

      for (let k = 0; k < nearby.length; k++) {
        const t = nearby[k];
        const dx = px - t.x;
        const dz = pz - t.z;
        const rr = t.r + headR;
        if (dx * dx + dz * dz < rr * rr) {
          const timeToHit = s * stepT;
          danger += (4200 * (t.w ?? 1)) / (0.3 + timeToHit);
          break;
        }
      }
    }

    if (off === 0) straightDanger = danger + boundary;

    const align = Math.cos(angleDelta(targetH, goalHeading));
    let score = align * goalWeight - danger - boundary;
    // turn inertia: small preference for continuing the previous decision
    if (off * st.lastOffset > 0) score += 0.055;
    score -= Math.abs(off) * 0.025;
    score += Math.sin(ai.phase + ctx.time * 0.9 + off) * wander * 0.4;

    const totalDanger = danger + boundary;
    if (totalDanger < bestDanger) bestDanger = totalDanger;
    if (score > bestScore) {
      bestScore = score;
      bestOffset = off;
    }
  }

  st.straightDanger = straightDanger;
  st.desiredHeading = baseHeading + bestOffset;
  st.lastOffset = bestOffset;
  ai.desiredHeading = st.desiredHeading;

  // ---------- 4. Boost logic ----------
  let want = false;
  if (st.mode === 'hunt' && playerAlive) {
    const dist = Math.hypot(player.x - ai.x, player.z - ai.z);
    if (isBoss) {
      // Bosses only boost during their head-on charge, so they can't outrun
      // their own braking distance and drift into the wall after a tail.
      if (charging && dist < 28 && ai.boostEnergy > 0.16) want = true;
    } else if (dist < 17 && ai.boostEnergy > 0.34) {
      want = true;
    }
  }
  if (straightDanger > 800 && Math.abs(bestOffset) > 0.6 && ai.boostEnergy > 0.3) {
    want = true;
  }
  if (st.mode === 'food' && st.food && ai.boostEnergy > 0.82 && Math.random() < 0.012) {
    want = true; // occasional sprint to a tasty target
  }
  // Something is sniffing our tail: sprint so the tail sweeps out of reach.
  if (!want && !isBoss && ai.boostEnergy > 0.22) {
    const tail = ai.path[ai.path.length - 1];
    for (let i = 0; i < snakes.length; i++) {
      const other = snakes[i];
      if (other === ai || !other.alive) continue;
      const dx = other.x - tail.x;
      const dz = other.z - tail.z;
      if (dx * dx + dz * dz < 3.4 * 3.4) {
        want = true;
        break;
      }
    }
  }
  if (ai.boostEnergy <= 0.02) want = false;
  st.wantBoost = want;
}

/**
 * Per-frame AI update. Heavy decisions run at ~20 Hz per snake; steering follows smoothly.
 */
export function updateAI(ai, ctx, dt) {
  if (!ai.alive) return;
  const st = ai.ai;
  if (!st) return;
  // Knocked silly by a head-on clash: coast away for a moment, no thinking, no boost.
  if (st.staggerTimer > 0) {
    st.staggerTimer = Math.max(0, st.staggerTimer - dt);
    st.wantBoost = false;
    ai.desiredHeading = st.desiredHeading;
    return;
  }
  st.thinkTimer -= dt;
  if (st.thinkTimer <= 0) {
    st.thinkTimer = 0.05 + Math.random() * 0.025;
    think(ai, st, ctx);
  }
  ai.desiredHeading = st.desiredHeading;
}

export function aiWantsBoost(ai) {
  return !!(ai.ai?.wantBoost && !(ai.ai.staggerTimer > 0));
}

/** Build the shared body-sample list used for debugging and legacy tools. */
export function buildBodySamples(snakes, out = []) {
  out.length = 0;
  for (let s = 0; s < snakes.length; s++) {
    const snake = snakes[s];
    if (!snake.alive) continue;
    const path = snake.path;
    const n = path.length;
    if (n < 2) continue;
    // Head sample is slightly larger so rivals give the head personal space
    out.push({ x: path[0].x, z: path[0].z, r: snake.headRadius * 0.92, snake, isHead: true, isTail: false });
    const stride = 2;
    const tailStart = Math.floor(n * 0.8);
    for (let i = stride; i < n; i += stride) {
      const p = path[i];
      let r = snake.bodyRadius * 0.9;
      const isTail = i > tailStart;
      if (isTail) r *= 0.6;
      out.push({ x: p.x, z: p.z, r, snake, isHead: false, isTail });
    }
  }
  return out;
}
