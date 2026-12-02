// probe_sniper.mjs — FASE 2: dedicated SNIPER RUSH hunt (the one counter the
// general counters probe never landed — sniper never even SPAWNED in 26 runs:
// 7%/slot at wave 4+, and the bot rarely reached wave 4).
// Survival-first bot (mission-style hunt through waves 1-3), then RUSH:
//   sniper hp wave 4 ~43 (35 x 1.24 scale); shots do 20, dash shockwave 10.
//   - whittle while hp > 30 (from ~200px)
//   - 10 < hp <= 30: close WITHOUT firing to <80px (fireCd drains to 0),
//     dash, hold fire — the shockwave chips 10, then the shot fires on the
//     next frame and lands ~0.14s into the 0.18s dash, while dashT > 0 =>
//     killMethodFor => 'rush'. (Window is (10,30], NOT (10,20]: the
//     shockwave itself does 10, so hp 23 dies to shockwave 10 + shot 20;
//     with a (10,20] window hp jumps 43 -> 23 -> 3 and the dash never fires.)
//   - hp <= 10: do NOT dash — the shockwave alone would kill as 'dash'
//     (not 'rush'). Plain kill, wait for the next sniper.
// On game over: bank counters, KeyC refill if credits are 0, R restart.
// Usage: node22 tools/probe_sniper.mjs [port]   (default 8950)
// Writes qa-probe-sniper.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8950', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-sniper.json');
const BUDGET_MS = 600000; // 10 min

const R = { probe: 'sniper', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), runs: [], sniperIdsSeen: [], rushAttempts: 0, sniperCounterKills: 0, maxWave: 1 };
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
    await sleep(1000);
    await clickStart(page);
    let s = await state(page);
    step('sniper hunt starts', s.mode === 'playing', `mode=${s.mode} wave=${s.wave}`);

    const t0 = Date.now();
    let lastDashAt = 0, prev = null, runStart = Date.now();
    const bankRun = (endState) => {
      R.runs.push({ score: endState.score, wave: endState.wave, counterKills: endState.counterKills });
      R.sniperCounterKills += endState.counterKills.sniper || 0;
      console.log(`  run banked: wave=${endState.wave} score=${endState.score} counters=${JSON.stringify(endState.counterKills)} sniperKillsTotal=${R.sniperCounterKills}`);
    };

    while (Date.now() - t0 < BUDGET_MS && R.sniperCounterKills === 0) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        bankRun(s);
        if (R.sniperCounterKills > 0) break;
        if (s.credits <= 0) { await page.keyboard.press('KeyC'); await sleep(300); }
        await page.keyboard.press('KeyR'); await sleep(800);
        prev = null; runStart = Date.now();
        continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      if (detectRestart(prev, s)) { prev = null; }
      prev = s;
      if (s.wave > R.maxWave) { R.maxWave = s.wave; console.log(`  max wave now ${s.wave} (t=${((Date.now() - t0) / 1000).toFixed(0)}s)`); }
      for (const e of s.enemies || []) if (e.kind === 'sniper' && !R.sniperIdsSeen.includes(e.id)) R.sniperIdsSeen.push(e.id);

      const sniper = nearestEnemy(s, ['sniper']);
      const now = Date.now();
      if (s.wave >= 4 && sniper) {
        // --- RUSH tactic (dash window (10,30]: shockwave 10 + mid-dash shot 20) ---
        if (sniper.hp > 30) {
          // Single-shot whittle: ONE shot per cycle, then wait for it to land
          // (hp change) before firing again. Continuous fire overshoots —
          // 2-3 shots in flight at 200px means 43 -> 23 -> 3 between polls
          // and the (10,30] dash window is never observed (run 2: 0 attempts
          // with 7 snipers seen). driveBot(fire:false) leaves the mouse aimed
          // at the sniper, so a quick down/up fires exactly one shot at it.
          const keep = sniper.dist < 170 ? { x: s.px + (s.px - sniper.x), y: s.py + (s.py - sniper.y) } : { x: sniper.x, y: sniper.y };
          await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: sniper.x, ay: sniper.y, fire: false });
          const hpBefore = sniper.hp;
          await page.mouse.down(); await sleep(60); await page.mouse.up();
          for (let w = 0; w < 6; w++) {
            await sleep(100);
            const s2 = await state(page);
            if (!s2 || s2.mode !== 'playing') break;
            const sn2 = (s2.enemies || []).find((e) => e.id === sniper.id);
            if (!sn2 || sn2.hp !== hpBefore) break;
          }
        } else if (sniper.hp > 10) {
          if (sniper.dist < 80 && s.dashCd <= 0 && now - lastDashAt > 1300) {
            await page.keyboard.press('Space'); lastDashAt = now; R.rushAttempts += 1;
            console.log(`  RUSH attempt #${R.rushAttempts}: sniper hp=${sniper.hp} dist=${Math.round(sniper.dist)}`);
          }
          const justDashed = now - lastDashAt < 400;
          await driveBot(page, held, { tx: sniper.x, ty: sniper.y, ax: sniper.x, ay: sniper.y, fire: justDashed });
        } else {
          // hp <= 10: shockwave would kill as 'dash' (not 'rush') — plain kill.
          await driveBot(page, held, { tx: sniper.x, ty: sniper.y, ax: sniper.x, ay: sniper.y, fire: true });
        }
      } else {
        // --- survival-first hunt (mission-style): nearest enemy, keep distance ---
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
    const end = await state(page);
    if (end && end.mode === 'playing') bankRun(end);

    step('sniper spawned at least once (exposure)', R.sniperIdsSeen.length > 0, `distinct snipers seen=${R.sniperIdsSeen.length} maxWave=${R.maxWave} runs=${R.runs.length}`);
    step('counter SNIPER (RUSH) lands', R.sniperCounterKills > 0, `sniperCounterKills=${R.sniperCounterKills} rushAttempts=${R.rushAttempts} snipersSeen=${R.sniperIdsSeen.length}`);
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`SNIPER SUMMARY ${passed}/${R.steps.length} steps passed; sniperKills=${R.sniperCounterKills} rushAttempts=${R.rushAttempts} snipersSeen=${R.sniperIdsSeen.length} maxWave=${R.maxWave}; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
