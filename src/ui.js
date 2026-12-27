/**
 * SNAKE CLASH — DOM rendering helpers
 * Pure string builders for every menu / page / result / modal view.
 * Event handling lives in main.js (event delegation via data-* attributes).
 */
import {
  CAMPAIGN_CHAPTERS,
  CAMPAIGN_STAGES,
  TOWER_FLOORS,
  THEMES,
  getChapterStages,
  getDifficultyInfo,
  getFloorStages,
  getObjectiveInfo,
  getRivalCount,
  getStageLocation,
  getNextStage,
} from './data/stages.js';
import { SKINS, SKIN_MAP } from './data/skins.js';
import {
  getCampaignStats,
  getTowerStats,
  getFloorStatus,
  isStageUnlocked,
  getCampaignContinue,
  getTowerContinue,
} from './progress.js';
import { formatTime, formatNumber } from './game/utils.js';

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function icon(name, cls = 'ic') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}" /></svg>`;
}

const OBJ_ICONS = {
  length: 'trending-up',
  food: 'orb',
  eliminate: 'skull',
  rank: 'trophy',
  survive: 'heart',
  boss: 'crown',
  time: 'clock',
};

export function objIconName(iconKey) {
  return OBJ_ICONS[iconKey] || 'trending-up';
}

export function starsHtml(count, cls = '') {
  let html = `<span class="stars ${cls}" aria-label="${count} of 3 stars">`;
  for (let i = 0; i < 3; i++) {
    html += `<svg class="ic ${i < count ? 'on' : ''}" aria-hidden="true"><use href="#i-star" /></svg>`;
  }
  return html + '</span>';
}

export function pipsHtml(pips) {
  let html = '<span class="pips" aria-hidden="true">';
  for (let i = 0; i < 5; i++) html += `<i class="${i < pips ? 'on' : ''}"></i>`;
  return html + '</span>';
}

/** CSS-only snake portrait used in menus, the shop and the HUD-free previews. */
export function skinBlobHtml(skin) {
  const [c1, c2, c3] = skin.css;
  return `<span class="blob" style="--c1:${c1};--c2:${c2};--c3:${c3}">
    <span class="blob-body"></span>
    <span class="blob-eye left"></span>
    <span class="blob-eye right"></span>
    <svg class="blob-tongue" viewBox="0 0 24 20" aria-hidden="true"><path d="M1 10h12m0 0l8-7m-8 7l8 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" /></svg>
  </span>`;
}

/* ==========================================================================
   Top bar / menu
   ========================================================================== */

export function refreshChrome(save) {
  const coins = document.getElementById('top-coins');
  const best = document.getElementById('top-best');
  if (coins) coins.textContent = formatNumber(save.coins);
  if (best) best.textContent = formatNumber(save.bestScore);

  const soundIcon = document.getElementById('sound-icon');
  if (soundIcon) soundIcon.setAttribute('href', save.sound ? '#i-volume-on' : '#i-volume-off');
  const soundBtn = document.getElementById('sound-toggle');
  if (soundBtn) {
    soundBtn.setAttribute('aria-label', save.sound ? 'Mute sound' : 'Enable sound');
    soundBtn.title = save.sound ? 'Sound on' : 'Sound off';
  }
}

export function refreshMenu(save) {
  const camp = getCampaignContinue(save);
  const tower = getTowerContinue(save);

  const cl = document.getElementById('continue-label');
  const cs = document.getElementById('continue-sub');
  if (cl) cl.textContent = camp.label;
  if (cs) cs.textContent = camp.sub;

  const tl = document.getElementById('tower-quick-label');
  const ts = document.getElementById('tower-quick-sub');
  if (tl) tl.textContent = tower.label;
  if (ts) ts.textContent = tower.sub;

  const cStats = getCampaignStats(save);
  const tStats = getTowerStats(save);

  setText('menu-campaign-stat', `${cStats.completed} / ${cStats.total} stages`);
  setWidth('menu-campaign-bar', (cStats.completed / Math.max(1, cStats.total)) * 100);
  setText('menu-tower-stat', `Floor ${Math.max(1, tStats.floorsUnlocked)} / ${tStats.floorsTotal} · ${tStats.completed}/${tStats.total} trials`);
  setWidth('menu-tower-bar', (tStats.completed / Math.max(1, tStats.total)) * 100);
  setText('menu-best', formatNumber(save.bestScore));

  let bestSub = 'Your legend starts here';
  if (save.bestScore > 0) bestSub = `${cStats.completed > 0 ? 'Campaign star' : 'Arena rookie'} · ${formatNumber(save.totalCoinsEarned)} coins earned`;
  if (cStats.completed === cStats.total) bestSub = 'Campaign conquered — Tower awaits!';
  else if (tStats.floorsCompleted === tStats.floorsTotal) bestSub = 'Tower of Trials conquered — legendary!';
  else if (cStats.completed > 0) bestSub = `${cStats.stars}/${cStats.maxStars} stars · ${formatNumber(save.totalCoinsEarned)} coins earned`;
  setText('menu-best-sub', bestSub);

  const skin = SKIN_MAP[save.selectedSkin] || SKINS[0];
  setText('menu-skin-name', skin.name);
  const preview = document.getElementById('menu-skin-preview');
  if (preview) preview.innerHTML = skinBlobHtml(skin);
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}
function setWidth(id, pct) {
  const el = document.getElementById(id);
  if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}

