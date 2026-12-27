/**
 * SNAKE CLASH — Stage Registry (single source of truth for all content)
 * ---------------------------------------------------------------------
 * Adding a new campaign stage or tower stage only requires adding an object below.
 * No gameplay code needs to change. Every tunable (objective, rival count,
 * difficulty, boss, food density, time limit, rewards, par time) lives here.
 *
 * Objective types:
 *   { type: 'length',    target }                          -> grow to length
 *   { type: 'food',      target }                          -> eat N food orbs
 *   { type: 'eliminate', target }                          -> eat N rivals whole (head-on gulp when clearly longer; chomp their tails first to tip the scales)
 *   { type: 'rank',      target: 1, minLength?, hold? }    -> reach rank #1 (optionally at a minimum length and held for N seconds)
 *   { type: 'survive',   target }                          -> stay alive for N seconds
 *   { type: 'boss',      target: 1 } + stage.boss          -> defeat the boss rival (boss.hp = number of head-on clashes that crack its crown armor; 0 or unset = 3). The player can also chomp its tail or lure it into the wall.
 *   { type: 'timeTrial', metric:'length'|'food', target }  -> objective before stage.timeLimit
 */

export const ARENA_RADIUS = 44;

export const THEMES = {
  ocean: {
    label: 'Sunlit Shore',
    skyTop: '#020817',
    skyMid: '#072445',
    skyBottom: '#0b5773',
    fog: '#061a33',
    rim: '#2fe4ff',
    rim2: '#78ffd9',
    floor: ['#041426', '#08213d', '#0b4b66'],
    grid: 'rgba(80, 224, 255, 0.25)',
    gridMajor: 'rgba(110, 240, 255, 0.48)',
    ringA: '#3ff3ff',
    ringB: '#86ffd9',
    core: '#d6ffff',
    crystalA: '#38d7ff',
    crystalB: '#7affd9',
    crystalC: '#ffd166',
    hemiSky: '#9fdcff',
    hemiGround: '#0d2a3f',
    keyLight: '#d5f2ff',
    fill: '#1b8ba8',
    ambientParticles: '#8fe8ff',
  },
  emerald: {
    label: 'Emerald Wilds',
    skyTop: '#020c0b',
    skyMid: '#062621',
    skyBottom: '#0c4d3e',
    fog: '#041713',
    rim: '#35ff9a',
    rim2: '#d9ff57',
    floor: ['#03130f', '#07261e', '#0c4c3c'],
    grid: 'rgba(70, 255, 170, 0.20)',
    gridMajor: 'rgba(120, 255, 180, 0.42)',
    ringA: '#3dff9f',
    ringB: '#dcff5a',
    core: '#e0ffee',
    crystalA: '#2fe28f',
    crystalB: '#d2ff55',
    crystalC: '#66ffe0',
    hemiSky: '#b5ffe0',
    hemiGround: '#0a2a20',
    keyLight: '#e4fff2',
    fill: '#1f9c6c',
    ambientParticles: '#a5ffd6',
  },
  ice: {
    label: 'Crystal Vault',
    skyTop: '#030816',
    skyMid: '#0a2146',
    skyBottom: '#12518a',
    fog: '#07152f',
    rim: '#70ceff',
    rim2: '#e8f8ff',
    floor: ['#061020', '#0a2140', '#124c76'],
    grid: 'rgba(120, 205, 255, 0.24)',
    gridMajor: 'rgba(170, 230, 255, 0.46)',
    ringA: '#7bd4ff',
    ringB: '#e9f9ff',
    core: '#ffffff',
    crystalA: '#6fc9ff',
    crystalB: '#e8f8ff',
    crystalC: '#8f8bff',
    hemiSky: '#c7e8ff',
    hemiGround: '#0a1b36',
    keyLight: '#e8f6ff',
    fill: '#2c74b8',
    ambientParticles: '#c6ecff',
  },
  magma: {
    label: 'Magma Rim',
    skyTop: '#0d0306',
    skyMid: '#2a0a10',
    skyBottom: '#5e1c12',
    fog: '#1b0709',
    rim: '#ff6a2a',
    rim2: '#ffd23f',
    floor: ['#180609', '#2b0b0e', '#531b12'],
    grid: 'rgba(255, 130, 60, 0.20)',
    gridMajor: 'rgba(255, 175, 80, 0.44)',
    ringA: '#ff7a36',
    ringB: '#ffd447',
    core: '#fff0d0',
    crystalA: '#ff6b2f',
    crystalB: '#ffd23f',
    crystalC: '#ff3d6e',
    hemiSky: '#ffc9a3',
    hemiGround: '#2a0c0c',
    keyLight: '#ffe1c4',
    fill: '#c2401d',
    ambientParticles: '#ffb27a',
  },
  celestial: {
    label: 'Celestial Spire',
    skyTop: '#06031a',
    skyMid: '#170b3d',
    skyBottom: '#3c1d7a',
    fog: '#0f0829',
    rim: '#b388ff',
    rim2: '#ff84e8',
    floor: ['#0c0724', '#180f3c', '#33206a'],
    grid: 'rgba(180, 140, 255, 0.22)',
    gridMajor: 'rgba(220, 180, 255, 0.44)',
    ringA: '#b68cff',
    ringB: '#ff8bea',
    core: '#fff3ff',
    crystalA: '#a982ff',
    crystalB: '#ff84e8',
    crystalC: '#ffe066',
    hemiSky: '#d6c4ff',
    hemiGround: '#170f33',
    keyLight: '#eee5ff',
    fill: '#6e42c7',
    ambientParticles: '#e3c4ff',
  },
};

