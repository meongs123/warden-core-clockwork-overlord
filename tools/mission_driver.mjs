// mission_driver.mjs — Batch 3: full live playthrough + the 4 NARRATIVE shots.
// Plays the REAL game from attract to Wave 5 (boss) and on to Game Over:
//  - active hunt bot through waves 1-4, orbit bot on the Wave 5 boss
//    (dives onto swarm/dasher adds while the cover still needs a graze)
//  - once the boss has been seen (and shots 01+03 taken), goes passive:
//    no input, the siege finishes the run, game over arrives live
//  - captures the 4 NARRATIVE screenshots from REAL play into repo/screenshots/:
//      01-cover-combat.jpg  (COVER: Wave 5 boss + GRAZE ACTIVE — a GRAZE
//                            floater visible, or multiplier >= x4, or a graze
//                            kill landed during the boss fight)
//      02-field-guide.jpg   (G overlay open mid-game, fixed UI)
//      03-boss-wave.jpg     (v2.2: the SIEGE BROKEN climax — WAVE 5 VICTORY
//                            +5,000 banner live after the boss kill; safety net:
//                            a phase>=2 shot when the boss is near death,
//                            re-taken by the victory moment if it lands)
//      04-gameover-scores.jpg (game over + high scores, the loss)
//  - WIN shot: the game is endless (no victory state in gameLoop.js); if a
//    victory mode ever appears after the boss kill it is captured to the
//    workdir as qa-win-shot.png — otherwise its absence is recorded.
//  - 768x480 viewport check (separate page, own screenshot to workdir)
//  - cover downscaled to 300px wide (PIL) for the judge-view readability check
// No ?scene= staging anywhere. No submit/bundle/kit-check.
// Usage: node22 tools/mission_driver.mjs [port]   (default 8945)
// Writes qa-mission-report.json in the workdir.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WORKDIR, SHOT_DIR, serve, launchBrowser, attachCollectors, state, clickStart, sleep, nearestEnemy, driveBot, releaseAllKeys, saveShot, detectRestart } from './probe_common.mjs';

const PORT = parseInt(process.argv[2] || '8945', 10);
const REPORT = path.join(WORKDIR, 'qa-mission-report.json');
const BUDGET_MS = 900000; // 15 min
const PY = '/home/hatch/workspace/tools/playwright-venv/bin/python';

const R = { probe: 'mission', steps: [], consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [], startedAt: new Date().toISOString(), timeline: [], shots: {}, checks768: null, cover300: null };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };
const log = (msg) => { const line = `${((Date.now() - R._t0) / 1000).toFixed(1)}s ${msg}`; R.timeline.push(line); console.log('  ' + line); };
// C2: a boss-name floater (spawn banner / kill floater) must never be live
// in the cover frame — the loop simply defers the capture until it expires
// (floater lifetime 1.4s); the graze signal (multiplier / grazeKills) lasts
// longer than the floater, so the moment survives the wait.
const bossNameFloaterLive = (st) => (st.floaters || []).some((f) => f.includes('GEARHEART') || f.includes('COLOSSUS'));