/* ==========================================================================
   Campaign
   ========================================================================== */

function stageCardHtml(stage, save) {
  const unlocked = isStageUnlocked(save, stage.id);
  const rec = save.progress[stage.id];
  const completed = !!rec?.completed;
  const obj = getObjectiveInfo(stage);
  const diff = getDifficultyInfo(stage);
  const rivals = getRivalCount(stage);
  const theme = THEMES[stage.theme] || THEMES.ocean;
  const stars = completed ? Math.min(3, rec?.stars || 0) : 0;
  const tag = stage.mode === 'campaign' ? `Stage ${stage.chapterStage}` : `Stage ${stage.floorStage}`;

  const meta = [];
  meta.push(`<span class="meta-chip">${icon('users')}${rivals} rival${rivals === 1 ? '' : 's'}</span>`);
  meta.push(`<span class="meta-chip" title="Difficulty: ${diff.label}">${pipsHtml(diff.pips)}${diff.label}</span>`);
  if (stage.timeLimit) meta.push(`<span class="meta-chip timer">${icon('clock')}${stage.timeLimit}s limit</span>`);
  else if (stage.parTime && stage.objective.type !== 'survive') meta.push(`<span class="meta-chip">${icon('zap')}Par ${stage.parTime}s</span>`);

  let footRight;
  if (!unlocked) footRight = `<span class="stage-best">Locked</span>`;
  else if (completed) footRight = `<span class="stage-best" title="Best score">Best ${formatNumber(rec.bestScore || 0)}</span><span class="stage-go">Play ${icon('arrow-right')}</span>`;
  else footRight = `<span class="stage-go">Play ${icon('arrow-right')}</span>`;

  const topRight = unlocked ? starsHtml(stars) : `<span class="stage-lock">${icon('lock')}</span>`;

  return `<button
    type="button"
    class="stage-card ${completed ? 'cleared' : ''} ${unlocked ? '' : 'locked'}"
    style="--accent:${theme.rim}"
    data-stage-id="${stage.id}"
    data-unlocked="${unlocked ? '1' : '0'}"
    aria-label="${esc(tag)}: ${esc(stage.name)}${unlocked ? '' : ' (locked)'}"
  >
    <span class="stage-top">
      <span class="stage-tag">${tag}</span>
      <span class="stage-top-right">${topRight}</span>
    </span>
    <h4>${esc(stage.name)}</h4>
    <p class="stage-blurb">${esc(stage.blurb)}</p>
    <span class="stage-obj ${stage.objective.type === 'boss' ? 'boss-obj' : ''}">
      <span class="obj-ic">${icon(objIconName(obj.icon))}</span>
      <span>${esc(obj.title)}</span>
    </span>
    <span class="stage-meta">${meta.join('')}</span>
    <span class="stage-foot">
      <span class="stage-reward"><span class="coin-dot"></span>+${stage.reward.coins}</span>
      <span style="display:inline-flex;align-items:center;gap:7px">${footRight}</span>
    </span>
  </button>`;
}

export function campaignSummaryHtml(save) {
  const s = getCampaignStats(save);
  return `
    <div class="pc-stat"><small>Stages cleared</small><b>${s.completed} / ${s.total}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Stars earned</small><b>${icon('star')}${s.stars} / ${s.maxStars}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Coins earned</small><b>${formatNumber(save.totalCoinsEarned)}</b></div>`;
}