export const CAMPAIGN_CHAPTERS = [
  { id: 1, name: 'Sunlit Shore', tagline: 'Learn the way of the arena', theme: 'ocean' },
  { id: 2, name: 'Emerald Wilds', tagline: 'Rivals grow bolder', theme: 'emerald' },
  { id: 3, name: 'Magma Rim', tagline: 'Fast, fierce and unforgiving', theme: 'magma' },
  { id: 4, name: 'Sky Citadel', tagline: 'Face the ancient titans', theme: 'celestial' },
];

const campaignRaw = [
  {
    id: 'c01',
    name: 'First Bite',
    blurb: 'Taste victory for the first time.',
    chapter: 1,
    objective: { type: 'length', target: 12 },
    rivals: { count: 2, difficulty: 0.16 },
    food: 135,
    reward: { coins: 60 },
    parTime: 26,
  },
  {
    id: 'c02',
    name: 'Berry Rush',
    blurb: 'Feast on glowing orbs before your rivals do.',
    chapter: 1,
    objective: { type: 'food', target: 10 },
    rivals: { count: 2, difficulty: 0.24 },
    food: 140,
    reward: { coins: 70 },
    parTime: 28,
  },
  {
    id: 'c03',
    name: 'Out of Time',
    blurb: 'Grow fast — the clock is against you.',
    chapter: 1,
    objective: { type: 'timeTrial', metric: 'length', target: 20 },
    timeLimit: 75,
    rivals: { count: 3, difficulty: 0.3 },
    food: 150,
    reward: { coins: 85 },
  },
  {
    id: 'c04',
    name: 'Cut the Line',
    blurb: 'Bite a rival\'s tail — or swallow one whole.',
    chapter: 2,
    objective: { type: 'eliminate', target: 1 },
    rivals: { count: 3, difficulty: 0.38 },
    food: 150,
    reward: { coins: 95 },
    parTime: 42,
  },
  {
    id: 'c05',
    name: 'Hold the Line',
    blurb: 'Stay alive while three rivals hunt you.',
    chapter: 2,
    objective: { type: 'survive', target: 45 },
    rivals: { count: 3, difficulty: 0.44 },
    food: 155,
    reward: { coins: 100 },
  },
  {
    id: 'c06',
    name: 'Top of the Food Chain',
    blurb: 'Outgrow every rival and take the crown.',
    chapter: 2,
    objective: { type: 'rank', target: 1, minLength: 14, hold: 1.5 },
    rivals: { count: 4, difficulty: 0.46 },
    food: 170,
    reward: { coins: 120 },
    parTime: 58,
  },
  {
    id: 'c07',
    name: 'Speed Demon',
    blurb: 'A feeding sprint against the clock.',
    chapter: 3,
    objective: { type: 'timeTrial', metric: 'food', target: 16 },
    timeLimit: 60,
    rivals: { count: 3, difficulty: 0.56 },
    food: 165,
    reward: { coins: 130 },
  },
  {
    id: 'c08',
    name: 'Double Trouble',
    blurb: 'Two rivals on the menu. No room for mistakes.',
    chapter: 3,
    objective: { type: 'eliminate', target: 2 },
    rivals: { count: 5, difficulty: 0.58 },
    food: 175,
    reward: { coins: 140 },
    parTime: 58,
  },
  {
    id: 'c09',
    name: 'Unbroken',
    blurb: 'One minute of pure survival.',
    chapter: 3,
    objective: { type: 'survive', target: 60 },
    rivals: { count: 4, difficulty: 0.66 },
    food: 165,
    reward: { coins: 150 },
  },
  {
    id: 'c10',
    name: "Titan's Gate",
    blurb: 'Bring down the mighty King Cobra.',
    chapter: 4,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 2, difficulty: 0.68 },
    boss: { name: 'King Cobra', length: 24, difficulty: 0.76, skin: 'venom', hp: 3 },
    food: 165,
    reward: { coins: 190 },
    parTime: 55,
  },
  {
    id: 'c11',
    name: 'King of the Hill',
    blurb: 'Five rivals. One throne. Claim it.',
    chapter: 4,
    objective: { type: 'rank', target: 1, minLength: 18, hold: 2 },
    rivals: { count: 5, difficulty: 0.72 },
    food: 190,
    reward: { coins: 180 },
    parTime: 68,
  },
  {
    id: 'c12',
    name: 'Final Clash',
    blurb: 'Face the Emperor in the ultimate clash.',
    chapter: 4,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 2, difficulty: 0.82 },
    boss: { name: 'Emperor Naga', length: 36, difficulty: 0.96, skin: 'celestial', hp: 4 },
    food: 190,
    reward: { coins: 300 },
    parTime: 68,
  },
];

