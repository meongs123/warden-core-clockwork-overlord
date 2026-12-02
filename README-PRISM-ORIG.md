[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/meongs123/prism-warden-clockwork-siege/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/meongs123/prism-warden-clockwork-siege/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

# PRISM WARDEN: CLOCKWORK SIEGE

An original arcade game for [make.fun's best-arcade-game-20261201-2000 bounty](https://make.fun/bounty/best-arcade-game-20261201-2000). Defend the crystal Warden at the heart of a clockwork arena from endless waves of mechanical raiders — and get rich doing it dangerously close to them.

## The game

You are the Prism Warden, the last guardian of a crystal tower. Clockwork raiders pour in from the arena edges to smash it. You have a prism blaster, a dash, and a parry — and one rule that makes the whole game: **kills scored close to you pay double**.

- **Graze Ring (risk-reward):** kills inside the glowing ring around you (110 world units) score ×2 and grow your chain twice as fast. The chain feeds a multiplier from ×1 up to ×8. Three seconds without a kill and the chain collapses. Near misses (+8) and graze kills (+20) also fill the Graze Charge Bar under the score; at 40 it spends into 6 seconds of Overdrive — a gold aura around the Warden. Overdrive is visual only: it never changes scoring.
- **7 raiders, 7 counters:** every enemy type has one specific weakness — Ironclad armour shatters to a Dash, Spitter globs bounce back off a Parry, the Swarm is swept by a Pulse shockwave, the Dasher must be killed inside the Graze Ring, the Shielder only dies from behind, the Sniper must be rushed before it locks on, and the Bomber must be popped from range so its blast hurts its friends. The in-game Field Guide (press G) lists them all, plus the Colossus's three attack patterns and their counters.
- **Gearheart Colossus:** a giant three-phase boss storms in on every 5th wave, with radial bursts, aimed spreads, swarm summons and enraged charges — and a health bar across the top of the screen.
- **Living arena:** every wave brings a rotating hazard — lightning storm, energy surge, or a spinning floor.
- **Instant restart:** R or click restarts in under 0.1 seconds, no reload. Three lives, three credits (C inserts a coin).

## Scoring — the number contract

Every number below is read straight from the code (`game/src/comboMultiplier.js`, `counterMatrix.js`, `bossController.js`, `enemyRegistry.js`, `gameLoop.js`). If a number here disagrees with the code, the code wins.

**Enemy kill:**

```
points = base × multiplier
if graze (kill ≤ 110 units from the player):  points × 2
if counter kill (the kind's specific weakness): points × 1.5, rounded
```

**Multiplier:** `multiplier = min(8, 1 + floor(chain / 4))` — ×1 at chain 0–3, ×2 at 4–7, up to ×8 at chain 28+.

**Chain:** +1 per kill, +1 extra on a graze kill, +1 extra on a counter kill (a graze counter kill is +3). A hit on the player resets the chain to 0; 3 seconds without a kill also resets it to 0.

**Boss kill:** `5000 × multiplier` points, +4 chain. Shots that land while the player is grazing deal double damage to the boss.

**Wave 5 victory (once per run):** when the Gearheart Colossus falls on Wave 5, a SIEGE BROKEN banner celebrates and the score gains a flat +5,000 — the Loop 1 victory, once per run (Wave 5 happens exactly once; the flag resets on restart). Later boss kills (Wave 10/15/…) pay only the `5000 × multiplier` bounty.

**Graze Charge / Overdrive (visual only, no scoring):** an enemy shot that whips past within 70 units without hitting adds +8 charge; a graze kill adds +20. Charge drains 5/s when idle. At 40 it converts to 6 seconds of Overdrive (gold aura on the Warden, `OVERDRIVE` readout draining on the bar); fills during Overdrive extend it by +0.5 s, capped at 8 s. The big ×N badge beside the charge bar shows the live multiplier.

**Wave clear:** `+100 × wave` points when the last raider of a wave falls.

**Worked example:** a Wave 1 Dasher (base 130) killed inside the ring with the counter method at chain 8 (multiplier ×3): `130 × 3 × 2 × 1.5 = 1170` points, chain +3.

### The 7 raiders and their counters

HP is the Wave 1 value; HP scales `× (1 + 0.08 × (wave − 1))` and speed `× (1 + min(0.35, 0.02 × (wave − 1)))`.

| Raider | HP | Base score | Counter | How it works |
|---|---|---|---|---|
| IRONCLAD | 90 | 150 | DASH | Dash through it to shatter its armour. Non-dash hits deal half damage until the armour breaks. |
| SPITTER | 40 | 120 | PARRY | Parry its spit back at it — a reflected glob deals 40 damage. Fires every 2.2–3.0 s. |
| SWARM | 12 | 40 | PULSE | One dash shockwave (radius 130) sweeps the whole pack. |
| DASHER | 30 | 130 | GRAZE | Kill it inside the Graze Ring for double points. Telegraphs 0.6 s, then lunges at 520 units/s. |
| SHIELDER | 55 | 140 | FLANK | Its front shield halves shots from the front — circle round and shoot its back. |
| SNIPER | 35 | 160 | RUSH | It needs 1.8 s to lock on — dash in and break its aim. Its shots travel at 520 units/s. |
| BOMBER | 25 | 110 | RANGE | Pop it from far away — its blast deals 30 damage to every raider within 120 units (and 30 to the boss within 140). |

### The boss

| | |
|---|---|
| Name | CLOCKWORK OVERLORD, every 5th wave |
| HP | 900 at Wave 5; later boss waves: `round((900 + (wave − 5) × 140) × (1 + 0.06 × (wave − 5)))` (Wave 10: 2080) |
| Bounty | `5000 × multiplier` points |
| Phases | Phase 1 above 2/3 HP (radial bursts), Phase 2 above 1/3 HP (aimed spreads + swarm summons every 6.5 s), Phase 3 below 1/3 HP (spiral bursts + enraged charges) |
| Counter | GRAZE + FOCUS — graze its radial bursts, then pour fire into the core |

### Waves and hazards

- **Wave size:** `min(26, 4 + wave × 2)` raiders. Boss waves field 4 Swarm raiders plus the Colossus.
- **Threat Strip:** the top-right strip shows the first two kinds of the next wave with their counter actions — the next wave's composition is pre-rolled from the real spawn schedule at the current wave's start, so the strip never guesses. Between waves the header counts down live from the real wave-clear timer (`NEXT WAVE 6 IN 1.4s` → `0.0s`).
- **Roster unlocks:** Wave 1 — Swarm, Dasher; Wave 2 — + Spitter; Wave 3 — + Ironclad, Shielder; Wave 4+ — all 7 kinds.
- **Hazards rotate by wave:** Wave 1 storm (lightning strikes marked circles), Wave 2 surge (raiders shoved away from the Warden every 0.5 s), Wave 3 spin (the floor rotates everything around the Warden), then repeat.
- **The Warden:** 100 HP. Enemy contact drains it; if it hits zero, the siege ends. The player has 3 HP per life, 3 lives, 3 credits.

### Combat constants

| | |
|---|---|
| Blaster | Fires every 0.12 s while held, shot speed 640, damage 20 |
| Dash (Space) | Speed 920 for 0.18 s, 1.1 s cooldown, invulnerable while dashing; shockwave radius 130 (Swarm dies outright, Ironclad armour shatters, everything else takes 10) |
| Parry (Shift / right-click) | 0.28 s window, 1.5 s cooldown; reflects enemy shots within 100 units back at ×1.4 speed for 40 damage |

## How to play

| Input | Action |
|---|---|
| WASD / arrow keys | Move |
| Mouse (hold left click) | Shoot toward the cursor |
| Space | Dash (breaks Ironclad armour, sweeps the Swarm) |
| Right click / Shift | Parry (reflects enemy shots back at them) |
| G | Field Guide — every enemy, its counter, and the boss patterns |
| R / click on game over | Instant restart (costs 1 credit) |
| C | Insert coin (credits back to 3) |

Score and the live multiplier sit at the top centre — the big ×N badge beside the Graze Charge Bar, the chain meter under it — the wave number below them, lives top-left and credits top-right, the next-wave Threat Strip under the credits, and the enemy counter panel on the right. While the Field Guide is open, the top HUD and the counters panel hide so nothing overlaps the parchment. Game over shows the final score, wave reached, max chain, counter kills, graze kills and the top-5 high scores (kept in `localStorage`).

## Run it

No build step, no network requests, no assets to download — everything is local files under `game/`. Serve the folder with any static server and open `game/index.html` in desktop Chrome:

```sh
npx serve game
# or: python3 -m http.server --directory game
```

All screenshots are taken from real gameplay — there is no staged scene path. `?seed=N` repeats one run's opening formation (same spawn sequence for the same seed).

The four screenshots come from real gameplay across several attempts/restarts within one mission session — scores differ between shots because shot 04 is from a later attempt after a restart (the 23,880 high score is real, persisted from the earlier attempt).

The v2.3 shots likewise span two attempts in mission run 3: a stray restart at 50.7s ended attempt 1 (score 22,830), so shots 03 (victory) and 04 (game over) come from attempt 2.

## Determinism

Two separate claims, both checkable:

1. **Build output is byte-identical across runs.** `main.ts` copies fixed files and writes a dossier with no timestamp. Run it twice into two directories and `diff -r` comes back empty — see `qa-determinism.sh` in the run directory.
2. **The arena floor renders identically on every load.** Its speckle texture is generated from the fixed seed `20261202`.

What is *not* deterministic: live play. Without `?seed=N` the spawn RNG is seeded from `Math.random`, and enemy fire timers use `Math.random` — two unseeded runs diverge.

## Structure

- `game/src/gameLoop.js` — main loop, input, combat, wave flow, instant restart
- `game/src/counterMatrix.js` — the 7 enemies, their counters, colours and silhouettes
- `game/src/enemyRegistry.js` — wave spawning, per-kind AI, per-wave hazards
- `game/src/bossController.js` — Gearheart Colossus: phases, attack patterns, HP bar
- `game/src/comboMultiplier.js` — score, chain, ×1–×8 multiplier, Graze Ring
- `game/src/fallbackRenderer.js` — plain-canvas painter used if a render module is absent
- `game/src/isometricRenderer.js` — 2.5D diorama rendering (baked sprites)
- `game/src/spriteDefs.js` — layered draw instructions for the 12 baked sprites (player, 7 raiders, boss, Warden Core, tree, gear)
- `game/src/spriteBaker.js` — OffscreenCanvas HD sprite baker (128×128 per sprite, deterministic) + rotating gears
- `game/src/lightingFx.js` — lighting, glow and screen shake
- `game/src/arcadeHud.js` — score, lives, wave, counter strip, game-over screen
- `game/src/grazeHud.js` — big multiplier badge, Graze Charge Bar, chain meter
- `game/src/fieldGuideOverlay.js` — Cabinet Field Guide overlay
- `game/src/synthAudio.js` — 100% offline WebAudio sound effects

All art is baked in code from layered procedural definitions — no plain geometric figures: every sprite is a multi-part real-world form (armour, gears, cloth, limbs, barrels, lenses) with 3-tone cel-shading, a dark 2px outline and a specular highlight — and all sound is synthesized in the browser. An original game, no borrowed assets. Every file under `game/src/` is under 350 lines.

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` via `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
