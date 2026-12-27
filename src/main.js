/**
 * SNAKE CLASH — application shell
 * Glues the 3D Game engine to the DOM UI: screens, navigation, HUD, result
 * overlays, save/progression, shop and audio.
 */
import { Game } from './game/Game.js';
import { audio } from './audio.js';
import * as Progress from './progress.js';
import * as UI from './ui.js';
import { getStage, getNextStage, getObjectiveInfo, getDifficultyInfo, getStageLocation, getRivalCount } from './data/stages.js';
import { SKIN_MAP } from './data/skins.js';
import { formatTime, formatNumber } from './game/utils.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;

let save = Progress.loadSave();
let game = null;
let currentScreen = 'menu';
let activeStage = null;
let lastResult = null;
let lastOutcome = null;
let showcaseDirty = false;
let pausedManually = false;
let touchMode = false;
let joystickPointer = null;

const prevHud = {
  countdown: null,
  goShown: false,
  lbHash: '',
  kills: -1,
  score: -1,
  timerText: '',
  timerLabel: '',
};
const hudEls = {};

/* ==========================================================================
   Boot
   ========================================================================== */

function boot() {
  cacheEls();
  touchMode = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  audio.setEnabled(save.sound);
  if (hudEls.hudNoise) hudEls.hudBoostHint.textContent = touchMode ? 'Hold BOOST button' : 'Hold Click / Space';

  game = new Game($('game-canvas'), {
    onHud: handleHud,
    onFinish: handleFinish,
    onSfx: (name) => audio.play(name),
    onGo: () => audio.play('go'),
    onPauseRequest: () => togglePause(),
    onAutoPause: () => {
      if (pausedManually) return;
      if (game && (game.state === 'playing' || game.state === 'countdown')) openPause();
    },
    onFeed: (item) => pushFeed(item.text, item.type),
    onJoystick: handleJoystick,
  });

  renderAll();
  UI.refreshChrome(save);
  UI.refreshMenu(save);
  bindEvents();
  showScreen('menu');
  window.__scBooted = true;

  // Audio contexts need a user gesture before they can make sound.
  const unlockAudio = () => {
    audio.init();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);

  // Debug / automation hook.
  window.__snakeClash = {
    get game() {
      return game;
    },
    get save() {
      return save;
    },
    get screen() {
      return currentScreen;
    },
    get stage() {
      return activeStage;
    },
    get result() {
      return lastResult;
    },
    get outcome() {
      return lastOutcome;
    },
    launch: (id) => {
      const s = getStage(id);
      if (s) launchStage(s);
      return !!s;
    },
    goto: (name) => showScreen(name),
    reloadSave: () => {
      save = Progress.loadSave();
      audio.setEnabled(save.sound);
      renderAll();
      UI.refreshChrome(save);
      UI.refreshMenu(save);
    },
    addCoins: (n) => {
      save.coins = Math.max(0, save.coins + Math.round(n));
      Progress.persistSave(save);
      renderAll();
      UI.refreshChrome(save);
      UI.refreshMenu(save);
    },
    pause: () => openPause(),
    resume: () => resumeGame(),
  };
}

