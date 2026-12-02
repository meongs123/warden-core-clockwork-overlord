// lightingFx.js — WARDEN CORE: CLOCKWORK OVERLORD
// Warm radial light from the warden crystal against the dark arena fog,
// hit flashes, hazard lightning, screen shake and hitstop readout.
// Runs AFTER the renderer and BEFORE the HUD (gameLoop order:
// PrismRender.draw -> PrismLight.draw -> PrismHud.draw).
// Shares the renderer's iso projection (arena 800x800, warden at 400,400)
// so the light pool always sits exactly on the crystal.
// API: window.PrismLight = { draw(ctx, S) }
// Optional state it reads: S.time, S.flash (0..1 hit flash), S.shake,
// S.hitstop, S.hazard {kind}, S.warden {hp,maxHp}, S.boss. All optional.

const ARENA_CENTRE = 400;
const LIGHT_ISO_X = 0.72;
const LIGHT_ISO_Y = 0.42; // v2.2: matches isometricRenderer projectIso

function projectLightCentre(ctx, S) {
  const view = { w: ctx.canvas.width, h: ctx.canvas.height };
  const cx = view.w / 2;
  const top = view.h * 0.28; // matches isometricRenderer projectIso
  const wx = S.warden && typeof S.warden.x === 'number' ? S.warden.x : ARENA_CENTRE;
  const wy = S.warden && typeof S.warden.y === 'number' ? S.warden.y : ARENA_CENTRE;
  return {
    x: cx + (wx - ARENA_CENTRE - (wy - ARENA_CENTRE)) * LIGHT_ISO_X,
    y: top + (wx - ARENA_CENTRE + (wy - ARENA_CENTRE)) * LIGHT_ISO_Y - 40,
    w: view.w,
    h: view.h,
  };
}

