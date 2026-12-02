// bossController.js — WARDEN CORE: CLOCKWORK OVERLORD
// The Gearheart Colossus, the giant boss of every 5th wave. Three phases keyed
// to its health bar: a slow radial barrage, then aimed spreads with swarm
// summons, then an enraged charge-and-spiral. The boss fights the Warden and
// the player at once, and its death clears the wave with a bounty.

import { BOSS_COUNTER } from './counterMatrix.js';
import { ARENA, WARDEN_POS } from './enemyRegistry.js';

/** Boss waves: every 5th wave the Colossus walks in. */
export function isBossWave(wave) {
  return wave % 5 === 0;
}

/** Phase from remaining health: 1 above two thirds, 2 above one third, 3 below. */
export function phaseForHealth(hp, maxHp) {
  if (hp > (maxHp * 2) / 3) return 1;
  if (hp > maxHp / 3) return 2;
  return 3;
}

/** Spawn the Colossus at the top of the arena and attach it to the state. */
export function spawnBoss(S, wave) {
  const maxHp = Math.round((BOSS_COUNTER.hp + (wave - 5) * 140) * (1 + 0.06 * (wave - 5)));
  S.boss = {
    x: 640, y: 220,
    hp: maxHp, maxHp,
    phase: 1,
    radius: BOSS_COUNTER.radius,
    color: BOSS_COUNTER.color,
    face: Math.PI / 2,
    attackT: 2.2,
    summonT: 6,
    chargeT: 0,
    state: 'walk',
    vx: 0, vy: 0,
  };
  return S.boss;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function fireBossShot(S, x, y, angle, speed) {
  S.shots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, from: 'enemy' });
}

/** Radial burst: a ring of bullets in every direction. */
function radialBurst(S, boss, count, speed) {
  for (let i = 0; i < count; i++) {
    fireBossShot(S, boss.x, boss.y, (i / count) * Math.PI * 2 + S.time * 0.3, speed);
  }
}

/** Aimed spread: three bullets fanned at the player. */
function aimedSpread(S, boss) {
  const base = Math.atan2(S.player.y - boss.y, S.player.x - boss.x);
  for (const off of [-0.22, 0, 0.22]) fireBossShot(S, boss.x, boss.y, base + off, 420);
}

/** Summon two swarm raiders beside the boss. */
function summonSwarmPair(S, rng) {
  for (const side of [-1, 1]) {
    S.enemies.push({
      id: S.nextEnemyId++, kind: 'swarm',
      x: bossClamp(S.boss.x + side * 90), y: S.boss.y + 40,
      hp: 12, maxHp: 12, speed: 82, radius: 11, color: '#ffb020',
      face: 0, fireT: 0, windupT: 0, state: 'walk', armorBroken: false, aimT: 0,
    });
  }
}

function bossClamp(v) {
  return Math.max(ARENA.left + 40, Math.min(ARENA.right - 40, v));
}

/** Advance the boss one step: drift, phase changes and its attack patterns. */
export function updateBoss(S, dt, rng) {
  const boss = S.boss;
  if (!boss) return;
  const nextPhase = phaseForHealth(boss.hp, boss.maxHp);
  if (nextPhase !== boss.phase) {
    boss.phase = nextPhase;
    S.shake = Math.max(S.shake, 8);
    S.floaters.push({ x: 278, y: 858, text: `PHASE ${nextPhase}`, t: 0, color: '#ff3b30' });
    // World (278,858) projects to screen ~(222,260) at 1280x720 and rises to
    // ~(249,210) as it fades — below the boss HP bar (y176..192) and clear
    // of the hazard plate (x481..799), so the phase label never crosses the
    // bar (the old (278,708) anchor projected to ~(330,206) and slid behind
    // the bar, D13).
    if (boss.phase === 3) radialBurst(S, boss, 16, 200);
  }

  // Drift toward the Warden, never leaving the arena.
  if (boss.state === 'walk') {
    const d = dist(boss.x, boss.y, WARDEN_POS.x, WARDEN_POS.y) || 1;
    const speed = boss.phase === 3 ? 34 : 20;
    boss.x += ((WARDEN_POS.x - boss.x) / d) * speed * dt;
    boss.y += ((WARDEN_POS.y - boss.y) / d) * speed * dt;
    boss.face = Math.atan2(WARDEN_POS.y - boss.y, WARDEN_POS.x - boss.x);
  } else if (boss.state === 'charge') {
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;
    boss.chargeT -= dt;
    if (boss.chargeT <= 0) boss.state = 'walk';
  }
  boss.x = bossClamp(boss.x);
  boss.y = Math.max(ARENA.top + 40, Math.min(ARENA.bottom - 40, boss.y));

  boss.attackT -= dt;
  if (boss.attackT <= 0) {
    if (boss.phase === 1) {
      radialBurst(S, boss, 10, 190);
      boss.attackT = 3.0;
    } else if (boss.phase === 2) {
      aimedSpread(S, boss);
      boss.attackT = 2.2;
    } else {
      // Phase 3: spiral burst, then a telegraphed charge at the player.
      radialBurst(S, boss, 8, 230);
      boss.state = 'charge';
      boss.chargeT = 0.7;
      const aim = Math.atan2(S.player.y - boss.y, S.player.x - boss.x);
      boss.vx = Math.cos(aim) * 420;
      boss.vy = Math.sin(aim) * 420;
      boss.attackT = 2.6;
    }
  }

  if (boss.phase === 2) {
    boss.summonT -= dt;
    if (boss.summonT <= 0) {
      boss.summonT = 6.5;
      summonSwarmPair(S, rng);
    }
  }

  // The Colossus crushes the Warden on contact.
  if (dist(boss.x, boss.y, WARDEN_POS.x, WARDEN_POS.y) < boss.radius + 46) {
    S.warden.hp = Math.max(0, S.warden.hp - 26 * dt);
  }
  if (dist(boss.x, boss.y, S.player.x, S.player.y) < boss.radius + 14) {
    S.playerHitQueued = true;
    boss.x += (boss.x - S.player.x) * 0.02;
    boss.y += (boss.y - S.player.y) * 0.02;
  }
}

/**
 * Damage the boss. Returns 'dead' when the Colossus falls, else 'alive'.
 * Shots that land while the player is grazing (close in) count double.
 */
export function damageBoss(S, amount, grazing) {
  const boss = S.boss;
  if (!boss) return 'alive';
  boss.hp -= grazing ? amount * 2 : amount;
  if (boss.hp <= 0) {
    S.boss = null;
    return 'dead';
  }
  return 'alive';
}

/** Fraction of the boss health bar still filled, for the HUD. */
export function bossHealthFraction(S) {
  if (!S.boss) return 0;
  return Math.max(0, S.boss.hp / S.boss.maxHp);
}
