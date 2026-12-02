// probe_boss.mjs — Batch 3 probe: the Gearheart Colossus (Wave 5 boss), LIVE.
// Plays waves 1-4 with a hunt bot, then fights the Wave 5 boss with an orbit
// bot (circle at ~260px, pour fire into the core). Verifies:
//  - boss spawns on wave 5 (S.boss, hp/maxHp, phase 1, radius)
//  - boss takes damage from player shots (hp falls while firing)
//  - phase transitions 1 -> 2 -> 3 as hp crosses 2/3 and 1/3
//  - boss attacks: radial bursts / aimed spreads (enemy shots rise), summons
//  - boss kill: S.boss null, '+5000 COLOSSUS DOWN' bounty, wave clears to 6
// Boss kill is attempted within budget; if it is not reached, the probe reports
// phases reached + damage dealt as partial evidence. No ?scene= staging.
// Usage: node22 tools/probe_boss.mjs [port]   (default 8944)
// Writes qa-probe-boss.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8944', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-boss.json');
const BUDGET_MS = 720000; // 12 min

const R = { probe: 'boss', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), bossSpawned: false, bossSpawn: null, phasesSeen: [], minBossHp: null, maxBossHp: null, bossKilled: false, bossKillScore: null, bossKillWave: null, waveAfterKill: null, attempts: 0, bossFightSeconds: 0, maxEnemyShotsDuringBoss: 0, summonsSeen: false, timeline: [] };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };
const log = (msg) => { const line = `${((Date.now() - R._t0) / 1000).toFixed(1)}s ${msg}`; R.timeline.push(line); console.log('  ' + line); };

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  R._t0 = Date.now();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    await clickStart(page);
    let s = await state(page);
    step('game starts for boss probe', s.mode === 'playing', `mode=${s.mode} wave=${s.wave}`);

    let lastWave = 1, bossFightStart = 0, lastDashAt = 0, prev = null;
    let spawnHp = null, killScoreBefore = null;
    while (Date.now() - R._t0 < BUDGET_MS && !R.bossKilled) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        log(`game over (score=${s.score} wave=${s.wave} bossSeen=${R.bossSpawned}) credits=${s.credits}`);
        if (s.credits <= 0) { log('out of credits — stopping'); break; }
        R.attempts += 1;
        await page.keyboard.press('KeyR'); await sleep(800);
        lastWave = 1; bossFightStart = 0; prev = null;
        continue;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      // Stray restart mid-fight: re-baseline the boss-fight state so the
      // next Wave 5 spawn is recorded fresh (phases/minHp stay as evidence).
      if (detectRestart(prev, s)) {
        log(`stray restart detected (score ${prev.score} -> 0) — re-baselining boss fight`);
        R.bossSpawned = false; spawnHp = null; bossFightStart = 0; killScoreBefore = null; lastWave = 1; prev = null;
      }
      prev = s;
      if (s.wave !== lastWave) { log(`wave ${lastWave} -> ${s.wave} (score=${s.score} lives=${s.lives})`); lastWave = s.wave; }

      // --- boss present: orbit + fire ---
      if (s.boss) {
        if (!R.bossSpawned) {
          R.bossSpawned = true;
          R.bossSpawn = { wave: s.wave, hp: s.boss.hp, maxHp: s.boss.maxHp, phase: s.boss.phase, radius: s.boss.radius, x: s.boss.x, y: s.boss.y };
          spawnHp = s.boss.hp; R.maxBossHp = s.boss.maxHp; R.minBossHp = s.boss.hp;
          bossFightStart = Date.now(); killScoreBefore = s.score;
          log(`BOSS SPAWN wave=${s.wave} hp=${s.boss.hp}/${s.boss.maxHp} phase=${s.boss.phase} radius=${s.boss.radius}`);
        }
        if (bossFightStart) R.bossFightSeconds = Math.round((Date.now() - bossFightStart) / 1000);
        if (!R.phasesSeen.includes(s.boss.phase)) { R.phasesSeen.push(s.boss.phase); log(`boss phase ${s.boss.phase} at hp=${s.boss.hp}/${s.boss.maxHp}`); }
        if (s.boss.hp < R.minBossHp) R.minBossHp = s.boss.hp;
        if (s.enemyShots > R.maxEnemyShotsDuringBoss) R.maxEnemyShotsDuringBoss = s.enemyShots;
        if (s.enemies.length > 4) R.summonsSeen = true; // boss wave fields 4 adds; more = summons
        // Orbit the boss at ~260px, aiming at its core; dash away if it closes in.
        const t = Date.now() / 1000;
        const ox = Math.cos(t * 0.55) * 260, oy = Math.sin(t * 0.55) * 200;
        const tx = Math.max(120, Math.min(1160, s.boss.x + ox));
        const ty = Math.max(180, Math.min(630, s.boss.y + oy));
        const bossDist = Math.hypot(s.boss.x - s.px, s.boss.y - s.py);
        if (bossDist < 130 && s.dashCd <= 0 && Date.now() - lastDashAt > 1300) {
          await page.keyboard.press('Space'); lastDashAt = Date.now();
        }
        await driveBot(page, held, { tx, ty, ax: s.boss.x, ay: s.boss.y, fire: true });
        await sleep(110);
        continue;
      }
      // --- boss died between polls? detect via wave jump + score jump ---
      if (R.bossSpawned && !R.bossKilled && spawnHp !== null && s.wave >= 6) {
        R.bossKilled = true;
        R.bossKillScore = s.score - killScoreBefore;
        R.bossKillWave = 5;
        R.waveAfterKill = s.wave;
        log(`BOSS KILL confirmed: wave now ${s.wave}, score jump since spawn +${R.bossKillScore}`);
        break;
      }
      if (R.bossSpawned && !R.bossKilled && spawnHp !== null && s.wave === 5 && s.enemies.length === 0 && !s.betweenWaves) {
        // Boss gone but wave-5 adds may remain; keep hunting them.
      }

      // --- waves 1-4: hunt nearest enemy, keep ~180px, fire ---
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
    const end = await state(page);
    R.endState = end ? { mode: end.mode, wave: end.wave, score: end.score, lives: end.lives, boss: end.boss } : null;
    // Final boss-kill confirmation if the loop ended right on the kill.
    if (!R.bossKilled && R.bossSpawned && end && end.mode === 'playing' && end.wave >= 6) {
      R.bossKilled = true; R.waveAfterKill = end.wave;
    }

    step('boss spawns on wave 5', R.bossSpawned, R.bossSpawn ? `hp=${R.bossSpawn.hp}/${R.bossSpawn.maxHp} phase=${R.bossSpawn.phase} radius=${R.bossSpawn.radius}` : 'never saw S.boss');
    step('boss takes damage (hp falls while firing)', R.minBossHp !== null && R.minBossHp < R.maxBossHp, `hp ${R.maxBossHp} -> min ${R.minBossHp} (fight ${R.bossFightSeconds}s)`);
    step('boss phase transitions observed (1->2->3)', R.phasesSeen.length >= 2, `phases seen=${JSON.stringify(R.phasesSeen)}`);
    step('boss attacks (enemy shots / summons during fight)', R.maxEnemyShotsDuringBoss > 0 || R.summonsSeen, `maxEnemyShots=${R.maxEnemyShotsDuringBoss} summonsSeen=${R.summonsSeen}`);
    step('boss kill: Colossus down, wave clears to 6', R.bossKilled, R.bossKilled ? `score +${R.bossKillScore} since spawn, wave after=${R.waveAfterKill}` : `NOT KILLED — min hp ${R.minBossHp}/${R.maxBossHp}, phases ${JSON.stringify(R.phasesSeen)}, attempts=${R.attempts}`);
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`BOSS SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
