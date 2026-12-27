import {
  CAMPAIGN_STAGES,
  TOWER_STAGES,
  TOWER_FLOORS,
  STAGE_MAP,
  getNextStage,
  getFloorStages,
  getStage,
} from './data/stages.js';
import { SKIN_MAP } from './data/skins.js';

export const SAVE_KEY = 'snakeClash.save.v1';

export function createDefaultSave() {
  return {
    version: 1,
    coins: 0,
    totalCoinsEarned: 0,
    bestScore: 0,
    totalKills: 0,
    totalFood: 0,
    gamesPlayed: 0,
    victories: 0,
    selectedSkin: 'emerald',
    ownedSkins: ['emerald'],
    sound: true,
    progress: {},
    floorBonuses: {},
  };
}

export function loadSave() {
  const base = createDefaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const save = {
      ...base,
      ...parsed,
      progress: parsed.progress && typeof parsed.progress === 'object' ? { ...parsed.progress } : {},
      floorBonuses: parsed.floorBonuses && typeof parsed.floorBonuses === 'object' ? { ...parsed.floorBonuses } : {},
      ownedSkins: Array.from(new Set(['emerald', ...(Array.isArray(parsed.ownedSkins) ? parsed.ownedSkins : [])])).filter(
        (id) => SKIN_MAP[id],
      ),
    };
    if (!save.ownedSkins.includes(save.selectedSkin) || !SKIN_MAP[save.selectedSkin]) save.selectedSkin = 'emerald';
    save.coins = Math.max(0, Number(save.coins) || 0);
    save.bestScore = Math.max(0, Number(save.bestScore) || 0);
    save.sound = save.sound !== false;
    return save;
  } catch (err) {
    console.warn('[Snake Clash] Could not read save, starting fresh.', err);
    return base;
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    console.warn('[Snake Clash] Could not write save.', err);
    return false;
  }
}

export function getStageRecord(save, stageId) {
  return save.progress[stageId] || null;
}

export function isStageCompleted(save, stageId) {
  return !!save.progress[stageId]?.completed;
}

export function areFloorStagesComplete(save, floorId) {
  const stages = getFloorStages(floorId);
  return stages.length > 0 && stages.every((s) => isStageCompleted(save, s.id));
}

export function isFloorUnlocked(save, floorId) {
  if (floorId === 1) return true;
  return areFloorStagesComplete(save, floorId - 1);
}

export function isStageUnlocked(save, stageId) {
  const stage = STAGE_MAP[stageId];
  if (!stage) return false;
  if (stage.mode === 'campaign') {
    if (stage.campaignIndex === 0) return true;
    return isStageCompleted(save, CAMPAIGN_STAGES[stage.campaignIndex - 1].id);
  }
  if (stage.floorStage > 1) {
    const stages = getFloorStages(stage.floor);
    return isStageCompleted(save, stages[stage.floorStage - 2].id);
  }
  return isFloorUnlocked(save, stage.floor);
}

export function getFloorStatus(save, floorId) {
  const floor = TOWER_FLOORS.find((f) => f.id === floorId);
  const stages = getFloorStages(floorId);
  const cleared = stages.filter((s) => isStageCompleted(save, s.id)).length;
  return {
    floor,
    stages,
    unlocked: isFloorUnlocked(save, floorId),
    completed: stages.length > 0 && cleared === stages.length,
    cleared,
    total: stages.length,
    bonusClaimed: !!save.floorBonuses[floorId],
    reward: floor?.reward || 0,
  };
}

export function getCampaignStats(save) {
  const total = CAMPAIGN_STAGES.length;
  let completed = 0;
  let stars = 0;
  let maxStars = 0;
  let unlocked = 0;
  for (const stage of CAMPAIGN_STAGES) {
    if (isStageUnlocked(save, stage.id)) unlocked++;
    const rec = getStageRecord(save, stage.id);
    if (rec?.completed) completed++;
    stars += Math.min(3, rec?.stars || 0);
    maxStars += 3;
  }
  return { total, completed, stars, maxStars, unlocked };
}

export function getTowerStats(save) {
  const total = TOWER_STAGES.length;
  let completed = 0;
  let stars = 0;
  let maxStars = 0;
  let floorsUnlocked = 0;
  let floorsCompleted = 0;
  for (const stage of TOWER_STAGES) {
    if (isStageCompleted(save, stage.id)) completed++;
    const rec = getStageRecord(save, stage.id);
    stars += Math.min(3, rec?.stars || 0);
    maxStars += 3;
  }
  for (const floor of TOWER_FLOORS) {
    if (isFloorUnlocked(save, floor.id)) floorsUnlocked++;
    if (areFloorStagesComplete(save, floor.id)) floorsCompleted++;
  }
  return { total, completed, stars, maxStars, floorsUnlocked, floorsCompleted, floorsTotal: TOWER_FLOORS.length };
}

/** The next campaign stage the player should play (falls back to the last stage when all clear). */
export function getCampaignContinue(save) {
  const stages = CAMPAIGN_STAGES;
  const next = stages.find((s) => isStageUnlocked(save, s.id) && !isStageCompleted(save, s.id));
  if (next) {
    return {
      stage: next,
      allComplete: false,
      label: 'Continue Adventure',
      sub: `Chapter ${next.chapter} · Stage ${next.chapterStage} — ${next.name}`,
    };
  }
  const last = stages[stages.length - 1];
  return {
    stage: last,
    allComplete: true,
    label: 'Replay Finale',
    sub: 'Campaign complete — chase a better score!',
  };
}