export function campaignChaptersHtml(save) {
  return CAMPAIGN_CHAPTERS.map((chapter) => {
    const stages = getChapterStages(chapter.id);
    const theme = THEMES[chapter.theme] || THEMES.ocean;
    let cleared = 0;
    let stars = 0;
    for (const s of stages) {
      const rec = save.progress[s.id];
      if (rec?.completed) cleared++;
      stars += Math.min(3, rec?.stars || 0);
    }
    return `<section class="chapter-card" style="--accent:${theme.rim};--accent-2:${theme.rim2}">
      <header class="chapter-head">
        <div class="chapter-id">
          <div class="chapter-badge">${chapter.id}</div>
          <div class="chapter-name">
            <h3>${esc(chapter.name)}</h3>
            <span>${esc(chapter.tagline)}</span>
          </div>
        </div>
        <div class="chapter-meta">
          ${starsHtml(stars)}
          <span class="chapter-pill">${cleared} / ${stages.length} cleared</span>
        </div>
      </header>
      <div class="stage-grid">${stages.map((s) => stageCardHtml(s, save)).join('')}</div>
    </section>`;
  }).join('');
}

/* ==========================================================================
   Tower
   ========================================================================== */

export function towerSummaryHtml(save) {
  const s = getTowerStats(save);
  return `
    <div class="pc-stat"><small>Floors unlocked</small><b>${s.floorsUnlocked} / ${s.floorsTotal}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Floors conquered</small><b>${s.floorsCompleted} / ${s.floorsTotal}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Tower stars</small><b>${icon('star')}${s.stars} / ${s.maxStars}</b></div>`;
}

export function towerFloorsHtml(save) {
  const totalFloors = TOWER_FLOORS.length;
  return TOWER_FLOORS.map((floor) => {
    const status = getFloorStatus(save, floor.id);
    const theme = THEMES[floor.theme] || THEMES.ocean;
    const stages = getFloorStages(floor.id);
    let stars = 0;
    for (const s of stages) stars += Math.min(3, save.progress[s.id]?.stars || 0);

    const bonusChip = status.bonusClaimed
      ? `<span class="bonus-chip claimed">${icon('check')}Floor bonus claimed +${floor.reward}</span>`
      : `<span class="bonus-chip" title="Clear every stage on this floor"><span class="coin-dot"></span>Floor bonus +${floor.reward}</span>`;

    const lockedNote = status.unlocked
      ? ''
      : `<div class="floor-locked-note">${icon('lock')}Clear all three trials on Floor ${floor.id - 1} — ${esc(TOWER_FLOORS[floor.id - 2]?.name || 'previous floor')} — to unlock this floor.</div>`;

    return `<section class="floor-card ${status.unlocked ? '' : 'locked-floor'}" style="--accent:${theme.rim};--accent-2:${theme.rim2}">
      <header class="floor-head">
        <div class="floor-id">
          <div class="floor-num"><small>FLOOR</small>${floor.id}</div>
          <div class="floor-name">
            <h3>${esc(floor.name)}</h3>
            <span>${esc(floor.tagline)}</span>
          </div>
        </div>
        <div class="floor-right">
          ${stars > 0 ? starsHtml(stars) : ''}
          <span class="chapter-pill">${status.cleared} / ${status.total} cleared</span>
          ${bonusChip}
        </div>
      </header>
      ${lockedNote}
      <div class="stage-grid">${stages.map((s) => stageCardHtml(s, save)).join('')}</div>
    </section>`;
    // totalFloors referenced for future extension notices
  }).join('') + (totalFloors < 4 ? '' : '');
}

/* ==========================================================================
   Skins shop
   ========================================================================== */

export function skinWalletHtml(save) {
  const owned = save.ownedSkins.filter((id) => SKIN_MAP[id]).length;
  const skin = SKIN_MAP[save.selectedSkin] || SKINS[0];
  return `
    <div class="pc-stat"><small>Your coins</small><b>${icon('coin')}${formatNumber(save.coins)}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Skins owned</small><b>${owned} / ${SKINS.length}</b></div>
    <div class="pc-divider"></div>
    <div class="pc-stat"><small>Equipped</small><b>${esc(skin.name)}</b></div>`;
}

