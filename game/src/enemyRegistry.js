// enemyRegistry.js — WARDEN CORE: CLOCKWORK OVERLORD
// Everything about the clockwork raiders: which kinds a wave fields, where they
// enter the arena, how each kind moves and attacks, and the per-wave environmental
// hazard (lightning storm / energy surge / spinning floor). Damage rules live
// here too, because armour, front shields and the bomber's blast all change
// what a hit is worth.

import { COUNTER_TABLE, ENEMY_KINDS } from './counterMatrix.js';
import { registerBossKill, registerEnemyKill } from './comboMultiplier.js';

/** Arena floor the raiders walk on (matches gameLoop.js). */
export const ARENA = { left: 90, top: 150, right: 1190, bottom: 660 };
export const WARDEN_POS = { x: 640, y: 405 };

/** Kinds unlocked by wave: the roster grows as the siege escalates. */
export function kindsUnlockedAt(wave) {
  if (wave <= 1) return ['swarm', 'dasher'];
  if (wave === 2) return ['swarm', 'dasher', 'spitter'];
  if (wave === 3) return ['swarm', 'dasher', 'spitter', 'ironclad', 'shielder'];
  return ENEMY_KINDS;
}

/** How many raiders a wave fields (boss waves field fewer, plus the boss). */
export function waveEnemyCount(wave) {
  return Math.min(26, 4 + wave * 2);
}

/** The wave's kind mix: a shuffled bag of the unlocked kinds, swarm-heavy early. */
export function waveComposition(wave, rng) {
  const unlocked = kindsUnlockedAt(wave);
  const count = waveEnemyCount(wave);
  const bag = [];
  for (let i = 0; i < count; i++) {
    const roll = rng();
    if (roll < 0.34) bag.push('swarm');
    else if (roll < 0.52 && unlocked.includes('dasher')) bag.push('dasher');
    else if (roll < 0.66 && unlocked.includes('spitter')) bag.push('spitter');
    else if (roll < 0.78 && unlocked.includes('ironclad')) bag.push('ironclad');
    else if (roll < 0.87 && unlocked.includes('shielder')) bag.push('shielder');
    else if (roll < 0.94 && unlocked.includes('sniper')) bag.push('sniper');
    else if (unlocked.includes('bomber')) bag.push('bomber');
    else bag.push(unlocked[Math.floor(rng() * unlocked.length)]);
  }
  return bag;
}

/** Build one raider of a kind at an arena-edge entry point. */
export function createEnemy(id, kind, x, y, wave) {
  const row = COUNTER_TABLE[kind];
  const hpScale = 1 + 0.08 * (wave - 1);
  return {
    id, kind, x, y,
    hp: Math.round(row.hp * hpScale),
    maxHp: Math.round(row.hp * hpScale),
    speed: row.speed * (1 + Math.min(0.35, 0.02 * (wave - 1))),
    radius: row.radius,
    color: row.color,
    face: Math.atan2(WARDEN_POS.y - y, WARDEN_POS.x - x),
    fireT: 1 + Math.random() * 1.5,
    windupT: 0,
    state: 'walk',
    armorBroken: false,
    aimT: 0,
  };
}

/** Spawn a wave from an already-rolled kind list (the pre-rolled next
 * wave, or a fresh composition). Edge placement is shared with the
 * composition path below, so a pre-rolled wave spawns exactly like a
 * fresh one. */
export function spawnWaveFromKinds(S, kinds, wave, rng) {
  S.enemies = kinds.map((kind, i) => {
    const edge = Math.floor(rng() * 4);
    let x = ARENA.left;
    let y = ARENA.top;
    if (edge === 0) { x = ARENA.left + rng() * (ARENA.right - ARENA.left); y = ARENA.top; }
    if (edge === 1) { x = ARENA.left + rng() * (ARENA.right - ARENA.left); y = ARENA.bottom; }
    if (edge === 2) { x = ARENA.left; y = ARENA.top + rng() * (ARENA.bottom - ARENA.top); }
    if (edge === 3) { x = ARENA.right; y = ARENA.top + rng() * (ARENA.bottom - ARENA.top); }
    return createEnemy(S.nextEnemyId + i, kind, x, y, wave);
  });
  S.nextEnemyId += kinds.length;
  S.waveTotal = S.enemies.length;
  S.waveKills = 0;
}

/** Spawn a wave's raiders around the arena edges and record the wave total. */
export function spawnWaveEnemies(S, rng, wave) {
  spawnWaveFromKinds(S, waveComposition(wave, rng), wave, rng);
}

/** Pre-roll the NEXT wave's kind list into S.nextWave (real data, same RNG
 * stream — just consumed at this wave's start instead of the next wave's
 * start, so the HUD Threat Strip can show what is actually coming).
 * Boss waves pre-roll 4 swarm + the boss flag. */