function cacheEls() {
  const ids = [
    'topbar', 'top-coins', 'top-best', 'sound-toggle', 'sound-icon', 'game-canvas',
    'screen-menu', 'screen-campaign', 'screen-tower', 'screen-skins', 'screen-game',
    'continue-label', 'continue-sub', 'tower-quick-label', 'tower-quick-sub',
    'btn-continue', 'btn-tower-quick', 'btn-howto', 'btn-pause', 'btn-touch-boost',
    'menu-campaign-stat', 'menu-campaign-bar', 'menu-tower-stat', 'menu-tower-bar', 'menu-best', 'menu-best-sub',
    'menu-skin-preview', 'menu-skin-name',
    'campaign-chapters', 'campaign-summary', 'tower-floors', 'tower-summary', 'skin-grid', 'skin-wallet',
    'hud-obj-icon', 'hud-location', 'hud-level-name', 'hud-objective-text', 'hud-progress-bar', 'hud-progress-text', 'hud-par-text',
    'hud-leaderboard', 'hud-timer-pill', 'hud-timer-label', 'hud-timer-value', 'hud-score', 'hud-kills', 'hud-kills-pill', 'hud-score-pill',
    'game-feed', 'edge-warning', 'minimap', 'hud-boost', 'hud-boost-bar', 'hud-boost-hint', 'hud-length', 'hud-speed-state',
    'joystick', 'joystick-knob',
    'countdown-layer', 'countdown-location', 'countdown-name', 'countdown-obj-icon', 'countdown-obj-text', 'countdown-rivals', 'countdown-number',
    'overlay-pause', 'pause-objective-text', 'overlay-result', 'overlay-modal', 'toasts',
  ];
  for (const id of ids) hudEls[toCamel(id)] = $(id);
  hudEls.countdownNumber = $('countdown-number');
  hudEls.hudRoot = document.querySelector('#screen-game .hud');
  hudEls.hudNoise = true;
  hudEls.minimapCtx = hudEls.minimap ? hudEls.minimap.getContext('2d') : null;
}
function toCamel(id) {
  return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

/* ==========================================================================
   Rendering
   ========================================================================== */

function renderCampaign() {
  hudEls.campaignChapters.innerHTML = UI.campaignChaptersHtml(save);
  hudEls.campaignSummary.innerHTML = UI.campaignSummaryHtml(save);
}
function renderTower() {
  hudEls.towerFloors.innerHTML = UI.towerFloorsHtml(save);
  hudEls.towerSummary.innerHTML = UI.towerSummaryHtml(save);
}
function renderSkins() {
  hudEls.skinGrid.innerHTML = UI.skinsHtml(save);
  hudEls.skinWallet.innerHTML = UI.skinWalletHtml(save);
}
function renderAll() {
  renderCampaign();
  renderTower();
  renderSkins();
}

function showScreen(name) {
  const valid = ['menu', 'campaign', 'tower', 'skins', 'game'];
  if (!valid.includes(name)) name = 'menu';
  currentScreen = name;

  for (const sec of document.querySelectorAll('.screen')) {
    sec.classList.toggle('active', sec.id === `screen-${name}`);
  }
  hudEls.topbar.classList.toggle('hidden', name === 'game');
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === name);
  });

  if (name !== 'game') {
    hideAllOverlays();
    if (game && (game.state !== 'menu' || showcaseDirty)) {
      game.showMenu(save.selectedSkin);
      showcaseDirty = false;
    }
    hideJoystick();
    activeStage = null;
    if (name === 'campaign') renderCampaign();
    else if (name === 'tower') renderTower();
    else if (name === 'skins') renderSkins();
    UI.refreshChrome(save);
    UI.refreshMenu(save);
  }

  const scr = $(`screen-${name}`);
  if (scr) scr.scrollTop = 0;
}

/* ==========================================================================
   Overlays, toasts, feed
   ========================================================================== */

function hideAllOverlays() {
  for (const id of ['overlay-pause', 'overlay-result', 'overlay-modal']) {
    $(id)?.classList.add('hidden');
  }
}
function showOverlay(id) {
  const el = $(id);
  if (el) el.classList.remove('hidden');
}

function openModal(html) {
  hudEls.overlayModal.innerHTML = html;
  showOverlay('overlay-modal');
}
function closeModal() {
  hudEls.overlayModal.classList.add('hidden');
  hudEls.overlayModal.innerHTML = '';
}

function showToast(text, type = 'info') {
  const wrap = hudEls.toasts;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = UI.icon(type === 'error' ? 'info' : type === 'gold' ? 'star' : type === 'success' ? 'check' : 'info') + `<span>${UI.esc(text)}</span>`;
  wrap.appendChild(el);
  while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild);
  setTimeout(() => {
    if (el.parentNode === wrap) wrap.removeChild(el);
  }, 3100);
}

