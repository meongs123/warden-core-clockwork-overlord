[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/meongs123/warden-core-clockwork-overlord/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/meongs123/warden-core-clockwork-overlord/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

# WARDEN CORE: CLOCKWORK OVERLORD

An original 2.5D isometric arcade tactical arena shooter for [make.fun's best-arcade-game-20261201-2000 bounty](https://make.fun/bounty/best-arcade-game-20261201-2000). You are the Golden Warden, last guardian of the Clockwork Palace Courtyard. Clockwork raiders pour in from the palace gates to smash your Warden Core — and the closer you let them get, the richer you score.

## The game

- **Graze Ring (risk-reward):** kills inside the glowing rune ring around you score ×2 and grow your chain twice as fast. The chain feeds a multiplier from ×1 up to ×8. Three seconds without a kill and the chain collapses. Near misses (+8) and graze kills (+20) fill the Graze Charge bar under the score; at 40 it spends into 6 seconds of Overdrive — a gold aura around the Warden.
- **7 raiders, 7 counters:** every enemy type has one specific weakness — Ironclad armour shatters to a Dash, Spitter globs bounce back off a Parry, the Swarm is swept by a Pulse shockwave, the Dasher must be killed inside the Graze Ring, the Shielder only dies from behind, the Sniper must be rushed before it locks on, and the Bomber must be popped from range so its blast hurts its friends. The in-game Field Guide (press G) lists them all, plus the Clockwork Overlord's attack patterns and their counters.
- **Clockwork Overlord:** a giant brass colossus with a faceted ruby chest core storms in on every 5th wave, with radial bursts, aimed spreads, swarm summons and enraged charges — and a health bar across the top of the screen.
- **Living arena:** every wave brings a rotating hazard — lightning storm, energy surge, or a spinning floor.
- **Instant restart:** R or click restarts in under 0.1 seconds, no reload. Three lives, three credits (C inserts a coin).

## Controls

WASD MOVE · CLICK SHOOT · SPACE DASH · SHIFT PARRY · E PULSE · G GUIDE

## Scoring — the number contract

Every number below is read straight from the code (`game/src/comboMultiplier.js`, `counterMatrix.js`, `bossController.js`, `enemyRegistry.js`, `gameLoop.js`). If a number here disagrees with the code, the code wins.

**Enemy kill:**

```
points = base × multiplier
if graze (kill ≤ 110 units from the player):  points × 2
if counter kill (the kind's specific weakness): points × 1.5, rounded
```

**Boss kill:** +5,000. **Wave clear:** +250 × wave. High scores persist in localStorage.

## Structure

```
game/index.html          — canvas shell, script load order
game/src/spriteDefs.js   — sprite catalogue (names, palettes)
game/src/spriteBaker.js  — procedural offscreen-canvas sprite baking
game/src/isometricRenderer.js — 2.5D angled-iso courtyard diorama
game/src/lightingFx.js   — lantern glow, shadows, surge flashes
game/src/enemyRegistry.js — the 7 raider archetypes + AI
game/src/bossController.js — Clockwork Overlord phases + attacks
game/src/counterMatrix.js — the 7 hard counters + scoring table
game/src/comboMultiplier.js — chain, graze charge, Overdrive, floaters
game/src/grazeHud.js     — graze ring + charge HUD
game/src/arcadeHud.js    — score / lives / credits / boss HP HUD
game/src/fieldGuideOverlay.js — G field guide + boss pattern book
game/src/gameOverFrame.js — game-over frame + high-score table
game/src/synthAudio.js   — Web Audio procedural sound effects
game/src/gameLoop.js     — bootstrap, input, waves, main loop
tools/                   — Playwright probe suite (combat, graze, boss,
                           save, counters, sniper, mission, check768,
                           checkseed) — all numbers from raw logs
```

Zero network: no CDN, no fetch, no external assets. Open `game/index.html` via any static server (`node serve.ts` → http://localhost:8080) and play.

## License

MIT — see LICENSE.