export function skinsHtml(save) {
  return SKINS.map((skin) => {
    const owned = save.ownedSkins.includes(skin.id);
    const selected = save.selectedSkin === skin.id;
    const afford = save.coins >= skin.price;
    let action;
    if (selected) {
      action = `<button class="btn btn-primary skin-action" type="button" data-skin-action="selected" disabled>${icon('check')}Equipped</button>`;
    } else if (owned) {
      action = `<button class="btn btn-ghost skin-action" type="button" data-skin-action="equip" data-skin-id="${skin.id}">Equip</button>`;
    } else if (afford) {
      action = `<button class="btn btn-gold skin-action" type="button" data-skin-action="buy" data-skin-id="${skin.id}"><span class="coin-dot"></span>Buy · ${formatNumber(skin.price)}</button>`;
    } else {
      action = `<button class="btn skin-action locked-buy" type="button" data-skin-action="locked" data-skin-id="${skin.id}" title="Not enough coins — you need ${formatNumber(skin.price - save.coins)} more">${icon('lock')}${formatNumber(skin.price)} coins</button>`;
    }
    return `<article class="skin-card ${selected ? 'selected' : ''}" style="--c1:${skin.css[0]};--c2:${skin.css[1]};--c3:${skin.css[2]}">
      ${selected ? '<span class="skin-equipped">Equipped</span>' : owned ? '<span class="skin-owned-tag">Owned</span>' : ''}
      <div class="skin-preview">${skinBlobHtml(skin)}</div>
      <h4>${esc(skin.name)}</h4>
      <div class="skin-colorway" aria-hidden="true"><i style="background:${skin.css[0]}"></i><i style="background:${skin.css[1]}"></i><i style="background:${skin.css[2]}"></i></div>
      <p class="skin-desc">${esc(skin.desc)}</p>
      ${action}
    </article>`;
  }).join('');
}

/* ==========================================================================
   Result overlay
   ========================================================================== */

function nextLabel(stage, next) {
  if (!next) return null;
  if (next.mode === 'campaign') return next.chapter !== stage.chapter ? 'Next Chapter' : 'Next Level';
  return next.floor !== stage.floor ? 'Next Floor' : 'Next Stage';
}