/** The next uncompleted unlocked tower stage, or null if the whole tower is cleared. */
export function getTowerContinue(save) {
  for (const stage of TOWER_STAGES) {
    if (isStageUnlocked(save, stage.id) && !isStageCompleted(save, stage.id)) {
      return {
        stage,
        allComplete: false,
        label: 'Climb the Tower',
        sub: `Floor ${stage.floor} · Stage ${stage.floorStage} — ${stage.name}`,
      };
    }
  }
  const last = TOWER_STAGES[TOWER_STAGES.length - 1];
  return {
    stage: last,
    allComplete: true,
    label: 'Replay Tower Finale',
    sub: 'Tower conquered — relive the final battle!',
  };
}

/** Stars: timed stages reward time left; other stages use a par time. Survive always gets 3. */
export function calculateStars(stage, result) {
  if (stage.objective.type === 'survive') return 3;
  if (stage.timeLimit) {
    const limit = stage.timeLimit;
    const left = Math.max(0, result.timeLeft ?? limit - (result.elapsed || 0));
    const ratio = left / limit;
    if (ratio >= 0.35) return 3;
    if (ratio >= 0.15) return 2;
    return 1;
  }
  const par = stage.parTime || 45;
  const elapsed = result.elapsed || 0;
  if (elapsed <= par) return 3;
  if (elapsed <= par * 1.45) return 2;
  return 1;
}

function recordCommonStats(save, result) {
  save.gamesPlayed = (save.gamesPlayed || 0) + 1;
  save.totalFood = (save.totalFood || 0) + Math.max(0, Math.round(result.foodCollected || 0));
  save.totalKills = (save.totalKills || 0) + Math.max(0, Math.round(result.kills || 0));
}

/** Apply all rewards, records and unlocks for a victory. Mutates `save` and persists it. */
export function applyVictory(save, stage, result) {
  recordCommonStats(save, result);
  save.victories = (save.victories || 0) + 1;
  const score = Math.max(0, Math.round(result.score || 0));
  const elapsed = Math.max(0, result.elapsed || 0);
  const stars = calculateStars(stage, result);
  const prev = save.progress[stage.id];
  const firstClear = !prev?.completed;

  const coinsFromStage = firstClear
    ? stage.reward.coins
    : Math.max(10, Math.round(stage.reward.coins * 0.25));

  const record = {
    completed: true,
    clears: (prev?.clears || 0) + 1,
    stars: Math.max(prev?.stars || 0, stars),
    bestScore: Math.max(prev?.bestScore || 0, score),
    bestTime: prev?.bestTime != null ? Math.min(prev.bestTime, elapsed) : elapsed,
    lastClearedAt: Date.now(),
  };
  save.progress[stage.id] = record;

  // Floor completion bonus (once per floor)
  let floorBonus = null;
  if (stage.mode === 'tower') {
    const floor = TOWER_FLOORS.find((f) => f.id === stage.floor);
    if (floor && !save.floorBonuses[floor.id] && areFloorStagesComplete(save, floor.id)) {
      save.floorBonuses[floor.id] = true;
      floorBonus = { id: floor.id, name: floor.name, coins: floor.reward };
    }
  }

  const totalCoins = coinsFromStage + (floorBonus?.coins || 0);
  save.coins = (save.coins || 0) + totalCoins;
  save.totalCoinsEarned = (save.totalCoinsEarned || 0) + totalCoins;
  save.bestScore = Math.max(save.bestScore || 0, score);
  persistSave(save);

  const nextStage = getNextStage(stage.id);
  return {
    firstClear,
    stars,
    coinsFromStage,
    floorBonus,
    coinsTotal: totalCoins,
    nextStage,
    score,
    bestScore: record.bestScore,
    isNewBest: score >= record.bestScore,
  };
}

/** Record stats for a defeat (no coins or unlocks). Mutates `save` and persists it. */
export function applyDefeat(save, stage, result) {
  recordCommonStats(save, result);
  const score = Math.max(0, Math.round(result.score || 0));
  save.bestScore = Math.max(save.bestScore || 0, score);
  persistSave(save);
  return { score };
}

/** Purchase a skin. Returns { ok, reason }. */
export function purchaseSkin(save, skinId) {
  const skin = SKIN_MAP[skinId];
  if (!skin) return { ok: false, reason: 'unknown' };
  if (save.ownedSkins.includes(skinId)) return { ok: true, reason: 'owned' };
  if (save.coins < skin.price) return { ok: false, reason: 'coins' };
  save.coins -= skin.price;
  save.ownedSkins.push(skinId);
  save.selectedSkin = skinId;
  persistSave(save);
  return { ok: true, reason: 'bought' };
}

export function selectSkin(save, skinId) {
  if (!save.ownedSkins.includes(skinId)) return false;
  save.selectedSkin = skinId;
  persistSave(save);
  return true;
}

export function resetAllProgress() {
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}

/** Convenience for tests / debugging. */
export function getStageOrThrow(id) {
  const s = getStage(id);
  if (!s) throw new Error(`Unknown stage ${id}`);
  return s;
}
