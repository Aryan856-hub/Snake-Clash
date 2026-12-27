# 🐍 Snake Clash

A complete, browser-playable 3D snake battle arena built with **vanilla JavaScript + Three.js**. Grow your snake, outmaneuver smart AI rivals, bite chunks out of their tails, swallow them whole and clash with bosses in the Tower of Trials.

Everything is static and offline-friendly: **no build step, no npm, no network calls** at runtime. Three.js and the fonts are vendored inside `vendor/`.

---

## ▶️ Run the game

### Easiest way (Windows)

Double-click **`Start Snake Clash.bat`** in the game folder. It starts a tiny local server on port `8000`, opens your default browser at `http://localhost:8000/index.html`, and keeps serving until you close its console window.

> ⚠️ **Do not double-click `index.html` directly.** Browsers block JavaScript modules on `file://` links, so the menu would appear but every button would do nothing. If that happens, the game now shows a startup help panel explaining how to launch it properly. Opening it through any static web server (or the `.bat` file) works.

### Manual way

The game uses native ES modules, so it must be served over HTTP:

```powershell
cd "E:\Unity\Snake Clash"
python -m http.server 8000
```

Then open **<http://localhost:8000>** in Chrome, Edge, Firefox or Safari.

Any other static file server works too (e.g. VS Code *Live Server*, `npx serve`, nginx…).
A discrete or integrated GPU with WebGL2 is recommended; the game was tested at ~70–80 FPS at 1440×900.

---

## 🎮 Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Steer | Move the mouse (the snake chases the cursor) **or** `WASD` / arrow keys | Drag anywhere on the arena — a floating joystick appears under your finger |
| Boost | Hold **left mouse button**, `Space` or `Shift` | Hold the **BOOST** button |
| Pause | `Esc`, `P` or the pause button | Pause button |

Keyboard direction always takes priority while a direction key is held; **Enter** presses the primary button on the result screen.

---

## 🕹️ How to play

- **Food orbs** grow your snake: common `+1`, rare `+2`, gold `+5`. Every orb also adds score.
- **Bite rivals to grow**: drive your **head** into another snake's **body** or tail and you chomp off everything from the bite point back to its tail tip — that piece is **added straight to your length**. The victim keeps its head and whatever is left in front of the bite (always at least **3 segments**), and is briefly protected by a half-second bite grace.
- **Body bites never finish a snake off**, but they're how you win the size war: a snake bitten down to its last 3 segments has nowhere left to hide.
- **Head-on = all or nothing**: when two heads collide, the **clearly longer** snake (at least `0.5` length bigger) **swallows the shorter one whole** and gains all of its remaining length. Snakes of similar size just **clash** — both are bounced apart with a spark, briefly staggered, and nobody dies. A swallowed snake leaves no leftovers.
- **Wall & dropped food**: the **energy wall** at the arena rim kills any snake that touches it, and that snake bursts into food anyone can eat. A red warning appears when you're close.
- **Bosses** are huge, fast and aggressive and wear **crown armor** (shown as `BOSS 3/3` in the leaderboard):
  - **head-on charges**: a boss mostly hunts your tail, but every few seconds it lowers its crown and charges straight at your head. Meet it nose-to-nose with a boost to land a **clash** — each clash cracks one armor point and knocks both snakes apart, and the boss reels for a moment, giving you time to line up the next hit (or swerve aside and let it shoot past),
  - **chomp its tail**: a head-on clash isn't the only way — bite the boss's tail like any other snake and you steal its length. Rivals can't do this to you: **rival bites bounce off a boss's body**,
  - **never swallowed head-on, either way**: crown armor means head-on hits with a boss always bounce and crack its armor — the boss can't gulp you whole nose-to-nose, and you can't eat it that way either. Its head can still chomp your body just like any rival. Break all its armor, or lure it into the energy wall, to bring it down.
- **Boost** drains your energy bar and recharges over time.
- **Partial bites score** `10 × length gained`; swallowing a rival whole head-on scores `+150` for you (`+100` for AI) and counts as a rival eaten.
- **Victory** = objective complete. **Game Over** = you were swallowed, hit the wall, or (in timed stages) the clock ran out.

### Objectives (7 types)

| Type | Config example | Goal |
| --- | --- | --- |
| `length` | `{ type: 'length', target: 12 }` | Grow to a target length |
| `food` | `{ type: 'food', target: 10 }` | Eat N orbs |
| `eliminate` | `{ type: 'eliminate', target: 2 }` | Eat N rivals whole — swallow them head-on when you're clearly bigger |
| `rank` | `{ type: 'rank', target: 1, minLength: 18, hold: 2 }` | Reach rank #1 (optionally at min length, held for N seconds) |
| `survive` | `{ type: 'survive', target: 45 }` | Stay alive for N seconds |
| `boss` | `{ type: 'boss', target: 1 }` + `stage.boss` | Defeat the stage boss |
| `timeTrial` | `{ type: 'timeTrial', metric: 'length' \| 'food', target: 20 }` + `timeLimit: 75` | Finish the goal before the clock hits zero |

### Stars & rewards