(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const held = new Set();
  R._t0 = Date.now();
  const C_ALL = { consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [] };
  const mergeC = (c) => { C_ALL.consoleErrors.push(...c.consoleErrors); C_ALL.pageErrors.push(...c.pageErrors); C_ALL.failedRequests.push(...c.failedRequests); C_ALL.externalRequests.push(...c.externalRequests); };
  try {
    // ---------- main playthrough page (1280x720) ----------
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const C = attachCollectors(page);
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    await clickStart(page);
    let s = await state(page);
    step('mission starts', s.mode === 'playing', `wave=${s.wave} score=${s.score}`);
    log(`run started wave=${s.wave}`);

    let lastWave = 1, bossSeen = false, bossKilled = false, passive = false;
    let shot01 = false, shot01Deluxe = false, shot01Composed = false, shot02 = false, shot03 = false, shot03Victory = false;
    let bossRetries = 0; // re-attempts at the boss fight when a shot is still missing (max 2)
    let lastDashAt = 0, spawnGrazeKills = 0, victoryChecked = false, prev = null;
    R.victoryState = null; R.winShot = null;
    while (Date.now() - R._t0 < BUDGET_MS) {
      s = await state(page);
      if (!s) break;
      if (s.mode === 'gameover') {
        // Boss not yet documented and credits remain: restart and try again
        // (the mission is wave 5 -> game over, not "die in wave 3").
        if (!bossSeen && s.credits > 0) {
          log(`GAME OVER before boss (score=${s.score} wave=${s.wave}) — restarting on credit (${s.credits} left)`);
          bossSeen = false; spawnGrazeKills = 0; lastWave = 1;
          await page.keyboard.press('KeyR'); await sleep(800);
          continue;
        }
        // Boss fight lost with a shot still missing (cover or victory) and
        // credits remain: one more attempt at the boss (max 2 retries).
        // Banked shots stay banked; only the missing ones are re-hunted.
        if (bossSeen && (!shot01 || !shot03Victory) && s.credits > 0 && bossRetries < 2) {
          bossRetries++;
          log(`GAME OVER in boss fight (score=${s.score} wave=${s.wave}) with shot01=${shot01} shot03Victory=${shot03Victory} — retry ${bossRetries}/2 on credit (${s.credits} left)`);
          bossSeen = false; bossKilled = false; passive = false; spawnGrazeKills = 0; lastWave = 1;
          await page.keyboard.press('KeyR'); await sleep(800);
          continue;
        }
        log(`GAME OVER score=${s.score} wave=${s.wave} lives=${s.lives} credits=${s.credits} highScores=${JSON.stringify(s.highScores)}`);
        await sleep(900);
        const sh = await saveShot(page, path.join(SHOT_DIR, '04-gameover-scores'));
        R.shots['04-gameover-scores'] = sh;
        log(`shot 04-gameover-scores: ${sh.file} ${sh.bytes} bytes`);
        break;
      }
      if (s.mode !== 'playing') { await sleep(200); continue; }
      // Stray restart (click landing in game-over mode): re-baseline the
      // boss-fight state; already-taken shots stay taken.
      if (detectRestart(prev, s)) {
        log(`stray restart detected (score ${prev.score} -> 0) — re-baselining`);
        if (bossSeen) { bossSeen = false; spawnGrazeKills = 0; }
        lastWave = 1; prev = null;
      }
      prev = s;
      if (s.wave !== lastWave) { log(`wave ${lastWave} -> ${s.wave} score=${s.score} lives=${s.lives} wardenHp=${Math.round(s.wardenHp)}`); lastWave = s.wave; }

      // --- shot 02: field guide open mid-game (early, waves 1-4) ---
      if (!shot02 && s.score >= 200 && s.enemies.length >= 3 && !s.boss) {
        await page.keyboard.press('KeyG'); await sleep(700);
        const g = await state(page);
        const sh2 = await saveShot(page, path.join(SHOT_DIR, '02-field-guide'));
        R.shots['02-field-guide'] = sh2;
        shot02 = true;
        log(`shot 02-field-guide: ${sh2.file} ${sh2.bytes} bytes (guideOpen=${g.guideOpen} wave=${s.wave})`);
        await page.keyboard.press('KeyG'); await sleep(300);
      }

      // --- shot 03 (v2.2): the SIEGE BROKEN climax — WAVE 5 VICTORY +5,000
      // banner live (victoryT > 0, 2.8s window after the Wave 5 boss kill).
      // Safety net: a phase>=2 shot when the boss is near death (hp<300),
      // re-taken by the victory moment if it lands — so a 03 always exists
      // even if the player dies a heartbeat after the kill.
      if (s.victoryT > 0 && !shot03Victory) {
        // C6: let the OVERLORD DOWN floater rise into frame (renderer pins
        // it at y>=28) before capturing — the banner lives ~2.7s, so 0.6s
        // in is still safely inside the window; re-check victoryT after.
        await sleep(600);
        const sv = await state(page);
        if (sv && sv.victoryT > 0) {
          const sh3 = await saveShot(page, path.join(SHOT_DIR, '03-boss-wave'));
          R.shots['03-boss-wave'] = sh3;
          shot03 = true; shot03Victory = true;
          log(`shot 03-boss-wave VICTORY: ${sh3.file} ${sh3.bytes} bytes (SIEGE BROKEN banner live, victoryT=${sv.victoryT} score=${sv.score} wave=${sv.wave} floaters=${JSON.stringify((sv.floaters || []).slice(0, 3))})`);
        } else {
          log(`shot 03 VICTORY window missed after C6 delay (victoryT now ${sv ? sv.victoryT : 'n/a'}) — safety shot stands if taken`);
        }
      }

      // --- boss: cover (01, graze active) + late moment (03 safety, phase >= 2, hp < 300) ---
      // Cover quality ladder: (1) any graze-active moment, (2) UPGRADE to an
      // Overdrive moment (gold aura + pulsing badge + OVERDRIVE text) or a
      // gold charge bar (charge >= 30) + big badge, if one arrives later in
      // the same fight — the file is re-taken, still one real-play frame.
      // (3) v2.3 COMPOSITION: re-take once more when the Warden is in the
      // lower-left (world px<=620, py>=480 — screen lower-left of the boss)
      // with 6+ enemies of 2+ kinds around, the Warden off the Warden Core,
      // and no hazard banner — so the cover reads hero-bottom-left vs
      // overlord-centre-right like the concept.
      if (s.boss) {
        if (!bossSeen) { bossSeen = true; spawnGrazeKills = s.grazeKills; log(`BOSS SPAWN wave=${s.wave} hp=${s.boss.hp}/${s.boss.maxHp} phase=${s.boss.phase} grazeKillsAtSpawn=${spawnGrazeKills}`); }
        const grazeActive = s.floaters.some((f) => f.includes('GRAZE')) || s.multiplier >= 4 || s.grazeKills > spawnGrazeKills;
        const coverDeluxe = s.overdriveT > 0 || (s.grazeCharge >= 30 && s.multiplier >= 4);
        // v2.3 COMPOSITION: re-take once more when the Warden is in the
        // lower-left of the arena (world px<=620, py>=480 — screen lower-left
        // of the boss) with 6+ enemies of 2+ kinds around, the Warden NOT
        // standing on the Warden Core (world dist from (400,400) > 130, so
        // the crystal stays visible), and no hazard banner covering the
        // centre — so the cover reads hero-bottom-left vs overlord
        // centre-right like the concept, dense like a luxury game.
        const kindsSeen = new Set(s.enemies.map((e) => e.kind)).size;
        const coreClear = Math.hypot(s.px - 400, s.py - 400) > 130;
        const composed = s.px <= 620 && s.py >= 480 && s.enemies.length >= 6 && kindsSeen >= 2 && coreClear && !s.hazard;
        if (!shot01 && grazeActive && !bossNameFloaterLive(s)) {
          const sh = await saveShot(page, path.join(SHOT_DIR, '01-cover-combat'));
          R.shots['01-cover-combat'] = sh;
          shot01 = true; shot01Deluxe = coverDeluxe; shot01Composed = composed;
          log(`shot 01-cover-combat: ${sh.file} ${sh.bytes} bytes (COVER boss+graze: boss hp=${s.boss.hp}/${s.boss.maxHp} phase=${s.boss.phase} mult=x${s.multiplier} charge=${s.grazeCharge} overdriveT=${s.overdriveT} grazeKills=${s.grazeKills} px=${s.px} py=${s.py} enemies=${s.enemies.length} composed=${composed} floaters=${JSON.stringify(s.floaters.slice(0, 3))})`);
        } else if (shot01 && !shot01Deluxe && coverDeluxe && s.boss && !bossNameFloaterLive(s)) {
          const sh = await saveShot(page, path.join(SHOT_DIR, '01-cover-combat'));
          R.shots['01-cover-combat'] = sh;
          shot01Deluxe = true; shot01Composed = composed;
          log(`shot 01-cover-combat RE-TAKEN (deluxe): ${sh.file} ${sh.bytes} bytes (overdriveT=${s.overdriveT} charge=${s.grazeCharge} mult=x${s.multiplier} phase=${s.boss.phase} px=${s.px} py=${s.py} composed=${composed})`);
        } else if (shot01 && !shot01Composed && composed && s.boss && (coverDeluxe || s.multiplier >= 2) && !bossNameFloaterLive(s)) {
          // v2.3: a composed frame upgrades the cover even outside the
          // deluxe window — composition (hero lower-left, 6 adds, core
          // visible) outranks the aura; the graze ring still shows.
          const sh = await saveShot(page, path.join(SHOT_DIR, '01-cover-combat'));
          R.shots['01-cover-combat'] = sh;
          shot01Composed = true;
          log(`shot 01-cover-combat RE-TAKEN (composed): ${sh.file} ${sh.bytes} bytes (warden lower-left px=${s.px} py=${s.py} enemies=${s.enemies.length} overdriveT=${s.overdriveT} mult=x${s.multiplier})`);
        }
        if (!shot03 && s.boss.phase >= 2 && s.boss.hp < 300) {
          const sh = await saveShot(page, path.join(SHOT_DIR, '03-boss-wave'));
          R.shots['03-boss-wave'] = sh;
          shot03 = true;
          log(`shot 03-boss-wave SAFETY (phase>=2, boss near death): ${sh.file} ${sh.bytes} bytes (boss hp=${s.boss.hp}/${s.boss.maxHp} phase=${s.boss.phase} enemies=${s.enemies.length}) — re-taken by the victory moment if it lands`);
        }
        if (shot01 && (shot03Victory || (bossKilled && shot03)) && !passive) {
          passive = true;
          await releaseAllKeys(page, held);
          log('boss + cover + victory documented — going passive (no input) to reach game over');
        }
      }
      if (!s.boss && bossSeen && !bossKilled && s.wave >= 6) {
        bossKilled = true;
        log(`boss killed, wave now ${s.wave}`);
        // WIN shot: only if the game has a victory state (it is endless per
        // gameLoop.js — no victory mode exists; record the fact either way).
        if (!victoryChecked) {
          victoryChecked = true;
          R.victoryState = s.mode;
          if (s.mode === 'victory') {
            const wsh = await saveShot(page, path.join(WORKDIR, 'qa-win-shot'));
            R.winShot = wsh;
            log(`WIN state exists! qa-win-shot: ${wsh.file} ${wsh.bytes} bytes`);
          } else {
            log(`no victory state (mode=${s.mode} after boss kill — endless waves, no WIN shot possible)`);
          }
        }
        // Boss gone with a shot still missing: no more boss to shoot — stop
        // hunting it and go passive toward game over instead.
        if ((!shot01 || !shot03Victory) && !passive) {
          passive = true;
          await releaseAllKeys(page, held);
          log(`boss dead with shot01=${shot01} shot03Victory=${shot03Victory} shot03safety=${shot03} — going passive (victory/cover shot MISSED this run)`);
        }
      }
      if (passive) { await sleep(1000); continue; } // no input: let the siege kill us

      // --- active play ---
      if (s.boss) {
        if (!shot01) {
          // COVER FIRST (run-2 lesson): never shoot the boss until the
          // graze-active cover is banked — the 900-HP boss dies in ~6s of
          // orbit fire, before any graze moment can happen. Dive on adds /
          // summons for the graze kill; otherwise orbit WITHOUT firing and
          // wait for the next summon pair (phase 2+ spawns one / 6.5s).
          const add0 = nearestEnemy(s, ['swarm', 'dasher']);
          if (add0 && add0.dist < 220) {
            await driveBot(page, held, { tx: add0.x, ty: add0.y, ax: add0.x, ay: add0.y, fire: add0.dist < 150 });
          } else if (add0) {
            await driveBot(page, held, { tx: add0.x, ty: add0.y, ax: add0.x, ay: add0.y, fire: false });
          } else {
            const t = Date.now() / 1000;
            const tx = Math.max(120, Math.min(1160, s.boss.x + Math.cos(t * 0.55) * 260));
            const ty = Math.max(180, Math.min(630, s.boss.y + Math.sin(t * 0.55) * 200));
            await driveBot(page, held, { tx, ty, ax: s.boss.x, ay: s.boss.y, fire: false });
          }
        } else {
        // While the cover still needs its deluxe Overdrive upgrade, dive
        // onto a nearby swarm/dasher add for a point-blank (graze-ring)
        // kill; otherwise orbit the boss.
        const add = !shot01Deluxe ? (nearestEnemy(s, ['swarm', 'dasher'])) : null;
        if (add && add.dist < 220) {
          await driveBot(page, held, { tx: add.x, ty: add.y, ax: add.x, ay: add.y, fire: add.dist < 150 });
        } else if (!shot01Composed && (s.overdriveT > 0 || (s.grazeCharge >= 30 && s.multiplier >= 4) || s.enemies.length >= 6)) {
          // v2.3 composition hunt: hold the lower-left while a deluxe
          // moment is live OR the scene is dense (6+ adds) — and keep
          // MOVING on a wide ellipse, or the boss's aimed fan pins a
          // stationary target (run-1 bot stood near-still and died in 7s).
          // Otherwise the circular orbit (v2.1-proven, kills the boss)
          // keeps the bot alive for the victory.
          const t = Date.now() / 1000;
          const tx = Math.max(120, Math.min(1160, s.boss.x - 250 + Math.cos(t * 0.7) * 140));
          const ty = Math.max(180, Math.min(630, s.boss.y + 330 + Math.sin(t * 0.7) * 110));
          const bossDist = Math.hypot(s.boss.x - s.px, s.boss.y - s.py);
          if (bossDist < 130 && s.dashCd <= 0 && Date.now() - lastDashAt > 1300) {
            await page.keyboard.press('Space'); lastDashAt = Date.now();
          }
          await driveBot(page, held, { tx, ty, ax: s.boss.x, ay: s.boss.y, fire: true });
        } else {
          const t = Date.now() / 1000;
          const tx = Math.max(120, Math.min(1160, s.boss.x + Math.cos(t * 0.55) * 260));
          const ty = Math.max(180, Math.min(630, s.boss.y + Math.sin(t * 0.55) * 200));
          const bossDist = Math.hypot(s.boss.x - s.px, s.boss.y - s.py);
          if (bossDist < 130 && s.dashCd <= 0 && Date.now() - lastDashAt > 1300) {
            await page.keyboard.press('Space'); lastDashAt = Date.now();
          }
          await driveBot(page, held, { tx, ty, ax: s.boss.x, ay: s.boss.y, fire: true });
        }
        }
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
    const end = await state(page);
    R.endState = end ? { mode: end.mode, wave: end.wave, score: end.score, lives: end.lives, credits: end.credits, highScores: end.highScores } : null;
    R.bossSeen = bossSeen; R.bossKilled = bossKilled;
    R.shotsTaken = { cover: shot01, coverDeluxe: shot01Deluxe, coverComposed: shot01Composed, guide: shot02, boss: shot03, bossVictory: shot03Victory, gameover: !!R.shots['04-gameover-scores'] };
    mergeC(C);
    await page.close();

    step('reached wave 5 boss', bossSeen, bossSeen ? 'boss spawn observed' : `max wave reached=${lastWave}`);
    step('cover shot 01 = Wave 5 boss + GRAZE ACTIVE', shot01, shot01 ? `${JSON.stringify(R.shots['01-cover-combat'])} deluxe(overdrive/gold-charge)=${shot01Deluxe}` : 'no graze-active moment captured during boss fight');
    step('boss victory moment documented (shot 03 = SIEGE BROKEN banner)', shot03Victory, shot03Victory ? JSON.stringify(R.shots['03-boss-wave']) : (shot03 ? `ONLY safety shot (phase>=2, hp<300) — victory banner window missed: ${JSON.stringify(R.shots['03-boss-wave'])}` : 'no phase>=2 or victory shot'));
    step('victory state check after boss kill', true, R.victoryState ? `mode after boss kill=${R.victoryState} (no victory state = endless game; WIN shot ${R.winShot ? 'captured' : 'not applicable'})` : 'boss kill not observed in this run — victory state unverified here');
    step('live game over reached', end?.mode === 'gameover', end ? `score=${end.score} wave=${end.wave} highScores=${JSON.stringify(end.highScores)}` : 'no end state');
    step('game-over screenshot taken', !!R.shots['04-gameover-scores'], R.shots['04-gameover-scores'] ? `${R.shots['04-gameover-scores'].file} ${R.shots['04-gameover-scores'].bytes} bytes` : 'missing');
    step('all 4 screenshots exist and <=256KiB', ['01-cover-combat', '02-field-guide', '03-boss-wave', '04-gameover-scores'].every((k) => R.shots[k] && R.shots[k].within256KiB), JSON.stringify(R.shots));
    step('final score saved to high scores', (end?.highScores || []).includes(end?.score), `highScores=${JSON.stringify(end?.highScores)} score=${end?.score}`);

    // ---------- 768x480 viewport check (separate page) ----------
    const page2 = await browser.newPage({ viewport: { width: 768, height: 480 } });
    const C2 = attachCollectors(page2);
    await page2.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page2.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(800);
    // Canvas is 768x432 centred vertically (offset y=24); click inside it.
    await page2.mouse.click(384, 240);
    await sleep(600);
    const s768a = await page2.evaluate(() => { const S = window.__prism; return S ? { mode: S.mode, wave: S.wave } : null; });
    // A few seconds of movement to prove it plays at this size.
    await page2.keyboard.down('KeyD'); await sleep(700); await page2.keyboard.up('KeyD');
    await page2.mouse.move(384, 150); await page2.mouse.down(); await sleep(900); await page2.mouse.up();
    const s768b = await page2.evaluate(() => { const S = window.__prism; return S ? { mode: S.mode, wave: S.wave, score: S.score, px: Math.round(S.player.x) } : null; });
    await page2.screenshot({ path: path.join(WORKDIR, 'qa-768x480.png') });
    const size768 = fs.statSync(path.join(WORKDIR, 'qa-768x480.png')).size;
    R.checks768 = { started: s768a, afterPlay: s768b, shotBytes: size768, consoleErrors: C2.consoleErrors, pageErrors: C2.pageErrors, failedRequests: C2.failedRequests, externalRequests: C2.externalRequests };
    mergeC(C2);
    await page2.close();
    step('768x480 viewport plays (starts, moves, shoots)', s768a?.mode === 'playing' && s768b?.mode === 'playing', `start=${JSON.stringify(s768a)} after=${JSON.stringify(s768b)} shot=${size768} bytes errors=${C2.consoleErrors.length + C2.pageErrors.length}`);

    // ---------- cover at 300px (judge contact-sheet scale) ----------
    const coverFile = R.shots['01-cover-combat'] ? path.join(SHOT_DIR, R.shots['01-cover-combat'].file) : null;
    if (coverFile && fs.existsSync(coverFile)) {
      const out300 = path.join(WORKDIR, 'qa-cover-300px.png');
      execFileSync(PY, ['-c',
        'import sys; from PIL import Image; im = Image.open(sys.argv[1]); w, h = im.size; im2 = im.resize((300, round(h * 300 / w))); im2.save(sys.argv[2])',
        coverFile, out300], { stdio: 'pipe' });
      const st = fs.statSync(out300);
      R.cover300 = { file: path.basename(out300), bytes: st.size, source: path.basename(coverFile) };
      step('cover downscaled to 300px for readability check', true, `${R.cover300.file} ${st.size} bytes from ${R.cover300.source}`);
    } else {
      step('cover downscaled to 300px for readability check', false, 'no cover file to downscale');
    }
    Object.assign(R, C_ALL);
  } finally {
    await browser.close();
    server.close();
  }
  fs.writeFileSync(REPORT, JSON.stringify(R, null, 2));
  const passed = R.steps.filter((x) => x.ok).length;
  console.log(`MISSION SUMMARY ${passed}/${R.steps.length} steps passed; consoleErrors=${R.consoleErrors.length} pageErrors=${R.pageErrors.length} failedReq=${R.failedRequests.length} externalReq=${R.externalRequests.length}`);
  console.log('REPORT:', REPORT);
})();
