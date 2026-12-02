// gameLoop.js — WARDEN CORE: CLOCKWORK OVERLORD
// Main loop: input, the one shared state object S, wave flow, collisions, dash /
// parry / graze combat and instant restart. Rendering, HUD, Field Guide and
// sound are Builder B's modules (PrismRender / PrismLight / PrismHud /
// PrismGuide / PrismAudio); every call is guarded, and fallbackRenderer.js
// paints the same state when a B module is not loaded. All screenshots come
// from real gameplay — there is no staged scene path.
import { ARENA, WARDEN_POS, createEnemy, damageEnemy, hazardForWave, prerollNextWave, removeEnemyById, spawnWaveEnemies, spawnWaveFromKinds, updateEnemies, updateHazard } from './enemyRegistry.js';
import { COUNTER_TABLE, ENEMY_KINDS } from './counterMatrix.js';
import { damageBoss, isBossWave, spawnBoss, updateBoss } from './bossController.js';
import { addFloater, addGrazeCharge, isInsideGrazeRing, registerBossKill, registerPlayerHit, spawnKillBurst, tickComboTimer, tickScoreFx } from './comboMultiplier.js';
import { VIEW, drawFallbackArena, drawFallbackGameover, drawFallbackGuide, drawFallbackHud } from './fallbackRenderer.js';
const STEP = 1 / 60;
/** Single counter source for the classic-script HUD/Guide (F1). */
window.COUNTER_TABLE = COUNTER_TABLE;
window.ENEMY_KINDS = ENEMY_KINDS;
const PLAYER_SPEED = 300, DASH_SPEED = 920, DASH_TIME = 0.18, DASH_COOLDOWN = 1.1;
const PARRY_TIME = 0.28, PARRY_COOLDOWN = 1.5, FIRE_INTERVAL = 0.12, SHOT_SPEED = 640, SHOT_DAMAGE = 20;
const HIGH_SCORE_KEY = 'prism-warden-high-scores';
/** Mulberry32: a tiny seeded RNG; ?seed=N repeats one run's opening formation. */
export function createSeededRandom(seed) {
  let a = seed | 0;
  return function seededRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const liveSeed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const rng = createSeededRandom(liveSeed);
/** The one shared state object (the contract Builder B renders from). */
export function createInitialState() {
  return {
    mode: 'attract', wave: 1, score: 0, multiplier: 1, chain: 0, lives: 3, credits: 3,
    player: { x: 640, y: 560, hp: 3 }, warden: { hp: 100, maxHp: 100 },
    enemies: [], boss: null, hazard: null, shots: [], particles: [], floaters: [],
    time: 0, shake: 0, flash: 0, hitstop: 0, chainT: 0, maxChain: 0, counterKills: {}, grazeKills: 0,
    grazeCharge: 0, overdriveT: 0, nextWave: null, nextBoss: false,
    waveKills: 0, waveTotal: 0, nextEnemyId: 1,
    dashT: 0, dashCd: 0, parryT: 0, parryCd: 0, invulnT: 0, fireCd: 0,
    dashDirX: 0, dashDirY: -1, aimX: 640, aimY: 300, mouseDown: false,
    betweenWaves: false, waveClearT: 0, siegeBroken: false, victoryT: 0, playerHitQueued: false,
    guideOpen: false, showGuide: false, highScores: readHighScores(),
  };
}
export const S = createInitialState();
window.__prism = S; window.__warden = S;
export function readHighScores() {
  try {
    const list = JSON.parse(window.localStorage.getItem(HIGH_SCORE_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((n) => Number.isFinite(n)).slice(0, 5) : [];
  } catch { return []; }
}
function saveHighScore(score) {
  S.highScores = [...S.highScores, score].sort((a, b) => b - a).slice(0, 5);
  try { window.localStorage.setItem(HIGH_SCORE_KEY, JSON.stringify(S.highScores)); } catch { /* private mode */ }
}
/** Guarded sound: the game plays identically when the audio module is absent. */
function playSound(name) {
  const audio = window.PrismAudio;
  if (audio && typeof audio[name] === 'function') { try { audio[name](); } catch { /* audio must never break the loop */ } }
}
// ---- input ----
const keys = new Set();
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const keyLeft = () => keys.has('KeyA') || keys.has('ArrowLeft');
const keyRight = () => keys.has('KeyD') || keys.has('ArrowRight');
const keyUp = () => keys.has('KeyW') || keys.has('ArrowUp');
const keyDown = () => keys.has('KeyS') || keys.has('ArrowDown');
function canvasPoint(event) {
  const r = canvas.getBoundingClientRect();
  return { x: ((event.clientX - r.left) / r.width) * VIEW.width, y: ((event.clientY - r.top) / r.height) * VIEW.height };
}
function startGame() {
  const keepScores = S.highScores;
  Object.assign(S, createInitialState());
  S.highScores = keepScores; S.mode = 'playing'; S.hazard = hazardForWave(1);
  spawnWaveEnemies(S, rng, 1);
  prerollNextWave(S, rng, 1); // the Threat Strip shows Wave 2 from the start
  playSound('waveStart');
}
function endGame() { S.mode = 'gameover'; saveHighScore(S.score); playSound('gameOver'); }
function loseLife(cause) {
  S.lives -= 1;
  S.shots = S.shots.filter((s) => s.from === 'player' || s.from === 'reflected');
  if (S.lives <= 0) { endGame(); return; }
  S.player.x = 640; S.player.y = 580; S.player.hp = 3; S.invulnT = 2;
  if (cause === 'warden') { S.warden.hp = 60; addFloater(S, WARDEN_POS.x, WARDEN_POS.y + 215, 'WARDEN REBUILT', '#4cc9f0'); } // +215, not -60: the floater rises 26/s and fades at 1.1s, so from here its whole visible path (screen y~261..304) stays below the boss HP bar (y141..192) and the hazard banner plate (y227..253) — the HUD draws over floaters, so -60 put it behind the boss bar and +120 still slid behind the banner plate (verified in screenshots: a faint ghost through the plate).
  else addFloater(S, S.player.x, S.player.y - 30, 'WARDEN DOWN — ' + S.lives + (S.lives === 1 ? ' LIFE' : ' LIVES') + ' LEFT', '#ff5d8f');
}
function tryDash() {
  if (S.mode !== 'playing' || S.dashCd > 0) return;
  let dx = (keyRight() ? 1 : 0) - (keyLeft() ? 1 : 0);
  let dy = (keyDown() ? 1 : 0) - (keyUp() ? 1 : 0);
  if (dx === 0 && dy === 0) { dx = S.aimX - S.player.x; dy = S.aimY - S.player.y; }
  const len = Math.hypot(dx, dy) || 1;
  S.dashDirX = dx / len; S.dashDirY = dy / len;
  S.dashT = DASH_TIME; S.dashCd = DASH_COOLDOWN; S.invulnT = Math.max(S.invulnT, DASH_TIME + 0.1);
  playSound('dash');
  dashShockwave();
}
/** The dash shockwave: sweeps swarm, shatters ironclad armour, chips the rest. */
function dashShockwave() {
  for (const e of [...S.enemies]) {
    if (Math.hypot(e.x - S.player.x, e.y - S.player.y) > 130) continue;
    if (e.kind === 'ironclad') { e.armorBroken = true; if (damageEnemy(S, e, 10, 'dash') === 'dead') { const g = isInsideGrazeRing(S, e.x, e.y); removeEnemyById(S, e.id, 'dash'); if (g) playSound('graze'); } }
    else if (damageEnemy(S, e, e.kind === 'swarm' ? 60 : 10, e.kind === 'swarm' ? 'pulse' : 'dash') === 'dead') { const g = isInsideGrazeRing(S, e.x, e.y); removeEnemyById(S, e.id, e.kind === 'swarm' ? 'pulse' : 'dash'); if (g) playSound('graze'); }
  }
  spawnKillBurst(S, S.player.x, S.player.y, '#4cc9f0', 10);
}
function tryParry() {
  if (S.mode !== 'playing' || S.parryCd > 0) return;
  S.parryT = PARRY_TIME; S.parryCd = PARRY_COOLDOWN;
  playSound('parry');
}
function spendCreditAndRestart() {
  if (S.credits > 0) { const left = S.credits - 1; startGame(); S.credits = left; } // startGame resets credits; keep the spent one
}
window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  if (S.mode === 'attract') { startGame(); return; }
  if (S.mode === 'gameover') {
    if (event.code === 'KeyR' || event.code === 'Enter' || event.code === 'Space') spendCreditAndRestart();
    if (event.code === 'KeyC') S.credits = 3;
    return;
  }
  if (event.code === 'Space') tryDash();
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') tryParry();
  if (event.code === 'KeyR') startGame();
  if (event.code === 'KeyG') { S.guideOpen = !S.guideOpen; S.showGuide = S.guideOpen; }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
canvas.addEventListener('mousemove', (event) => { const p = canvasPoint(event); S.aimX = p.x; S.aimY = p.y; });
canvas.addEventListener('mousedown', (event) => {
  const p = canvasPoint(event); S.aimX = p.x; S.aimY = p.y;
  if (S.mode === 'attract') { startGame(); return; }
  if (S.mode === 'gameover') { spendCreditAndRestart(); return; }
  if (event.button === 0) S.mouseDown = true;
  if (event.button === 2) tryParry();
});
window.addEventListener('mouseup', (event) => { if (event.button === 0) S.mouseDown = false; });
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
// ---- combat ----
/** Which counter method a kill counts as, from the kill's context. */
function killMethodFor(enemy, shotAngle, distToPlayer) {
  if (S.dashT > 0 && enemy.kind === 'sniper') return 'rush';
  if (S.dashT > 0 && enemy.kind === 'ironclad') return 'dash';
  if (isInsideGrazeRing(S, enemy.x, enemy.y) && enemy.kind === 'dasher') return 'graze';
  if (enemy.kind === 'shielder' && typeof shotAngle === 'number' && Math.cos(shotAngle - enemy.face) > 0) return 'flank';
  if (enemy.kind === 'bomber' && distToPlayer > 260) return 'range';
  return 'shot';
}
function firePlayerShot() {
  const angle = Math.atan2(S.aimY - S.player.y, S.aimX - S.player.x);
  S.shots.push({ x: S.player.x + Math.cos(angle) * 20, y: S.player.y + Math.sin(angle) * 20, vx: Math.cos(angle) * SHOT_SPEED, vy: Math.sin(angle) * SHOT_SPEED, from: 'player' });
  S.fireCd = FIRE_INTERVAL;
  playSound('shoot');
}
function applyPlayerHit() {
  if (S.invulnT > 0 || S.dashT > 0 || S.mode !== 'playing') return;
  S.player.hp -= 1;
  registerPlayerHit(S);
  S.hitstop = 0.07; S.shake = 9; S.invulnT = 1;
  playSound('hit');
  spawnKillBurst(S, S.player.x, S.player.y, '#ff5d8f', 12);
  if (S.player.hp <= 0) loseLife('player');
}
function updateShots(dt) {
  for (let i = S.shots.length - 1; i >= 0 && i < S.shots.length; i--) { // D10: re-read length — loseLife() may reassign S.shots to a shorter array mid-loop; exit instead of reading undefined.
    const s = S.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt;
    let dead = s.x < 40 || s.x > 1240 || s.y < 100 || s.y > 700;
    if (!dead && (s.from === 'player' || s.from === 'reflected')) {
      const angle = Math.atan2(s.vy, s.vx);
      for (const e of [...S.enemies]) {
        if (Math.hypot(e.x - s.x, e.y - s.y) < e.radius + 6) {
          const dmg = s.from === 'reflected' ? 40 : SHOT_DAMAGE;
          const method = s.from === 'reflected' ? 'parry' : killMethodFor(e, angle, Math.hypot(e.x - S.player.x, e.y - S.player.y));
          const grazeKill = isInsideGrazeRing(S, e.x, e.y);
          if (damageEnemy(S, e, dmg, s.from === 'reflected' ? 'parry' : (S.dashT > 0 ? 'dash' : 'shot'), angle) === 'dead') { removeEnemyById(S, e.id, method); S.flash = 0.6; playSound(grazeKill ? 'graze' : method === 'parry' ? 'parry' : 'hit'); }
          else S.flash = Math.max(S.flash || 0, 0.35);
          dead = true; break;
        }
      }
      if (!dead && S.boss && Math.hypot(S.boss.x - s.x, S.boss.y - s.y) < S.boss.radius + 6) {
        if (damageBoss(S, SHOT_DAMAGE, isInsideGrazeRing(S, s.x, s.y)) === 'dead') {
          registerBossKill(S, { x: s.x, y: s.y });
          // No second floater here: registerBossKill already floats
          // '+5000 COLOSSUS DOWN' at the boss, and a 'COLOSSUS DOWN — WAVE
          // CLEAR' line at (640,240) stacked on top of it (same red, same
          // spot — verified in screenshots). The wave is not clear yet
          // anyway (the 4 swarm adds remain); the real wave-clear message
          // is the 'WAVE CLEAR +N' floater when the last raider falls.
          // Loop 1 victory, once per run: Wave 5 happens exactly once (waves
          // only count up) and siegeBroken resets on restart, so later boss
          // kills (Wave 10/15/...) pay only the 5000 x multiplier bounty.
          if (S.wave === 5 && !S.siegeBroken) { S.siegeBroken = true; S.score += 5000; S.victoryT = 2.8; }
          playSound('bossSpawn');
        } else playSound('hit');
        dead = true;
      }
    }
    if (!dead && s.from === 'enemy') {
      if (S.parryT > 0 && Math.hypot(s.x - S.player.x, s.y - S.player.y) < 100) { s.vx = -s.vx * 1.4; s.vy = -s.vy * 1.4; s.from = 'reflected'; S.flash = 0.9; playSound('parry'); }
      else if (Math.hypot(s.x - S.player.x, s.y - S.player.y) < 15) { applyPlayerHit(); dead = true; }
      else if (Math.hypot(s.x - WARDEN_POS.x, s.y - WARDEN_POS.y) < 48) { S.warden.hp = Math.max(0, S.warden.hp - 6); dead = true; }
      // Near miss: an enemy shot that whips past within 70 units (but does
      // not hit) feeds the Graze Charge — the risk-reward you can see.
      else if (!s.nearMiss && Math.hypot(s.x - S.player.x, s.y - S.player.y) < 70) { addGrazeCharge(S, 8); s.nearMiss = true; }
    }
    if (dead) S.shots.splice(i, 1);
  }
}
function updateContacts(dt) {
  for (const e of [...S.enemies]) {
    if (Math.hypot(e.x - WARDEN_POS.x, e.y - WARDEN_POS.y) < e.radius + 46) S.warden.hp = Math.max(0, S.warden.hp - 12 * dt);
    if (Math.hypot(e.x - S.player.x, e.y - S.player.y) < e.radius + 14) { S.playerHitQueued = true; e.x += (e.x - S.player.x) * 0.05; e.y += (e.y - S.player.y) * 0.05; }
  }
  if (S.playerHitQueued) { S.playerHitQueued = false; applyPlayerHit(); }
  if (S.warden.hp <= 0) loseLife('warden');
}
function startNextWave() {
  S.wave += 1;
  S.hazard = hazardForWave(S.wave);
  S.betweenWaves = false;
  if (isBossWave(S.wave)) {
    spawnBoss(S, S.wave);
    for (let i = 0; i < 4; i++) S.enemies.push(createEnemy(S.nextEnemyId++, 'swarm', 200 + i * 280, 190, S.wave));
    S.waveTotal = 4;
    addFloater(S, 640, 450, 'WAVE ' + S.wave + ' — GEARHEART COLOSSUS', '#ff3b30');
    playSound('bossSpawn');
  } else {
    // Spawn the pre-rolled wave (the Threat Strip already showed it);
    // fall back to a fresh composition if no pre-roll exists.
    if (Array.isArray(S.nextWave) && S.nextWave.length > 0) spawnWaveFromKinds(S, S.nextWave, S.wave, rng);
    else spawnWaveEnemies(S, rng, S.wave);
    addFloater(S, 640, 300, 'WAVE ' + S.wave, '#ffe66d');
    playSound('waveStart');
  }
  prerollNextWave(S, rng, S.wave); // roll the one after, for the strip
}
// ---- per-frame update ----
function updatePlaying(dt) {
  S.time += dt;
  if (S.hitstop > 0) { S.hitstop -= dt; return; }
  S.shake = Math.max(0, S.shake - 30 * dt);
  S.flash = Math.max(0, (S.flash || 0) - dt * 2.5);
  S.dashCd = Math.max(0, S.dashCd - dt); S.parryCd = Math.max(0, S.parryCd - dt);
  S.invulnT = Math.max(0, S.invulnT - dt); S.fireCd = Math.max(0, S.fireCd - dt);
  tickComboTimer(S, dt); tickScoreFx(S, dt);
  // Graze Charge drains 5/s when idle; Overdrive burns down on its own clock.
  if ((S.overdriveT || 0) > 0) S.overdriveT = Math.max(0, S.overdriveT - dt);
  else S.grazeCharge = Math.max(0, (S.grazeCharge || 0) - 5 * dt);
  if ((S.victoryT || 0) > 0) S.victoryT = Math.max(0, S.victoryT - dt); // SIEGE BROKEN banner clock
  const dx = (keyRight() ? 1 : 0) - (keyLeft() ? 1 : 0);
  const dy = (keyDown() ? 1 : 0) - (keyUp() ? 1 : 0);
  if (S.dashT > 0) { S.dashT -= dt; S.player.x += S.dashDirX * DASH_SPEED * dt; S.player.y += S.dashDirY * DASH_SPEED * dt; }
  else if (dx !== 0 || dy !== 0) { const len = Math.hypot(dx, dy); S.player.x += (dx / len) * PLAYER_SPEED * dt; S.player.y += (dy / len) * PLAYER_SPEED * dt; }
  S.player.x = Math.max(ARENA.left, Math.min(ARENA.right, S.player.x));
  S.player.y = Math.max(ARENA.top, Math.min(ARENA.bottom, S.player.y));
  if (S.parryT > 0) S.parryT -= dt;
  if (S.mouseDown && S.fireCd <= 0) firePlayerShot();
  updateEnemies(S, dt, rng);
  updateBoss(S, dt, rng);
  updateHazard(S, dt, rng);
  updateShots(dt);
  updateContacts(dt);
  if (S.mode !== 'playing') return;
  if (S.enemies.length === 0 && !S.boss) {
    if (!S.betweenWaves) { S.betweenWaves = true; S.waveClearT = 1.4; S.score += 100 * S.wave; addFloater(S, 640, 340, 'WAVE CLEAR +' + 100 * S.wave, '#7ee081'); }
    else { S.waveClearT -= dt; if (S.waveClearT <= 0) startNextWave(); }
  }
}
function updateAttract(dt) {
  S.time += dt;
  tickScoreFx(S, dt);
  if (S.enemies.length === 0) spawnWaveEnemies(S, rng, 2);
  updateEnemies(S, dt, rng);
  S.shots.length = 0; // attract raiders wander only; their spit never lands
  if (S.warden.hp < S.warden.maxHp) S.warden.hp = S.warden.maxHp;
}
// ---- drawing ----
function drawFrame() {
  ctx.save();
  if (S.shake > 0) ctx.translate((rng() - 0.5) * S.shake, (rng() - 0.5) * S.shake);
  if (window.PrismRender?.draw) { window.PrismRender.draw(ctx, S, VIEW); if (window.PrismLight?.draw) window.PrismLight.draw(ctx, S, VIEW); }
  else drawFallbackArena(ctx, S);
  ctx.restore();
  if (window.PrismHud?.draw) window.PrismHud.draw(ctx, S); else drawFallbackHud(ctx, S);
  if (window.PrismGraze?.draw) window.PrismGraze.draw(ctx, S);
  if (S.guideOpen || S.mode === 'attract') { if (window.PrismGuide?.draw) window.PrismGuide.draw(ctx, S); else drawFallbackGuide(ctx, S); }
  if (S.mode === 'gameover' && !window.PrismHud?.draw) drawFallbackGameover(ctx, S);
}
// ---- main loop ----
let last = performance.now(), accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  accumulator += Math.min((now - last) / 1000, 0.25);
  last = now;
  while (accumulator >= STEP) {
    if (S.mode === 'playing') updatePlaying(STEP);
    else if (S.mode === 'attract') updateAttract(STEP);
    accumulator -= STEP;
  }
  drawFrame();
}
requestAnimationFrame(frame);