- **First clear** pays the full stage reward; **replays** pay 25 % (minimum 10 coins).
- **Stars** (1–3): survive stages always give 3★; timed stages award 3★ at ≥ 35 % time left, 2★ at ≥ 15 %, otherwise 1★; other stages use par time (≤ par = 3★, ≤ 1.45 × par = 2★).
- Every victory adds a +500 score bonus; eating a rival (full swallow) gives +150 score, partial tail bites give +10 per length gained.
- **Tower floor bonus** (200 / 320 / 480 / 800 coins) is paid once when every trial on a floor is cleared — it unlocks the next floor.
- Coins buy **9 cosmetic skins** in the Skins shop (Ember, Frostbite, Neon Viper, Royal Gold, Venom, Midnight Galaxy, Inferno Dragon, Celestial…). Buying a skin equips it immediately.

---

## 🗺️ Content

- **Campaign** — 4 chapters × 3 stages = **12 stages**, each chapter with its own neon theme.
  1. *Sunlit Shore* — First Bite, Berry Rush, Out of Time
  2. *Emerald Wilds* — Cut the Line, Hold the Line, Top of the Food Chain
  3. *Magma Rim* — Speed Demon, Double Trouble, Unbroken
  4. *Sky Citadel* — Titan's Gate (King Cobra), King of the Hill, Final Clash (Emperor Naga)
- **Tower of Trials** — **4 floors × 3 trials = 12 stages**, starting easy and ending with the Astral Naga. A floor unlocks when the previous floor is cleared.
- **AI rivals** pick food by value/distance/safety, simulate 17 candidate headings against the rim and nearby **heads** (bodies are food, not hazards), only fear heads that can eat them, chase the player's tail ahead of its path to chomp off a piece, go nose-first at a player they clearly out-size, boost when hunting or when something is sniffing their tail. **Bosses** alternate between tail-hunting and a periodic, boosted head-on charge (their clean opening for a clash), steer with a wider safety margin from the rim so they don't stumble into the wall by accident, and only flinch a little at the player's head so the player can actually force a clash.
- **Result screen** shows score, length, food, rivals eaten, time, rank, stars, coins earned (including floor bonus) with **Next Level / Retry / Stage Select / Home**.

---

## 💾 Save & progression

Progress is stored in `localStorage` under the key **`snakeClash.save.v1`**:

```json
{
  "version": 1,
  "coins": 540,
  "totalCoinsEarned": 540,
  "bestScore": 830,
  "totalKills": 3,
  "totalFood": 12,
  "gamesPlayed": 5,
  "victories": 4,
  "selectedSkin": "emerald",
  "ownedSkins": ["emerald", "ember"],
  "sound": true,
  "progress": {
    "c01": { "completed": true, "clears": 1, "stars": 3, "bestScore": 620, "bestTime": 5.7, "lastClearedAt": 1798317078093 }
  },
  "floorBonuses": { "1": true }
}
```

- Stages unlock in order (array order within their mode) as soon as the previous one is cleared; tower floor N unlocks when all trials of floor N-1 are cleared.
- The menu **Continue Adventure** and **Climb the Tower** buttons always jump to the next unlocked stage.
- Locked stages show a toast + shake when clicked. Defeats never take coins away.
- Clearing browser storage (or `localStorage.removeItem('snakeClash.save.v1')`) starts a fresh profile.

---

## 🧩 Adding new stages (data only — no gameplay code changes)

All content lives in **`src/data/stages.js`**. Append an object to `campaignRaw` or `towerRaw` and it automatically appears on the map, gets a countdown, HUD, result screen, rewards and saves.

```js
// Campaign: add to campaignRaw (inside the existing array)
{
  id: 'c13',                         // unique id
  name: 'Neon Onslaught',
  blurb: 'A brand new challenge shimmering in the dark.',
  chapter: 4,                        // must match an entry in CAMPAIGN_CHAPTERS (picks name + theme)
  objective: { type: 'eliminate', target: 3 },
  rivals: { count: 5, difficulty: 0.8 },  // count = regular rivals, difficulty 0.05 … 1.15
  food: 180,                         // number of orbs spawned in the arena
  reward: { coins: 220 },
  parTime: 65,                       // used for 3★ cutoffs (omit for timed/survive stages)
  // timeLimit: 60,                  // required for timeTrial stages
  // boss: { name: 'Void Serpent', length: 34, difficulty: 0.95, skin: 'midnight', hp: 4 },
},
```

```js
// Tower: add to towerRaw
{
  id: 't4-4',
  name: 'Bonus Trial',
  blurb: 'Optional extra trial on the top floor.',
  floor: 4,                          // must match an entry in TOWER_FLOORS
  objective: { type: 'rank', target: 1, minLength: 26, hold: 2 },
  rivals: { count: 5, difficulty: 0.96 },
  food: 195,
  reward: { coins: 260 },
  parTime: 70,
},
```

**Stage fields**

