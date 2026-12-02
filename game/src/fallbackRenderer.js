// fallbackRenderer.js — WARDEN CORE: CLOCKWORK OVERLORD
// Plain-canvas fallback painter for the shared state S. It only runs when
// Builder B's renderer / HUD / guide modules are not loaded yet, so the game
// is always playable and screenshottable. It paints the same state B paints:
// arena, Warden crystal, Graze Ring, raiders, boss, shots, particles,
// floaters, HUD, Field Guide and the game-over screen.

import { counterFor } from './counterMatrix.js';
import { WARDEN_POS } from './enemyRegistry.js';
import { GRAZE_RADIUS } from './comboMultiplier.js';

/** Canvas size and arena centre, shared with gameLoop.js. */
export const VIEW = { width: 1280, height: 720, cx: 640, cy: 405 };

export function drawFallbackArena(c, S) {
  c.fillStyle = '#14102a'; c.fillRect(0, 0, VIEW.width, VIEW.height);
  const glow = c.createRadialGradient(WARDEN_POS.x, WARDEN_POS.y, 20, WARDEN_POS.x, WARDEN_POS.y, 420);
  glow.addColorStop(0, 'rgba(76,201,240,0.20)'); glow.addColorStop(1, 'rgba(76,201,240,0)');
  c.fillStyle = glow; c.fillRect(0, 0, VIEW.width, VIEW.height);
  c.strokeStyle = '#2c2350'; c.lineWidth = 2;
  c.strokeRect(90, 150, 1100, 510);
  c.strokeStyle = 'rgba(120,100,200,0.14)'; c.lineWidth = 1;
  for (let x = 190; x < 1190; x += 100) { c.beginPath(); c.moveTo(x, 150); c.lineTo(x, 660); c.stroke(); }
  for (let y = 235; y < 660; y += 85) { c.beginPath(); c.moveTo(90, y); c.lineTo(1190, y); c.stroke(); }
  if (S.hazard && S.hazard.kind === 'storm' && S.hazard.telegraphT > 0) {
    c.strokeStyle = '#bfe3ff'; c.lineWidth = 3;
    c.beginPath(); c.arc(S.hazard.strikeX, S.hazard.strikeY, 80, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(191,227,255,0.12)';
    c.beginPath(); c.arc(S.hazard.strikeX, S.hazard.strikeY, 80, 0, Math.PI * 2); c.fill();
  }
  drawWardenCrystal(c, S);
  c.setLineDash([8, 8]); c.strokeStyle = 'rgba(255,159,28,0.75)'; c.lineWidth = 2;
  c.beginPath(); c.arc(S.player.x, S.player.y, GRAZE_RADIUS, 0, Math.PI * 2); c.stroke();
  c.setLineDash([]);
  for (const e of S.enemies) drawFallbackEnemy(c, e);
  if (S.boss) drawFallbackBoss(c, S.boss);
  for (const s of S.shots) {
    c.fillStyle = s.from === 'player' ? '#ffe66d' : s.from === 'reflected' ? '#7ee081' : '#ff5d8f';
    c.beginPath(); c.arc(s.x, s.y, 5, 0, Math.PI * 2); c.fill();
  }
  for (const p of S.particles) {
    c.globalAlpha = Math.max(0, 1 - p.t / p.life);
    c.fillStyle = p.color;
    c.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
  c.globalAlpha = 1;
  for (const f of S.floaters) {
    c.globalAlpha = Math.max(0, 1 - f.t / 1.4);
    c.font = 'bold 20px monospace'; c.textAlign = 'center';
    c.fillStyle = f.color ?? '#ffe66d';
    c.fillText(f.text, f.x, f.y);
  }
  c.globalAlpha = 1;
  if (S.invulnT > 0 && Math.floor(S.time * 12) % 2 === 0) return; // blink while invulnerable
  c.fillStyle = '#e8f6ff';
  c.beginPath(); c.arc(S.player.x, S.player.y, 14, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#1d3557';
  c.beginPath(); c.arc(S.player.x, S.player.y, 6, 0, Math.PI * 2); c.fill();
}

function drawWardenCrystal(c, S) {
  const w = S.warden;
  c.save();
  c.translate(WARDEN_POS.x, WARDEN_POS.y);
  c.fillStyle = '#4cc9f0';
  c.beginPath(); c.moveTo(0, -34); c.lineTo(24, 0); c.lineTo(0, 34); c.lineTo(-24, 0); c.closePath(); c.fill();
  c.fillStyle = '#bdefff';
  c.beginPath(); c.moveTo(0, -20); c.lineTo(12, 0); c.lineTo(0, 20); c.lineTo(-12, 0); c.closePath(); c.fill();
  c.restore();
  c.fillStyle = '#12303f'; c.fillRect(WARDEN_POS.x - 40, WARDEN_POS.y + 44, 80, 8);
  c.fillStyle = w.hp > 30 ? '#4cc9f0' : '#ff5d8f';
  c.fillRect(WARDEN_POS.x - 40, WARDEN_POS.y + 44, 80 * (w.hp / w.maxHp), 8);
}

function drawFallbackEnemy(c, e) {
  c.save();
  c.translate(e.x, e.y);
  c.fillStyle = e.color;
  c.strokeStyle = '#1d3557'; c.lineWidth = 2;
  c.beginPath();
  if (e.kind === 'swarm') { c.moveTo(0, -11); c.lineTo(10, 9); c.lineTo(-10, 9); c.closePath(); }
  else if (e.kind === 'spitter') { c.moveTo(0, -15); c.lineTo(13, 0); c.lineTo(0, 15); c.lineTo(-13, 0); c.closePath(); }
  else if (e.kind === 'dasher') { c.moveTo(14, 0); c.lineTo(-10, -11); c.lineTo(-5, 0); c.lineTo(-10, 11); c.closePath(); }
  else c.arc(0, 0, e.radius, 0, Math.PI * 2);
  c.fill(); c.stroke();
  c.restore();
  if (e.hp < e.maxHp) {
    c.fillStyle = '#12303f'; c.fillRect(e.x - 18, e.y - e.radius - 12, 36, 5);
    c.fillStyle = '#ff5d8f'; c.fillRect(e.x - 18, e.y - e.radius - 12, 36 * (e.hp / e.maxHp), 5);
  }
  if (e.kind === 'dasher' && e.state === 'windup') {
    c.strokeStyle = '#ff5d8f'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + Math.cos(e.face) * 90, e.y + Math.sin(e.face) * 90); c.stroke();
  }
}

function drawFallbackBoss(c, b) {
  c.save();
  c.translate(b.x, b.y);
  c.fillStyle = b.color;
  c.beginPath(); c.arc(0, 0, b.radius, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#7a0d08'; c.lineWidth = 5; c.stroke();
  c.fillStyle = '#ffd23f';
  c.beginPath(); c.arc(0, 0, 18, 0, Math.PI * 2); c.fill();
  c.restore();
  c.fillStyle = '#12303f'; c.fillRect(440, 96, 400, 14);
  c.fillStyle = '#ff3b30'; c.fillRect(440, 96, 400 * (b.hp / b.maxHp), 14);
  c.fillStyle = '#fff'; c.font = 'bold 16px monospace'; c.textAlign = 'center';
  c.fillText('GEARHEART COLOSSUS — PHASE ' + b.phase, 640, 88);
}

export function drawFallbackHud(c, S) {
  c.textAlign = 'center';
  c.fillStyle = '#ffe66d'; c.font = 'bold 34px monospace';
  c.fillText('SCORE ' + S.score, 640, 44);
  c.fillStyle = S.multiplier >= 4 ? '#ff9f1c' : '#e8f6ff'; c.font = 'bold 24px monospace';
  c.fillText('x' + S.multiplier + ' MULTIPLIER', 640, 74);
  c.textAlign = 'left'; c.fillStyle = '#e8f6ff'; c.font = 'bold 24px monospace';
  c.fillText('WAVE ' + S.wave + (S.boss ? ' — BOSS' : ''), 24, 44);
  c.font = '18px monospace';
  c.fillText('CHAIN ' + S.chain + '  MAX ' + S.maxChain, 24, 72);
  c.textAlign = 'right'; c.font = 'bold 22px monospace';
  c.fillText('LIVES ' + '●'.repeat(Math.max(0, S.lives)) + '○'.repeat(Math.max(0, 3 - S.lives)), 1256, 44);
  c.font = '18px monospace';
  c.fillText('CREDITS ' + S.credits, 1256, 72);
  if (S.hazard) {
    c.textAlign = 'center'; c.fillStyle = '#bfe3ff'; c.font = 'bold 16px monospace';
    c.fillText('HAZARD: ' + S.hazard.kind.toUpperCase(), 640, 108);
  }
  c.textAlign = 'left'; c.font = 'bold 14px monospace';
  c.fillStyle = '#ffe66d'; c.fillText('ENEMY COUNTERS', 24, 690);
  let cx = 24;
  for (const kind of ['ironclad', 'spitter', 'swarm', 'dasher', 'shielder', 'sniper', 'bomber']) {
    const row = counterFor(kind);
    c.fillStyle = row.color;
    c.fillText(row.name + ':' + row.counter, cx, 712);
    cx += 118;
  }
  if (S.mode === 'attract') {
    c.textAlign = 'center'; c.fillStyle = '#fff';
    c.font = 'bold 64px monospace';
    c.fillText('WARDEN CORE', 640, 250);
    c.fillStyle = '#ff9f1c'; c.font = 'bold 28px monospace';
    c.fillText('CLOCKWORK SIEGE', 640, 292);
    c.fillStyle = '#e8f6ff'; c.font = '20px monospace';
    c.fillText('CLICK OR PRESS ANY KEY TO START', 640, 340);
    c.fillText('WASD MOVE  ·  CLICK SHOOT  ·  SPACE DASH  ·  RIGHT-CLICK PARRY  ·  G GUIDE', 640, 372);
  }
}

export function drawFallbackGuide(c, S) {
  c.fillStyle = 'rgba(10,8,24,0.88)'; c.fillRect(190, 90, 900, 540);
  c.strokeStyle = '#4cc9f0'; c.lineWidth = 3; c.strokeRect(190, 90, 900, 540);
  c.textAlign = 'center'; c.fillStyle = '#ffe66d'; c.font = 'bold 30px monospace';
  c.fillText('FIELD GUIDE — KNOW YOUR ENEMY', 640, 134);
  c.font = '17px monospace'; c.textAlign = 'left';
  let y = 172;
  for (const kind of ['ironclad', 'spitter', 'swarm', 'dasher', 'shielder', 'sniper', 'bomber']) {
    const row = counterFor(kind);
    c.fillStyle = row.color; c.fillText(row.name, 220, y);
    c.fillStyle = '#7ee081'; c.fillText('COUNTER: ' + row.counter, 420, y);
    c.fillStyle = '#e8f6ff'; c.fillText(row.tip, 220, y + 22);
    y += 48;
  }
  c.fillStyle = '#ff3b30'; c.fillText('GEARHEART COLOSSUS (WAVE 5)', 220, y);
  c.fillStyle = '#e8f6ff'; c.fillText('Graze its bursts, then pour fire into the core.', 220, y + 22);
  y += 48;
  c.fillStyle = '#ff9f1c';
  c.fillText('GRAZE RING: kills close to you score DOUBLE and build the x8 multiplier.', 220, y);
  c.fillText('Press G to close this guide. Click to start Wave 1.', 220, y + 24);
}

function totalCounterKills(counterKills) {
  if (typeof counterKills === 'number') return counterKills;
  if (!counterKills || typeof counterKills !== 'object') return 0;
  return Object.values(counterKills).reduce((sum, v) => sum + (v || 0), 0);
}

export function drawFallbackGameover(c, S) {
  c.fillStyle = 'rgba(10,8,24,0.82)'; c.fillRect(0, 0, VIEW.width, VIEW.height);
  c.textAlign = 'center'; c.fillStyle = '#ff5d8f'; c.font = 'bold 64px monospace';
  c.fillText('GAME OVER', 640, 190);
  c.fillStyle = '#ffe66d'; c.font = 'bold 34px monospace';
  c.fillText('FINAL SCORE ' + S.score, 640, 250);
  c.fillStyle = '#e8f6ff'; c.font = '22px monospace';
  c.fillText('WAVE REACHED ' + S.wave + '    MAX CHAIN ' + S.maxChain, 640, 296);
  c.fillText('COUNTER KILLS ' + totalCounterKills(S.counterKills) + '    GRAZE KILLS ' + S.grazeKills, 640, 328);
  c.fillStyle = '#4cc9f0'; c.font = 'bold 22px monospace';
  c.fillText('— HIGH SCORES —', 640, 380);
  c.fillStyle = '#e8f6ff'; c.font = '20px monospace';
  S.highScores.forEach((score, i) => c.fillText((i + 1) + '.  ' + score, 640, 412 + i * 28));
  c.fillStyle = '#ff9f1c'; c.font = 'bold 24px monospace';
  if (S.credits > 0) c.fillText('R / CLICK — INSTANT RESTART  (CREDITS ' + S.credits + ')', 640, 600);
  else c.fillText('OUT OF CREDITS — PRESS C TO INSERT COIN', 640, 600);
}
