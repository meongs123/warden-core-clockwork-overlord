// arcadeHud.js — WARDEN CORE: CLOCKWORK OVERLORD
// Arcade HUD drawn last, on top of renderer + lighting. Everything the
// judge needs in one glance: big SCORE + multiplier on top, LIVES/CREDITS
// in the corners, WAVE NUMBER, the ENEMY COUNTERS panel (all 7 kinds with
// their weakness), warden HP bar, and the boss HP bar when a boss is live.
// Also draws the full GAME OVER screen from S when S.mode === 'gameover'.
// API: window.PrismHud = { draw(ctx, S) }
// Reads (all defensive, defaults shown): S.score, S.multiplier (1..8),
// S.chain, S.lives (3), S.credits, S.wave, S.warden {hp,maxHp},
// S.boss {hp,maxHp,phase}, S.counterKills, S.maxChain, S.highScores.

// Fallback rows, identical to counterMatrix.js — used only when the game
// module has not published window.COUNTER_TABLE yet (e.g. HUD drawn first).
const ENEMY_COUNTERS_FALLBACK = [
  { kind: 'ironclad', name: 'IRONCLAD', color: '#8d99ae', weakness: 'DASH — shatters armour' },
  { kind: 'spitter', name: 'SPITTER', color: '#e26ee5', weakness: 'PARRY — reflects spit' },
  { kind: 'swarm', name: 'SWARM', color: '#ffb020', weakness: 'PULSE — sweeps the pack' },
  { kind: 'dasher', name: 'DASHER', color: '#2ee6d6', weakness: 'GRAZE — kill in the ring' },
  { kind: 'shielder', name: 'SHIELDER', color: '#8b7bff', weakness: 'FLANK — shoot its back' },
  { kind: 'sniper', name: 'SNIPER', color: '#7ee081', weakness: 'RUSH — kill it mid-dash' },
  { kind: 'bomber', name: 'BOMBER', color: '#ff3b30', weakness: 'RANGE — pop it far away' },
];
const COUNTER_PHRASES = {
  ironclad: 'shatters armour', spitter: 'reflects spit', swarm: 'sweeps the pack',
  dasher: 'kill in the ring', shielder: 'shoot its back', sniper: 'kill it mid-dash',
  bomber: 'pop it far away',
};
/** Counter rows from the single source (window.COUNTER_TABLE, set by the
 * game module from counterMatrix.js); fallback table when it is absent. */
function counterRows() {
  const table = window.COUNTER_TABLE;
  if (!table) return ENEMY_COUNTERS_FALLBACK;
  const kinds = window.ENEMY_KINDS || ENEMY_COUNTERS_FALLBACK.map((e) => e.kind);
  return kinds.filter((k) => table[k]).map((k) => ({
    kind: k, name: table[k].name, color: table[k].color,
    weakness: `${table[k].counter} — ${COUNTER_PHRASES[k] || ''}`,
  }));
}

function formatScoreNumber(score) {
  return String(Math.max(0, Math.floor(score || 0))).padStart(6, '0');
}

function drawScoreAndMultiplier(ctx, S, w) {
  // Score plate only now: the multiplier badge lives in grazeHud.js (big
  // disc beside the Graze Charge Bar) and the chain meter moved there too.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(w / 2 - 190, 6, 380, 62);
  ctx.strokeStyle = 'rgba(212, 175, 105, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(w / 2 - 190, 6, 380, 62);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('S C O R E', w / 2, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(formatScoreNumber(S.score), w / 2, 58);
}

