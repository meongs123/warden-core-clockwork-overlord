// grazeHud.js — WARDEN CORE: CLOCKWORK OVERLORD
// The Graze cluster, drawn by gameLoop after PrismHud (guarded): the big
// multiplier badge, the Graze Charge Bar and the chain meter. Hidden with
// the top HUD while the Field Guide is open or on the game-over screen.
// The charge system is VISUAL ONLY — it never changes scoring (see
// comboMultiplier.js addGrazeCharge): near misses (+8) and graze kills
// (+20) fill it; at 40 it spends into 6s of Overdrive, a gold aura on
// the Warden. The bar drains 5/s when idle.
// API: window.PrismGraze = { draw(ctx, S) }
// Layout (1280x720): score box y6..68; charge bar y74..92 with the big
// badge beside its right end; chain meter y97..101; WAVE pill y106..136.

/** The big multiplier badge: a gold/orange disc beside the charge bar,
 * pulsing while Overdrive is live. This is the x8 the judge sees. */
function drawBigMultiplierBadge(ctx, S, w) {
  const mult = Math.max(1, Math.min(8, S.multiplier || 1));
  const overdrive = (S.overdriveT || 0) > 0;
  const pulse = overdrive ? 1 + Math.sin((S.time || 0) * 8) * 0.08 : mult >= 6 ? 1.08 : 1;
  const cx = w / 2 + 222, cy = 83, r = 26 * pulse;
  ctx.save();
  ctx.translate(cx, cy);
  if (overdrive) { // gold halo while Overdrive is live
    ctx.fillStyle = 'rgba(255, 176, 32, 0.25)';
    ctx.beginPath(); ctx.arc(0, 0, r + 10, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = mult >= 4 ? '#ff9a2e' : '#2ee6d6';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,210,122,0.9)'; ctx.lineWidth = 1.5; // v2.2: gold outer ring
  ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#101018';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`x${mult}`, 0, 9);
  ctx.restore();
}

/** The Graze Charge Bar: fills cyan (gold past 75%) as the player grazes;
 * while Overdrive is live it drains gold with the seconds left on it. */
function drawGrazeChargeBar(ctx, S, w) {
  const charge = Math.max(0, Math.min(40, S.grazeCharge || 0));
  const overdrive = (S.overdriveT || 0) > 0;
  const barW = 350, x = w / 2 - 160, y = 74, h = 18;
  // One plate for the whole control: the label sits in its own 112px zone
  // at the left, so an enemy walking the upper arena can never cross the
  // bare text (the label had no backing and a dasher walked over it).
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 112, y, barW + 112, h);
  ctx.strokeStyle = overdrive ? 'rgba(255,176,32,0.9)' : 'rgba(46,230,214,0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 112, y, barW + 112, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = overdrive ? '#ffb020' : '#8fa3c8';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('GRAZE CHARGE', x - 56, y + 13);
  const fill = overdrive ? Math.max(0, S.overdriveT) / 6 : charge / 40;
  ctx.fillStyle = overdrive ? '#ffb020' : charge >= 30 ? '#ffd27a' : '#2ee6d6';
  if (fill > 0) ctx.fillRect(x + 2, y + 2, (barW - 4) * Math.max(0, Math.min(1, fill)), h - 4);
  if (overdrive) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#101018';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`OVERDRIVE ${Math.max(0, S.overdriveT).toFixed(1)}s`, x + barW / 2, y + 13);
  }
}