function pushFeed(text, type = 'info') {
  const feed = hudEls.gameFeed;
  if (!feed) return;
  const el = document.createElement('div');
  el.className = `feed-item ${type}`;
  el.textContent = text;
  feed.appendChild(el);
  while (feed.children.length > 4) feed.removeChild(feed.firstChild);
  setTimeout(() => {
    if (el.parentNode === feed) feed.removeChild(el);
  }, 3550);
}

function clearFeed() {
  if (hudEls.gameFeed) hudEls.gameFeed.innerHTML = '';
}

/* ==========================================================================
   Audio toggle
   ========================================================================== */

function toggleSound() {
  audio.init();
  save.sound = !save.sound;
  audio.setEnabled(save.sound);
  Progress.persistSave(save);
  UI.refreshChrome(save);
  if (save.sound) audio.play('click');
  showToast(save.sound ? 'Sound on' : 'Sound muted', 'info');
}

/* ==========================================================================
   Stage launching & pause
   ========================================================================== */

function launchStage(stage) {
  if (!stage) return;
  audio.init();
  pausedManually = false;
  activeStage = stage;
  lastResult = null;
  lastOutcome = null;

  hideAllOverlays();
  hudEls.overlayResult.innerHTML = '';
  clearFeed();
  hideJoystick();

  // Show the game screen (without resetting the 3D world).
  currentScreen = 'game';
  for (const sec of document.querySelectorAll('.screen')) {
    sec.classList.toggle('active', sec.id === 'screen-game');
  }
  hudEls.topbar.classList.add('hidden');
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));

  prepareHud(stage);

  const obj = getObjectiveInfo(stage);
  hudEls.countdownLocation.textContent = getStageLocation(stage).toUpperCase();
  hudEls.countdownName.textContent = stage.name;
  hudEls.countdownObjIcon.setAttribute('href', `#i-${UI.objIconName(obj.icon)}`);
  hudEls.countdownObjText.textContent = obj.title;
  const rivalCount = getRivalCount(stage);
  const diff = getDifficultyInfo(stage);
  let rivalsHtml = `<span>${rivalCount} rival${rivalCount === 1 ? '' : 's'} · ${diff.label}</span>`;
  if (stage.boss) rivalsHtml += `<span class="boss-chip">${UI.esc(stage.boss.name)} · BOSS</span>`;
  if (stage.timeLimit) rivalsHtml += `<span>Time limit ${stage.timeLimit}s</span>`;
  hudEls.countdownRivals.innerHTML = rivalsHtml;

  prevHud.countdown = null;
  prevHud.goShown = false;
  prevHud.lbHash = '';
  prevHud.kills = -1;
  prevHud.score = -1;
  prevHud.timerText = '';
  prevHud.timerLabel = '';
  hudEls.countdownLayer.classList.add('hidden');
  hudEls.countdownNumber.classList.remove('go');

  game.startStage(stage, save);
}

function prepareHud(stage) {
  const obj = getObjectiveInfo(stage);
  hudEls.hudLocation.textContent = getStageLocation(stage).toUpperCase();
  hudEls.hudLevelName.textContent = stage.name;
  hudEls.hudObjectiveText.textContent = obj.title;
  hudEls.hudObjIcon.innerHTML = UI.icon(UI.objIconName(obj.icon));
  hudEls.hudObjIcon.classList.toggle('boss', obj.icon === 'boss');
  let parText = '3★: clear it fast';
  if (stage.timeLimit) parText = `Time limit ${stage.timeLimit}s`;
  else if (obj.type === 'survive') parText = '3★: survive to win';
  else if (stage.parTime) parText = `3★ par ${stage.parTime}s`;
  hudEls.hudParText.textContent = parText;
  hudEls.hudProgressBar.style.width = '0%';
  hudEls.hudProgressText.textContent = obj.icon === 'rank' ? 'Rank #—' : '0%';
  hudEls.hudScore.textContent = '0';
  hudEls.hudKills.textContent = '0';
  hudEls.hudBoostBar.style.width = '100%';
  hudEls.hudBoost.classList.remove('boosting', 'low', 'empty');
  hudEls.hudSpeedState.textContent = 'Cruising';
  hudEls.hudLength.textContent = 'Length 4';
  hudEls.edgeWarning.classList.add('hidden');
  hudEls.hudLeaderboard.innerHTML = '';
  hudEls.hudTimerLabel.textContent = stage.timeLimit ? 'TIME LEFT' : 'TIME';
  hudEls.hudTimerValue.textContent = stage.timeLimit ? formatTime(stage.timeLimit) : '0:00';
  hudEls.hudTimerPill.classList.remove('urgent');
  drawMinimapEmpty();
}