| Field | Meaning |
| --- | --- |
| `id` | Unique string, also used as the save key |
| `name`, `blurb` | Shown on cards, countdown, HUD and results |
| `chapter` / `floor` | 1-based chapter or tower floor (must exist in `CAMPAIGN_CHAPTERS` / `TOWER_FLOORS`) |
| `objective` | One of the 7 objective configs above |
| `rivals.count` | Number of regular AI rivals |
| `rivals.difficulty` | `0.05`–`1.15`; drives rival length, speed, turn rate, aggression, hunting skill |
| `boss` | Optional boss config (`hp` = head-on clashes needed to break its armor, default 3) |
| `food` | Orb count in the arena (more food = faster growth for everyone) |
| `reward.coins` | Coins for the first clear (replays give 25 %, min 10) |
| `parTime` | Par time in seconds for 3★ (non-timed stages) |
| `timeLimit` | Seconds on the clock for `timeTrial` stages |

**New chapter / floor metadata**

```js
// in CAMPAIGN_CHAPTERS or TOWER_FLOORS
{ id: 5, name: 'Void Reach', tagline: 'Beyond the arena.', theme: 'celestial' }
```

Themes available in `THEMES`: `ocean`, `emerald`, `ice`, `magma`, `celestial` (add a new object there with the same colour fields to create another look).
A new floor's `reward` is the one-time bonus paid when all of its trials are cleared.

**New skins** live in `src/data/skins.js` — add an entry (`id`, `name`, `rarity`, `price`, `desc`, `primary`, `secondary`, `accent`, `glow`, `css`) and it appears in the shop automatically.

---

## 📁 Project structure

```
Snake Clash/
├─ index.html                 App shell: screens, HUD, overlays, SVG icon sprite, import map
├─ styles.css                 Complete responsive UI + HUD + overlay styling (Bungee / Outfit fonts)
├─ README.md
├─ vendor/
│  ├─ three.module.js         Three.js r160 (vendored, loaded through the import map)
│  └─ fonts/                  bungee-latin.woff2, outfit-latin.woff2
└─ src/
   ├─ main.js                 App shell: screen router, HUD binding, input, pause, result flow, audio unlock
   ├─ ui.js                   HTML renderers: menu, campaign, tower, skins, result, how-to, icons
   ├─ progress.js             Save schema, unlocks, stars, rewards, purchases, continue helpers
   ├─ audio.js                Tiny WebAudio synth for all sound effects (no audio files)
   ├─ data/
   │  ├─ stages.js            ⭐ Stage registry: objectives, rivals, bosses, rewards, themes + helpers
   │  └─ skins.js             Skin catalogue
   └─ game/
      ├─ Game.js              Engine: loop, rules, collisions, objectives, camera, HUD snapshots
      ├─ Snake.js             Snake entity: path growth, banded tube mesh, expressive head, label
      ├─ ai.js                Rival AI: food choice, danger lookahead, hunting, boost, boss behavior
      ├─ Food.js              Instanced food orbs + dropped food on elimination
      ├─ Effects.js           Instanced particle bursts, shockwave rings, screen shake
      ├─ environment.js       Arena, shader sky, floating islands, rim, canvas textures
      └─ utils.js             Math + formatting helpers
```

---

## 🔧 Technical notes

- **Rendering**: Three.js WebGL2 renderer, ACES tone mapping, soft shadows, instanced food/particles, procedural banded tube snakes (no external models or textures — everything is generated at runtime with canvas textures and shaders).
- **Performance**: body geometry is rebuilt incrementally; AI decisions run at ~20 Hz per snake with cheap lookahead simulation; instancing keeps draw calls around 60–130.
- **Audio**: every sound (`click`, `eat`, `rare`, `gold`, `kill`, `death`, `boost`, `clash`, `bite`, `gulp`, `count`, `go`, `win`, `lose`, `unlock`, `buy`, `error`) is synthesized with WebAudio oscillators/noise; the mute setting is saved.
- **Responsive**: desktop layout with leaderboard + minimap; on touch devices a floating joystick, a BOOST button and a compact HUD are used. The result overlay scrolls/fits on a 390×844 phone viewport.
- **Debug hook**: `window.__snakeClash` exposes `game`, `save`, `screen`, `stage`, `result`, `outcome`, `launch(id)`, `goto(screen)`, `reloadSave()`, `addCoins(n)`, `pause()`, `resume()` for testing from the console.

### Play it fair — quick tips

- **Chase tails, not heads.** Swing in behind a rival (boost helps) and touch your head to its tail or side: you instantly gain its whole tail as length while it shrinks. Keep biting until it's down to 3 segments — then you're clearly bigger and can swallow it head-on.
- **Mind the size gap.** If a bigger head is coming straight at you, turn away — a snake at least 0.5 longer will swallow you whole. Even-sized snakes just bounce.
- **Bodies are food, not spikes.** Your head never dies by touching another snake's body — the snake whose head touches gets bitten. Only the rim, or a bigger head, can finish you off.
- Against a boss: when it lowers its crown and charges at your head, boost straight into it to crack the armor (sparks fly, nobody dies); when it circles back to hunt your tail, chomp its tail to shrink it and grow yourself, or bait it into the wall. A boss is never swallowed head-on — only broken armor or the wall finishes it.
- In **rank** stages you must hold #1 at the required length for a couple of seconds — keep eating so nobody overtakes you.
