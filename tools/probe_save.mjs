// probe_save.mjs — Batch 3 probe P2.9: high-score SAVE / LOAD (localStorage).
// The game keeps a top-5 list under key 'prism-warden-high-scores'
// (gameLoop.js: readHighScores/saveHighScore). Verifies with REAL play only:
//  - fresh profile starts with an empty high-score list
//  - a finished run's score is SAVED at game over (S.highScores + localStorage)
//  - the list SURVIVES a page reload (load path) and stays sorted desc
//  - repeated runs accumulate (up to the top-5 cap); KeyC refills credits
//    between runs so several game-overs can be banked in one session
// Usage: node22 tools/probe_save.mjs [port]   (default 8946)
// Writes qa-probe-save.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8946', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-save.json');
const BUDGET_MS = 480000; // 8 min
const MAX_CYCLES = 6; // 6th banked score proves the top-5 cap evicts the lowest
const LS_KEY = 'prism-warden-high-scores';

const R = { probe: 'save', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), cycles: [], reloadedList: null, allScoresSeen: [] };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

async function lsScores(page) {
  return page.evaluate((key) => {
    try { return JSON.parse(window.localStorage.getItem(key) ?? '[]'); } catch { return null; }
  }, LS_KEY);
}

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

    // 1. Fresh profile: empty list.
    const fresh = await state(page);
    const freshLs = await lsScores(page);
    step('fresh profile starts with empty high scores', fresh.highScores.length === 0 && Array.isArray(freshLs) && freshLs.length === 0, `S.highScores=${JSON.stringify(fresh.highScores)} localStorage=${JSON.stringify(freshLs)}`);

    // 2. Bank up to MAX_CYCLES runs: play actively, then idle to game over.
    const t0 = Date.now();
    for (let cycle = 1; cycle <= MAX_CYCLES && Date.now() - t0 < BUDGET_MS; cycle++) {
      await clickStart(page);
      let s = await state(page);
      if (s.mode !== 'playing') { console.log(`  cycle ${cycle}: start failed mode=${s.mode}`); break; }
      // Active play: longer on later cycles so scores differ. Release the
      // mouse the instant the mode flips — a held click landing in game-over
      // mode restarts the run (click = restart by design) and would bank an
      // extra score mid-cycle.
      const playMs = 12000 + cycle * 6000;
      const tPlay = Date.now();
      while (Date.now() - tPlay < playMs) {
        s = await state(page);
        if (!s || s.mode !== 'playing') { await releaseAllKeys(page, held); break; }
        const tgt = nearestEnemy(s);
        if (tgt) await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
        await sleep(120);
      }
      await releaseAllKeys(page, held);
      // Idle to game over (max 150s).
      let go = null;
      for (let i = 0; i < 75; i++) {
        await sleep(2000);
        s = await state(page);
        if (!s) break;
        if (s.mode === 'gameover') { go = s; break; }
      }
      if (!go) { console.log(`  cycle ${cycle}: game over NOT reached in 150s idle`); R.cycles.push({ cycle, reached: false }); break; }
      const ls = await lsScores(page);
      // Record EVERY score ever banked: the run's own score (saveHighScore
      // runs at game over even when the score is immediately evicted by
      // the top-5 cap and never visible in any list snapshot) plus every
      // value ever seen in a list snapshot (a stray mid-cycle restart can
      // bank an extra score, and the cap check must count it).
      if (!R.allScoresSeen.includes(go.score)) R.allScoresSeen.push(go.score);
      for (const v of go.highScores) if (!R.allScoresSeen.includes(v)) R.allScoresSeen.push(v);
      const inList = go.highScores.includes(go.score);
      const evictedLegit = go.highScores.length === 5 && go.score <= Math.min(...go.highScores);
      R.cycles.push({ cycle, score: go.score, wave: go.wave, savedInState: inList, evictedLegit, savedInLs: Array.isArray(ls) && ls.includes(go.score), listAfter: go.highScores, lsAfter: ls });
      console.log(`  cycle ${cycle}: score=${go.score} wave=${go.wave} list=${JSON.stringify(go.highScores)} ls=${JSON.stringify(ls)} credits=${go.credits}`);
      step(`run ${cycle} score saved at game over`, (inList || evictedLegit) && (inList ? (Array.isArray(ls) && ls.includes(go.score)) : true), `score=${go.score} list=${JSON.stringify(go.highScores)}${evictedLegit ? ' (below top-5 threshold — correctly evicted by cap)' : ''}`);
      if (cycle < MAX_CYCLES) {
        // Refill credits if needed, then restart for the next cycle (R
        // spends a credit and starts immediately; the next loop iteration's
        // clickStart is then just a harmless shot in playing mode).
        if (go.credits <= 0) { await page.keyboard.press('KeyC'); await sleep(300); }
        await page.keyboard.press('KeyR'); await sleep(800);
        const ns = await state(page);
        if (ns.mode !== 'playing') { console.log(`  cycle ${cycle}: restart failed mode=${ns.mode}`); break; }
      }
    }

    // 3. Reload: the list must persist and stay sorted desc, capped at 5.
    const last = await state(page);
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    const afterReload = await state(page);
    const lsReload = await lsScores(page);
    R.reloadedList = { state: afterReload.highScores, ls: lsReload };
    const sortedDesc = (a) => a.every((v, i) => i === 0 || a[i - 1] >= v);
    step('high scores survive reload (load path)', JSON.stringify(afterReload.highScores) === JSON.stringify(lsReload) && afterReload.highScores.length > 0, `after reload state=${JSON.stringify(afterReload.highScores)} ls=${JSON.stringify(lsReload)}`);
    step('list stays sorted desc', sortedDesc(afterReload.highScores), JSON.stringify(afterReload.highScores));
    step('list capped at top 5', afterReload.highScores.length <= 5, `length=${afterReload.highScores.length} (distinct scores banked=${R.allScoresSeen.length})`);
    const savedCount = R.cycles.filter((c) => c.savedInState).length;
    if (R.allScoresSeen.length >= 6) {
      const allScores = [...R.allScoresSeen].sort((a, b) => b - a);
      step('6th score evicts the lowest (cap enforced)', JSON.stringify(afterReload.highScores) === JSON.stringify(allScores.slice(0, 5)), `expected top5 of ${JSON.stringify(allScores)} = ${JSON.stringify(allScores.slice(0, 5))} actual=${JSON.stringify(afterReload.highScores)}`);
    } else {
      R.steps.push({ name: '6th score evicts the lowest (cap enforced)', ok: null, detail: `NOT VERIFIED — only ${R.allScoresSeen.length} distinct scores banked in budget; cap logic (slice(0,5) in saveHighScore) still needs a 6-score session` });
      console.log(`SKIP 6th score evicts the lowest — only ${R.allScoresSeen.length} distinct scores banked in budget`);
    }
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok === true).length;
  const total = R.steps.filter((x) => x.ok !== null).length;
  console.log(`SAVE SUMMARY ${passed}/${total} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