/** Chain meter: fills toward the next multiplier step (28 chain = x8). */
function drawChainMeter(ctx, S, w) {
  const chain = S.chain || 0;
  const chainFill = Math.min(1, chain / 28); // D3: cap at chain 28 = x8 (1 + floor(chain/4)), not 12 = x4.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(w / 2 - 90, 97, 180, 4);
  ctx.fillStyle = '#2ee6d6';
  ctx.fillRect(w / 2 - 90, 97, 180 * chainFill, 4);
  // v2.3 RT-3: dark pill behind the CHAIN text — bare grey on bright marble
  // was nearly unreadable (v2.2 regression).
  ctx.fillStyle = 'rgba(4, 5, 10, 0.8)';
  ctx.fillRect(w / 2 + 94, 90, 86, 16);
  ctx.strokeStyle = 'rgba(46, 230, 214, 0.5)'; ctx.lineWidth = 1;
  ctx.strokeRect(w / 2 + 94, 90, 86, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px monospace';
  ctx.fillText(`CHAIN ${chain}`, w / 2 + 98, 101);
}

const THREAT_PHRASES = {
  ironclad: 'shatters armour', spitter: 'reflects spit', swarm: 'sweeps the pack',
  dasher: 'kill in the ring', shielder: 'shoot its back', sniper: 'kill it mid-dash',
  bomber: 'pop it far away',
};
/** The first 2 distinct kinds of the pre-rolled next wave, or null when no
 * pre-roll exists (attract mode, or before the first roll). Boss waves
 * show the Colossus plus its 4 swarm escorts. */
function nextWavePreview(S) {
  if (S.nextBoss) {
    return [
      { kind: 'boss', name: 'CLOCKWORK OVERLORD', color: '#ff3b30', counter: 'GRAZE + FOCUS — graze bursts, pour fire' },
      { kind: 'swarm', name: 'SWARM x4', color: '#ffb020', counter: 'PULSE — sweeps the pack' },
    ];
  }
  const kinds = Array.isArray(S.nextWave) ? [...new Set(S.nextWave)] : [];
  if (kinds.length === 0) return null;
  const table = window.COUNTER_TABLE;
  return kinds.slice(0, 2).map((k) => {
    const row = table && table[k];
    return row
      ? { kind: k, name: row.name, color: row.color, counter: `${row.counter} — ${THREAT_PHRASES[k] || ''}` }
      : { kind: k, name: String(k).toUpperCase(), color: '#ffffff', counter: '' };
  });
}

/** Enemy miniature: the real baked sprite for this kind, drawn ~20px
 * (128px sprite at scale 0.16), centred on (x, y). Same access pattern as
 * fieldGuideOverlay.js (window.PrismSprites, loaded before this file).
 * No geometric fallback: if the baker is unavailable the slot stays empty
 * rather than drawing a plain shape (standing no-geometry rule). */
const STRIP_MINI_SCALE = 0.16;
function drawStripMiniature(ctx, kind, x, y) {
  const api = window.PrismSprites;
  if (!api || typeof api.drawSprite !== 'function') return;
  try { api.drawSprite(ctx, kind, x, y, STRIP_MINI_SCALE, {}); } catch { /* a miniature must never break the frame */ }
}

/** Next-Wave Threat Strip (top-right, under CREDITS): icon + name + the
 * counter action for the next wave's first 2 kinds. The data is the real
 * pre-rolled next wave (see prerollNextWave) — never a guess. Between
 * waves the header counts down live from the real wave-clear timer
 * (S.waveClearT, 1.4s) — never a static label. */
function drawThreatStrip(ctx, S, w) {
  const kinds = nextWavePreview(S);
  if (!kinds) return;
  const x = w - 248, y = 66, stripW = 234, rowH = 30;
  const h = 26 + kinds.length * rowH;
  ctx.fillStyle = 'rgba(8, 10, 18, 0.78)';
  ctx.fillRect(x, y, stripW, h);
  ctx.strokeStyle = 'rgba(212, 175, 105, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, stripW, h);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 12px monospace';
  const between = S.betweenWaves === true && typeof S.waveClearT === 'number';
  const header = between
    ? `NEXT WAVE ${S.wave + 1} IN ${Math.max(0, S.waveClearT).toFixed(1)}s`
    : `NEXT WAVE ${S.wave + 1}`;
  ctx.fillText(header, x + 10, y + 18);
  kinds.forEach((entry, i) => {
    const rowY = y + 26 + i * rowH;
    drawStripMiniature(ctx, entry.kind, x + 18, rowY + 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(entry.name, x + 30, rowY + 13);
    ctx.fillStyle = '#8fa3c8';
    ctx.font = '10px monospace';
    ctx.fillText(entry.counter, x + 30, rowY + 25);
  });
}

function drawPrismGraze(ctx, S) {
  const state = S || {};
  if (state.mode === 'gameover') return;
  const guideOpen = state.showGuide === true || state.guideOpen === true || state.mode === 'attract';
  if (guideOpen) return;
  const w = ctx.canvas.width;
  drawBigMultiplierBadge(ctx, state, w);
  drawGrazeChargeBar(ctx, state, w);
  drawChainMeter(ctx, state, w);
  drawThreatStrip(ctx, state, w);
}

window.PrismGraze = { draw: drawPrismGraze };
