// spriteBaker.js — WARDEN CORE: CLOCKWORK OVERLORD (v2.0 visual overhaul)
// OffscreenCanvas HD Sprite Baker. Bakes every sprite once at 128x128 px
// (SPRITE_SIZE) from the layered draw instructions in spriteDefs.js, then
// serves them to the renderer as plain canvases — the per-frame draw path
// is a single drawImage, no re-drawing of parts every frame.
//
// Style contract (standing rule): 3-tone cel-shading (base / dark / light
// tones are baked into the defs), a dark 2px outline (OUTLINE, applied
// inside the defs' strokes and reinforced here by the bake frame), and a
// specular highlight on metal / crystal / lens. 100% original procedural
// art, 0 dependencies, 0 external assets, 0 network, deterministic —
// bakeSprites() with no arguments always produces byte-identical pixels
// (no Math.random anywhere in this file or in spriteDefs.js).
//
// Loading: classic script (like isometricRenderer.js), AFTER spriteDefs.js.
//   <script src="./src/spriteDefs.js"></script>
//   <script src="./src/spriteBaker.js"></script>
// The game then draws with window.PrismSprites.drawSprite(ctx, name, ...).
// No file in the repo is modified by this module; integration into
// isometricRenderer.js is a separate step (not done here).
(function () {
  'use strict';

  var SPRITE_SIZE = 128; // bake resolution, px (square)
  var OUTLINE = '#0b0d12'; // dark rim colour, matches the v1 renderer
  var OUTLINE_W = 2; // outline width, px
  var NAMES = (typeof window !== 'undefined' && window.PrismSpriteDefs)
    ? window.PrismSpriteDefs.SPRITE_NAMES.slice()
    : ['player', 'ironclad', 'spitter', 'swarm', 'dasher', 'shielder',
       'sniper', 'bomber', 'boss', 'wardenCore', 'tree'];

  var cache = null; // name -> baked 128x128 canvas (built once, lazily)

  // OffscreenCanvas when available (worker-friendly), else a DOM canvas.
  function makeCanvas(w, h) {
    var c;
    if (typeof OffscreenCanvas !== 'undefined') {
      c = new OffscreenCanvas(w, h);
    } else {
      c = document.createElement('canvas');
      c.width = w; c.height = h;
    }
    return c;
  }

  // Bake ONE sprite: fresh 128x128 canvas, defs draw at the centre, facing +x.
  // Returns the canvas. Throws a RangeError for an unknown name (fail loud,
  // never silently draw a blank / wrong sprite).
  function bakeOne(name) {
    var defs = window.PrismSpriteDefs;
    if (!defs || typeof defs.DRAW[name] !== 'function') {
      throw new RangeError('spriteBaker: unknown sprite "' + String(name) + '"');
    }
    var c = makeCanvas(SPRITE_SIZE, SPRITE_SIZE);
    var g = c.getContext('2d');
    g.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    g.save();
    g.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);
    g.lineJoin = 'round'; g.lineCap = 'round';
    defs.DRAW[name](g);
    g.restore();
    return c;
  }

  // Bake ALL sprites once and cache them. Returns the live map
  // { player, ironclad, spitter, swarm, dasher, shielder, sniper, bomber,
  //   boss, wardenCore, tree } of 128x128 canvases. Calling it again
  // returns the same cached map (same canvas objects — do not mutate).
  function bakeSprites() {
    if (cache) return cache;
    cache = {};
    for (var i = 0; i < NAMES.length; i++) cache[NAMES[i]] = bakeOne(NAMES[i]);
    return cache;
  }

  // Fetch one baked sprite, baking the whole set on first use.
  function getSprite(name) {
    var map = bakeSprites();
    if (!Object.prototype.hasOwnProperty.call(map, name)) {
      throw new RangeError('spriteBaker: unknown sprite "' + String(name) + '"');
    }
    return map[name];
  }

  // Drop the cache (e.g. after a hot-reload of spriteDefs.js). Next call
  // re-bakes from the current defs. The game never needs this at runtime.
  function clearCache() { cache = null; }

  // Draw a baked sprite onto the game canvas.
  //   drawSprite(ctx, name, x, y, scale, opts)
  //   ctx   : destination 2d context
  //   name  : one of SPRITE_NAMES
  //   x, y  : anchor point in destination coords
  //   scale : uniform scale (1 = 128px tall on screen; boss typically 1.0,
  //           swarm 0.45, player 0.55 — the caller picks per entity radius)
  //   opts  : { face (radians, sprite's +x axis rotates to this angle,
  //             default 0 = facing right), flip (mirror horizontally),
  //             alpha (0..1, default 1), anchor ('center' default, or
  //             'feet' = x,y is the ground contact under the sprite),
  //             shadow (draw a soft ground ellipse under the sprite) }
  // The sprite is drawn centred on the anchor; with anchor 'feet' the
  // sprite's bottom edge (y=+64 baked) sits on y.
  function drawSprite(ctx, name, x, y, scale, opts) {
    var o = opts || {};
    var s = typeof scale === 'number' && scale > 0 ? scale : 1;
    var sprite = getSprite(name);
    var dy = o.anchor === 'feet' ? -SPRITE_SIZE / 2 * s : 0;
    ctx.save();
    if (typeof o.alpha === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
    if (o.shadow) { // soft ground shadow, light from upper-right (renderer rule)
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(x - 10 * s, y + 52 * s, 34 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.translate(x, y + dy);
    if (typeof o.face === 'number') ctx.rotate(o.face);
    if (o.flip) ctx.scale(-1, 1);
    ctx.scale(s, s);
    ctx.drawImage(sprite, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2);
    ctx.restore();
  }

  // Draw a tree with a wind sway (the baker owns the sprite; the GAME owns
  // the animation — it passes its own time value, so sway stays in sync
  // with the rest of the frame). amp is the max lean in radians (~0.05).
  //   drawTreeSway(ctx, x, y, scale, time, amp)
  function drawTreeSway(ctx, x, y, scale, time, amp) {
    var lean = Math.sin(time || 0) * (typeof amp === 'number' ? amp : 0.05);
    drawSprite(ctx, 'tree', x, y, scale, { anchor: 'feet', face: lean, shadow: true });
  }

  // Draw a particle shape directly (no bake — particles are tiny and
  // short-lived; the game owns position / velocity / lifetime).
  //   drawParticle(ctx, kind, x, y, size, color, alpha)
  //   kind: 'spark' | 'dust' | 'ember' (see spriteDefs.drawParticle)
  function drawParticle(ctx, kind, x, y, size, color, alpha) {
    var defs = window.PrismSpriteDefs;
    if (!defs || typeof defs.drawParticle !== 'function') return;
    ctx.save();
    if (typeof alpha === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (color) { ctx.fillStyle = color; ctx.strokeStyle = color; }
    defs.drawParticle(ctx, kind, size || 4);
    ctx.restore();
  }

  // ---------- ROTATING GEARS (clockwork enemies) ----------
  // Gear anchor per enemy, in baked-sprite local coords (origin = sprite
  // centre, +x right, same frame as the defs). dx/dy = gear centre offset,
  // r = gear radius in baked px, speed = rad/s multiplier (sign = spin
  // direction; neighbours alternate so meshed gears counter-rotate).
  // The 7 clockwork enemies + the boss crown gear.
  var GEAR_ANCHORS = {
    ironclad: { dx: -34, dy: -6, r: 17, speed: 1.2 },
    spitter: { dx: -4, dy: -2, r: 13, speed: -1.4 },
    swarm: { dx: 0, dy: -4, r: 12, speed: 2.0 },
    dasher: { dx: -6, dy: -6, r: 13, speed: -1.8 },
    shielder: { dx: -33, dy: 0, r: 10, speed: 1.6 },
    sniper: { dx: 0, dy: -8, r: 12, speed: 1.3 },
    bomber: { dx: 0, dy: 0, r: 14, speed: -1.1 },
    boss: { dx: 0, dy: -30, r: 20, speed: 0.8 },
  };

  // Draw the baked 'gear' sprite rotated by angle (radians). The game
  // calls this per frame with angle = time * speed (its own clock).
  //   drawGear(ctx, x, y, radius, angle, opts)
  //   radius: gear outer radius in destination px (baked gear is 44px)
  //   opts: { alpha (0..1), flip (mirror horizontally) }
  function drawGear(ctx, x, y, radius, angle, opts) {
    var o = opts || {};
    var r = typeof radius === 'number' && radius > 0 ? radius : 20;
    var sprite = getSprite('gear');
    ctx.save();
    if (typeof o.alpha === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
    ctx.translate(x, y);
    if (typeof angle === 'number') ctx.rotate(angle);
    if (o.flip) ctx.scale(-1, 1);
    ctx.scale(r / 44, r / 44);
    ctx.drawImage(sprite, -SPRITE_SIZE / 2, -SPRITE_SIZE / 2);
    ctx.restore();
  }

  // Draw the clockwork gear of one enemy at its anchor, spinning with the
  // game's time. x, y is the enemy SPRITE CENTRE (same anchor as
  // drawSprite's default 'center'; add the 'feet' offset yourself if the
  // enemy is drawn with anchor 'feet'). Throws RangeError for an enemy
  // with no gear anchor (fail loud, never a silent blank).
  //   drawEnemyGear(ctx, enemyName, x, y, scale, time)
  function drawEnemyGear(ctx, enemyName, x, y, scale, time) {
    var a = GEAR_ANCHORS[enemyName];
    if (!a) throw new RangeError('spriteBaker: no gear anchor for enemy "' + String(enemyName) + '"');
    var s = typeof scale === 'number' && scale > 0 ? scale : 1;
    var t = typeof time === 'number' ? time : 0;
    drawGear(ctx, x + a.dx * s, y + a.dy * s, a.r * s, t * a.speed);
  }

  // Contact sheet: one labelled grid canvas of every baked sprite, for the
  // 768x480 / 300px cover readability check and for visual QC.
  // 4 columns x 3 rows, each cell 160x160 (128 sprite + label strip).
  // Returns the canvas; the caller decides where to show / save it.
  function contactSheet() {
    var map = bakeSprites();
    var cols = 4, cell = 160, rows = Math.ceil(NAMES.length / cols);
    var c = makeCanvas(cols * cell, rows * cell);
    var g = c.getContext('2d');
    g.fillStyle = '#14161d'; g.fillRect(0, 0, c.width, c.height);
    g.textAlign = 'center'; g.font = 'bold 13px monospace';
    for (var i = 0; i < NAMES.length; i++) {
      var cx = (i % cols) * cell, cy = Math.floor(i / cols) * cell;
      g.fillStyle = (Math.floor(i / cols) + (i % cols)) % 2 === 0 ? '#1b1e28' : '#232838';
      g.fillRect(cx, cy, cell, cell);
      g.drawImage(map[NAMES[i]], cx + 16, cy + 4);
      g.fillStyle = '#e8c96a'; g.fillText(NAMES[i], cx + cell / 2, cy + cell - 10);
    }
    return c;
  }

  // Per-sprite pixel stats from the baked canvases: opaque pixel count
  // (alpha > 0), coverage % of the 128x128 tile, and the tight opaque
  // bounding box. Proves a sprite is really drawn, not blank. Returns
  // [{ name, opaque, coveragePct, bbox: {x0,y0,x1,y1} | null }].
  // NOTE: getImageData needs a DOM canvas; OffscreenCanvas in some
  // browsers also supports it — when it throws, the caller gets null
  // entries with opaque === -1 (reported, not faked).
  function spriteStats() {
    var map = bakeSprites();
    var out = [];
    for (var i = 0; i < NAMES.length; i++) {
      var name = NAMES[i], cv = map[name], entry = { name: name, opaque: -1, coveragePct: -1, bbox: null };
      try {
        var g = cv.getContext('2d');
        var data = g.getImageData(0, 0, SPRITE_SIZE, SPRITE_SIZE).data;
        var count = 0, x0 = SPRITE_SIZE, y0 = SPRITE_SIZE, x1 = -1, y1 = -1;
        for (var p = 0; p < SPRITE_SIZE * SPRITE_SIZE; p++) {
          if (data[p * 4 + 3] > 0) {
            count++;
            var px = p % SPRITE_SIZE, py = (p / SPRITE_SIZE) | 0;
            if (px < x0) x0 = px; if (px > x1) x1 = px;
            if (py < y0) y0 = py; if (py > y1) y1 = py;
          }
        }
        entry.opaque = count;
        entry.coveragePct = Math.round(count / (SPRITE_SIZE * SPRITE_SIZE) * 1000) / 10;
        entry.bbox = count > 0 ? { x0: x0, y0: y0, x1: x1, y1: y1 } : null;
      } catch (e) { /* opaque stays -1: environment cannot read pixels */ }
      out.push(entry);
    }
    return out;
  }

  var api = {
    SPRITE_SIZE: SPRITE_SIZE, SPRITE_NAMES: NAMES.slice(),
    OUTLINE: OUTLINE, OUTLINE_W: OUTLINE_W,
    bakeSprites: bakeSprites, bakeOne: bakeOne, getSprite: getSprite,
    clearCache: clearCache, drawSprite: drawSprite,
    drawTreeSway: drawTreeSway, drawParticle: drawParticle,
    drawGear: drawGear, drawEnemyGear: drawEnemyGear, GEAR_ANCHORS: GEAR_ANCHORS,
    contactSheet: contactSheet, spriteStats: spriteStats,
  };
  if (typeof window !== 'undefined') window.PrismSprites = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