function openPause() {
  if (!game || !activeStage) return;
  if (game.state !== 'playing' && game.state !== 'countdown') return;
  if (!game.pause()) return;
  pausedManually = true;
  const obj = getObjectiveInfo(activeStage);
  hudEls.pauseObjectiveText.innerHTML = `Objective: <b style="color:#fff">${UI.esc(obj.title)}</b> · ${UI.esc(activeStage.name)}`;
  hudEls.overlayResult.classList.add('hidden');
  showOverlay('overlay-pause');
  audio.play('back');
}

function resumeGame() {
  if (!game) return;
  hudEls.overlayPause.classList.add('hidden');
  if (game.state === 'paused') {
    game.resume();
    pausedManually = false;
    audio.play('click');
  }
}

function togglePause() {
  if (!game) return;
  if (game.state === 'paused') resumeGame();
  else openPause();
}

function quitToSelect() {
  const mode = activeStage?.mode || 'campaign';
  hudEls.overlayPause.classList.add('hidden');
  hudEls.overlayResult.classList.add('hidden');
  pausedManually = false;
  showScreen(mode === 'tower' ? 'tower' : 'campaign');
}

/* ==========================================================================
   Stage results
   ========================================================================== */

function handleFinish(result) {
  lastResult = result;
  if (result.victory) {
    lastOutcome = Progress.applyVictory(save, result.stage, result.stats);
  } else {
    lastOutcome = Progress.applyDefeat(save, result.stage, result.stats);
  }

  renderAll();
  UI.refreshChrome(save);
  UI.refreshMenu(save);
  hudEls.overlayResult.innerHTML = UI.resultHtml(result, result.stage, lastOutcome, save);
  showOverlay('overlay-result');
  prevHud.countdown = null;
  prevHud.goShown = false;
  hideJoystick();
}

function handleResultAction(btn) {
  const action = btn.dataset.resultAction;
  audio.play('click');
  if (action === 'next') {
    const next = getStage(btn.dataset.nextId) || (activeStage ? getNextStage(activeStage.id) : null);
    if (next) launchStage(next);
    return;
  }
  if (action === 'retry') {
    const stage = getStage(btn.dataset.stageId) || activeStage;
    if (stage) launchStage(stage);
    return;
  }
  if (action === 'select') {
    quitToSelect();
    return;
  }
  if (action === 'home') {
    showScreen('menu');
  }
}

/* ==========================================================================
   HUD updates
   ========================================================================== */