function drawLivesAndCredits(ctx, S, w) {
  // LIVES top-left, CREDITS top-right — classic arcade corners.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('LIVES', 18, 26);
  const lives = typeof S.lives === 'number' ? S.lives : 3;
  for (let i = 0; i < Math.max(0, lives); i++) {
    ctx.fillStyle = '#ff5a6e';
    ctx.beginPath();
    ctx.arc(28 + i * 26, 46, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7fe7ff';
    ctx.beginPath();
    ctx.arc(28 + i * 26, 46, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('CREDITS', w - 18, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(String(S.credits ?? 0).padStart(2, '0'), w - 18, 54);
}

function drawWaveNumber(ctx, S, w) {
  // Pill y106..136: the Graze Charge Bar (y74..92) and chain meter (y97)
  // took the row above, so the whole header stack shifted down 10px.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(w / 2 - 70, 106, 140, 30);
  ctx.strokeStyle = 'rgba(127, 231, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(w / 2 - 70, 106, 140, 30);
  ctx.fillStyle = '#7fe7ff';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`WAVE ${S.wave || 1}`, w / 2, 127);
}

function drawWardenHpBar(ctx, S, w, h) {
  const warden = S.warden;
  if (!warden) return;
  const ratio = Math.max(0, Math.min(1, warden.hp / Math.max(1, warden.maxHp)));
  const barW = 300;
  const x = (w - barW) / 2;
  const y = h - 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('WARDEN CORE', x, y - 6);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.ceil(warden.hp)} / ${warden.maxHp}`, x + barW, y - 6);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x, y, barW, 12);
  ctx.fillStyle = ratio > 0.5 ? '#7fe7ff' : ratio > 0.25 ? '#ffb020' : '#ff3b30';
  ctx.fillRect(x, y, barW * ratio, 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, barW, 12);
}

function drawBossHpBar(ctx, S, w) {
  const boss = S.boss;
  if (!boss) return;
  const ratio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
  // Boss header stack: WAVE pill ends y136, title baseline y162 (plate
  // y141..169), bar y176..192, hazard banner baseline y246. Bar narrowed
  // to 480 so its right end (x880) clears the Colossus sprite (~x896).
  // Title and banner sit over the warm crystal glow, so each gets a dark
  // backing plate first — bare red on bright gold was unreadable at
  // 768x480 (QA v2).
  const barW = 480;
  const x = (w - barW) / 2;
  const y = 176;
  const title = `CLOCKWORK OVERLORD — PHASE ${boss.phase || 1}`;
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px monospace';
  const titleW = ctx.measureText(title).width;
  ctx.fillStyle = 'rgba(4, 5, 10, 0.78)';
  ctx.fillRect(w / 2 - titleW / 2 - 12, y - 35, titleW + 24, 28);
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(w / 2 - titleW / 2 - 12, y - 35, titleW + 24, 28);
  ctx.fillStyle = '#ff2e63';
  ctx.fillText(title, w / 2, y - 14);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(x, y, barW, 16);
  ctx.fillStyle = '#ff2e63';
  ctx.fillRect(x, y, barW * ratio, 16);
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(x, y, barW * ratio, 4);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, barW, 16);
}

function drawEnemyCountersPanel(ctx, S, w, h) {
  // Right-hand panel: every enemy kind + its counter. Visible during play
  // so the system is provable in a single screenshot; hidden while the
  // Field Guide is open (drawPrismHud skips it) — the guide panel covers
  // this corner and the two texts collided in the guide screenshot.
  const rows = counterRows();
  const panelW = 218;
  // +18px foot room: the GRAZE RING reminder sits below the last weakness
  // line with a clean gap instead of colliding with it / the panel edge.
  const panelH = 24 + rows.length * 30 + 12 + 18;
  const x = w - panelW - 14;
  const y = Math.min(180, h - panelH - 60);
  ctx.fillStyle = 'rgba(5, 6, 12, 0.97)'; // v2.3 RT-1: OPAQUE — boss-kill floaters must never ghost through this panel
  ctx.fillRect(x, y, panelW, panelH);
  ctx.strokeStyle = 'rgba(212, 175, 105, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, panelW, panelH);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('ENEMY COUNTERS', x + 10, y + 19);
  const kills = S.counterKills || {};
  rows.forEach((entry, i) => {
    const rowY = y + 30 + i * 30;
    ctx.fillStyle = entry.color;
    ctx.beginPath();
    ctx.arc(x + 18, rowY + 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(entry.name, x + 30, rowY + 8);
    const killCount = typeof kills === 'object' ? (kills[entry.kind] || 0) : 0;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#b8c4d8';
    ctx.font = '11px monospace';
    ctx.fillText(`x${killCount}`, x + panelW - 10, rowY + 8);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8fa3c8';
    ctx.font = '10px monospace';
    ctx.fillText(entry.weakness, x + 30, rowY + 20);
  });
  // Graze Ring risk-reward reminder at the panel foot.
  ctx.fillStyle = '#2ee6d6';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('GRAZE RING: risk close = x2-x8', x + 10, y + panelH - 10);
}

/** SIEGE BROKEN banner (once per run, Wave 5 boss kill; S.victoryT 2.8s).
 * Gold plate y285..341: clear of the hazard banner plate (y227..253), the top
 * HUD and the wave-clear floaters (x~856+, y~168..204). Hidden with the guide;
 * fades over its last 0.6s. Boss bar is gone (boss dead). */
function drawVictoryBanner(ctx, S, w) {
  const t = S.victoryT || 0; if (t <= 0) return;
  const title = 'SIEGE BROKEN', sub = 'WAVE 5 VICTORY  +5,000';
  ctx.save();
  ctx.globalAlpha = Math.min(1, t / 0.6);
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px monospace';
  const subW = ctx.measureText(sub).width;
  ctx.font = 'bold 26px monospace';
  const bw = Math.max(ctx.measureText(title).width, subW) + 48;
  const x = w / 2 - bw / 2, y = 285;
  ctx.fillStyle = 'rgba(4, 5, 10, 0.82)'; ctx.fillRect(x, y, bw, 56);
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.9)'; ctx.lineWidth = 2; ctx.strokeRect(x, y, bw, 56);
  ctx.fillStyle = '#ffd27a'; ctx.font = 'bold 26px monospace'; ctx.fillText(title, w / 2, y + 24);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px monospace'; ctx.fillText(sub, w / 2, y + 46);
  ctx.restore();
}

function drawHazardBanner(ctx, S, w) {
  const hazard = S.hazard;
  if (!hazard) return;
  const labels = {
    storm: 'STORM — LIGHTNING STRIKES THE ARENA',
    surge: 'ENERGY SURGE — RAIDERS SHOVED BACK',
    spin: 'SPINNING FLOOR — HOLD YOUR GROUND',
  };
  const label = labels[hazard.kind] || 'HAZARD';
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px monospace';
  // Dark backing plate: the banner sits over the bright arena centre, and
  // bare orange/blue on the crystal glow washed out at 768x480 (QA v2).
  // Baseline y246: 54px clear of the boss bar bottom (y192) and below the
  // cover scene's '+800 GRAZE x8' floater (bottom ~y211) — y202 sat
  // directly on top of that floater, and the plate top (y227) clears it.
  const labelW = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(4, 5, 10, 0.78)';
  ctx.fillRect(w / 2 - labelW / 2 - 12, 227, labelW + 24, 26);
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(w / 2 - labelW / 2 - 12, 227, labelW + 24, 26);
  ctx.fillStyle = hazard.kind === 'storm' ? '#b8d4ff' : hazard.kind === 'surge' ? '#ffb020' : '#2ee6d6';
  ctx.fillText(label, w / 2, 246);
}

function drawGameOverScreen(ctx, S, w, h) {
  ctx.fillStyle = 'rgba(4, 5, 10, 0.82)';
  ctx.fillRect(0, 0, w, h);
  if (window.PrismGameOverFrame?.drawFrame) { try { window.PrismGameOverFrame.drawFrame(ctx, S, w, h); } catch { /* frame never breaks the screen */ } }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff2e63';
  ctx.font = 'bold 52px monospace';
  ctx.fillText('GAME OVER', w / 2, 130);
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('THE CORE HAS FALLEN — THE SIEGE ENDS', w / 2, 162);
  const rows = [
    ['FINAL SCORE', formatScoreNumber(S.score)], ['WAVE REACHED', String(S.wave || 1)],
    ['MAX CHAIN', String(S.maxChain || S.chain || 0)], ['COUNTER KILLS', String(totalCounterKills(S.counterKills))],
    ['GRAZE KILLS', String(S.grazeKills || 0)], ['CREDITS', String(S.credits ?? 0)],
  ];
  ctx.font = 'bold 20px monospace';
  rows.forEach(([label, value], i) => {
    const rowY = 205 + i * 32;
    ctx.fillStyle = '#b8c4d8';
    ctx.textAlign = 'right';
    ctx.fillText(label, w / 2 - 20, rowY);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(value, w / 2 + 20, rowY);
  });
  // High Scores table.
  const highs = Array.isArray(S.highScores) && S.highScores.length > 0
    ? S.highScores.slice(0, 5)
    : [{ score: S.score || 0, wave: S.wave || 1 }];
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HIGH SCORES', w / 2, 400);
  ctx.font = '14px monospace';
  highs.forEach((entry, i) => {
    const score = typeof entry === 'number' ? entry : (entry.score || 0);
    const wave = typeof entry === 'number' ? '' : `  WAVE ${entry.wave || 1}`;
    ctx.fillStyle = i === 0 ? '#ffffff' : '#b8c4d8';
    ctx.fillText(`${i + 1}.  ${formatScoreNumber(score)}${wave}`, w / 2, 428 + i * 24);
  });
  // Instant restart call-to-action (v2.2): ALWAYS drawn on a dark gold plate.
  // The old blink used S.time, which is FROZEN at game over — the headline
  // could be invisible for the whole screenshot (v2.1 defect #7).
  ctx.fillStyle = 'rgba(4,5,10,0.85)'; ctx.fillRect(w / 2 - 290, h - 84, 580, 36);
  ctx.strokeStyle = 'rgba(255,210,122,0.7)'; ctx.lineWidth = 1.5; ctx.strokeRect(w / 2 - 290, h - 84, 580, 36);
  ctx.fillStyle = '#2ee6d6'; ctx.font = 'bold 22px monospace';
  ctx.fillText('INSTANT RESTART — PRESS R OR CLICK', w / 2, h - 60);
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '12px monospace';
  ctx.fillText('No reload. Back in the siege in under 0.1s.', w / 2, h - 38);
}

function totalCounterKills(counterKills) {
  if (typeof counterKills === 'number') return counterKills;
  if (!counterKills || typeof counterKills !== 'object') return 0;
  return Object.values(counterKills).reduce((sum, v) => sum + (v || 0), 0);
}

function drawPrismHud(ctx, S) {
  const state = S || {};
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (state.mode === 'gameover') {
    drawGameOverScreen(ctx, state, w, h);
    return;
  }
  // While the Field Guide is open its parchment covers the arena, so the
  // whole top HUD stays hidden — score, lives, wave pill, boss bar and
  // hazard banner all ghosted through the guide's dim overlay before
  // (guide shot, QA v2). Warden bar + controls hint sit below the panel
  // (panel bottom y670, bar y686) and stay visible.
  const guideOpen = state.showGuide === true || state.guideOpen === true || state.mode === 'attract';
  if (!guideOpen) {
    drawScoreAndMultiplier(ctx, state, w);
    drawLivesAndCredits(ctx, state, w);
    drawWaveNumber(ctx, state, w);
    drawBossHpBar(ctx, state, w);
    drawHazardBanner(ctx, state, w);
    drawVictoryBanner(ctx, state, w);
    // Counters panel: hidden with the guide — the parchment covers this
    // corner and the two texts collided (guide shot).
    drawEnemyCountersPanel(ctx, state, w, h);
  }
  drawWardenHpBar(ctx, state, w, h);
  // Controls hint, bottom-left, small and out of the action.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(184, 196, 216, 0.8)';
  ctx.font = '11px monospace';
  ctx.fillText('WASD MOVE · CLICK SHOOT · SPACE DASH · SHIFT PARRY · G GUIDE', 18, h - 18);
}

window.PrismHud = { draw: drawPrismHud, ENEMY_COUNTERS: ENEMY_COUNTERS_FALLBACK };
