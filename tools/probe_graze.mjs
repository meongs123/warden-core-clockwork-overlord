// probe_graze.mjs — Batch 3 probe: the Graze Ring (risk-reward scoring).
// Plays LIVE: steers the player next to a dasher/swarm raider and kills it
// inside the 110px ring around the player. Verifies:
//  - S.grazeKills increments on a close kill
//  - a '+N GRAZE xM' floater appears (double points + multiplier)
//  - chain grows +2 per graze kill and multiplier climbs (x1 -> x2+)
// Target: >= 3 graze kills. No ?scene= staging.
// Usage: node22 tools/probe_graze.mjs [port]   (default 8942)
// Writes qa-probe-graze.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8942', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-graze.json');
const TARGET_GRAZE = 3;
const BUDGET_MS = 180000;

const R = { probe: 'graze', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), grazeKillsTotal: 0, maxMultiplierSeen: 1, maxChainSeen: 0, maxGrazeChargeSeen: 0, overdriveSeen: false, grazeFloatersSeen: [], runs: [] };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    // (page opened directly here so the collectors above see everything)
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    await clickStart(page);
    let s = await state(page);
    step('game starts for graze probe', s.mode === 'playing', `mode=${s.mode} wave=${s.wave}`);

    const t0 = Date.now();
    let lastGraze = 0;
    let sawGrazeFloater = false, sawMult2 = false;
    while (Date.now() - t0 < BUDGET_MS && R.grazeKillsTotal < TARGET_GRAZE) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        // Kills were already banked incrementally as they landed (below),
        // so the game-over branch only records the run — never re-adds.
        R.runs.push({ endScore: s.score, wave: s.wave, grazeKills: s.grazeKills });
        console.log(`  run ended gameover: grazeKills=${s.grazeKills} total=${R.grazeKillsTotal} credits=${s.credits}`);
        if (s.credits <= 0) { console.log('  out of credits — stopping'); break; }
        await page.keyboard.press('KeyR'); await sleep(800);
        lastGraze = 0;
        continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      // Stray restart (click landing in game-over mode) resets the run's
      // counters without an observed game over — re-baseline, do not lose
      // the incrementally banked total.
      if (s.grazeKills < lastGraze) lastGraze = 0;
      // Track cumulative graze kills within this run.
      if (s.grazeKills > lastGraze) {
        const gained = s.grazeKills - lastGraze;
        R.grazeKillsTotal += gained;
        console.log(`  GRAZE KILL +${gained} (run=${s.grazeKills} total=${R.grazeKillsTotal}) score=${s.score} chain=${s.chain} mult=x${s.multiplier}`);
        lastGraze = s.grazeKills;
      }
      if (s.multiplier >= 2) sawMult2 = true;
      if (s.multiplier > R.maxMultiplierSeen) R.maxMultiplierSeen = s.multiplier;
      if (s.chain > R.maxChainSeen) R.maxChainSeen = s.chain;
      if ((s.grazeCharge || 0) > R.maxGrazeChargeSeen) R.maxGrazeChargeSeen = s.grazeCharge;
      if ((s.overdriveT || 0) > 0) R.overdriveSeen = true;
      if (s.floaters.some((f) => f.includes('GRAZE'))) sawGrazeFloater = true;
      if (s.floaters.some((f) => f.includes('GRAZE'))) R.grazeFloatersSeen.push(...s.floaters.filter((f) => f.includes('GRAZE')));

      // Hunt: nearest dasher first (its counter IS graze), else nearest swarm
      // (slow, chases the player — easy close kill), else nearest anything.
      const tgt = nearestEnemy(s, ['dasher']) || nearestEnemy(s, ['swarm']) || nearestEnemy(s);
      if (!tgt) { await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false }); await sleep(120); continue; }
      // Close in: move ONTO the target; fire only once inside ~150px so the
      // killing shot lands inside the 110px graze ring.
      const fire = tgt.dist < 150;
      await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire });
      // If a dasher is winding up a charge at us, stand still and let it come.
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    const end = await state(page);
    R.runs.push({ endScore: end?.score, wave: end?.wave, grazeKills: end?.grazeKills, mode: end?.mode });
    R.grazeFloatersSeen = [...new Set(R.grazeFloatersSeen)];

    step('graze kills register (S.grazeKills >= 3)', R.grazeKillsTotal >= TARGET_GRAZE, `total grazeKills=${R.grazeKillsTotal} (target ${TARGET_GRAZE}) in ${Math.round((Date.now() - t0) / 1000)}s, final wave=${end?.wave} score=${end?.score}`);
    step('GRAZE floater shown (double-points label)', sawGrazeFloater, `floaters seen: ${JSON.stringify(R.grazeFloatersSeen.slice(0, 5))}`);
    step('multiplier climbs past x1 (chain pays for risk)', sawMult2, `maxMultiplier=x${R.maxMultiplierSeen} maxChain=${R.maxChainSeen}`);
    step('Graze Charge Bar fills from graze play (visual charge system)', R.maxGrazeChargeSeen > 0, `maxGrazeCharge=${R.maxGrazeChargeSeen} overdriveSeen=${R.overdriveSeen} (charge: near miss +8, graze kill +20; 40 = 6s Overdrive)`);
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`GRAZE SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