function handleHud(snap) {
  if (!snap) return;
  const { state } = snap;

  // ---- Countdown layer ----
  if (state === 'countdown') {
    hudEls.countdownLayer.classList.remove('hidden');
    hudEls.hudRoot?.classList.add('countdown-active');
    const n = Math.max(1, Math.ceil(snap.countdown - 0.0001));
    if (prevHud.countdown !== n) {
      prevHud.countdown = n;
      prevHud.goShown = false;
      const el = hudEls.countdownNumber;
      el.classList.remove('go');
      el.textContent = String(n);
      retriggerAnimation(el);
      audio.play('count');
    }
  } else if (state === 'playing' && snap.goTimer > 0) {
    if (!prevHud.goShown) {
      prevHud.goShown = true;
      prevHud.countdown = null;
      hudEls.countdownLayer.classList.remove('hidden');
      hudEls.hudRoot?.classList.add('countdown-active');
      const el = hudEls.countdownNumber;
      el.classList.add('go');
      el.textContent = 'GO!';
      retriggerAnimation(el);
    }
  } else if (!hudEls.countdownLayer.classList.contains('hidden')) {
    hudEls.countdownLayer.classList.add('hidden');
    hudEls.hudRoot?.classList.remove('countdown-active');
    prevHud.countdown = null;
    prevHud.goShown = false;
  }

  if (state !== 'playing' && state !== 'countdown') return;

  // ---- Objective progress ----
  const prog = snap.progress;
  hudEls.hudProgressBar.style.width = `${Math.round(Math.max(0, Math.min(1, prog.ratio)) * 1000) / 10}%`;
  hudEls.hudProgressText.textContent = prog.text;

  // ---- Score / kills / timer ----
  const score = snap.score;
  if (score !== prevHud.score) {
    prevHud.score = score;
    hudEls.hudScore.textContent = formatNumber(score);
  }
  const kills = snap.player.kills || 0;
  if (kills !== prevHud.kills) {
    prevHud.kills = kills;
    hudEls.hudKills.textContent = String(kills);
    if (kills > 0) {
      hudEls.hudKillsPill.animate?.(
        [{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }],
        { duration: 280, easing: 'ease-out' },
      );
    }
  }
  const timerMode = snap.timerMode;
  let timerText;
  let timerLabel;
  if (timerMode === 'down') {
    timerLabel = 'TIME LEFT';
    timerText = formatTime(Math.ceil(snap.timeLeft - 0.0001));
    hudEls.hudTimerPill.classList.toggle('urgent', snap.timeLeft <= 10 && state === 'playing');
  } else {
    timerLabel = 'TIME';
    timerText = formatTime(Math.floor(snap.elapsed + 0.0001));
    hudEls.hudTimerPill.classList.remove('urgent');
  }
  if (timerText !== prevHud.timerText) {
    prevHud.timerText = timerText;
    hudEls.hudTimerValue.textContent = timerText;
  }
  if (timerLabel !== prevHud.timerLabel) {
    prevHud.timerLabel = timerLabel;
    hudEls.hudTimerLabel.textContent = timerLabel;
  }

  // ---- Boost & length ----
  const p = snap.player;
  const energyPct = Math.round(Math.max(0, Math.min(1, p.boostEnergy)) * 100);
  hudEls.hudBoostBar.style.width = `${energyPct}%`;
  hudEls.hudBoost.classList.toggle('boosting', p.isBoosting);
  hudEls.hudBoost.classList.toggle('low', !p.isBoosting && p.boostEnergy < 0.22);
  hudEls.hudBoost.classList.toggle('empty', p.boostEnergy <= 0.02 && !p.isBoosting);
  const speedText = p.isBoosting ? 'Boosting!' : p.boostEnergy < 0.22 ? 'Recharging…' : 'Cruising';
  if (hudEls.hudSpeedState.textContent !== speedText) hudEls.hudSpeedState.textContent = speedText;
  const lenText = `Length ${p.length}`;
  if (hudEls.hudLength.textContent !== lenText) hudEls.hudLength.textContent = lenText;

  // ---- Edge warning ----
  hudEls.edgeWarning.classList.toggle('hidden', !snap.edgeWarning);

  // ---- Leaderboard ----
  const lb = snap.leaderboard;
  let hash = '';
  for (const row of lb) hash += `${row.id}:${row.length}:${row.hp ?? ''}:`;
  hash += `|${snap.stage.objective.type}:${prog.value}:${prog.target}`;
  if (hash !== prevHud.lbHash) {
    prevHud.lbHash = hash;
    renderLeaderboard(lb);
  }

  // ---- Minimap ----
  drawMinimap(snap);
}

function retriggerAnimation(el) {
  el.style.animation = 'none';
  // Reading offsetWidth restarts the CSS animation reliably.
  void el.offsetWidth;
  el.style.animation = '';
}

