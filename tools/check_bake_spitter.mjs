// check_bake_spitter.mjs — FASE 2: (1) verify the Sprite Baker bakes all 12
// sprites at runtime (builder claim "bake 12/12"); (2) close-up of a live
// SPITTER sprite to check the builder-reported defect "muzzle clipped 1px
// at the top edge of the sprite". Usage:
// node22 tools/check_bake_spitter.mjs [port]   (default 8952)
// Writes qa-check-bake-spitter.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8952', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-check-bake-spitter.json');
const PY = '/home/hatch/workspace/tools/playwright-venv/bin/python';
const BUDGET_MS = 300000;

const R = { probe: 'bake-spitter', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), bake: null, spitter: null };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(800);
    // (1) Bake check: bakeSprites() builds one canvas per NAME (12).
    const bake = await page.evaluate(() => {
      const api = window.PrismSprites;
      if (!api || typeof api.bakeSprites !== 'function') return { error: 'no bakeSprites API' };
      const baked = api.bakeSprites();
      const keys = Object.keys(baked || {});
      const sizes = {};
      for (const k of keys) { const c = baked[k]; sizes[k] = c ? `${c.width}x${c.height}` : 'null'; }
      return { count: keys.length, keys, sizes };
    });
    R.bake = bake;
    step('Sprite Baker bakes 12/12 sprites at runtime', bake.count === 12, `count=${bake.count} keys=${JSON.stringify(bake.keys)}`);
    await clickStart(page);

    // (2) Spitter close-up: spitters unlock wave 2. Crop 160x160 around its
    // projected screen pos, 2x upscaled, for the muzzle inspection.
    const t0 = Date.now();
    let prev = null, done = false;
    while (Date.now() - t0 < BUDGET_MS && !done) {
      const s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        if (s.credits <= 0) break;
        await page.keyboard.press('KeyR'); await sleep(800); prev = null; continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      if (detectRestart(prev, s)) prev = null;
      prev = s;
      const sp = nearestEnemy(s, ['spitter']);
      if (sp && s.wave >= 2) {
        const pos = await page.evaluate(([x, y]) => {
          const p = window.PrismRender.projectIso(x, y, { w: 1280, h: 720 });
          return { x: Math.round(p.x), y: Math.round(p.y) };
        }, [sp.x, sp.y]);
        await page.screenshot({ path: path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-spitter-frame.png') });
        execFileSync(PY, ['-c',
          'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); x, y = int(sys.argv[3]), int(sys.argv[4]); w, h = 160, 160; x = max(0, min(x - 80, im.size[0] - w)); y = max(0, min(y - 80, im.size[1] - h)); im.crop((x, y, x + w, y + h)).resize((320, 320), Image.NEAREST).save(sys.argv[2])',
          path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-spitter-frame.png'), path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-spitter-closeup.png'), String(pos.x), String(pos.y)], { stdio: 'pipe' });
        R.spitter = { id: sp.id, world: { x: sp.x, y: sp.y }, screen: pos, wave: s.wave };
        console.log(`  spitter close-up: #${sp.id} screen (${pos.x},${pos.y}) wave=${s.wave} — VISUAL: muzzle at top edge of sprite`);
        done = true;
        break;
      }
      const tgt = nearestEnemy(s);
      if (tgt) {
        const keep = tgt.dist < 130 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
        await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: tgt.dist > 60 });
      }
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    step('spitter close-up captured', !!R.spitter, R.spitter ? `qa-spitter-closeup.png screen (${R.spitter.screen.x},${R.spitter.screen.y})` : 'no spitter reached in budget');
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`BAKE-SPITTER SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
