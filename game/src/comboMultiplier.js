// comboMultiplier.js — WARDEN CORE: CLOCKWORK OVERLORD
// Scoring, chains and the Graze Ring risk-reward system. A kill is worth its
// base value times the current multiplier (x1–x8); killing an enemy close to the
// player — inside the Graze Ring — doubles the points and grows the chain twice
// as fast, and a kill with the enemy's specific counter adds a bonus on top.
// The chain only lives while kills keep coming: 3 seconds without a kill and the
// chain (and the multiplier) falls back to zero.

import { baseScoreFor, counterLabelFor, isCounterKill } from './counterMatrix.js';

/** Kill radius around the Warden inside which a kill counts as a graze. */
export const GRAZE_RADIUS = 110;

/** Seconds a chain survives without a kill before it collapses. */
export const CHAIN_WINDOW_SECONDS = 3;

/** Highest multiplier the chain can reach. */
export const MAX_MULTIPLIER = 8;

/** Distance between two points on the arena floor. */
export function distanceBetween(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/** True when a kill at (x, y) happened inside the Graze Ring around the player. */
export function isInsideGrazeRing(S, x, y) {
  return distanceBetween(x, y, S.player.x, S.player.y) <= GRAZE_RADIUS;
}

/** Multiplier earned from a chain length: +1 every 4 chain, capped at x8. */
export function multiplierForChain(chain) {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(chain / 4));
}

/** Recompute S.multiplier from S.chain after any chain change. */
export function recomputeMultiplier(S) {
  S.multiplier = multiplierForChain(S.chain);
}

/** Push a floating score label that drifts up and fades (drawn by the HUD). */
export function addFloater(S, x, y, text, color) {
  S.floaters.push({ x, y, text, t: 0, color: color ?? '#ffe66d' });
  if (S.floaters.length > 24) S.floaters.splice(0, S.floaters.length - 24);
}

/** Burst of sparks at a kill, coloured by the enemy that died. */
export function spawnKillBurst(S, x, y, color, count) {
  const n = count ?? 14;
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2 + S.time;
    const speed = 60 + (i % 5) * 34;
    S.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, t: 0, life: 0.55, color });
  }
  if (S.particles.length > 320) S.particles.splice(0, S.particles.length - 320);
}

/** Graze Charge (VISUAL ONLY — it never changes scoring): near misses
 * (+8) and graze kills (+20) fill it; at 40 it spends itself into 6s of
 * Overdrive (S.overdriveT), a gold aura on the Warden. Fills during
 * Overdrive extend it by +0.5s, capped at 8s. */
export function addGrazeCharge(S, amount) {
  if ((S.overdriveT || 0) > 0) { S.overdriveT = Math.min(8, S.overdriveT + 0.5); return; }
  S.grazeCharge = Math.min(40, (S.grazeCharge || 0) + amount);
  if (S.grazeCharge >= 40) { S.grazeCharge = 0; S.overdriveT = 6; }
}

/**
 * Score one enemy kill. `methodUsed` is the counter method that finished it
 * ('shot', 'dash', 'parry', 'pulse', 'graze', 'flank', 'rush', 'range').
 * Returns the points awarded.
 */
export function registerEnemyKill(S, enemy, methodUsed) {
  const graze = isInsideGrazeRing(S, enemy.x, enemy.y);
  const counter = isCounterKill(enemy.kind, methodUsed);
  let points = baseScoreFor(enemy.kind) * S.multiplier;
  if (graze) points *= 2;
  if (counter) points = Math.round(points * 1.5);

  S.score += points;
  S.chain += graze ? 2 : 1;
  if (counter) S.chain += 1;
  S.chainT = CHAIN_WINDOW_SECONDS;
  if (S.chain > S.maxChain) S.maxChain = S.chain;
  if (graze) { S.grazeKills += 1; addGrazeCharge(S, 20); }
  if (counter) {
    if (!S.counterKills || typeof S.counterKills !== 'object') S.counterKills = {};
    S.counterKills[enemy.kind] = (S.counterKills[enemy.kind] || 0) + 1;
  }
  recomputeMultiplier(S);

  const label = graze
    ? `+${points} GRAZE x${S.multiplier}`
    : counter
      ? `+${points} COUNTER ${counterLabelFor(enemy.kind)}`
      : `+${points}`;
  addFloater(S, enemy.x, enemy.y - 18, label, graze ? '#ff9f1c' : counter ? '#7ee081' : '#ffe66d');
  spawnKillBurst(S, enemy.x, enemy.y, enemy.color ?? '#ffe66d', graze ? 22 : 14);
  return points;
}

/** Score the boss kill: a flat bounty times the multiplier, plus a big floater. */
export function registerBossKill(S, boss) {
  const points = 5000 * S.multiplier;
  S.score += points;
  S.chain += 4;
  S.chainT = CHAIN_WINDOW_SECONDS;
  if (S.chain > S.maxChain) S.maxChain = S.chain;
  recomputeMultiplier(S);
  addFloater(S, boss.x, boss.y - 70, `+${points} COLOSSUS DOWN`, '#ff3b30');
  spawnKillBurst(S, boss.x, boss.y, '#ff3b30', 40);
  return points;
}

/** A hit on the player (or the Warden taking a blow) breaks the chain cold. */
export function registerPlayerHit(S) {
  S.chain = 0;
  S.chainT = 0;
  recomputeMultiplier(S);
}

/** Age the chain timer; when it runs out the chain and multiplier collapse. */
export function tickComboTimer(S, dt) {
  if (S.chainT > 0) {
    S.chainT -= dt;
    if (S.chainT <= 0) {
      S.chain = 0;
      S.chainT = 0;
      recomputeMultiplier(S);
    }
  }
}

/** Age and cull floating labels and particles; called once per frame. */
export function tickScoreFx(S, dt) {
  for (let i = S.floaters.length - 1; i >= 0; i--) {
    S.floaters[i].t += dt;
    S.floaters[i].y -= 26 * dt;
    if (S.floaters[i].t > 1.4) S.floaters.splice(i, 1);
  }
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    if (p.t > p.life) S.particles.splice(i, 1);
  }
}
