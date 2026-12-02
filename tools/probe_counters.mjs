// probe_counters.mjs — Batch 3 probe: all 7 enemy counters, LIVE.
// Each clockwork kind has exactly one counter method (counterMatrix.js):
//   swarm -> PULSE (dash shockwave) | dasher -> GRAZE (kill inside ring)
//   spitter -> PARRY (reflect its spit) | ironclad -> DASH (kill mid-dash)
//   shielder -> FLANK (shoot it in the back) | sniper -> RUSH (kill mid-dash)
//   bomber -> RANGE (kill from >260px)
// The probe hunts each missing kind with its own tactic, driven by real input.
// Kinds unlock by wave (1: swarm/dasher, 2: +spitter, 3: +ironclad/shielder,
// 4+: +sniper/bomber), so the probe must play through waves 1-4+.
// Counters reset on restart, so results are reported BOTH cumulative across
// runs and best-single-run. No ?scene= staging.
// Usage: node22 tools/probe_counters.mjs [port]   (default 8943)
// Writes qa-probe-counters.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, mergeCounters, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8943', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-counters.json');
const BUDGET_MS = 720000; // 12 min
const KINDS = ['swarm', 'dasher', 'spitter', 'ironclad', 'shielder', 'sniper', 'bomber'];
const WARDEN = { x: 640, y: 405 };