function renderLeaderboard(lb) {
  const list = hudEls.hudLeaderboard;
  if (!list) return;
  const maxRows = 5;
  let html = '';
  const playerIndex = lb.findIndex((r) => r.isPlayer);
  const rows = lb.slice(0, maxRows);
  if (playerIndex >= maxRows) {
    rows.push(null);
    rows.push(lb[playerIndex]);
  }
  for (const row of rows) {
    if (!row) {
      html += `<li class="lb-row gap-row"><span class="lb-rank">…</span><span class="lb-name">${lb.length - maxRows - 1 > 0 ? `${lb.length - maxRows - 1} more rivals` : '&nbsp;'}</span><span></span></li>`;
      continue;
    }
    html += `<li class="lb-row ${row.isPlayer ? 'me' : ''}">
      <span class="lb-rank">${row.rank}</span>
      <span class="lb-name"><i class="lb-dot" style="--c:${row.color}"></i>${UI.esc(row.name)}${row.isBoss ? `<span class="boss-tag">BOSS${row.maxHp ? ` ${row.hp ?? 0}/${row.maxHp}` : ''}</span>` : ''}</span>
      <span class="lb-len">${row.length}</span>
    </li>`;
  }
  if (playerIndex === -1) {
    html += `<li class="lb-row me"><span class="lb-rank">—</span><span class="lb-name"><i class="lb-dot" style="--c:#35f2e0"></i>You</span><span class="lb-len">Out</span></li>`;
  }
  list.innerHTML = html;
}

/* ---------- Minimap ---------- */

function drawMinimapEmpty() {
  const ctx = hudEls.minimapCtx;
  if (!ctx) return;
  const c = hudEls.minimap;
  const cx = c.width / 2;
  const cy = c.height / 2;
  const R = cx - 6;
  ctx.clearRect(0, 0, c.width, c.height);
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, R);
  g.addColorStop(0, 'rgba(20,48,88,0.85)');
  g.addColorStop(1, 'rgba(5,12,28,0.94)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,240,255,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,220,255,0.14)';
  ctx.lineWidth = 1.5;
  for (const k of [0.34, 0.67]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * k, 0, TAU);
    ctx.stroke();
  }
}