export function prerollNextWave(S, rng, wave) {
  if ((wave + 1) % 5 === 0) { S.nextWave = ['swarm', 'swarm', 'swarm', 'swarm']; S.nextBoss = true; }
  else { S.nextWave = waveComposition(wave + 1, rng); S.nextBoss = false; }
}

/** The hazard a wave brings: storm, surge and spin rotate with the wave number. */
export function hazardForWave(wave) {
  const kinds = ['storm', 'surge', 'spin'];
  return { kind: kinds[(wave - 1) % 3], t: 0, strikeT: 2.2, strikeX: 0, strikeY: 0, telegraphT: 0 };
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function moveToward(e, tx, ty, dt) {
  const d = dist(e.x, e.y, tx, ty) || 1;
  e.x += ((tx - e.x) / d) * e.speed * dt;
  e.y += ((ty - e.y) / d) * e.speed * dt;
  e.face = Math.atan2(ty - e.y, tx - e.x);
}

function fireEnemyShot(S, x, y, tx, ty, speed, from) {
  const d = dist(x, y, tx, ty) || 1;
  S.shots.push({ x, y, vx: ((tx - x) / d) * speed, vy: ((ty - y) / d) * speed, from: from ?? 'enemy' });
}

/** Advance every raider one step: per-kind movement, telegraphs and attacks. */
export function updateEnemies(S, dt, rng) {
  for (const e of S.enemies) {
    const dWarden = dist(e.x, e.y, WARDEN_POS.x, WARDEN_POS.y);
    const dPlayer = dist(e.x, e.y, S.player.x, S.player.y);
    const target = dPlayer < 150 ? S.player : WARDEN_POS;
    switch (e.kind) {
      case 'ironclad':
        moveToward(e, WARDEN_POS.x, WARDEN_POS.y, dt);
        break;
      case 'spitter':
        if (dPlayer > 300) moveToward(e, S.player.x, S.player.y, dt);
        else if (dPlayer < 200) moveToward(e, e.x + (e.x - S.player.x), e.y + (e.y - S.player.y), dt);
        e.fireT -= dt;
        if (e.fireT <= 0) {
          e.fireT = 2.2 + rng() * 0.8;
          fireEnemyShot(S, e.x, e.y, S.player.x, S.player.y, 240, 'enemy');
        }
        break;
      case 'swarm':
        moveToward(e, S.player.x, S.player.y, dt);
        break;
      case 'dasher':
        if (e.state === 'walk') {
          moveToward(e, target.x, target.y, dt * 0.55);
          if (dPlayer < 260 || dWarden < 260) { e.state = 'windup'; e.windupT = 0.6; }
        } else if (e.state === 'windup') {
          e.windupT -= dt;
          e.face = Math.atan2(target.y - e.y, target.x - e.x);
          if (e.windupT <= 0) { e.state = 'charge'; e.windupT = 0.45; }
        } else {
          e.x += Math.cos(e.face) * 520 * dt;
          e.y += Math.sin(e.face) * 520 * dt;
          e.windupT -= dt;
          if (e.windupT <= 0) e.state = 'walk';
        }
        break;
      case 'shielder':
        moveToward(e, WARDEN_POS.x, WARDEN_POS.y, dt);
        break;
      case 'sniper':
        if (dPlayer > 400) moveToward(e, S.player.x, S.player.y, dt);
        else if (dPlayer < 300) moveToward(e, e.x + (e.x - S.player.x), e.y + (e.y - S.player.y), dt);
        e.aimT += dt;
        if (e.aimT > 1.8) {
          e.aimT = 0;
          fireEnemyShot(S, e.x, e.y, S.player.x, S.player.y, 520, 'enemy');
        }
        break;
      case 'bomber':
        moveToward(e, dPlayer < dWarden ? S.player.x : WARDEN_POS.x, dPlayer < dWarden ? S.player.y : WARDEN_POS.y, dt);
        break;
      default:
        moveToward(e, WARDEN_POS.x, WARDEN_POS.y, dt);
    }
    e.x = Math.max(ARENA.left, Math.min(ARENA.right, e.x));
    e.y = Math.max(ARENA.top, Math.min(ARENA.bottom, e.y));
  }
  // Gentle separation so raiders do not stack into one blob.
  for (let i = 0; i < S.enemies.length; i++) {
    for (let j = i + 1; j < S.enemies.length; j++) {
      const a = S.enemies[i];
      const b = S.enemies[j];
      const d = dist(a.x, a.y, b.x, b.y);
      const min = a.radius + b.radius;
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        const nx = (b.x - a.x) / d;
        const ny = (b.y - a.y) / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

/**
 * Apply a hit to a raider. Returns 'dead' or 'alive'. Armour, front shields and
 * the bomber's death blast are resolved here, not in the shooting code.
 * `method` is the counter method of the hit; `fromAngle` is the shot's travel
 * angle (used to test the shielder's front shield).
 */
export function damageEnemy(S, enemy, amount, method, fromAngle) {
  if (enemy.kind === 'ironclad' && !enemy.armorBroken && method !== 'dash') {
    amount = Math.ceil(amount / 2);
  }
  if (enemy.kind === 'shielder' && typeof fromAngle === 'number') {
    const facing = Math.cos(fromAngle - enemy.face);
    if (facing < 0) amount = Math.ceil(amount / 2); // shot hit the front shield
  }
  enemy.hp -= amount;
  if (enemy.hp <= 0) {
    if (enemy.kind === 'bomber') detonateBomber(S, enemy);
    return 'dead';
  }
  return 'alive';
}

/** A bomber's death blast: hurts nearby raiders, the boss and the player. */
export function detonateBomber(S, bomber) {
  spawnBlastParticles(S, bomber.x, bomber.y, '#ff7b00');
  for (const other of [...S.enemies]) {
    if (other === bomber) continue;
    if (dist(other.x, other.y, bomber.x, bomber.y) < 120) {
      other.hp -= 30;
      if (other.hp <= 0) removeEnemyById(S, other.id, 'range');
    }
  }
  if (S.boss && dist(S.boss.x, S.boss.y, bomber.x, bomber.y) < 140) {
    S.boss.hp -= 30;
    if (S.boss.hp <= 0) { const boss = S.boss; S.boss = null; registerBossKill(S, boss); }
  }
  if (dist(S.player.x, S.player.y, bomber.x, bomber.y) < 90) {
    S.playerHitQueued = true;
  }
}

/** Remove a raider by id, scoring the kill through the combo system. */
export function removeEnemyById(S, id, method) {
  const idx = S.enemies.findIndex((e) => e.id === id);
  if (idx < 0) return null;
  const [dead] = S.enemies.splice(idx, 1);
  S.waveKills += 1;
  registerEnemyKill(S, dead, method ?? 'shot');
  return dead;
}

function spawnBlastParticles(S, x, y, color) {
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    S.particles.push({ x, y, vx: Math.cos(angle) * 220, vy: Math.sin(angle) * 220, t: 0, life: 0.5, color });
  }
}

/** Advance the wave hazard: storm strikes, surge shoves, spin turns the floor. */
export function updateHazard(S, dt, rng) {
  const h = S.hazard;
  if (!h) return;
  h.t += dt;
  if (h.kind === 'storm') {
    h.strikeT -= dt;
    if (h.strikeT <= 0 && h.telegraphT <= 0) {
      h.strikeX = ARENA.left + rng() * (ARENA.right - ARENA.left);
      h.strikeY = ARENA.top + rng() * (ARENA.bottom - ARENA.top);
      h.telegraphT = 0.7;
    }
    if (h.telegraphT > 0) {
      h.telegraphT -= dt;
      if (h.telegraphT <= 0) {
        h.strikeT = 2.4 + rng() * 1.2;
        strikeLightning(S, h.strikeX, h.strikeY);
      }
    }
  } else if (h.kind === 'surge') {
    if (Math.floor(h.t * 2) !== Math.floor((h.t - dt) * 2)) {
      surgeShove(S);
    }
  } else if (h.kind === 'spin') {
    spinFloor(S, dt);
  }
}

/** A lightning strike: hurts everything standing in the marked circle. */
export function strikeLightning(S, x, y) {
  spawnBlastParticles(S, x, y, '#bfe3ff');
  S.shake = Math.max(S.shake, 6);
  for (const e of [...S.enemies]) {
    if (dist(e.x, e.y, x, y) < 80) {
      e.hp -= 40;
      if (e.hp <= 0) removeEnemyById(S, e.id, 'range');
    }
  }
  if (dist(S.player.x, S.player.y, x, y) < 70) S.playerHitQueued = true;
  if (dist(WARDEN_POS.x, WARDEN_POS.y, x, y) < 80) S.warden.hp = Math.max(0, S.warden.hp - 8);
}

/** An energy surge shoves every raider away from the Warden crystal. */
export function surgeShove(S) {
  for (const e of S.enemies) {
    const d = dist(e.x, e.y, WARDEN_POS.x, WARDEN_POS.y) || 1;
    e.x += ((e.x - WARDEN_POS.x) / d) * 46;
    e.y += ((e.y - WARDEN_POS.y) / d) * 46;
  }
  spawnBlastParticles(S, WARDEN_POS.x, WARDEN_POS.y, '#4cc9f0');
}

/** The spinning floor slowly rotates the player and raiders around the Warden. */
export function spinFloor(S, dt) {
  const angle = 0.22 * dt;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotate = (p) => {
    const dx = p.x - WARDEN_POS.x;
    const dy = p.y - WARDEN_POS.y;
    p.x = WARDEN_POS.x + dx * cos - dy * sin;
    p.y = WARDEN_POS.y + dx * sin + dy * cos;
  };
  rotate(S.player);
  for (const e of S.enemies) rotate(e);
}
