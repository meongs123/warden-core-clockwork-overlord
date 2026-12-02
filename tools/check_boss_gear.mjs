// check_boss_gear.mjs — FASE 2: decisive gear-rotation proof on the BOSS.
// The dasher gear (r=13px) is too small to resolve a spoke by eye; the boss
// gear (GEAR_ANCHORS.boss r=20, scale 1.0 => ~40px diameter, speed 0.8
// rad/s) is. Plays mission-style to Wave 5, then captures TWO 160x160 crops
// centred on the boss gear anchor ~1.5s apart and records the expected
// rotation (dt * 0.8 rad/s). The QA engineer compares the spoke angle
// visually. Usage: node22 tools/check_boss_gear.mjs [port] (default 8951)
// Writes qa-check-boss-gear.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8951', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-check-boss-gear.json');
const PY = '/home/hatch/workspace/tools/playwright-venv/bin/python';
const BUDGET_MS = 420000; // 7 min

const R = { probe: 'boss-gear', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), gear: null };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };
const cropPng = (src, dst, x, y, w, h) => {
  execFileSync(PY, ['-c',
    'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); W, H = im.size; x = max(0, min(int(sys.argv[3]), W - 1)); y = max(0, min(int(sys.argv[4]), H - 1)); w = min(int(sys.argv[5]), W - x); h = min(int(sys.argv[6]), H - y); im.crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.NEAREST).save(sys.argv[2])',
    src, dst, String(x), String(y), String(w), String(h)], { stdio: 'pipe' });
  return fs.statSync(dst).size;
};

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    await clickStart(page);
    let s = await state(page);
    step('boss-gear hunt starts', s.mode === 'playing', `wave=${s.wave}`);

    // Screen pos of the boss gear anchor: boss sprite centre is
    // projectIsoRaised(boss.x, boss.y, 48*1.0); the gear sits at
    // GEAR_ANCHORS.boss (dx 0, dy -30, r 20) * BOSS_SCALE from the sprite
    // centre, i.e. 30px above it. Crop 160x160 around the anchor, 2x upscaled.
    const bossGearScreen = () => page.evaluate(() => {
      const S = window.__prism; if (!S || !S.boss) return null;
      const p = window.PrismRender.projectIso(S.boss.x, S.boss.y, { w: 1280, h: 720 });
      const a = window.PrismSprites.GEAR_ANCHORS.boss;
      return { x: Math.round(p.x + a.dx * 1.0), y: Math.round(p.y - 48 - 30), r: a.r, speed: a.speed, time: S.time, bossHp: S.boss.hp, phase: S.boss.phase };
    });

    const t0 = Date.now();
    let prev = null, shot = false;
    while (Date.now() - t0 < BUDGET_MS && !shot) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        if (s.credits <= 0) break;
        await page.keyboard.press('KeyR'); await sleep(800); prev = null; continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      if (detectRestart(prev, s)) prev = null;
      prev = s;
      if (s.boss) {
        const gA = await bossGearScreen();
        if (!gA) { await sleep(200); continue; }
        await page.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-frame-a.png') });
        await sleep(1500);
        const gB = await bossGearScreen();
        if (!gB) { await sleep(200); continue; }
        await page.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-frame-b.png') });
        const dt = +(gB.time - gA.time).toFixed(2);
        const expectedDeg = +((dt * gA.speed * 180 / Math.PI) % 360).toFixed(1);
        cropPng(path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-frame-a.png'), path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-a.png'), gA.x - 80, gA.y - 80, 160, 160);
        cropPng(path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-frame-b.png'), path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-bossgear-b.png'), gB.x - 80, gB.y - 80, 160, 160);
        R.gear = { anchorA: gA, anchorB: gB, dtS: dt, expectedRotationDeg: expectedDeg };
        console.log(`  boss gear: anchor (${gA.x},${gA.y}) -> (${gB.x},${gB.y}) dt=${dt}s speed=${gA.speed} rad/s expected rotation=${expectedDeg} deg phase=${gA.phase} hp=${gA.bossHp}`);
        shot = true;
        break;
      }
      // Mission-style hunt to the boss.
      const tgt = nearestEnemy(s);
      if (tgt) {
        const keep = tgt.dist < 130 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
        await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: tgt.dist > 60 });
      } else {
        await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false });
      }
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    step('boss gear pair captured (2 frames, 1.5s apart)', !!R.gear, R.gear ? `expected rotation=${R.gear.expectedRotationDeg} deg crops qa-bossgear-a.png/qa-bossgear-b.png — VISUAL: brass spoke+rivet angle must differ` : 'boss not reached in budget');
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`BOSS-GEAR SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