function colorToCss(color, alpha = 1) {
  if (typeof color === 'string') return color;
  // THREE.Color instances carry normalized r/g/b channels.
  if (color && typeof color === 'object' && 'r' in color) {
    const r = Math.round(Math.max(0, Math.min(1, color.r)) * 255);
    const g = Math.round(Math.max(0, Math.min(1, color.g)) * 255);
    const b = Math.round(Math.max(0, Math.min(1, color.b)) * 255);
    return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
  }
  const n = Number(color) || 0;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function drawMinimap(snap) {
  const ctx = hudEls.minimapCtx;
  const c = hudEls.minimap;
  if (!ctx || !c) return;
  const size = c.width;
  const cx = size / 2;
  const cy = size / 2;
  const R = cx - 6;
  const worldR = snap.arenaRadius - 0.5;
  const mx = (x) => cx + (x / worldR) * R;
  const my = (z) => cy + (z / worldR) * R;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.clip();

  // Arena floor
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, R);
  g.addColorStop(0, 'rgba(22,54,98,0.9)');
  g.addColorStop(1, 'rgba(5,12,28,0.96)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Rings
  ctx.strokeStyle = 'rgba(120,220,255,0.13)';
  ctx.lineWidth = 1.5;
  for (const k of [0.34, 0.67]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * k, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(130,225,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(cx - R, cy);
  ctx.lineTo(cx + R, cy);
  ctx.moveTo(cx, cy - R);
  ctx.lineTo(cx, cy + R);
  ctx.stroke();

  // Food dots
  const foods = snap.foods || [];
  for (let i = 0; i < foods.length; i++) {
    const f = foods[i];
    if (f.dead) continue;
    const px = mx(f.x);
    const py = my(f.z);
    if (f.kind === 'gold') {
      ctx.fillStyle = colorToCss(f.color, 0.95);
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = colorToCss(f.color, f.kind === 'rare' ? 0.8 : 0.5);
      ctx.beginPath();
      ctx.arc(px, py, f.kind === 'rare' ? 1.9 : 1.3, 0, TAU);
      ctx.fill();
    }
  }

  // Rivals (read positions straight from the live simulation)
  const rivals = game?.rivals || [];
  for (const s of rivals) {
    if (!s.alive) continue;
    const px = mx(s.x);
    const py = my(s.z);
    const rad = s.isBoss ? 5.2 : 3.7;
    ctx.beginPath();
    ctx.arc(px, py, rad + 1.4, 0, TAU);
    ctx.fillStyle = 'rgba(3,8,18,0.75)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TAU);
    ctx.fillStyle = s.skin.css[0];
    ctx.fill();
    if (s.isBoss) {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
    }
  }

  // Player arrow
  const p = game?.player;
  if (p) {
    const px = mx(p.x);
    const py = my(p.z);
    const ang = Math.atan2(Math.cos(p.heading), Math.sin(p.heading)); // atan2(dy, dx)
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.shadowColor = p.skin.css[0];
    ctx.shadowBlur = 10;
    ctx.fillStyle = p.alive ? '#ffffff' : '#8a97ad';
    ctx.beginPath();
    ctx.moveTo(8.5, 0);
    ctx.lineTo(-5.5, -5.2);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5.5, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.skin.css[0];
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Rim
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(110,240,255,0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();
}

/* ==========================================================================
   Joystick
   ========================================================================== */

function handleJoystick(data) {
  const joy = hudEls.joystick;
  const knob = hudEls.joystickKnob;
  if (!joy || !knob) return;
  if (!data || !data.active) {
    hideJoystick();
    return;
  }
  joystickPointer = { x: data.ox, y: data.oy };
  joy.classList.remove('hidden');
  joy.style.left = `${data.ox}px`;
  joy.style.top = `${data.oy}px`;
  knob.style.transform = `translate(${data.dx}px, ${data.dy}px)`;
}
function hideJoystick() {
  joystickPointer = null;
  if (hudEls.joystick) hudEls.joystick.classList.add('hidden');
  if (hudEls.joystickKnob) hudEls.joystickKnob.style.transform = 'translate(0px, 0px)';
}
function setTouchBoost(active) {
  if (!game) return;
  game.setTouchBoost(active);
  hudEls.btnTouchBoost?.classList.toggle('active', !!active);
}

/* ==========================================================================
   Events
   ========================================================================== */

function bindEvents() {
  // ---- Unified click delegation ----
  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : e.target?.parentElement;
    if (!target) return;

    const navBtn = target.closest('[data-nav]');
    if (navBtn) {
      audio.init();
      const dest = navBtn.dataset.nav;
      if (dest !== currentScreen) audio.play(dest === 'menu' ? 'back' : 'click');
      else audio.play('click');
      showScreen(dest);
      return;
    }

    if (target.closest('#btn-continue')) {
      audio.init();
      audio.play('click');
      const cont = Progress.getCampaignContinue(save);
      if (cont.stage) launchStage(cont.stage);
      return;
    }

    if (target.closest('#btn-tower-quick')) {
      audio.init();
      const cont = Progress.getTowerContinue(save);
      if (cont.stage && Progress.isStageUnlocked(save, cont.stage.id)) {
        audio.play('click');
        launchStage(cont.stage);
      } else {
        audio.play('click');
        showScreen('tower');
      }
      return;
    }

    if (target.closest('#btn-howto')) {
      audio.play('click');
      openModal(UI.howToHtml());
      return;
    }

    if (target.closest('[data-modal-close]') || target.id === 'overlay-modal') {
      audio.play('back');
      closeModal();
      return;
    }

    const skinBtn = target.closest('[data-skin-action]');
    if (skinBtn) {
      handleSkinAction(skinBtn);
      return;
    }

    const resultBtn = target.closest('[data-result-action]');
    if (resultBtn) {
      handleResultAction(resultBtn);
      return;
    }

    const pauseBtn = target.closest('[data-pause-action]');
    if (pauseBtn) {
      const act = pauseBtn.dataset.pauseAction;
      if (act === 'resume') resumeGame();
      else if (act === 'restart') {
        audio.play('click');
        if (activeStage) launchStage(activeStage);
      } else if (act === 'quit') {
        audio.play('back');
        quitToSelect();
      }
      return;
    }

    const stageCard = target.closest('.stage-card[data-stage-id]');
    if (stageCard) {
      const stage = getStage(stageCard.dataset.stageId);
      if (!stage) return;
      if (!Progress.isStageUnlocked(save, stage.id)) {
        audio.play('error');
        stageCard.classList.remove('shake');
        void stageCard.offsetWidth;
        stageCard.classList.add('shake');
        const hint = stage.mode === 'tower' ? 'Clear the previous trial to unlock this stage.' : 'Clear the previous stage to unlock this one.';
        showToast(hint, 'error');
        return;
      }
      launchStage(stage);
      return;
    }

    if (target.closest('#btn-pause')) {
      togglePause();
      return;
    }

    if (target.closest('#sound-toggle')) {
      toggleSound();
      return;
    }
  });

  // ---- Keyboard shortcuts not owned by the engine ----
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!hudEls.overlayModal.classList.contains('hidden')) {
        closeModal();
        return;
      }
      if (currentScreen === 'game' && !hudEls.overlayResult.classList.contains('hidden')) return;
      if (currentScreen === 'game') {
        e.preventDefault();
        togglePause();
      } else if (currentScreen !== 'menu') {
        audio.play('back');
        showScreen('menu');
      }
      return;
    }
    if (e.code === 'Enter' && !hudEls.overlayResult.classList.contains('hidden')) {
      const primary = hudEls.overlayResult.querySelector('.result-actions .btn-primary, .result-actions .btn-gold');
      if (primary) primary.click();
    }
  });

  // ---- Touch boost button ----
  const tb = hudEls.btnTouchBoost;
  if (tb) {
    tb.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      setTouchBoost(true);
      try {
        tb.setPointerCapture(e.pointerId);
      } catch (_) {
        /* ignore */
      }
    });
    const release = () => setTouchBoost(false);
    tb.addEventListener('pointerup', release);
    tb.addEventListener('pointercancel', release);
    tb.addEventListener('lostpointercapture', release);
  }

  // Release boost if the pointer is lifted anywhere (safety net)
  window.addEventListener('pointerup', () => {
    if (game?.input?.touchBoost) setTouchBoost(false);
  });
  window.addEventListener('contextmenu', (e) => {
    if (currentScreen === 'game') e.preventDefault();
  });

  // Keep boost hint in sync when switching input modes
  window.addEventListener('touchstart', () => {
    if (!touchMode) {
      touchMode = true;
      hudEls.hudBoostHint.textContent = 'Hold BOOST button';
    }
  }, { passive: true });
}

function handleSkinAction(btn) {
  audio.init();
  const action = btn.dataset.skinAction;
  const id = btn.dataset.skinId;
  const skin = SKIN_MAP[id];
  if (!skin) return;

  if (action === 'equip') {
    if (Progress.selectSkin(save, id)) {
      showcaseDirty = true;
      audio.play('buy');
      renderSkins();
      UI.refreshChrome(save);
      UI.refreshMenu(save);
      showToast(`${skin.name} equipped!`, 'success');
    }
  } else if (action === 'buy') {
    const res = Progress.purchaseSkin(save, id);
    if (res.ok) {
      showcaseDirty = true;
      audio.play('buy');
      renderSkins();
      UI.refreshChrome(save);
      UI.refreshMenu(save);
      showToast(`${skin.name} unlocked and equipped!`, 'gold');
    } else {
      audio.play('error');
      showToast('Not enough coins for this skin yet.', 'error');
    }
  } else if (action === 'locked') {
    audio.play('error');
    const missing = Math.max(0, skin.price - save.coins);
    showToast(`You need ${formatNumber(missing)} more coin${missing === 1 ? '' : 's'} for ${skin.name}.`, 'error');
  }
}

/* ==========================================================================
   Go!
   ========================================================================== */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
