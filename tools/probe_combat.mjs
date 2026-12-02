// probe_combat.mjs — Batch 3 probe: core combat on the LIVE game.
// Verifies, with real input only (click / WASD / Space / Shift / mouse / R / G):
// start, movement, shooting + kills, dash, parry, player hit, warden damage,
// wave clear, R restart, field guide toggle, live game over, R from game over,
// high-score save. No ?scene= staging.
// Usage: node22 tools/probe_combat.mjs [port]   (default 8941)
// Writes qa-probe-combat.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { WORKDIR, serve, launchBrowser, attachCollectors, state, openGame, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8941', 10);
const REPORT = path.join(WORKDIR, 'repo-v25', 'sessions', 'probe-logs', 'qa-probe-combat.json');

const R = { probe: 'combat', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString() };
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
    await sleep(1200);
    const s0 = await state(page);
    step('page loads, state exposed', !!s0 && s0.mode === 'attract', JSON.stringify(s0 && { mode: s0.mode, wave: s0.wave, lives: s0.lives, credits: s0.credits, enemies: s0.enemies.length }));

    // START
    await clickStart(page);
    const s1 = await state(page);
    step('game starts on click', s1.mode === 'playing', `mode=${s1.mode} wave=${s1.wave} enemies=${s1.enemies.length}`);

    // WASD — each key must move the player on its axis
    const moves = {};
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      const b = await state(page);
      await page.keyboard.down(key); await sleep(600); await page.keyboard.up(key);
      const a = await state(page);
      moves[key] = { dx: a.px - b.px, dy: a.py - b.py, moved: a.px !== b.px || a.py !== b.py };
    }
    step('WASD moves player (4 dirs)', Object.values(moves).every((m) => m.moved), JSON.stringify(moves));

    // DASH — Space runs tryDash (sets dashCd=1.1s, dashT=0.18s). The VM is slow
    // and rAF runs in bursts, so a 0.18s dashT window is routinely missed by
    // polling; dashCd is the deterministic proof (only tryDash writes it),
    // corroborated by displacement or a caught dashT>0 sample.
    const d0 = await state(page);
    const lives0 = d0.lives;
    await page.keyboard.press('Space');
    let maxDashT = -1, sawDashCd = false, maxDashDisp = 0, respawned = false;
    for (let i = 0; i < 40; i++) {
      await sleep(20);
      const d = await state(page);
      if (!d) break;
      if (d.dashT > maxDashT) maxDashT = d.dashT;
      if (d.dashCd > 0) sawDashCd = true;
      if (d.lives < lives0) respawned = true; // respawn teleport must not count as dash movement
      if (!respawned) maxDashDisp = Math.max(maxDashDisp, Math.hypot(d.px - d0.px, d.py - d0.py));
      if (sawDashCd && (maxDashT > 0 || maxDashDisp > 100)) break;
    }
    await sleep(300);
    const d1 = await state(page);
    step('dash fires (dashCd set, player displaces)', sawDashCd && (maxDashT > 0 || maxDashDisp > 100), `maxDashT=${maxDashT} dashCdSeen=${sawDashCd} maxDisplacement=${Math.round(maxDashDisp)}px respawned=${respawned} pos ${d0.px},${d0.py} -> ${d1.px},${d1.py}`);

    // PARRY — Shift runs tryParry (parryT=0.28s, parryCd=1.5s). parryCd is the
    // deterministic proof (only tryParry writes it); maxParryT is corroboration.
    await page.keyboard.press('ShiftLeft');
    let maxParryT = -1, sawParryCd = false;
    for (let i = 0; i < 40; i++) {
      await sleep(20);
      const p = await state(page);
      if (!p) break;
      if (p.parryT > maxParryT) maxParryT = p.parryT;
      if (p.parryCd > 0) sawParryCd = true;
      if (sawParryCd && maxParryT > 0) break;
    }
    step('parry fires (parryCd set, parry window seen)', sawParryCd && maxParryT > 0, `maxParryT=${maxParryT} parryCdSeen=${sawParryCd}`);

    // SHOOT + KILL — aim at nearest enemy, hold fire until a kill lands.
    // Baseline is taken AFTER the dash test: the dash shockwave may already
    // have killed a swarm (score/waveKills > 0), so compare RELATIVE to it.
    // A stray restart mid-loop re-baselines (see probe_common.detectRestart).
    let killed = false, shotSeen = false, killDetail = '';
    let shoot0 = await state(page);
    let prevShoot = shoot0;
    const tShoot = Date.now();
    while (Date.now() - tShoot < 60000) {
      const s = await state(page);
      if (!s || s.mode !== 'playing') break;
      if (detectRestart(prevShoot, s)) { shoot0 = s; console.log('  (stray restart during shoot phase — re-baselined)'); }
      prevShoot = s;
      if (s.shots > 0) shotSeen = true;
      if (s.waveKills > shoot0.waveKills || s.score > shoot0.score) { killed = true; killDetail = `score ${shoot0.score}->${s.score} waveKills ${shoot0.waveKills}->${s.waveKills} grazeKills=${s.grazeKills}`; break; }
      const tgt = nearestEnemy(s);
      if (!tgt) { await sleep(150); continue; }
      await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
      await sleep(120);
    }
    await releaseAllKeys(page, held);
    step('click-hold shoots and kills (score rises)', shotSeen && killed, killDetail || 'no kill in 60s');
    R.killDetail = killDetail;

    // ACTIVE PLAY ~45s: hunt nearest enemy, watch player-hit + warden damage
    let sawPlayerHit = false, sawWardenDamage = false, sawInvuln = false;
    let ap0 = await state(page);
    let prevAp = ap0;
    const tPlay = Date.now();
    while (Date.now() - tPlay < 45000) {
      const s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') break;
      if (detectRestart(prevAp, s)) { ap0 = s; console.log('  (stray restart during active play — re-baselined)'); }
      prevAp = s;
      if (s.php < 3 || s.lives < ap0.lives) sawPlayerHit = true;
      if (s.wardenHp < 100) sawWardenDamage = true;
      if (s.invulnT > 0) sawInvuln = true;
      if (s.wave > ap0.wave) break; // wave cleared already — enough evidence
      const tgt = nearestEnemy(s);
      if (tgt) await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
      else await driveBot(page, held, { tx: 640, ty: 405, ax: 640, ay: 300, fire: false });
      await sleep(120);
    }
    await releaseAllKeys(page, held);
    const ap1 = await state(page);
    step('player takes a hit (hp/lives drop or invuln seen)', sawPlayerHit || sawInvuln, `php ${ap0.php}->${ap1.php} lives ${ap0.lives}->${ap1.lives} invulnSeen=${sawInvuln}`);
    step('warden takes damage (hp < 100)', sawWardenDamage, `wardenHp ${ap0.wardenHp} -> ${ap1.wardenHp}`);
    step('score/wave progress during active play', ap1.score > ap0.score || ap1.wave > ap0.wave, `score ${ap0.score}->${ap1.score} wave ${ap0.wave}->${ap1.wave} waveKills=${ap1.waveKills}/${ap1.waveTotal}`);
    R.activePlay = { before: ap0, after: ap1 };

    // WAVE CLEAR — keep hunting until wave increments (max 90s)
    let cleared = false;
    if (ap1.mode === 'playing' && ap1.wave === ap0.wave) {
      const tClear = Date.now();
      let prevWc = ap1;
      while (Date.now() - tClear < 90000) {
        const s = await state(page);
        if (!s || s.mode !== 'playing') break;
        if (detectRestart(prevWc, s)) { ap1 = s; console.log('  (stray restart during wave-clear hunt — re-baselined)'); }
        prevWc = s;
        if (s.wave > ap1.wave) { cleared = true; break; }
        const tgt = nearestEnemy(s);
        if (tgt) await driveBot(page, held, { tx: tgt.x, ty: tgt.y, ax: tgt.x, ay: tgt.y, fire: true });
        await sleep(120);
      }
      await releaseAllKeys(page, held);
    } else cleared = ap1.wave > ap0.wave;
    const wc = await state(page);
    step('wave clears and next wave starts', cleared, `wave now=${wc.wave} score=${wc.score} hazard=${wc.hazard}`);
    R.waveClear = { cleared, wave: wc.wave };

    // FIELD GUIDE — G toggles guideOpen on/off
    await page.keyboard.press('KeyG'); await sleep(400);
    const g1 = await state(page);
    await page.keyboard.press('KeyG'); await sleep(400);
    const g2 = await state(page);
    step('G toggles field guide', g1.guideOpen === true && g2.guideOpen === false, `guideOpen ${g1.guideOpen} -> ${g2.guideOpen}`);

    // R RESTART mid-game
    const r0 = await state(page);
    await page.keyboard.press('KeyR'); await sleep(600);
    const r1 = await state(page);
    step('R restarts mid-game', r1.mode === 'playing' && r1.score === 0 && r1.wave === 1, `score ${r0.score}->${r1.score} wave ${r0.wave}->${r1.wave}`);

    // LIVE GAME OVER — idle up to 240s (no input); enemies + hazard kill player/warden
    let go = null;
    for (let i = 0; i < 120; i++) {
      await sleep(2000);
      const s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') { go = s; break; }
      if (i % 20 === 19) console.log(`  idle ${((i + 1) * 2)}s mode=${s.mode} lives=${s.lives} php=${s.php} wardenHp=${Math.round(s.wardenHp)} wave=${s.wave}`);
    }
    if (go) {
      step('live game over reached by idling', true, `score=${go.score} wave=${go.wave} lives=${go.lives} credits=${go.credits} highScores=${JSON.stringify(go.highScores)}`);
      R.gameOver = go;
      // High score saved?
      step('final score saved to high scores', go.highScores.includes(go.score), `highScores=${JSON.stringify(go.highScores)} score=${go.score}`);
      // R from live game over (no reload), credit spent
      const urlBefore = page.url();
      await page.keyboard.press('KeyR'); await sleep(1000);
      const after = await state(page);
      step('R restarts from live game over, credit spent', after.mode === 'playing' && page.url() === urlBefore && after.credits === go.credits - 1, `mode=${after.mode} credits ${go.credits}->${after.credits} score=${after.score}`);
      R.afterRestart = after;
    } else {
      const last = await state(page);
      step('live game over reached by idling', false, `NOT REACHED in 240s; last=${JSON.stringify({ mode: last?.mode, lives: last?.lives, php: last?.php, wardenHp: last?.wardenHp, wave: last?.wave })}`);
    }
    Object.assign(R, C);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((s) => s.ok).length;
  console.log(`COMBAT SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