export const TOWER_FLOORS = [
  {
    id: 1,
    name: 'Emerald Gate',
    tagline: 'Where every challenger takes their first step.',
    theme: 'emerald',
    reward: 200,
  },
  {
    id: 2,
    name: 'Crystal Vault',
    tagline: 'Sharp minds and sharper turns.',
    theme: 'ice',
    reward: 320,
  },
  {
    id: 3,
    name: 'Magma Core',
    tagline: 'Only the relentless survive the heat.',
    theme: 'magma',
    reward: 480,
  },
  {
    id: 4,
    name: 'Celestial Spire',
    tagline: 'The final ascent. Legends only.',
    theme: 'celestial',
    reward: 800,
  },
];

const towerRaw = [
  // Floor 1 — Emerald Gate
  {
    id: 't1-1',
    name: 'Coil Up',
    blurb: 'Warm up those coils.',
    floor: 1,
    objective: { type: 'length', target: 16 },
    rivals: { count: 3, difficulty: 0.38 },
    food: 145,
    reward: { coins: 80 },
    parTime: 32,
  },
  {
    id: 't1-2',
    name: 'Feeding Frenzy',
    blurb: 'A tower-sized appetite.',
    floor: 1,
    objective: { type: 'food', target: 16 },
    rivals: { count: 3, difficulty: 0.42 },
    food: 150,
    reward: { coins: 90 },
    parTime: 34,
  },
  {
    id: 't1-3',
    name: 'Gatekeeper',
    blurb: 'The Gatekeeper Boa guards the stairs.',
    floor: 1,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 1, difficulty: 0.44 },
    boss: { name: 'Gatekeeper Boa', length: 18, difficulty: 0.52, skin: 'royal', hp: 3 },
    food: 150,
    reward: { coins: 110 },
    parTime: 40,
  },
  // Floor 2 — Crystal Vault
  {
    id: 't2-1',
    name: 'Shard Rush',
    blurb: 'Grow to 24 before the crystals shatter.',
    floor: 2,
    objective: { type: 'timeTrial', metric: 'length', target: 24 },
    timeLimit: 75,
    rivals: { count: 4, difficulty: 0.54 },
    food: 165,
    reward: { coins: 120 },
  },
  {
    id: 't2-2',
    name: 'Cutpurse',
    blurb: 'Two rivals must end up in your belly.',
    floor: 2,
    objective: { type: 'eliminate', target: 2 },
    rivals: { count: 5, difficulty: 0.58 },
    food: 175,
    reward: { coins: 130 },
    parTime: 52,
  },
  {
    id: 't2-3',
    name: 'Prism Sentinel',
    blurb: 'Shatter the Prism Basilisk.',
    floor: 2,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 2, difficulty: 0.6 },
    boss: { name: 'Prism Basilisk', length: 26, difficulty: 0.7, skin: 'frost', hp: 3 },
    food: 165,
    reward: { coins: 150 },
    parTime: 55,
  },
  // Floor 3 — Magma Core
  {
    id: 't3-1',
    name: 'Pressure Cooker',
    blurb: 'Survive 55 seconds in the furnace.',
    floor: 3,
    objective: { type: 'survive', target: 55 },
    rivals: { count: 5, difficulty: 0.72 },
    food: 175,
    reward: { coins: 150 },
  },
  {
    id: 't3-2',
    name: 'Crown Thief',
    blurb: 'Steal the top spot from five rivals.',
    floor: 3,
    objective: { type: 'rank', target: 1, minLength: 16, hold: 2 },
    rivals: { count: 5, difficulty: 0.74 },
    food: 185,
    reward: { coins: 170 },
    parTime: 62,
  },
  {
    id: 't3-3',
    name: 'Inferno Wyrm',
    blurb: 'Extinguish the Inferno Wyrm.',
    floor: 3,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 2, difficulty: 0.78 },
    boss: { name: 'Inferno Wyrm', length: 32, difficulty: 0.88, skin: 'inferno', hp: 4 },
    food: 175,
    reward: { coins: 200 },
    parTime: 62,
  },
  // Floor 4 — Celestial Spire
  {
    id: 't4-1',
    name: 'Starving',
    blurb: 'Eat 22 orbs before the stars fade.',
    floor: 4,
    objective: { type: 'timeTrial', metric: 'food', target: 22 },
    timeLimit: 68,
    rivals: { count: 5, difficulty: 0.86 },
    food: 190,
    reward: { coins: 200 },
  },
  {
    id: 't4-2',
    name: 'Hunting Party',
    blurb: 'Five rivals enter. Eat three of them.',
    floor: 4,
    objective: { type: 'eliminate', target: 3 },
    rivals: { count: 5, difficulty: 0.8 },
    food: 190,
    reward: { coins: 230 },
    parTime: 68,
  },
  {
    id: 't4-3',
    name: 'Astral Naga',
    blurb: 'The Astral Naga awaits at the top of the tower.',
    floor: 4,
    objective: { type: 'boss', target: 1 },
    rivals: { count: 3, difficulty: 0.94 },
    boss: { name: 'Astral Naga', length: 42, difficulty: 1.0, skin: 'midnight', hp: 5 },
    food: 195,
    reward: { coins: 300 },
    parTime: 72,
  },
];

