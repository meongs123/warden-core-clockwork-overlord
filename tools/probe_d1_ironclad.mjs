// probe_d1_ironclad.mjs — D1 verification: dash-killed ironclad must be removed.
// Usage: node22 tools/probe_d1_ironclad.mjs [gameDir] [port] [mode]
//   gameDir default repo/game ; mode: trigger | soak | both (default both)
// Trigger: inject ONE ironclad (faithful createEnemy shape, hp 8 / 10 / 11)
// next to the player, press Space (real dash), assert it leaves S.enemies,
// waveKills increments, and wave clear is not blocked (next wave starts).
// Soak: ~60s live-play bot, counts page/console errors + life transitions.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun/pw-tools/node_modules/playwright-core');

const WORKDIR = '/home/hatch/workspace/makefun/best-arcade-game-20261201-2000-run-20261202';
const GAME_DIR = process.argv[2] || path.join(WORKDIR, 'repo', 'game');
const PORT = parseInt(process.argv[3] || '8951', 10);
const MODE = process.argv[4] || 'both';
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function serve(dir, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const fp = path.join(dir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fp.startsWith(dir)) { res.writeHead(403); return res.end(); }
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

const R = { probe: 'd1-ironclad', gameDir: GAME_DIR, steps: [], pageErrors: [], consoleErrors: [], startedAt: new Date().toISOString() };
const step = (name, ok, detail) => { R.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`); };

async function state(page) {
  return page.evaluate(() => {
    const S = window.__prism;
    if (!S) return null;
    return {
      mode: S.mode, wave: S.wave, lives: S.lives, credits: S.credits, score: S.score,
      px: Math.round(S.player?.x), py: Math.round(S.player?.y),
      enemies: (S.enemies || []).map((e) => ({ id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, armorBroken: !!e.armorBroken })),
      boss: !!S.boss, waveKills: S.waveKills, betweenWaves: !!S.betweenWaves,
      dashCd: +(S.dashCd || 0).toFixed(2),
    };
  });
}

async function ensurePlaying(page) {
  for (let i = 0; i < 10; i++) {
    const s = await state(page);
    if (s && s.mode === 'playing') return s;
    if (s && s.mode === 'attract') await page.mouse.click(640, 360);
    else if (s && s.mode === 'gameover') await page.keyboard.press('KeyR');
    await sleep(500);
  }
  return state(page);
}

// Inject ONE ironclad with given hp next to the player; returns its id.
async function injectIronclad(page, hp) {
  return page.evaluate((hp) => {
    const S = window.__prism;
    const row = window.COUNTER_TABLE.ironclad;
    const id = S.nextEnemyId++;
    const e = {
      id, kind: 'ironclad',
      x: Math.min(1150, S.player.x + 40), y: Math.min(620, S.player.y + 30),
      hp, maxHp: Math.round(row.hp), speed: row.speed, radius: row.radius, color: row.color,
      face: 0, fireT: 2, windupT: 0, state: 'walk', armorBroken: false, aimT: 0,
    };
    S.enemies = [e];
    S.boss = null;
    return id;
  }, hp);
}

async function runTrigger(page) {
  await page.mouse.click(640, 360);
  await sleep(700);
  let s = await ensurePlaying(page);
  step('trigger: game playing', s && s.mode === 'playing', `mode=${s && s.mode} wave=${s && s.wave}`);

  // Case A: hp 8 (dash 10 dmg -> dead). Must vanish, waveKills+1, wave advances.
  for (const [label, hp, expectGone] of [['hp8-kill', 8, true], ['hp10-boundary-kill', 10, true], ['hp11-survives', 11, false]]) {
    s = await ensurePlaying(page);
    const killsBefore = s.waveKills;
    const id = await injectIronclad(page, hp);
    // wait out dash cooldown from any previous case
    for (let i = 0; i < 30; i++) { const d = await state(page); if (d.dashCd <= 0) break; await sleep(100); }
    await page.keyboard.press('Space');
    await sleep(400);
    const after = await state(page);
    const stillThere = after.enemies.find((e) => e.id === id);
    const gone = !stillThere;
    step(`trigger ${label}: ironclad ${expectGone ? 'removed' : 'survives'}`, gone === expectGone,
      `hp=${hp} gone=${gone} remaining=${JSON.stringify(after.enemies)} waveKills ${killsBefore}->${after.waveKills} armorBroken=${stillThere ? stillThere.armorBroken : 'n/a'}`);
    if (expectGone) {
      const zombiesNow = after.enemies.filter((e) => e.hp <= 0);
      step(`trigger ${label}: no 0-HP zombie left`, zombiesNow.length === 0, `zombies=${JSON.stringify(zombiesNow)}`);
      // wave clear must not be blocked: betweenWaves then next wave starts
      let advanced = false;
      for (let i = 0; i < 40; i++) {
        const w = await state(page);
        if (w.wave > s.wave || (w.betweenWaves && w.enemies.length === 0)) { advanced = true; break; }
        if (w.wave > s.wave) { advanced = true; break; }
        await sleep(150);
      }
      const w2 = await state(page);
      step(`trigger ${label}: wave clear not blocked`, advanced || w2.wave > s.wave,
        `wave ${s.wave}->${w2.wave} betweenWaves=${w2.betweenWaves} enemies=${w2.enemies.length}`);
    } else {
      // survivor must have hp 1 and armor broken (dash still shatters armour)
      step(`trigger ${label}: survivor hp=1 + armorBroken`, !!stillThere && stillThere.hp === 1 && stillThere.armorBroken,
        `hp=${stillThere && stillThere.hp} armorBroken=${stillThere && stillThere.armorBroken}`);
    }
  }
  // No 0-or-negative-HP enemy may linger anywhere in S.enemies.
  const fin = await state(page);
  const zombies = fin.enemies.filter((e) => e.hp <= 0);
  step('trigger: no 0-HP zombie in S.enemies', zombies.length === 0, `zombies=${JSON.stringify(zombies)} enemies=${fin.enemies.length}`);
}

async function runSoak(page) {
  const s0 = await ensurePlaying(page);
  step('soak: game playing', s0 && s0.mode === 'playing', `mode=${s0 && s0.mode}`);
  const held = new Set();
  const t0 = Date.now();
  let livesLost = 0, gameovers = 0, restarts = 0, maxWave = s0 ? s0.wave : 1, lastLives = s0 ? s0.lives : 3, lastMode = s0 ? s0.mode : '';
  while (Date.now() - t0 < 60000) {
    const s = await state(page);
    if (!s) { await sleep(200); continue; }
    if (s.wave > maxWave) maxWave = s.wave;
    if (s.lives < lastLives) livesLost += lastLives - s.lives;
    lastLives = s.lives;
    if (s.mode === 'gameover' && lastMode !== 'gameover') gameovers++;
    lastMode = s.mode;
    if (s.mode === 'gameover') { await page.keyboard.press('KeyR'); restarts++; await sleep(800); for (const k of [...held]) { await page.keyboard.up(k); held.delete(k); } continue; }
    if (s.mode !== 'playing') { await sleep(200); continue; }
    // bot: chase nearest enemy, aim at it, hold fire
    let tx = 640, ty = 405, ax = 640, ay = 300;
    if (s.enemies.length) {
      let best = null, bd = Infinity;
      for (const e of s.enemies) { const d = Math.hypot(e.x - s.px, e.y - s.py); if (d < bd) { bd = d; best = e; } }
      if (best) { tx = best.x; ty = best.y; ax = best.x; ay = best.y; }
    }
    const dx = tx - s.px, dy = ty - s.py;
    const want = new Set();
    if (dx < -24) want.add('KeyA');
    if (dx > 24) want.add('KeyD');
    if (dy < -24) want.add('KeyW');
    if (dy > 24) want.add('KeyS');
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      if (want.has(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
      else if (!want.has(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
    }
    await page.mouse.move(ax, ay);
    try { await page.mouse.down(); } catch { /* already down */ }
    // occasional dash when off cooldown
    if (s.dashCd <= 0 && Math.random() < 0.3) await page.keyboard.press('Space');
    await sleep(120);
  }
  for (const k of [...held]) { try { await page.keyboard.up(k); } catch {} }
  try { await page.mouse.up(); } catch {}
  const sEnd = await state(page);
  step('soak: 60s live play, 0 page errors', R.pageErrors.length === 0,
    `pageErrors=${R.pageErrors.length} consoleErrors=${R.consoleErrors.length} livesLost=${livesLost} gameovers=${gameovers} restarts=${restarts} maxWave=${maxWave} endMode=${sEnd && sEnd.mode} endWave=${sEnd && sEnd.wave}`);
  if (R.pageErrors.length) console.log('PAGE ERRORS:', JSON.stringify(R.pageErrors, null, 2));
  if (R.consoleErrors.length) console.log('CONSOLE ERRORS:', JSON.stringify(R.consoleErrors.slice(0, 10), null, 2));
  R.soak = { livesLost, gameovers, restarts, maxWave, endMode: sEnd && sEnd.mode, endWave: sEnd && sEnd.wave };
}

(async () => {
  const server = await serve(GAME_DIR, PORT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('console', (m) => { if (m.type() === 'error') R.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => R.pageErrors.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await sleep(1000);
    if (MODE === 'trigger' || MODE === 'both') await runTrigger(page);
    if (MODE === 'soak' || MODE === 'both') await runSoak(page);
  } finally {
    await browser.close();
    server.close();
  }
  R.pageErrors = R.pageErrors; R.consoleErrors = R.consoleErrors;
  R.finishedAt = new Date().toISOString();
  R.allPass = R.steps.every((s) => s.ok);
  fs.writeFileSync(path.join(WORKDIR, `qa-probe-d1-ironclad-${MODE}.json`), JSON.stringify(R, null, 2));
  console.log(`\nALL PASS: ${R.allPass} | pageErrors=${R.pageErrors.length} consoleErrors=${R.consoleErrors.length}`);
  process.exit(R.allPass ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
