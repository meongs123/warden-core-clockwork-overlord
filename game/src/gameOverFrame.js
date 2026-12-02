// gameOverFrame.js — WARDEN CORE: CLOCKWORK OVERLORD (v2.2 visual overhaul)
// Ornate iron + stained-glass frame for the GAME OVER screen, drawn over
// the dimmed arena (arcadeHud.js calls it, guarded — the screen works
// identically without it). Visual only: iron double border with rivets,
// small turning gears at the 4 corners, stained-glass diamond medallions,
// and a translucent dark panel behind the score block so the text stays
// readable over the now-bright arena. All fixed coordinates (deterministic);
// corner gears sit at fixed angles — S.time is frozen at game over anyway.
// API: window.PrismGameOverFrame = { drawFrame(ctx, S, w, h) }
(function () {
  'use strict';
  function drawFrame(ctx, S, w, h) {
    // Translucent dark panel behind the score block (title y130 .. scores y524).
    ctx.fillStyle = 'rgba(4, 5, 10, 0.55)';
    ctx.fillRect(320, 84, 640, 524);
    ctx.strokeStyle = 'rgba(212, 175, 105, 0.55)'; ctx.lineWidth = 2;
    ctx.strokeRect(320, 84, 640, 524);
    ctx.strokeStyle = 'rgba(212, 175, 105, 0.25)'; ctx.lineWidth = 1;
    ctx.strokeRect(328, 92, 624, 508);
    // Iron double border around the whole screen + rivets.
    ctx.strokeStyle = '#241d16'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(212, 175, 105, 0.8)'; ctx.lineWidth = 2; ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.fillStyle = '#e8c96a';
    for (let x = 60; x < w - 40; x += 90) {
      ctx.beginPath(); ctx.arc(x, 13, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, h - 13, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (let y = 60; y < h - 40; y += 90) {
      ctx.beginPath(); ctx.arc(13, y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(w - 13, y, 3, 0, Math.PI * 2); ctx.fill();
    }
    // Stained-glass diamond medallions beside the corner gears.
    const corners = [[118, 48], [w - 118, 48], [118, h - 48], [w - 118, h - 48]];
    const panes = ['#e8c96a', '#2ee6d6', '#ff2e63', '#4a7fd6'];
    for (let c = 0; c < 4; c++) {
      const cx = corners[c][0], cy = corners[c][1];
      for (let p = 0; p < 4; p++) {
        const a0 = p * Math.PI / 2, a1 = (p + 1) * Math.PI / 2;
        ctx.fillStyle = panes[(p + c) % 4];
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a0) * 20, cy + Math.sin(a0) * 20);
        ctx.lineTo(cx + Math.cos(a1) * 20, cy + Math.sin(a1) * 20);
        ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 20, cy); ctx.lineTo(cx + 20, cy);
      ctx.moveTo(cx, cy - 20); ctx.lineTo(cx, cy + 20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 14, cy - 14); ctx.lineTo(cx + 14, cy + 14);
      ctx.moveTo(cx + 14, cy - 14); ctx.lineTo(cx - 14, cy + 14); ctx.stroke();
    }
    // Small gears at the 4 corners (baked gear sprite, fixed angles).
    const api = window.PrismSprites;
    if (api && typeof api.drawGear === 'function') {
      try {
        api.drawGear(ctx, 48, 48, 26, 0.4); api.drawGear(ctx, w - 48, 48, 26, -0.3);
        api.drawGear(ctx, 48, h - 48, 26, -0.5); api.drawGear(ctx, w - 48, h - 48, 26, 0.2);
      } catch { /* ornaments never break the frame */ }
    }
  }
  if (typeof window !== 'undefined') window.PrismGameOverFrame = { drawFrame: drawFrame };
})();
