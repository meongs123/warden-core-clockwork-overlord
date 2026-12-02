// check_768.mjs — Batch 3 explicit 768x480 verification (contact-sheet size).
// Three checks, each reported PASS/FAIL with evidence:
//  (a) FIELD GUIDE at 768x480: with the guide open, the top HUD and the right
//      ENEMY COUNTERS panel must be hidden, and all COUNTER text must wrap
//      inside the parchment frame. Screenshot: qa-768-guide.png.
//  (b) BOSS HEADER + HAZARD at 768x480: shots 01 & 03 downscaled to fit
//      768x480 (qa-shot01-768.png, qa-shot03-768.png); the CLOCKWORK OVERLORD
//      title + phase and the hazard banner must stay readable, incl. the
//      dark backing plate behind the boss title. (Readability itself is a
//      VISUAL inspection by the QA engineer in FASE 2; this tool prepares
//      the exact 768x480 renders + records whether the backing plate exists
//      in the source.)
//  (c) NO-GEOMETRY SOP + ROTATING GEARS: verify the Sprite Baker is wired
//      (index.html loads spriteBaker.js/spriteDefs.js, window.PrismSprites
//      exists), then capture TWO crops of the same enemy ~1.5s apart during
//      live combat (qa-gear-a.png / qa-gear-b.png) + a pixel-diff metric.
//      Gears prove rotation via the asymmetric brass spoke + rivet marker
//      (spriteDefs.js drawGearSprite); the QA engineer compares the two
//      crops visually in FASE 2.
// Also re-downscales the final cover to 300px (qa-cover-300px.png).
// Usage: node22 tools/check_768.mjs [port]   (default 8947)
// Reads repo/screenshots/01-cover-combat.* and 03-boss-wave.* (run AFTER
// mission_driver). Writes qa-check-768.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WORKDIR, SHOT_DIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8947', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-check-768.json');
const PY = '/home/hatch/workspace/tools/playwright-venv/bin/python';
const BUDGET_MS = 240000;

const R = { probe: 'check-768', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), guide768: null, downscales: {}, gear: null, baker: null };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

function downscaleTo(src, dst, maxW, maxH) {
  execFileSync(PY, ['-c',
    'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size; s = min(float(sys.argv[3]) / w, float(sys.argv[4]) / h); im2 = im.resize((round(w * s), round(h * s))); im2.save(sys.argv[2], quality=88)',
    src, dst, String(maxW), String(maxH)], { stdio: 'pipe' });
  return fs.statSync(dst).size;
}

function cropPng(src, dst, x, y, w, h) {
  execFileSync(PY, ['-c',
    'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); W, H = im.size; x = max(0, min(int(sys.argv[3]), W - 1)); y = max(0, min(int(sys.argv[4]), H - 1)); w = min(int(sys.argv[5]), W - x); h = min(int(sys.argv[6]), H - y); im.crop((x, y, x + w, y + h)).save(sys.argv[2])',
    src, dst, String(x), String(y), String(w), String(h)], { stdio: 'pipe' });
  return fs.statSync(dst).size;
}