const R = { probe: 'counters', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), cumulative: {}, bestSingleRun: {}, achievedCumulative: [], achievedSingleRun: [], runs: [], spawnedKinds: [] };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };
const allDone = (map) => KINDS.every((k) => (map[k] || 0) > 0);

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
    step('game starts for counters probe', s.mode === 'playing', `mode=${s.mode} wave=${s.wave}`);

    const t0 = Date.now();
    let lastParryAt = 0, lastDashAt = 0, prev = null;
    const bankRun = (endState) => {
      mergeCounters(R.cumulative, endState.counterKills);
      for (const k of KINDS) R.bestSingleRun[k] = Math.max(R.bestSingleRun[k] || 0, endState.counterKills[k] || 0);
      R.runs.push({ score: endState.score, wave: endState.wave, counterKills: endState.counterKills, grazeKills: endState.grazeKills });
      console.log(`  run banked: ${JSON.stringify(endState.counterKills)} cumulative=${JSON.stringify(R.cumulative)}`);
    };

    while (Date.now() - t0 < BUDGET_MS && !allDone(R.cumulative)) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        bankRun(s);
        if (allDone(R.cumulative)) break;
        // Refill credits (C works in game-over mode) so the probe can use
        // its full 10-min budget across many runs — without it only 4 runs
        // fit in 3 credits and wave 4+ (sniper/bomber) is never reached.
        if (s.credits <= 0) { await page.keyboard.press('KeyC'); await sleep(300); }
        await page.keyboard.press('KeyR'); await sleep(800);
        prev = null;
        continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      // Stray restart (click landing in game-over mode): the lost run's
      // counters never saw a game-over poll — bank the previous snapshot.
      if (detectRestart(prev, s)) {
        bankRun(prev);
        console.log(`  stray restart detected — banked lost run before continuing`);
        prev = null;
      }
      prev = s;
      // Diagnosis: which kinds ever SPAWNED (vs counter failed on a kind
      // that was present). Distinguishes "never reached wave 4" from "the
      // counter mechanic itself failed".
      for (const e of s.enemies || []) if (!R.spawnedKinds.includes(e.kind)) R.spawnedKinds.push(e.kind);
      const missing = KINDS.filter((k) => !(R.cumulative[k] || 0) && !(s.counterKills[k] || 0));
      const done = KINDS.filter((k) => (R.cumulative[k] || 0) || (s.counterKills[k] || 0));
      if (done.length && R.achievedCumulative.length !== done.length) {
        R.achievedCumulative = done;
        console.log(`  counters so far: ${JSON.stringify({ ...R.cumulative, ...s.counterKills })} wave=${s.wave} score=${s.score}`);
      }

      // --- pick target: nearest enemy of a still-missing kind ---
      let tactic = null, tgt = null;
      for (const k of missing) {
        const e = nearestEnemy(s, [k]);
        if (e) { tgt = e; tactic = k; break; }
      }
      if (!tgt) {
        // No missing kind on screen: survival-first hunt (probe_sniper
        // pattern — it reached wave 5 in 5 straight runs) at done kinds
        // to advance the wave: keep 130px, fire only past 60px, never
        // charge into the pack. The old branch charged the nearest done
        // kind and bled lives in wave 3.
        const doneKinds = KINDS.filter((k) => (R.cumulative[k] || 0) || (s.counterKills[k] || 0));
        const e = nearestEnemy(s, doneKinds.length ? doneKinds : null);
        if (e) {
          const keep = e.dist < 130 ? { x: s.px + (s.px - e.x), y: s.py + (s.py - e.y) } : { x: e.x, y: e.y };
          await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: e.x, ay: e.y, fire: e.dist > 60 });
        } else await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false });
        await sleep(120);
        continue;
      }

      // Kite guard (stand-off tactics only): a NON-target enemy within
      // 70px means the pack is mobbing the bot while it fixates — back
      // away this tick instead of tunnelling (v2.1 runs 1-2: 25+ runs,
      // most dead in wave 3 this way). Swarm/dasher WANT closeness.
      const mob = nearestEnemy(s);
      if (mob && mob.id !== tgt.id && mob.dist < 70 && !['swarm', 'dasher'].includes(tactic)) {
        const away = { x: s.px + (s.px - mob.x), y: s.py + (s.py - mob.y) };
        await driveBot(page, held, { tx: Math.max(120, Math.min(1160, away.x)), ty: Math.max(180, Math.min(630, away.y)), ax: tgt.x, ay: tgt.y, fire: false });
        await sleep(110);
        continue;
      }

      const now = Date.now();
      switch (tactic) {
        case 'swarm': { // PULSE: dash shockwave kills swarm within 130px
          if (tgt.dist < 110 && s.dashCd <= 0 && now - lastDashAt > 1300) {
            await page.keyboard.press('Space'); lastDashAt = now;
          }
          await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: false });
          break;
        }
        case 'dasher': { // GRAZE: kill inside the 110px ring
          const fire = tgt.dist < 140;
          await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire });
          break;
        }
        case 'spitter': { // PARRY: reflect its spit back (40 dmg = one-shot)
          // Stand ~250px off, wait for an enemy shot to close in, then Shift.
          const incoming = (s.enemyShotsPos || []).map((p) => ({ ...p, d: Math.hypot(p.x - s.px, p.y - s.py) })).sort((a, b) => a.d - b.d)[0];
          if (incoming && incoming.d < 150 && s.parryCd <= 0 && now - lastParryAt > 1700) {
            await page.keyboard.press('ShiftLeft'); lastParryAt = now;
            console.log(`  parry attempt: shot ${Math.round(incoming.d)}px away, spitter at ${tgt.dist}px`);
          }
          // Keep mid-range from the spitter so its spit travels to us.
          const keep = tgt.dist < 200 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
          await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: false });
          break;
        }
        case 'ironclad': { // DASH: whittle, then kill with a shot mid-dash.
          // Kill window: ironclad 30hp = shockwave 10 + one mid-dash shot 20.
          // The killing shot must LAND while dashT > 0 (0.18s window,
          // killMethodFor in gameLoop.js), so the approach is made WITHOUT
          // firing — fireCd drains to 0, and the shot held after the dash
          // fires on the next frame and lands ~0.14s into the dash at <80px.
          // Firing during the approach overshoots the whittle (in-flight
          // shots kill it as 'shot').
          const killHp = 30;
          if (tgt.hp > killHp) {
            // Whittle from ~200px (armour halves shot dmg on ironclad: 10/hit).
            const keep = tgt.dist < 170 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
            await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: true });
          } else {
            if (tgt.dist < 80 && s.dashCd <= 0 && now - lastDashAt > 1300) {
              await page.keyboard.press('Space'); lastDashAt = now;
            }
            const justDashed = now - lastDashAt < 400;
            await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: justDashed });
          }
          break;
        }
        case 'sniper': { // RUSH: single-shot whittle + (10,30] dash window.
          // Ported from probe_sniper.mjs (proven 3/3 there): the old shared
          // branch used killHp 20 + continuous fire, which overshoots the
          // whittle (43 -> 23 -> 3 between polls) so the dash window was
          // never observed — sniper stayed 0x in v2.0 and v2.1 run 1.
          // Window is (10,30]: the shockwave itself does 10, so hp 23 dies
          // to shockwave 10 + mid-dash shot 20. hp <= 10 must NOT be dashed
          // (shockwave alone would kill as 'dash', not 'rush').
          if (tgt.hp > 30) {
            const keep = tgt.dist < 170 ? { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) } : { x: tgt.x, y: tgt.y };
            await driveBot(page, held, { tx: Math.max(120, Math.min(1160, keep.x)), ty: Math.max(180, Math.min(630, keep.y)), ax: tgt.x, ay: tgt.y, fire: false });
            const hpBefore = tgt.hp;
            await page.mouse.down(); await sleep(60); await page.mouse.up();
            for (let w = 0; w < 6; w++) {
              await sleep(100);
              const s2 = await state(page);
              if (!s2 || s2.mode !== 'playing') break;
              const sn2 = (s2.enemies || []).find((e) => e.id === tgt.id);
              if (!sn2 || sn2.hp !== hpBefore) break;
            }
          } else if (tgt.hp > 10) {
            if (tgt.dist < 80 && s.dashCd <= 0 && now - lastDashAt > 1300) {
              await page.keyboard.press('Space'); lastDashAt = now;
            }
            const justDashed = now - lastDashAt < 400;
            await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: justDashed });
          } else {
            await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
          }
          break;
        }
        case 'shielder': { // FLANK: shoot it in the back (from beyond it, away from Warden)
          const dx = tgt.x - WARDEN.x, dy = tgt.y - WARDEN.y;
          const len = Math.hypot(dx, dy) || 1;
          const fx = tgt.x + (dx / len) * 130, fy = tgt.y + (dy / len) * 130;
          const atFlank = Math.hypot(fx - s.px, fy - s.py) < 70;
          await driveBot(page, held, { tx: Math.max(120, Math.min(1160, fx)), ty: Math.max(180, Math.min(630, fy)), ax: tgt.x, ay: tgt.y, fire: atFlank });
          break;
        }
        case 'bomber': { // RANGE: judged at HIT time (dist > 260 when the
          // killing shot lands, killMethodFor in gameLoop.js). The old
          // tactic fired continuously from ~280px while standing still —
          // the bomber closes ~30px during the 0.44s flight, so the kill
          // landed at <260 ('shot', not 'range'). Single shots from >320px
          // + kiting back between shots keeps the landing distance above
          // the line; one shot per cycle, wait for it to land first.
          if (tgt.dist < 320) {
            const away = { x: s.px + (s.px - tgt.x), y: s.py + (s.py - tgt.y) };
            await driveBot(page, held, { tx: Math.max(120, Math.min(1160, away.x)), ty: Math.max(180, Math.min(630, away.y)), ax: tgt.x, ay: tgt.y, fire: false });
          } else {
            await driveBot(page, held, { tx: s.px, ty: s.py, ax: tgt.x, ay: tgt.y, fire: false });
            const hpBefore = tgt.hp;
            await page.mouse.down(); await sleep(60); await page.mouse.up();
            for (let w = 0; w < 8; w++) {
              await sleep(100);
              const s2 = await state(page);
              if (!s2 || s2.mode !== 'playing') break;
              const b2 = (s2.enemies || []).find((e) => e.id === tgt.id);
              if (!b2 || b2.hp !== hpBefore) break;
            }
          }
          break;
        }
        default: break;
      }
      await sleep(110);
    }
    await releaseAllKeys(page, held);
    const end = await state(page);
    if (end && end.mode === 'playing') bankRun(end);
    R.achievedCumulative = KINDS.filter((k) => (R.cumulative[k] || 0) > 0);
    R.achievedSingleRun = KINDS.filter((k) => (R.bestSingleRun[k] || 0) > 0);

    for (const k of KINDS) {
      step(`counter ${k.toUpperCase()} lands`, (R.cumulative[k] || 0) > 0, `cumulative=${R.cumulative[k] || 0} bestSingleRun=${R.bestSingleRun[k] || 0}`);
    }
    step('all 7 counters in one run', allDone(R.bestSingleRun), `bestSingleRun=${JSON.stringify(R.bestSingleRun)}`);
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`COUNTERS SUMMARY ${passed}/${R.steps.length} steps passed; cumulative=${JSON.stringify(R.cumulative)}; spawnedKinds=${JSON.stringify(R.spawnedKinds)}; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
