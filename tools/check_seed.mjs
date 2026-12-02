// check_seed.mjs — FASE 2: ?seed=N determinism + Threat Strip pre-roll truth.
// Claims under test (README + builder):
//  1. ?seed=123 repeats the opening: two loads with the same seed give the
//     same Wave-1 composition (+ positions) and the same pre-rolled Wave 2.
//  2. The Threat Strip never guesses: clearing Wave 1 spawns Wave 2 with
//     EXACTLY the kinds pre-rolled at Wave 1 (S.nextWave), in order.
//  3. A different seed (?seed=124) gives a different opening (seed drives RNG).
//  4. Unseeded loads diverge (live play is NOT deterministic).
// Caveat (code-read): the seeded RNG stream is shared with attract mode
// (updateAttract spawns + spitter fireT resets consume rng), so the opening
// repeats only if start happens before attract consumes extra stream —
// this script clicks start IMMEDIATELY after load and records dwell time.
// Usage: node22 tools/check_seed.mjs [port]   (default 8948)
// Writes qa-check-seed.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, sleep, nearestEnemy, driveBot, releaseAllKeys } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8948', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-check-seed.json');

const R = { probe: 'check-seed', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), runs: {} };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

async function loadSeeded(browser, seed) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const C = attachCollectors(page);
  const tLoad = Date.now();
  await page.goto(`http://127.0.0.1:${PORT}/index.html?seed=${seed}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
  // Start IMMEDIATELY: attract mode consumes the shared RNG stream.
  await page.mouse.click(640, 360);
  const dwellMs = Date.now() - tLoad;
  await sleep(120); // minimal delay: positions drift as enemies walk toward the Warden
  const s = await state(page);
  return { page, C, dwellMs, start: s };
}

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  try {
    // --- run A: ?seed=123 ---
    const A = await loadSeeded(browser, 123);
    Object.assign(R, { consoleErrors: [...A.C.consoleErrors], pageErrors: [...A.C.pageErrors], failedRequests: [...A.C.failedRequests], externalRequests: [...A.C.externalRequests] });
    R.runs.A = { seed: 123, dwellMs: A.dwellMs, mode: A.start?.mode, wave: A.start?.wave, kinds: (A.start?.enemies || []).map((e) => e.kind), pos: (A.start?.enemies || []).map((e) => [e.x, e.y]), nextWave: A.start?.nextWave, nextBoss: A.start?.nextBoss };
    console.log(`  A seed=123 dwell=${A.dwellMs}ms mode=${A.start?.mode} kinds=${JSON.stringify(R.runs.A.kinds)} nextWave=${JSON.stringify(R.runs.A.nextWave)}`);
    await A.page.close();

    // --- run B: ?seed=123 again ---
    const B = await loadSeeded(browser, 123);
    R.consoleErrors.push(...B.C.consoleErrors); R.pageErrors.push(...B.C.pageErrors); R.failedRequests.push(...B.C.failedRequests); R.externalRequests.push(...B.C.externalRequests);
    R.runs.B = { seed: 123, dwellMs: B.dwellMs, mode: B.start?.mode, wave: B.start?.wave, kinds: (B.start?.enemies || []).map((e) => e.kind), pos: (B.start?.enemies || []).map((e) => [e.x, e.y]), nextWave: B.start?.nextWave, nextBoss: B.start?.nextBoss };
    console.log(`  B seed=123 dwell=${B.dwellMs}ms mode=${B.start?.mode} kinds=${JSON.stringify(R.runs.B.kinds)} nextWave=${JSON.stringify(R.runs.B.nextWave)}`);

    step('?seed=123 repeats Wave-1 kinds (run A vs B)', JSON.stringify(R.runs.A.kinds) === JSON.stringify(R.runs.B.kinds), `A=${JSON.stringify(R.runs.A.kinds)} B=${JSON.stringify(R.runs.B.kinds)}`);
    // Positions are read ~120ms after start, so enemies have already walked
    // a few units toward the Warden; compare with a ±20u tolerance (max
    // walk in 120ms at 130 u/s is ~16u) instead of exact equality.
    const posDelta = Math.max(0, ...R.runs.A.pos.flatMap((p, i) => [Math.abs(p[0] - R.runs.B.pos[i][0]), Math.abs(p[1] - R.runs.B.pos[i][1])]));
    step('?seed=123 repeats Wave-1 spawn positions (within walk tolerance)', posDelta <= 20, `max |Δ| = ${posDelta}u over ${R.runs.A.pos.length} enemies (read ~120ms after start)`);
    step('?seed=123 repeats pre-rolled Wave 2 (run A vs B)', JSON.stringify(R.runs.A.nextWave) === JSON.stringify(R.runs.B.nextWave), `A=${JSON.stringify(R.runs.A.nextWave)} B=${JSON.stringify(R.runs.B.nextWave)}`);

    // --- force-clear Wave 1 on run B, check Wave-2 spawn == pre-roll ---
    const page = B.page;
    let cleared = false;
    const tClear = Date.now();
    while (Date.now() - tClear < 120000) {
      const s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') break;
      if (s.wave === 2) { cleared = true; break; }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      const tgt = nearestEnemy(s);
      if (tgt) await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    const w2 = await state(page);
    R.runs.B.wave2kinds = cleared ? (w2?.enemies || []).map((e) => e.kind) : null;
    R.runs.B.wave2wave = w2?.wave;
    console.log(`  B wave2 cleared=${cleared} kinds=${JSON.stringify(R.runs.B.wave2kinds)} preRoll=${JSON.stringify(R.runs.B.nextWave)}`);
    step('Wave-2 spawn == pre-rolled nextWave (kinds, in order)', cleared && JSON.stringify(R.runs.B.wave2kinds) === JSON.stringify(R.runs.B.nextWave), `spawned=${JSON.stringify(R.runs.B.wave2kinds)} preRoll=${JSON.stringify(R.runs.B.nextWave)}`);
    // Threat Strip preview = first 2 distinct kinds of the pre-roll.
    const distinct = [...new Set(R.runs.B.nextWave || [])].slice(0, 2);
    R.runs.B.stripPreview = distinct;
    step('Threat Strip preview = first 2 distinct pre-roll kinds', distinct.length > 0 && distinct.every((k) => (R.runs.B.wave2kinds || []).includes(k)), `strip would show ${JSON.stringify(distinct)} from pre-roll ${JSON.stringify(R.runs.B.nextWave)}`);
    await page.close();

    // --- run C: ?seed=124 (different seed must differ) ---
    const C = await loadSeeded(browser, 124);
    R.consoleErrors.push(...C.C.consoleErrors); R.pageErrors.push(...C.C.pageErrors); R.failedRequests.push(...C.C.failedRequests); R.externalRequests.push(...C.C.externalRequests);
    R.runs.C = { seed: 124, dwellMs: C.dwellMs, kinds: (C.start?.enemies || []).map((e) => e.kind), nextWave: C.start?.nextWave };
    console.log(`  C seed=124 kinds=${JSON.stringify(R.runs.C.kinds)} nextWave=${JSON.stringify(R.runs.C.nextWave)}`);
    step('?seed=124 differs from ?seed=123 (seed drives RNG)', JSON.stringify(R.runs.C.kinds) !== JSON.stringify(R.runs.A.kinds) || JSON.stringify(R.runs.C.nextWave) !== JSON.stringify(R.runs.A.nextWave), `C kinds=${JSON.stringify(R.runs.C.kinds)} vs A kinds=${JSON.stringify(R.runs.A.kinds)}`);
    await C.page.close();

    // --- runs D/E: unseeded (must diverge, or at least be reported) ---
    const D = await loadSeeded(browser, 'x'); // 'x' is not a number -> liveSeed random
    const E = await loadSeeded(browser, 'x');
    R.runs.D = { seed: null, kinds: (D.start?.enemies || []).map((e) => e.kind), nextWave: D.start?.nextWave };
    R.runs.E = { seed: null, kinds: (E.start?.enemies || []).map((e) => e.kind), nextWave: E.start?.nextWave };
    console.log(`  D unseeded kinds=${JSON.stringify(R.runs.D.kinds)} E unseeded kinds=${JSON.stringify(R.runs.E.kinds)}`);
    const unseededSame = JSON.stringify(R.runs.D.kinds) === JSON.stringify(R.runs.E.kinds) && JSON.stringify(R.runs.D.nextWave) === JSON.stringify(R.runs.E.nextWave);
    step('unseeded loads diverge (live play NOT deterministic)', !unseededSame, unseededSame ? 'D and E openings IDENTICAL by chance — re-run to confirm divergence' : `D=${JSON.stringify(R.runs.D.kinds)} E=${JSON.stringify(R.runs.E.kinds)}`);
    await D.page.close(); await E.page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`SEED SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