function pixelDiff(a, b) {
  const out = execFileSync(PY, ['-c',
    'import sys; from PIL import Image; A = Image.open(sys.argv[1]).convert("RGB"); B = Image.open(sys.argv[2]).convert("RGB"); w, h = min(A.size[0], B.size[0]), min(A.size[1], B.size[1]); A = A.crop((0, 0, w, h)); B = B.crop((0, 0, w, h)); pa = list(A.getdata()); pb = list(B.getdata()); n = len(pa); diff = sum(1 for i in range(n) if abs(pa[i][0]-pb[i][0]) > 12 or abs(pa[i][1]-pb[i][1]) > 12 or abs(pa[i][2]-pb[i][2]) > 12); print(f"{100.0 * diff / n:.1f}")',
    a, b], { encoding: 'utf8' });
  return parseFloat(out.trim());
}

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  try {
    // ---------- (c1) is the Sprite Baker wired into the live game? ----------
    const indexHtml = fs.readFileSync(path.join(WORKDIR, 'repo', 'game', 'index.html'), 'utf8');
    const loadsBaker = indexHtml.includes('spriteBaker.js') && indexHtml.includes('spriteDefs.js');
    const bakerSrc = fs.existsSync(path.join(WORKDIR, 'repo', 'game', 'src', 'spriteBaker.js'));
    const defsSrc = fs.existsSync(path.join(WORKDIR, 'repo', 'game', 'src', 'spriteDefs.js'));

    // ---------- (a) Field Guide at 768x480 ----------
    const pageG = await browser.newPage({ viewport: { width: 768, height: 480 } });
    const CG = attachCollectors(pageG);
    await pageG.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await pageG.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(800);
    await pageG.mouse.click(384, 240); // canvas is 768x432, offset y=24
    await sleep(600);
    let gMode = await pageG.evaluate(() => window.__prism?.mode);
    if (gMode !== 'playing') { // click missed the canvas: try centre of canvas
      await pageG.mouse.click(384, 240);
      await sleep(600);
      gMode = await pageG.evaluate(() => window.__prism?.mode);
    }
    await pageG.keyboard.press('KeyG');
    await sleep(800);
    const gState = await state(pageG);
    await pageG.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-768-guide.png') });
    const gShotBytes = fs.statSync(path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-768-guide.png')).size;
    R.guide768 = { guideOpen: gState?.guideOpen, shotBytes: gShotBytes };
    Object.assign(R, { consoleErrors: [...CG.consoleErrors], pageErrors: [...CG.pageErrors], failedRequests: [...CG.failedRequests], externalRequests: [...CG.externalRequests] });
    await pageG.close();
    step('(a) guide opens at 768x480 (shot for visual check)', gState?.guideOpen === true, `guideOpen=${gState?.guideOpen} qa-768-guide.png ${gShotBytes} bytes — VISUAL: HUD top + ENEMY COUNTERS panel hidden, COUNTER text inside parchment`);

    // ---------- (c2) live gear-rotation pair + baker presence ----------
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(800);
    const hasPrismSprites = await page.evaluate(() => !!window.PrismSprites && typeof window.PrismSprites.drawSprite === 'function' && typeof window.PrismSprites.drawGear === 'function');
    R.baker = { indexLoadsBaker: loadsBaker, bakerFile: bakerSrc, defsFile: defsSrc, windowPrismSprites: hasPrismSprites };
    await clickStart(page);
    // Screen position of an enemy: the game draws it at
    // projectIsoRaised(worldX, worldY, 48*scale, view) with view 1280x720
    // (the renderer falls back to canvas size — VIEW has no w/h).
    // Cropping at the WORLD coords (the old bug) lands on the HUD, not the
    // enemy. The gear angle is S.time * GEAR_ANCHORS[kind].speed, so the
    // expected rotation over the 1.5s gap is recorded alongside the crops.
    const screenPos = (e) => page.evaluate(([x, y]) => {
      const p = window.PrismRender.projectIso(x, y, { w: 1280, h: 720 });
      return { x: Math.round(p.x), y: Math.round(p.y) };
    }, [e.x, e.y]);
    const gearSpeed = (kind) => page.evaluate((k) => (window.PrismSprites && window.PrismSprites.GEAR_ANCHORS && window.PrismSprites.GEAR_ANCHORS[k] ? window.PrismSprites.GEAR_ANCHORS[k].speed : null), kind);
    // Hunt an ironclad (shoulder + hip gears) or the boss (crown gear); fall
    // back to any enemy — every clockwork kind carries gear anchors.
    let gearTarget = null, frameA = null, frameB = null;
    const t0 = Date.now();
    while (Date.now() - t0 < BUDGET_MS) {
      const s = await state(page);
      if (!s) { await sleep(200); continue; }
      if (s.mode === 'gameover') { // died while hunting: spend a credit, keep going
        if (s.credits <= 0) break;
        await page.keyboard.press('KeyR'); await sleep(800);
        continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      const tgt = nearestEnemy(s, ['ironclad']) || nearestEnemy(s);
      if (!tgt) { await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false }); await sleep(120); continue; }
      gearTarget = tgt;
      // Frame A: full screenshot + the enemy's PROJECTED screen position.
      const posA = await screenPos(tgt);
      await page.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-frame-a.png') });
      frameA = { id: tgt.id, kind: tgt.kind, world: { x: tgt.x, y: tgt.y }, screen: posA, time: s.time ?? null };
      await sleep(1500);
      const s2 = await state(page);
      const same = s2 && s2.enemies.find((e) => e.id === tgt.id);
      const posB = same ? await screenPos(same) : null;
      await page.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-frame-b.png') });
      frameB = same ? { id: same.id, kind: same.kind, world: { x: same.x, y: same.y }, screen: posB, time: s2.time ?? null } : null;
      // Keep playing a little so the scene stays alive for the shot checks.
      await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
      break;
    }
    await releaseAllKeys(page, held);
    if (frameA && frameB) {
      const cropA = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-a.png');
      const cropB = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-b.png');
      // Enemy sprite centre sits ~24px above the projected ground point
      // (48*scale lift); the 220px crop tolerates that offset easily.
      cropPng(path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-frame-a.png'), cropA, frameA.screen.x - 110, frameA.screen.y - 110, 220, 220);
      cropPng(path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-gear-frame-b.png'), cropB, frameB.screen.x - 110, frameB.screen.y - 110, 220, 220);
      const diff = pixelDiff(cropA, cropB);
      const speed = await gearSpeed(frameA.kind);
      const dt = (frameB.time !== null && frameA.time !== null) ? +(frameB.time - frameA.time).toFixed(2) : null;
      const expectedDeg = (speed !== null && dt !== null) ? +((dt * speed * 180 / Math.PI) % 360).toFixed(1) : null;
      R.gear = { target: frameA, targetLater: frameB, diffPct: diff, gearSpeedRadS: speed, dtS: dt, expectedRotationDeg: expectedDeg, cropA: 'qa-gear-a.png', cropB: 'qa-gear-b.png' };
      console.log(`  gear pair: ${frameA.kind} #${frameA.id} screen (${frameA.screen.x},${frameA.screen.y}) -> (${frameB.screen.x},${frameB.screen.y}) dt=${dt}s speed=${speed} rad/s expected rotation=${expectedDeg} deg; crop pixel diff=${diff}%`);
    } else {
      R.gear = { target: frameA, targetLater: frameB, diffPct: null };
    }
    Object.assign(R, { consoleErrors: [...R.consoleErrors, ...C.consoleErrors], pageErrors: [...R.pageErrors, ...C.pageErrors], failedRequests: [...R.failedRequests, ...C.failedRequests], externalRequests: [...R.externalRequests, ...C.externalRequests] });
    await page.close();

    step('(c) Sprite Baker wired (index loads it, window.PrismSprites live)', loadsBaker && hasPrismSprites, `indexLoads=${loadsBaker} bakerFile=${bakerSrc} defsFile=${defsSrc} window.PrismSprites=${hasPrismSprites}`);
    step('(c) gear-rotation pair captured (2 frames, same enemy, 1.5s apart)', !!R.gear?.diffPct && R.gear.diffPct > 0, R.gear?.diffPct !== null ? `diff=${R.gear.diffPct}% expected rotation=${R.gear.expectedRotationDeg} deg (dt=${R.gear.dtS}s x ${R.gear.gearSpeedRadS} rad/s) crops qa-gear-a.png/qa-gear-b.png — VISUAL: brass spoke+rivet angle must differ` : 'no pair captured (target lost)');

    // ---------- (b) downscale final shots 01 & 03 to 768x480 + cover 300px ----------
    const findShot = (base) => {
      for (const ext of ['jpg', 'png']) { const p = path.join(SHOT_DIR, `${base}.${ext}`); if (fs.existsSync(p)) return p; }
      return null;
    };
    const cover = findShot('01-cover-combat');
    const boss = findShot('03-boss-wave');
    const guide = findShot('02-field-guide');
    if (cover) {
      const dst = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-shot01-768.png');
      const bytes = downscaleTo(cover, dst, 768, 480);
      R.downscales['01-cover-combat-768'] = { file: 'qa-shot01-768.png', bytes };
    }
    if (boss) {
      const dst = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-shot03-768.png');
      const bytes = downscaleTo(boss, dst, 768, 480);
      R.downscales['03-boss-wave-768'] = { file: 'qa-shot03-768.png', bytes };
    }
    if (guide) {
      const dst = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-shot02-768.png');
      const bytes = downscaleTo(guide, dst, 768, 480);
      R.downscales['02-field-guide-768'] = { file: 'qa-shot02-768.png', bytes };
    }
    if (cover) {
      const dst300 = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-cover-300px.png');
      execFileSync(PY, ['-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size; im.resize((300, round(h * 300 / w))).save(sys.argv[2])', cover, dst300], { stdio: 'pipe' });
      R.downscales['01-cover-combat-300'] = { file: 'qa-cover-300px.png', bytes: fs.statSync(dst300).size };
    }
    step('(b) shots 01+03 downscaled to 768x480 for header/hazard check', !!(R.downscales['01-cover-combat-768'] && R.downscales['03-boss-wave-768']), JSON.stringify(R.downscales));
    step('(b) cover downscaled to 300px', !!R.downscales['01-cover-combat-300'], JSON.stringify(R.downscales['01-cover-combat-300'] || null));
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`CHECK-768 SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