export function resultHtml(result, stage, outcome, save) {
  const victory = result.victory;
  const stats = result.stats;
  const obj = getObjectiveInfo(stage);
  const loc = getStageLocation(stage);
  const next = victory ? getNextStage(stage.id) : null;
  const death = result.deathInfo || {};
  const safeKiller = esc(death.killerName || 'a rival');

  let sub;
  if (victory) {
    if (next) sub = `Objective complete — <b>${esc(next.name)}</b> is waiting for you.`;
    else if (stage.mode === 'tower') sub = 'You have conquered the entire Tower of Trials. You are a legend!';
    else sub = 'Every chapter cleared. The arena bows to the one true Snake Clash champion!';
  } else if (death.reason === 'wall') {
    sub = 'You crashed into the energy wall. Keep an eye on the glowing rim!';
  } else if (death.reason === 'time') {
    sub = 'Time ran out before the objective was complete. Plan a faster route!';
  } else if (death.reason === 'headon') {
    sub = 'Head-on clash! Both snakes bounced apart — shake it off and go again.';
  } else if (death.reason === 'eaten' && death.killerName) {
    sub = `<b>${safeKiller}</b> swallowed you whole! Grow longer by biting rivals&rsquo; tails — then come back for revenge.`;
  } else if (death.reason === 'body' && death.killerName) {
    sub = `<b>${safeKiller}</b> took you down. Watch out for bigger heads and bite their tails instead!`;
  } else if (death.reason === 'objective') {
    sub = `You were eliminated before finishing: <b>${esc(obj.title)}</b>.`;
  } else {
    sub = `Objective: <b>${esc(obj.title)}</b>.`;
  }

  const title = victory ? 'VICTORY!' : 'GAME OVER';
  const kicker = victory ? `${loc} · COMPLETE` : `${loc} · FAILED`;

  // ---- Stars ----
  let starsBlock = '';
  if (victory) {
    let starIcons = '';
    for (let i = 0; i < 3; i++) {
      starIcons += `<svg class="ic ${i < outcome.stars ? 'on' : ''}" style="--d:${0.12 + i * 0.17}s" aria-hidden="true"><use href="#i-star" /></svg>`;
    }
    const starLabel =
      outcome.stars === 3 ? 'Perfect run — three stars!' : outcome.stars === 2 ? 'Two stars — beat the par time for three!' : 'One star — clear it faster for more stars!';
    starsBlock = `<div class="result-stars" aria-label="${outcome.stars} of 3 stars">${starIcons}</div>
      <div class="result-stars-label">${starLabel}</div>`;
  }

  // ---- Stats ----
  const timeStat =
    stats.timeLimit != null
      ? `<div class="rstat"><small>Time left</small><b>${formatTime(stats.timeLeft || 0)}</b><span>of ${stats.timeLimit}s</span></div>`
      : `<div class="rstat"><small>Time</small><b>${stats.elapsed.toFixed(1)}s</b><span>PLACEHOLDER_SUB</span></div>`;

  const scoreSub = victory ? (outcome.isNewBest ? 'New personal best!' : `Best ${formatNumber(outcome.bestScore)}`) : `Best ${formatNumber(save.bestScore)}`;
  const rankSub = stats.rank === 1 ? 'arena leader' : stats.rank > 0 ? 'still climbing' : 'eliminated';
  const timeSub = stats.timeLimit != null ? `of ${stats.timeLimit}s` : victory ? (stage.parTime ? `par ${stage.parTime}s` : 'on the clock') : 'survived';

  const statsBlock = `
    <div class="rstat"><small>Score</small><b>${formatNumber(stats.score)}</b><span>${scoreSub}</span></div>
    <div class="rstat"><small>Length</small><b>${stats.length}</b><span>${stats.length >= 10 ? 'mighty coils' : 'growing strong'}</span></div>
    <div class="rstat"><small>Food eaten</small><b>${stats.foodCollected}</b><span>orbs collected</span></div>
    <div class="rstat"><small>Rivals eaten</small><b>${stats.kills}</b><span>${stats.kills > 0 ? 'ruthless!' : 'play it safe'}</span></div>
    ${timeStat.replace('PLACEHOLDER_SUB', timeSub)}
    <div class="rstat"><small>Final rank</small><b>${stats.rank > 0 ? `#${stats.rank}` : '—'}</b><span>${rankSub}</span></div>`;

  // ---- Reward ----
  let rewardBlock;
  if (victory) {
    const bonusHtml = outcome.floorBonus
      ? `<div class="floor-bonus-banner">
          <span class="fb-icon">${icon('gift')}</span>
          <span><small>Floor bonus claimed</small><b>Floor ${outcome.floorBonus.id} — ${esc(outcome.floorBonus.name)} conquered!</b></span>
          <span class="fb-coins">+${formatNumber(outcome.floorBonus.coins)}</span>
        </div>`
      : '';
    rewardBlock = `
      <div class="reward-box">
        <div class="reward-main">
          <span class="coin-big"></span>
          <div>
            <small>${outcome.firstClear ? 'First clear reward' : 'Replay reward'}</small>
            <b>+${formatNumber(outcome.coinsTotal)} coin${outcome.coinsTotal === 1 ? '' : 's'}</b>
          </div>
        </div>
        <div class="reward-side">
          ${outcome.firstClear ? `Stage reward +${outcome.coinsFromStage}` : `25% replay reward +${outcome.coinsFromStage}`}${outcome.floorBonus ? ` · Floor bonus +${outcome.floorBonus.coins}` : ''}<br>
          Wallet: <b>${formatNumber(save.coins)} coins</b>
        </div>
      </div>
      ${bonusHtml}`;
  } else {
    rewardBlock = `
      <div class="reward-box no-reward">
        <div class="reward-main">
          <span class="coin-big"></span>
          <div>
            <small>No reward this run</small>
            <b>Defeat earns no coins</b>
          </div>
        </div>
        <div class="reward-side">
          Objective: <b>${esc(obj.title)}</b><br>
          Clear the objective to earn coins and unlock the next stage.
        </div>
      </div>`;
  }

  // ---- Actions ----
  const actions = [];
  if (victory && next) {
    actions.push(
      `<button class="btn btn-primary btn-lg" type="button" data-result-action="next" data-next-id="${next.id}">${nextLabel(stage, next)} ${icon('arrow-right')}</button>`,
    );
  }
  if (victory) {
    actions.push(
      `<button class="btn btn-ghost btn-lg" type="button" data-result-action="retry" data-stage-id="${stage.id}">${icon('retry')}Retry</button>`,
    );
  } else {
    actions.push(
      `<button class="btn btn-primary btn-lg" type="button" data-result-action="retry" data-stage-id="${stage.id}">${icon('retry')}Retry Stage</button>`,
    );
  }
  actions.push(
    `<button class="btn btn-soft" type="button" data-result-action="select">${icon('layers')}Stage Select</button>`,
    `<button class="btn btn-soft" type="button" data-result-action="home">${icon('home')}Home</button>`,
  );

  return `<div class="modal-card result-card ${victory ? 'victory' : 'defeat'}" role="document">
    <div class="result-glow"></div>
    <div class="result-top">
      <div class="result-icon">${icon(victory ? 'trophy' : 'skull')}</div>
      <span class="modal-kicker">${esc(kicker)}</span>
      <h2 class="result-title">${title}</h2>
      <p class="result-sub">${sub}</p>
    </div>
    ${starsBlock}
    <div class="result-stats">${statsBlock}</div>
    ${rewardBlock}
    <div class="result-actions">${actions.join('')}</div>
  </div>`;
}