// ---------------------------------------------------------------------------
// Decoration / normalization
// ---------------------------------------------------------------------------

function decorateCampaign(raw, idx) {
  const chapterMeta = CAMPAIGN_CHAPTERS.find((c) => c.id === raw.chapter) || CAMPAIGN_CHAPTERS[0];
  const siblings = campaignRaw.filter((s) => s.chapter === raw.chapter);
  const chapterStage = siblings.findIndex((s) => s.id === raw.id) + 1;
  return {
    ...raw,
    mode: 'campaign',
    campaignIndex: idx,
    chapterStage,
    chapterCount: siblings.length,
    chapterName: chapterMeta.name,
    theme: chapterMeta.theme,
    timeLimit: raw.timeLimit ?? null,
    boss: raw.boss ?? null,
    parTime: raw.parTime ?? null,
  };
}

function decorateTower(raw, idx) {
  const floorMeta = TOWER_FLOORS.find((f) => f.id === raw.floor) || TOWER_FLOORS[0];
  const siblings = towerRaw.filter((s) => s.floor === raw.floor);
  const floorStage = siblings.findIndex((s) => s.id === raw.id) + 1;
  return {
    ...raw,
    mode: 'tower',
    towerIndex: idx,
    floorStage,
    floorCount: siblings.length,
    floorName: floorMeta.name,
    theme: floorMeta.theme,
    timeLimit: raw.timeLimit ?? null,
    boss: raw.boss ?? null,
    parTime: raw.parTime ?? null,
  };
}

export const CAMPAIGN_STAGES = campaignRaw.map(decorateCampaign);
export const TOWER_STAGES = towerRaw.map(decorateTower);
export const ALL_STAGES = [...CAMPAIGN_STAGES, ...TOWER_STAGES];
export const STAGE_MAP = Object.fromEntries(ALL_STAGES.map((s) => [s.id, s]));

