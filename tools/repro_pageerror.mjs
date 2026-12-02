// repro_pageerror.mjs — FASE 2: reproduce the single pageError seen in the
// boss probe run ("TypeError: Cannot read properties of undefined (reading
// 'x')") with a full STACK TRACE + game state at the moment it fires, so the
// defect can be located. Plays the mission-style hunt bot to the Wave 5
// boss and ~20s past it (or until game over). Does NOT change game code.
// Usage: node22 tools/repro_pageerror.mjs [port]   (default 8949)
// Writes qa-repro-pageerror.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8949', 10);
const REPORT = path.join(WORKDIR, 'qa-repro-pageerror.json');
const BUDGET_MS = 240000;

const R = { probe: 'repro-pageerror', startedAt: new Date().toISOString(), errors: [], timeline: [] };
const log = (msg) => { const line = `${((Date.now() - R._t0) / 1000).toFixed(1)}s ${msg}`; R.timeline.push(line); console.log('  ' + line); };

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  R._t0 = Date.now();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    // Capture pageerrors WITH stack + the live game state at that instant.
    page.on('pageerror', async (e) => {
      const s = await state(page).catch(() => null);
      const rec = { message: String(e && e.message ? e.message : e), stack: e && e.stack ? String(e.stack) : null, atState: s ? { mode: s.mode, wave: s.wave, score: s.score, boss: s.boss ? { hp: s.boss.hp, phase: s.boss.phase } : null, enemies: s.enemies.length, lives: s.lives } : null, t: ((Date.now() - R._t0) / 1000).toFixed(1) + 's' };
      R.errors.push(rec);
      console.log(`PAGEERROR t=${rec.t} state=${JSON.stringify(rec.atState)}`);
      console.log(`  message: ${rec.message}`);
      console.log(`  stack: ${rec.stack}`);
    });
    page.on('console', (m) => { if (m.type() === 'error') { R.errors.push({ message: 'console: ' + m.text(), stack: null, atState: null, t: ((Date.now() - R._t0) / 1000).toFixed(1) + 's' }); console.log('CONSOLE ERROR: ' + m.text()); } });
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    await clickStart(page);
    let lastWave = 1, bossSeen = false, bossKillT = 0;
    while (Date.now() - R._t0 < BUDGET_MS) {
      const s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') { log(`game over score=${s.score} wave=${s.wave}`); break; }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      if (s.wave !== lastWave) { log(`wave ${lastWave} -> ${s.wave} score=${s.score} lives=${s.lives}`); lastWave = s.wave; }
      if (s.boss && !bossSeen) { bossSeen = true; log(`BOSS SPAWN wave=${s.wave} hp=${s.boss.hp}/${s.boss.maxHp} phase=${s.boss.phase}`); }
      if (!s.boss && bossSeen && !bossKillT) { bossKillT = Date.now(); log(`boss killed, wave now ${s.wave}`); }
      if (bossKillT && Date.now() - bossKillT > 20000) { log('20s past boss kill — stopping'); break; }
      // Mission-style hunt: nearest enemy, keep distance; orbit the boss.
      if (s.boss) {
        const t = Date.now() / 1000;
        const tx = Math.max(120, Math.min(1160, s.boss.x + Math.cos(t * 0.55) * 260));
        const ty = Math.max(180, Math.min(630, s.boss.y + Math.sin(t * 0.55) * 200));
        await driveBot(page, held, { tx, ty, ax: s.boss.x, ay: s.boss.y, fire: true });
      } else {
        const tgt = nearestEnemy(s);
        if (tgt) {
          const keep = tgt.dist < 130 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
          await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: tgt.dist > 60 });
        } else {
          await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false });
        }
      }
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  console.log(`REPRO SUMMARY errors=${R.errors.length} bossSeen=${R.timeline.some((l) => l.includes('BOSS SPAWN'))}`);
  console.log('REPORT:', REPORT);
})();