function drawWarmCrystalLight(ctx, S, centre) {
  // Warm pool of light centred on the crystal, fading into the dark arena.
  const hpRatio = S.warden && S.warden.maxHp
    ? Math.max(0, S.warden.hp / S.warden.maxHp)
    : 1;
  const flicker = 1 + Math.sin((S.time || 0) * 2.6) * 0.03
    + Math.sin((S.time || 0) * 7.1) * 0.015;
  const radius = 460 * flicker; // v2.2: wider warm pool — golden-hour light, not a dark cellar
  const warmAlpha = 0.38 + (1 - hpRatio) * 0.1; // light flares as the crystal hurts
  const grad = ctx.createRadialGradient(centre.x, centre.y, 20, centre.x, centre.y, radius);
  grad.addColorStop(0, `rgba(255, 214, 130, ${warmAlpha})`);
  grad.addColorStop(0.45, 'rgba(255, 170, 90, 0.16)');
  grad.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grad;
  ctx.fillRect(centre.x - radius, centre.y - radius, radius * 2, radius * 2);
  ctx.restore();
  // Hot core flare right on the crystal (v2.2: softer — the bright floor
  // already lifts the scene; a hard white flare washed the crystal out).
  const core = ctx.createRadialGradient(centre.x, centre.y, 2, centre.x, centre.y, 70 * flicker);
  core.addColorStop(0, 'rgba(255, 240, 190, 0.35)');
  core.addColorStop(1, 'rgba(255, 240, 190, 0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = core;
  ctx.fillRect(centre.x - 70, centre.y - 70, 140, 140);
  ctx.restore();
}

function drawDarkArenaFog(ctx, S, centre) {
  // Warm dusk shadow at the edges (v2.2: much lighter + warm, not black void).
  // Boss fights push the fog closer (higher tension).
  const fogStrength = S.boss ? 0.4 : 0.3;
  const grad = ctx.createRadialGradient(
    centre.x, centre.y, 130,
    centre.x, centre.y, Math.max(centre.w, centre.h) * 0.72,
  );
  grad.addColorStop(0, 'rgba(30, 18, 8, 0)');
  grad.addColorStop(0.55, `rgba(30, 18, 8, ${fogStrength * 0.55})`);
  grad.addColorStop(1, `rgba(30, 18, 8, ${fogStrength})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, centre.w, centre.h);
  // Golden sunlight wash from the top edge (v2.2): the whole scene sits in
  // warm afternoon light instead of a cold blue rim.
  const sun = ctx.createLinearGradient(0, 0, 0, centre.h * 0.35);
  sun.addColorStop(0, 'rgba(255, 214, 130, 0.16)');
  sun.addColorStop(1, 'rgba(255, 214, 130, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, centre.w, centre.h * 0.35);
}

function drawBossDangerGlow(ctx, S, centre) {
  if (!S.boss) return;
  // Red under-glow pulsing from the boss side of the arena.
  const pulse = 0.10 + Math.sin((S.time || 0) * 4) * 0.05;
  const grad = ctx.createRadialGradient(centre.x, centre.y, 60, centre.x, centre.y, 420);
  grad.addColorStop(0, `rgba(255, 46, 99, ${pulse})`);
  grad.addColorStop(1, 'rgba(255, 46, 99, 0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, centre.w, centre.h);
  ctx.restore();
}

function drawHitFlashAndHazard(ctx, S, centre) {
  // White flash on a landed hit / parry. S.flash is 0..1, decays in gameLoop.
  const flash = typeof S.flash === 'number' ? Math.max(0, Math.min(1, S.flash)) : 0;
  if (flash > 0) {
    ctx.fillStyle = `rgba(255, 250, 230, ${flash * 0.28})`;
    ctx.fillRect(0, 0, centre.w, centre.h);
  }
  const hazard = S.hazard;
  if (!hazard) return;
  if (hazard.kind === 'storm') {
    // Lightning: brief hard white-blue strobe across the whole frame.
    const strobe = Math.max(0, Math.sin((S.time || 0) * 11)) ** 3;
    ctx.fillStyle = `rgba(200, 225, 255, ${strobe * 0.22})`;
    ctx.fillRect(0, 0, centre.w, centre.h);
  } else if (hazard.kind === 'surge') {
    ctx.fillStyle = 'rgba(255, 90, 40, 0.06)';
    ctx.fillRect(0, 0, centre.w, centre.h);
  } else if (hazard.kind === 'spin') {
    ctx.fillStyle = 'rgba(120, 230, 255, 0.04)';
    ctx.fillRect(0, 0, centre.w, centre.h);
  }
}

function drawShakeVignette(ctx, S, centre) {
  // Shake is applied by gameLoop as a canvas translate; lighting only adds
  // a subtle darkening at the edges proportional to shake strength, so a
  // hard hit feels like the frame itself flinches.
  const shake = typeof S.shake === 'number' ? Math.max(0, S.shake) : 0;
  if (shake <= 0.01) return;
  const alpha = Math.min(0.35, shake * 0.02);
  const grad = ctx.createRadialGradient(
    centre.x, centre.y, Math.min(centre.w, centre.h) * 0.32,
    centre.x, centre.y, Math.max(centre.w, centre.h) * 0.7,
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, `rgba(0, 0, 0, ${alpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, centre.w, centre.h);
}

function drawHitstopFreezeFrame(ctx, S, centre) {
  // During hitstop the world is frozen; a faint gold edge tells the player
  // time itself is holding its breath for this hit.
  const hitstop = typeof S.hitstop === 'number' ? S.hitstop : 0;
  if (hitstop <= 0) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 214, 130, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, centre.w - 8, centre.h - 8);
  ctx.restore();
}

function drawPrismLight(ctx, S) {
  const state = S || {};
  const centre = projectLightCentre(ctx, state);
  drawDarkArenaFog(ctx, state, centre);
  drawWarmCrystalLight(ctx, state, centre);
  drawBossDangerGlow(ctx, state, centre);
  drawHitFlashAndHazard(ctx, state, centre);
  drawShakeVignette(ctx, state, centre);
  drawHitstopFreezeFrame(ctx, state, centre);
}

window.PrismLight = { draw: drawPrismLight };