export function getStage(id) {
  return STAGE_MAP[id] || null;
}

export function getFloorStages(floorId) {
  return TOWER_STAGES.filter((s) => s.floor === floorId);
}

export function getFloor(floorId) {
  return TOWER_FLOORS.find((f) => f.id === floorId) || null;
}

export function getChapter(chapterId) {
  return CAMPAIGN_CHAPTERS.find((c) => c.id === chapterId) || null;
}

export function getChapterStages(chapterId) {
  return CAMPAIGN_STAGES.filter((s) => s.chapter === chapterId);
}

/** Next stage in the same mode's linear order (campaign: next level, tower: next floor stage). */
export function getNextStage(id) {
  const stage = STAGE_MAP[id];
  if (!stage) return null;
  if (stage.mode === 'campaign') return CAMPAIGN_STAGES[stage.campaignIndex + 1] || null;
  return TOWER_STAGES[stage.towerIndex + 1] || null;
}

export function getPreviousStage(id) {
  const stage = STAGE_MAP[id];
  if (!stage) return null;
  if (stage.mode === 'campaign') return CAMPAIGN_STAGES[stage.campaignIndex - 1] || null;
  return TOWER_STAGES[stage.towerIndex - 1] || null;
}

/** Human readable objective metadata used across HUD, cards and result screens. */
export function getObjectiveInfo(stage) {
  const o = stage.objective || {};
  switch (o.type) {
    case 'length':
      return {
        icon: 'length',
        title: `Grow to length ${o.target}`,
        short: `Reach length ${o.target}`,
        verb: 'Reach length',
      };
    case 'food':
      return {
        icon: 'food',
        title: `Eat ${o.target} food orbs`,
        short: `Eat ${o.target} orbs`,
        verb: 'Eat orbs',
      };
    case 'eliminate':
      return {
        icon: 'eliminate',
        title: `Eat ${o.target} rival${o.target > 1 ? 's' : ''} whole`,
        short: `Eat ${o.target} rival${o.target > 1 ? 's' : ''}`,
        verb: 'Eat rivals',
      };
    case 'rank': {
      const need = o.minLength ? ` with length ${o.minLength}+` : '';
      return {
        icon: 'rank',
        title: `Claim rank #1${need}`,
        short: o.minLength ? `Rank #1 · length ${o.minLength}+` : 'Reach rank #1',
        verb: 'Rank #1',
      };
    }
    case 'survive':
      return {
        icon: 'survive',
        title: `Survive for ${o.target} seconds`,
        short: `Survive ${o.target}s`,
        verb: 'Survive',
      };
    case 'boss': {
      const name = stage.boss?.name || 'the boss';
      return {
        icon: 'boss',
        title: `Defeat ${name}`,
        short: `Defeat ${name}`,
        verb: 'Defeat boss',
      };
    }
    case 'timeTrial': {
      const what = o.metric === 'food' ? `Eat ${o.target} orbs` : `Reach length ${o.target}`;
      return {
        icon: 'time',
        title: `${what} in ${stage.timeLimit}s`,
        short: `${what} · ${stage.timeLimit}s`,
        verb: what,
      };
    }
    default:
      return { icon: 'length', title: 'Complete the objective', short: 'Objective', verb: 'Objective' };
  }
}

/** How many rival snakes (including boss) will be in the arena. */
export function getRivalCount(stage) {
  return (stage.rivals?.count || 0) + (stage.boss ? 1 : 0);
}

/** Map a 0..1 difficulty to a label + pip count for UI. */
export function getDifficultyInfo(stage) {
  const count = getRivalCount(stage);
  let d = stage.rivals?.difficulty || 0.2;
  if (stage.boss) d = Math.max(d, stage.boss.difficulty);
  const pips = Math.max(1, Math.min(5, Math.round(d * 4 + count * 0.12 + 0.4)));
  const labels = ['Gentle', 'Easy', 'Moderate', 'Tricky', 'Hard', 'Brutal'];
  return { pips, label: labels[Math.min(labels.length - 1, pips)] };
}

/** Location label such as "Chapter 1 · Stage 2" or "Floor 3 · Stage 1". */
export function getStageLocation(stage) {
  if (stage.mode === 'campaign') return `Chapter ${stage.chapter} · Stage ${stage.chapterStage}`;
  return `Floor ${stage.floor} · Stage ${stage.floorStage}`;
}
