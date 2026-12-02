// isometricRenderer.js — WARDEN CORE (v2.3): 2.5D angled-iso arena diorama.
// Every figure is a baked HD sprite (spriteDefs + spriteBaker): one
// drawImage per frame, no plain geometric figures. Floor is procedural;
// fortress backdrop is vector stonework in screen space. WORLD COORDS
// (contract with gameLoop): arena 800x800, warden at (400,400).
// API: window.PrismRender = { draw(ctx, S, view) }. Projection is render-only:
// world coords, hitboxes, spawn logic and bot aim never see it.
const ARENA = 800, CENTRE = 400, ISO_X = 0.72, ISO_Y = 0.42;
let cachedFloorTexture = null, cachedFloorKey = '';
let spriteMap = null, spriteBakeTried = false;
function bakedSprites() {
  if (spriteMap) return spriteMap;
  if (spriteBakeTried || !window.PrismSprites) return null;
  spriteBakeTried = true;
  try { spriteMap = window.PrismSprites.bakeSprites(); } catch { spriteMap = null; }
  return spriteMap;
}
function drawSpriteSafe(ctx, name, x, y, scale, opts) {
  const api = window.PrismSprites;
  if (!api || !bakedSprites()) return false;
  try { api.drawSprite(ctx, name, x, y, scale, opts); return true; } catch { return false; }
}
function drawFallbackMarker(ctx, x, y, radius, color) {
  ctx.fillStyle = color || '#ffffff'; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 3; ctx.stroke();
}
// Draw scale per kind (1 = 128px). v2.3: boss 1.32 (fully in frame),
// player 1.12 — the Warden is the cover hero now, not a mid-arena pawn.
const ENEMY_SCALE = { ironclad: 0.6, spitter: 0.55, swarm: 0.5, dasher: 0.55, shielder: 0.6, sniper: 0.55, bomber: 0.55 };
const PLAYER_SCALE = 1.12, BOSS_SCALE = 1.25, WARDEN_SCALE = 0.9;
function projectIso(wx, wy, view) {
  return { x: view.w / 2 + (wx - CENTRE - (wy - CENTRE)) * ISO_X,
           y: view.h * 0.28 + (wx - CENTRE + (wy - CENTRE)) * ISO_Y };
}
function projectIsoRaised(wx, wy, heightPx, view) {
  const p = projectIso(wx, wy, view); return { x: p.x, y: p.y - heightPx };
}
function arenaDiamondCorners(view) {
  return [projectIso(0, 0, view), projectIso(ARENA, 0, view),
          projectIso(ARENA, ARENA, view), projectIso(0, ARENA, view)];
}
function traceDiamondPath(ctx, corners) {
  ctx.beginPath(); ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
}
function seededSpeckleRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function buildProceduralFloorTexture() {
  // Bright marble + bronze tiles: warm tan marble, bronze inlay, gold rivets.
  const size = 1024, tile = 128, c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#b39b6d'; g.fillRect(0, 0, size, size);
  const tones = ['#bda878', '#a89468', '#c4ad7d', '#9d8659'];
  for (let ty = 0; ty < size / tile; ty++) {
    for (let tx = 0; tx < size / tile; tx++) {
      g.fillStyle = tones[(tx * 7 + ty * 13) % 4]; g.fillRect(tx * tile, ty * tile, tile, tile);
      g.strokeStyle = 'rgba(90,60,20,0.12)'; g.lineWidth = 1.5; g.strokeRect(tx * tile + 3, ty * tile + 3, tile - 6, tile - 6);
      g.strokeStyle = 'rgba(255,240,200,0.30)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(tx * tile + 16, ty * tile + 88); g.quadraticCurveTo(tx * tile + 60, ty * tile + 40, tx * tile + 112, ty * tile + 72); g.stroke();
      g.beginPath(); g.moveTo(tx * tile + 12, ty * tile + 36); g.quadraticCurveTo(tx * tile + 68, ty * tile + 88, tx * tile + 116, ty * tile + 24); g.stroke();
      g.fillStyle = 'rgba(255,220,140,0.55)';
      for (const [rx, ry] of [[10, 10], [tile - 10, 10], [10, tile - 10], [tile - 10, tile - 10]]) { g.beginPath(); g.arc(tx * tile + rx, ty * tile + ry, 2.5, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = 'rgba(120,80,20,0.35)';
      g.beginPath(); g.arc(tx * tile + tile / 2, ty * tile + tile / 2, 11, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(tx * tile + tile / 2, ty * tile + tile / 2, 5, 0, Math.PI * 2); g.stroke();
    }
  }
  const speckle = seededSpeckleRng(20261202);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = speckle() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(speckle() * size, speckle() * size, 2, 2);
  }
  return c;
}
// ---------- FORTRESS BACKDROP (v2.3): screen-space stonework ----------
// Warm sky, wall + towers, clock tower, iron fence, lantern pillars with
// gargoyles, dark tree silhouettes framing the top corners, flagstone
// courtyard, monumental gears turning on S.time.
function drawFortressBackdrop(ctx, S, view) {
  const w = view.w, h = view.h, t = S.time || 0;
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#eedcae'); sky.addColorStop(0.35, '#d9bd85'); sky.addColorStop(1, '#8a6a44'); ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // Sun glow, top-right, warm.
  const sun = ctx.createRadialGradient(1080, 60, 10, 1080, 60, 260);
  sun.addColorStop(0, 'rgba(255,244,200,0.85)'); sun.addColorStop(1, 'rgba(255,244,200,0)');
  ctx.fillStyle = sun; ctx.fillRect(820, 0, 460, 320);
  // Dark tree silhouettes framing the top corners (concept: the courtyard
  // is hemmed in by old trees; their canopy hangs over the wall).
  ctx.fillStyle = 'rgba(18,14,8,0.88)';
  ctx.beginPath(); ctx.ellipse(30, 18, 170, 74, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(150, 34, 52, 0, Math.PI * 2); ctx.arc(60, 58, 44, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(1250, 10, 170, 66, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1130, 28, 48, 0, Math.PI * 2); ctx.arc(1220, 52, 40, 0, Math.PI * 2); ctx.fill();
  // Fortress wall band y0..150: stone courses + crenellations + 2 towers.
  ctx.fillStyle = '#a8895e'; ctx.fillRect(0, 0, w, 150);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(0, 138, w, 12); ctx.fillStyle = '#c9ab72'; ctx.fillRect(0, 0, w, 6);
  ctx.strokeStyle = 'rgba(60,40,16,0.4)'; ctx.lineWidth = 2;
  for (let y = 24; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x + 32, 28); ctx.lineTo(x + 32, h); ctx.stroke(); }
  for (let x = 0; x < w; x += 48) { ctx.fillStyle = '#a8895e'; ctx.fillRect(x, 0, 30, 22); ctx.fillStyle = '#c9ab72'; ctx.fillRect(x, 0, 30, 5); }
  // Round tower, right (x~1100..1220): drum + conical roof + lit window.
  ctx.fillStyle = '#9a7a50'; ctx.fillRect(1108, 0, 112, 150);
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(1108, 0, 14, 150); ctx.fillStyle = '#c9ab72'; ctx.fillRect(1206, 0, 14, 150);
  ctx.fillStyle = '#5a3a1e'; ctx.beginPath(); ctx.moveTo(1096, 8); ctx.lineTo(1164, -58); ctx.lineTo(1232, 8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(1164, 78, 12, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1164, 78, 12, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(1164, 66); ctx.lineTo(1164, 90); ctx.moveTo(1152, 78); ctx.lineTo(1176, 78); ctx.stroke();
  // Clock tower, top-left (x~60..200): tall drum, big gold clock face, roof.
  ctx.fillStyle = '#9a7a50'; ctx.fillRect(64, 0, 124, 230);
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(64, 0, 12, 230); ctx.fillStyle = '#c9ab72'; ctx.fillRect(176, 0, 12, 230);
  ctx.fillStyle = '#5a3a1e'; ctx.beginPath(); ctx.moveTo(52, 6); ctx.lineTo(126, -52); ctx.lineTo(200, 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8c96a'; ctx.beginPath(); ctx.arc(126, 82, 47, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(126, 82, 47, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = '#f7ecd0'; ctx.beginPath(); ctx.arc(126, 82, 39, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(126 + Math.cos(a) * 34, 82 + Math.sin(a) * 34); ctx.lineTo(126 + Math.cos(a) * 38, 82 + Math.sin(a) * 38); ctx.stroke(); }
  ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(126, 82); ctx.lineTo(126 - 12, 82 - 18); ctx.moveTo(126, 82); ctx.lineTo(126 + 18, 82 - 8); ctx.stroke(); ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(126, 82, 4, 0, Math.PI * 2); ctx.fill();
  // Iron fence band y150..186: rails + bars + gold finials (shows at the sides).
  ctx.fillStyle = '#241d16'; ctx.fillRect(0, 152, w, 5); ctx.fillRect(0, 178, w, 5);
  for (let x = 8; x < w; x += 16) { ctx.fillRect(x, 150, 4, 36); ctx.fillStyle = '#e8c96a'; ctx.fillRect(x - 1, 146, 6, 5); ctx.fillStyle = '#241d16'; }
  // Stone pillars with burning lanterns, left + right mid-height.
  for (const px of [36, 1216]) {
    ctx.fillStyle = '#9a7a50'; ctx.fillRect(px, 230, 46, 300);
    ctx.fillStyle = '#7a5a34'; ctx.fillRect(px, 230, 8, 300); ctx.fillStyle = '#c9ab72'; ctx.fillRect(px + 38, 230, 8, 300);
    ctx.fillStyle = '#b39b6d'; ctx.fillRect(px - 6, 218, 58, 16); ctx.fillRect(px - 6, 524, 58, 14);
    const lx = px + 23, ly = 206;
    ctx.fillStyle = '#241d16'; ctx.fillRect(lx - 12, ly - 14, 24, 26);
    ctx.fillStyle = '#ffd27a'; ctx.fillRect(lx - 8, ly - 10, 16, 18);
    ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(lx, ly - 1, 6, 0, Math.PI * 2); ctx.fill();
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 70);
    glow.addColorStop(0, 'rgba(255,210,122,0.5)'); glow.addColorStop(1, 'rgba(255,210,122,0)');
    ctx.fillStyle = glow; ctx.fillRect(lx - 70, ly - 70, 140, 140);
    // Gargoyle perched on the pillar cap: hunched body, folded wings, horns.
    const gx = px + 23; ctx.fillStyle = '#4a3620';
    ctx.beginPath(); ctx.moveTo(gx - 16, 218); ctx.lineTo(gx - 26, 196); ctx.lineTo(gx - 8, 206); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(gx + 16, 218); ctx.lineTo(gx + 26, 196); ctx.lineTo(gx + 8, 206); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(gx, 208, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(gx, 194, 6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#2b1d10';
    ctx.beginPath(); ctx.moveTo(gx - 5, 190); ctx.lineTo(gx - 8, 184); ctx.lineTo(gx - 2, 189); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(gx + 5, 190); ctx.lineTo(gx + 8, 184); ctx.lineTo(gx + 2, 189); ctx.closePath(); ctx.fill();
  }
  // Flagstone courtyard, bottom: big warm slabs + grout.
  ctx.fillStyle = '#a8895e'; ctx.fillRect(0, 540, w, 180); ctx.strokeStyle = 'rgba(60,40,16,0.20)'; ctx.lineWidth = 2;
  for (let y = 540; y < h; y += 46) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let x = 0; x < w; x += 118) { const off = (Math.floor(x / 118) % 2) * 59; ctx.beginPath(); ctx.moveTo(x + off, 540); ctx.lineTo(x + off, h); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,220,140,0.18)'; ctx.fillRect(0, 540, w, 8);
  // Monumental gears turning slowly in the bottom corners (baked gear sprite).
  const api = window.PrismSprites;
  if (api && bakedSprites()) {
    try { api.drawGear(ctx, 82, 636, 46, t * 0.15); api.drawGear(ctx, 1198, 636, 46, -t * 0.12); } catch { /* backdrop never breaks the frame */ }
  }
  // Small floor lanterns flanking the Warden bar (warm pools of light).
  for (const lx of [330, 950]) {
    ctx.fillStyle = '#241d16'; ctx.fillRect(lx - 9, 632, 18, 22); ctx.fillStyle = '#ffd27a'; ctx.fillRect(lx - 6, 636, 12, 14);
    const glow = ctx.createRadialGradient(lx, 643, 2, lx, 643, 56);
    glow.addColorStop(0, 'rgba(255,210,122,0.45)'); glow.addColorStop(1, 'rgba(255,210,122,0)'); ctx.fillStyle = glow; ctx.fillRect(lx - 56, 587, 112, 112);
  }
}
function drawTexturedArenaFloor(ctx, S, view) {
  if (!cachedFloorTexture || cachedFloorKey !== `${view.w}x${view.h}`) {
    cachedFloorTexture = buildProceduralFloorTexture(); cachedFloorKey = `${view.w}x${view.h}`;
  }
  const corners = arenaDiamondCorners(view), centre = projectIso(CENTRE, CENTRE, view);
  ctx.save(); traceDiamondPath(ctx, corners); ctx.clip();
  ctx.fillStyle = ctx.createPattern(cachedFloorTexture, 'repeat');
  ctx.fillRect(0, 0, view.w, view.h);
  // Ornate rose-window medallion at the arena heart: rings + spokes + hub.
  ctx.strokeStyle = 'rgba(212,175,105,0.6)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 118, 42, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(212,175,105,0.3)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 150, 54, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,80,20,0.55)'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(centre.x + Math.cos(a) * 30, centre.y + Math.sin(a) * 11); ctx.lineTo(centre.x + Math.cos(a) * 116, centre.y + Math.sin(a) * 41); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,220,140,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 62, 22, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(212,175,105,0.4)'; ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 28, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,240,190,0.75)'; ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore(); ctx.strokeStyle = '#14161d'; ctx.lineWidth = 10; traceDiamondPath(ctx, corners); ctx.stroke();
  ctx.strokeStyle = 'rgba(212,175,105,0.5)'; ctx.lineWidth = 2; traceDiamondPath(ctx, corners); ctx.stroke();
}
const TREES = [{ x: 60, y: 380, s: 0.6 }, { x: 150, y: 640, s: 0.7 }, { x: 1130, y: 640, s: 0.7 }, { x: 70, y: 660, s: 0.85 }, { x: 1210, y: 660, s: 0.85 }];
function drawTrees(ctx, S) {
  const api = window.PrismSprites;
  if (!api || !bakedSprites()) return;
  const lean = Math.sin(S.time || 0) * 0.05;
  for (const t of TREES) {
    try { api.drawSprite(ctx, 'tree', t.x, t.y, t.s, { anchor: 'feet', face: lean, shadow: false }); } catch { /* trees never break the frame */ }
  }
}
function drawWardenCore(ctx, S, view) {
  const p = projectIso(CENTRE, CENTRE, view);
  const pulse = 1 + Math.sin((S.time || 0) * 3) * 0.02;
  if (!drawSpriteSafe(ctx, 'wardenCore', p.x, p.y + 6, WARDEN_SCALE * pulse, { anchor: 'feet' })) {
    drawFallbackMarker(ctx, p.x, p.y - 40, 24, '#7fe7ff');
  }
}
function drawPlayerWarden(ctx, S, view) {
  const player = S.player; if (!player) return;
  const p = projectIsoRaised(player.x, player.y, 48 * PLAYER_SCALE, view), base = projectIso(player.x, player.y, view);
  // Overdrive Aura (v2.3): BIG gold-cyan glow + TWO counter-rotating rings.
  if ((S.overdriveT || 0) > 0) {
    const pulse = 0.5 + Math.sin((S.time || 0) * 8) * 0.2;
    const glow = ctx.createRadialGradient(base.x, base.y, 6, base.x, base.y, 150);
    glow.addColorStop(0, `rgba(255, 210, 122, ${0.55 * pulse + 0.25})`);
    glow.addColorStop(0.55, `rgba(46, 230, 214, ${0.3 * pulse + 0.12})`);
    glow.addColorStop(1, 'rgba(46, 230, 214, 0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = glow;
    ctx.fillRect(base.x - 150, base.y - 150, 300, 300); ctx.restore();
    ctx.save();
    ctx.strokeStyle = `rgba(255, 210, 122, ${0.85 * pulse + 0.15})`;
    ctx.lineWidth = 4; ctx.setLineDash([16, 10]); ctx.lineDashOffset = -(S.time || 0) * 40;
    ctx.beginPath(); ctx.ellipse(base.x, base.y, 132, 66, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(46, 230, 214, ${0.8 * pulse + 0.15})`;
    ctx.lineWidth = 3; ctx.setLineDash([9, 12]); ctx.lineDashOffset = (S.time || 0) * 30;
    ctx.beginPath(); ctx.ellipse(base.x, base.y, 162, 81, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]); ctx.restore();
  }
  const flip = (S.aimX || 0) < player.x;
  if (!drawSpriteSafe(ctx, 'player', p.x, p.y, PLAYER_SCALE, { anchor: 'center', shadow: true, flip })) {
    drawFallbackMarker(ctx, p.x, p.y, 20, '#7fe7ff');
  }
  if (typeof player.hp === 'number') { ctx.fillStyle = '#ff6b6b'; for (let i = 0; i < Math.max(0, Math.ceil(player.hp)); i++) ctx.fillRect(base.x - 14 + i * 9, base.y + 12, 7, 3); }
  ctx.save();
  ctx.strokeStyle = 'rgba(46,230,214,0.75)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.ellipse(base.x, base.y, 79, 40, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]); ctx.restore();
}
function drawThinEnemyHpBar(ctx, x, y, radius, hp, maxHp) {
  if (typeof hp !== 'number' || typeof maxHp !== 'number' || maxHp <= 0) return;
  const ratio = Math.max(0, hp / maxHp); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - 16, y - radius - 12, 32, 4);
  ctx.fillStyle = ratio > 0.5 ? '#7ee081' : '#ffb020'; ctx.fillRect(x - 16, y - radius - 12, 32 * ratio, 4);
}
const ARENA_MIN_SUM = 640;
function clampToArena(x, y) {
  const cx = Math.max(0, Math.min(ARENA, x));
  let cy = Math.max(0, Math.min(ARENA, y));
  if (cx + cy < ARENA_MIN_SUM) cy = Math.min(ARENA, ARENA_MIN_SUM - cx);
  return { x: cx, y: cy };
}
function drawEnemiesAndBoss(ctx, S, view) {
  const list = (S.enemies || []).slice();
  list.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const api = window.PrismSprites;
  const gears = api && api.GEAR_ANCHORS ? api.GEAR_ANCHORS : null;
  for (const enemy of list) {
    const clamped = clampToArena(enemy.x, enemy.y);
    const scale = ENEMY_SCALE[enemy.kind] || 0.5;
    const p = projectIsoRaised(clamped.x, clamped.y, 48 * scale, view);
    if (!drawSpriteSafe(ctx, enemy.kind, p.x, p.y, scale, { anchor: 'center', shadow: true })) {
      drawFallbackMarker(ctx, p.x, p.y, 20, enemy.color || '#ffffff');
    } else if (gears && gears[enemy.kind]) {
      try { api.drawEnemyGear(ctx, enemy.kind, p.x, p.y, scale, S.time || 0); } catch { /* a gear must never break the frame */ }
    }
    drawThinEnemyHpBar(ctx, p.x, p.y, 58 * scale, enemy.hp, enemy.maxHp);
  }
  const boss = S.boss; if (!boss) return;
  const bc = clampToArena(boss.x, boss.y);
  let p = projectIsoRaised(bc.x, bc.y, 48 * BOSS_SCALE, view);
  // v2.3: render-only safety clamp — sprite stays fully in frame and clear
  // of the counters panel (x>=1048); world pos / hitbox untouched.
  p = { x: Math.max(150, Math.min(950, p.x)), y: Math.max(150, Math.min(560, p.y)) };
  if (!drawSpriteSafe(ctx, 'boss', p.x, p.y, BOSS_SCALE, { anchor: 'center', shadow: true })) {
    drawFallbackMarker(ctx, p.x, p.y, 46, '#ff2e63');
  } else if (gears && gears.boss) {
    try { api.drawEnemyGear(ctx, 'boss', p.x, p.y, BOSS_SCALE, S.time || 0); } catch { /* a gear must never break the frame */ }
  }
  drawThinEnemyHpBar(ctx, p.x, p.y, 58 * BOSS_SCALE, boss.hp, boss.maxHp);
}
function drawShotsParticlesFloaters(ctx, S, view) {
  const api = window.PrismSprites;
  for (const shot of S.shots || []) {
    const p = projectIsoRaised(shot.x, shot.y, 14, view);
    if (api && bakedSprites()) {
      try {
        if (shot.from === 'enemy') { ctx.fillStyle = 'rgba(255,90,0,0.28)'; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fill(); api.drawParticle(ctx, 'ember', p.x, p.y, 5); }
        else api.drawParticle(ctx, 'spark', p.x, p.y, 4);
      } catch { /* trail below still shows */ }
    } else {
      ctx.fillStyle = shot.from === 'enemy' ? '#ff5a8a' : '#ffe27a';
      ctx.beginPath(); ctx.arc(p.x, p.y, shot.from === 'enemy' ? 5 : 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,226,122,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (shot.vx || 0) * 0.03, p.y - (shot.vy || 0) * 0.03); ctx.stroke();
  }
  for (const particle of S.particles || []) {
    const p = projectIsoRaised(particle.x, particle.y, particle.z || 10, view);
    const alpha = Math.max(0, Math.min(1, typeof particle.life === 'number' ? particle.life : 1));
    if (api && bakedSprites()) {
      try { api.drawParticle(ctx, particle.color === '#ff7b00' ? 'ember' : 'spark', p.x, p.y, particle.size || 3, null, alpha); } catch { /* skip */ }
    } else {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color || '#ffd27a';
      ctx.beginPath(); ctx.arc(p.x, p.y, particle.size || 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'center'; ctx.font = 'bold 15px monospace';
  for (const floater of S.floaters || []) {
    const age = floater.t || 0, p = projectIsoRaised(floater.x, floater.y, 34 + age * 26, view);
    p.y = Math.max(p.y, 28); const txt = String(floater.text).replace('GEARHEART COLOSSUS', 'CLOCKWORK OVERLORD').replace('COLOSSUS DOWN', 'OVERLORD DOWN'); // RT-4: rename at DRAW time only (state keeps frozen names) + pin y>=28 so floaters never clip the top edge; dark outline below is the D13 readability fix.
    ctx.globalAlpha = Math.max(0, 1 - age / 1.1);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(txt, p.x, p.y);
    ctx.fillStyle = floater.color || '#ffe27a'; ctx.fillText(txt, p.x, p.y); ctx.globalAlpha = 1;
  }
}
function drawHazardGroundTint(ctx, S, view) {
  const hazard = S.hazard; if (!hazard) return;
  const centre = projectIso(CENTRE, CENTRE, view);
  ctx.save();
  if (hazard.kind === 'storm') {
    if (hazard.telegraphT > 0) {
      const tc = clampToArena(hazard.strikeX, hazard.strikeY), tp = projectIso(tc.x, tc.y, view);
      ctx.strokeStyle = 'rgba(191,227,255,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.ellipse(tp.x, tp.y, 58, 29, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(191,227,255,0.10)'; ctx.beginPath(); ctx.ellipse(tp.x, tp.y, 58, 29, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = `rgba(180,210,255,${Math.max(0, Math.sin((S.time || 0) * 9)) * 0.14})`;
    ctx.fillRect(0, 0, view.w, view.h);
  } else if (hazard.kind === 'surge') {
    const grad = ctx.createRadialGradient(centre.x, centre.y, 40, centre.x, centre.y, 320);
    grad.addColorStop(0, 'rgba(255,120,60,0.18)'); grad.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, view.w, view.h);
  } else if (hazard.kind === 'spin') {
    ctx.strokeStyle = 'rgba(120,230,255,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([6, 10]);
    ctx.beginPath(); ctx.ellipse(centre.x, centre.y, 210, 76, (S.time || 0) * 0.4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}
function drawPrismRender(ctx, S, view) {
  const safeView = view && view.w && view.h ? view : { w: ctx.canvas.width, h: ctx.canvas.height };
  const state = S || {};
  drawFortressBackdrop(ctx, state, safeView);
  drawTexturedArenaFloor(ctx, state, safeView);
  drawTrees(ctx, state);
  drawWardenCore(ctx, state, safeView);
  drawEnemiesAndBoss(ctx, state, safeView);
  drawPlayerWarden(ctx, state, safeView);
  drawShotsParticlesFloaters(ctx, state, safeView);
  drawHazardGroundTint(ctx, state, safeView);
}
window.PrismRender = { draw: drawPrismRender, projectIso };