/* ==========================================================================
   How to play
   ========================================================================== */

export function howToHtml() {
  return `<div class="modal-card howto-card" role="document">
    <button class="modal-close" type="button" data-modal-close aria-label="Close how to play">${icon('close')}</button>
    <span class="modal-kicker">Field Manual</span>
    <h2>How to Play</h2>
    <p>Guide your snake around the glowing arena, gobble up food to grow, and outsmart every rival. Each stage gives you one objective — finish it before someone finishes you.</p>
    <div class="howto-grid">
      <section class="howto-section">
        <h4>${icon('gamepad')}Controls</h4>
        <ul class="key-list">
          <li><span class="keys"><kbd>Mouse</kbd></span><span>Steer toward the cursor</span></li>
          <li><span class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</span><span>Steer with the keyboard</span></li>
          <li><span class="keys"><kbd>Click</kbd> / <kbd>Space</kbd> / <kbd>Shift</kbd></span><span>Hold to Boost</span></li>
          <li><span class="keys"><kbd>Esc</kbd> / <kbd>P</kbd></span><span>Pause the game</span></li>
          <li><span class="keys"><kbd>Touch drag</kbd> + <kbd>Boost</kbd></span><span>Play on mobile</span></li>
        </ul>
      </section>
      <section class="howto-section">
        <h4>${icon('info')}Rules of the Arena</h4>
        <ul class="rule-list">
          <li>Eat glowing orbs to <b>grow longer</b> and earn points. Gold orbs are worth the most.</li>
          <li><b>Bite rivals to grow!</b> Drive your head into another snake&rsquo;s body: everything from the bite point to its tail is severed and <b>added to your length</b>. Rivals can chomp you the same way.</li>
          <li>A bitten snake always keeps its head and a stub of at least 3 segments — body bites never finish anyone off, so <b>bite first, then go for the head</b>.</li>
          <li><b>Head-on:</b> the clearly longer snake <b>eats the shorter one whole</b> and gains all of its length. Evenly matched heads just <b>clash</b> and bounce apart.</li>
          <li>Hit the <b>energy wall</b> and you are eliminated. Only heads can chomp — bodies are food, not spikes.</li>
          <li><b>Bosses</b> wear crown armor: they hunt your tail, chomp your body, and every few seconds lower their crown and <b>charge straight at your head</b>. Meet the charge head-on to crack the armor (one point per clash), or swerve away and chomp their tail to shrink them and grow. Head-on hits with a boss always bounce &mdash; neither side gets swallowed &mdash; rival bites bounce off its body, and luring it into the energy wall still works.</li>
          <li>Snakes swallowed whole leave no leftovers; snakes that hit the wall burst into food anyone can eat.</li>
          <li><b>Boost</b> makes you faster, but it drains your energy meter — save some for escapes and chasing tails.</li>
        </ul>
      </section>
    </div>
    <div class="howto-section" style="margin-top:14px">
      <h4>${icon('trophy')}Stage Objectives</h4>
      <div class="objective-legend">
        <span>${icon('trending-up')}Reach a target length</span>
        <span>${icon('orb')}Eat a set number of orbs</span>
        <span>${icon('skull')}Eat rivals whole: shrink them with tail bites, then bite them head-on</span>
        <span>${icon('trophy')}Claim rank #1 in the arena</span>
        <span>${icon('heart')}Survive until time expires</span>
        <span>${icon('crown')}Defeat the boss snake</span>
        <span>${icon('clock')}Finish a target before the time limit</span>
      </div>
    </div>
    <div class="howto-foot">
      <button class="btn btn-primary btn-lg" type="button" data-modal-close>${icon('play')}Got it — let&rsquo;s slither</button>
    </div>
  </div>`;
}
