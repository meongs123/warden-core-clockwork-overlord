// counterMatrix.js — WARDEN CORE: CLOCKWORK OVERLORD
// The enemy counter table: all 7 clockwork raider kinds, each with one specific
// weakness. The Field Guide panel and the HUD counter strip both read this table,
// so a kind's colour, silhouette and counter are defined exactly once, here.

/** The 7 enemy kinds, in the order the Field Guide lists them. */
export const ENEMY_KINDS = ['ironclad', 'spitter', 'swarm', 'dasher', 'shielder', 'sniper', 'bomber'];

/**
 * One row per kind. `weakness` is the counter method name the kill code reports
 * (see comboMultiplier.js); `counter` is the label the HUD and Field Guide show.
 * `shape` is the silhouette the renderer draws so kinds read apart at a glance.
 */
export const COUNTER_TABLE = {
  ironclad: {
    name: 'IRONCLAD', color: '#8d99ae', dark: '#54687e', shape: 'hex',
    hp: 90, speed: 26, radius: 24, score: 150,
    weakness: 'dash', counter: 'DASH',
    tip: 'Dash straight through it — the impact shatters its armour plates.',
  },
  spitter: {
    name: 'SPITTER', color: '#e26ee5', dark: '#2f7d46', shape: 'diamond',
    hp: 40, speed: 34, radius: 17, score: 120,
    weakness: 'parry', counter: 'PARRY',
    tip: 'Parry its spit back at it — a reflected glob hits twice as hard.',
  },
  swarm: {
    name: 'SWARM', color: '#ffb020', dark: '#a67c00', shape: 'tri',
    hp: 12, speed: 82, radius: 11, score: 40,
    weakness: 'pulse', counter: 'PULSE',
    tip: 'One dash shockwave sweeps the whole swarm — never shoot them one by one.',
  },
  dasher: {
    name: 'DASHER', color: '#2ee6d6', dark: '#a11e50', shape: 'arrow',
    hp: 30, speed: 58, radius: 15, score: 130,
    weakness: 'graze', counter: 'GRAZE',
    tip: 'Let it charge at you, then kill it inside the Graze Ring for double points.',
  },
  shielder: {
    name: 'SHIELDER', color: '#8b7bff', dark: '#1d6f8f', shape: 'shield',
    hp: 55, speed: 30, radius: 19, score: 140,
    weakness: 'flank', counter: 'FLANK',
    tip: 'Its shield only faces you — circle round and shoot it in the back.',
  },
  sniper: {
    name: 'SNIPER', color: '#7ee081', dark: '#5e35b1', shape: 'cross',
    hp: 35, speed: 28, radius: 16, score: 160,
    weakness: 'rush', counter: 'RUSH',
    tip: 'It needs ~1.8 s to lock on — dash in and break its aim.',
  },
  bomber: {
    name: 'BOMBER', color: '#ff3b30', dark: '#8f4300', shape: 'circle',
    hp: 25, speed: 46, radius: 15, score: 110,
    weakness: 'range', counter: 'RANGE',
    tip: 'Pop it from far away — its blast hurts every raider standing near it.',
  },
};

/** The boss's own counter line, shown in the Field Guide under the 7 kinds. */
export const BOSS_COUNTER = {
  name: 'GEARHEART COLOSSUS', color: '#ff3b30', dark: '#7a0d08', shape: 'colossus',
  hp: 900, speed: 20, radius: 64, score: 5000,
  weakness: 'graze', counter: 'GRAZE + FOCUS',
  tip: 'Three phases, one weak core: graze its radial bursts, then pour fire into the core.',
};

/** The full counter row for a kind, or null for an unknown kind. */
export function counterFor(kind) {
  if (kind === 'boss') return BOSS_COUNTER;
  return Object.prototype.hasOwnProperty.call(COUNTER_TABLE, kind) ? COUNTER_TABLE[kind] : null;
}

/** Short counter label for a kind ('DASH', 'PARRY', ...), or '—' when unknown. */
export function counterLabelFor(kind) {
  const row = counterFor(kind);
  return row ? row.counter : '—';
}

/** True when the kill method used matches the kind's specific weakness. */
export function isCounterKill(kind, methodUsed) {
  const row = counterFor(kind);
  return row !== null && row.weakness === methodUsed;
}

/** Display name for a kind, or the raw kind string when unknown. */
export function displayNameFor(kind) {
  const row = counterFor(kind);
  return row ? row.name : String(kind).toUpperCase();
}

/** Base score value of a kind before multiplier, graze and counter bonuses. */
export function baseScoreFor(kind) {
  const row = counterFor(kind);
  return row ? row.score : 50;
}
