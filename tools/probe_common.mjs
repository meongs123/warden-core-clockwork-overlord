// probe_common.mjs — shared harness for PRISM WARDEN Batch 3 probes.
// Serves repo/game/ over local HTTP and drives the REAL game via Playwright.
// No ?scene= / ?shot= staging anywhere: every probe plays live input only.
// State is read from window.__prism (the game's own shared state object).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const PY = '/home/hatch/workspace/tools/playwright-venv/bin/python';

const require = createRequire(import.meta.url);
export const { chromium } = require('/home/hatch/workspace/makefun/pw-tools/node_modules/playwright-core');

export const WORKDIR = '/home/hatch/workspace/makefun/best-arcade-game-20261201-2000-run-20261202';
export const GAME_DIR = path.join(WORKDIR, 'repo-v25', 'game');
export const SHOT_DIR = path.join(WORKDIR, 'repo-v25', 'screenshots');
export const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
export const MAX_SHOT_BYTES = 256 * 1024;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Static file server for game/ on 127.0.0.1. Returns the server (already listening). */
export function serve(port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const fp = path.join(GAME_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!fp.startsWith(GAME_DIR)) { res.writeHead(403); return res.end(); }
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

export async function launchBrowser() {
  return chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });
}

/** Attach error/network collectors to a page; returns the buckets. */
export function attachCollectors(page) {
  const c = { consoleErrors: [], pageErrors: [], failedRequests: [], externalRequests: [] };
  page.on('console', (m) => { if (m.type() === 'error') c.consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => c.pageErrors.push(String(e)));
  page.on('requestfailed', (r) => c.failedRequests.push(r.url() + ' :: ' + ((r.failure() || {}).errorText || '')));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('http://127.0.0.1') && !u.startsWith('http://localhost') && !u.startsWith('data:') && !u.startsWith('blob:')) c.externalRequests.push(u);
  });
  return c;
}

/** Full live-state snapshot from window.__prism. Null when not yet exposed. */
export async function state(page) {
  return page.evaluate(() => {
    const S = window.__prism;
    if (!S) return null;
    return {
      mode: S.mode, wave: S.wave, score: S.score, multiplier: S.multiplier, chain: S.chain,
      maxChain: S.maxChain, lives: S.lives, credits: S.credits,
      px: Math.round(S.player?.x), py: Math.round(S.player?.y), php: S.player?.hp,
      wardenHp: S.warden?.hp, wardenMaxHp: S.warden?.maxHp,
      enemies: (S.enemies || []).map((e) => ({ id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, maxHp: e.maxHp, state: e.state, face: +e.face.toFixed(2), armorBroken: !!e.armorBroken })),
      boss: S.boss ? { x: Math.round(S.boss.x), y: Math.round(S.boss.y), hp: S.boss.hp, maxHp: S.boss.maxHp, phase: S.boss.phase, state: S.boss.state, radius: S.boss.radius } : null,
      hazard: S.hazard ? S.hazard.kind : null,
      nextWave: S.nextWave ? [...S.nextWave] : null, nextBoss: !!S.nextBoss,
      shots: (S.shots || []).length, enemyShots: (S.shots || []).filter((s) => s.from === 'enemy').length,
      enemyShotsPos: (S.shots || []).filter((s) => s.from === 'enemy').map((s) => ({ x: Math.round(s.x), y: Math.round(s.y) })),
      counterKills: { ...(S.counterKills || {}) }, grazeKills: S.grazeKills,
      waveKills: S.waveKills, waveTotal: S.waveTotal, betweenWaves: !!S.betweenWaves,
      dashT: +(S.dashT || 0).toFixed(3), dashCd: +(S.dashCd || 0).toFixed(2),
      parryT: +(S.parryT || 0).toFixed(3), parryCd: +(S.parryCd || 0).toFixed(2),
      invulnT: +(S.invulnT || 0).toFixed(2), fireCd: +(S.fireCd || 0).toFixed(2),
      grazeCharge: S.grazeCharge ?? 0, overdriveT: +(S.overdriveT || 0).toFixed(2),
      victoryT: +(S.victoryT || 0).toFixed(2), siegeBroken: !!S.siegeBroken,
      time: +(S.time || 0).toFixed(2),
      guideOpen: !!S.guideOpen, highScores: [...(S.highScores || [])],
      floaters: (S.floaters || []).map((f) => f.text),
    };
  });
}

/** Open the game at a viewport, wait for __prism. Returns the page. */
export async function openGame(browser, port, viewport = { width: 1280, height: 720 }, urlSuffix = '/index.html') {
  const page = await browser.newPage({ viewport });
  await page.goto(`http://127.0.0.1:${port}${urlSuffix}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
  await sleep(1000);
  return page;
}

/** Click the canvas centre to start from attract mode. */
export async function clickStart(page, cx = 640, cy = 360) {
  await page.mouse.click(cx, cy);
  await sleep(700);
}

/**
 * Screenshot a page to `fileBase` (no extension) as PNG, converting THOSE
 * SAME BYTES to JPEG q85 with PIL when the PNG exceeds 256 KiB (same rule
 * as qa-shots.js). The old code re-screenshotted for the JPEG ~1-2s later,
 * which captured a DIFFERENT moment: in mission_driver v2.1,
 * 03-boss-wave.jpg came out byte-identical to 04-gameover-scores.jpg
 * (both the game-over frame — cover log said overdriveT 4.6s, the JPEG
 * showed 2.6s) because the player died between the PNG capture and the
 * JPEG re-shoot. Converting the captured bytes cannot change the moment.
 * Falls back to a re-screenshot only if PIL itself fails.
 * Returns { file, format, bytes }.
 */
export async function saveShot(page, fileBase) {
  fs.mkdirSync(path.dirname(fileBase), { recursive: true });
  const pngPath = fileBase + '.png';
  await page.screenshot({ path: pngPath });
  let finalPath = pngPath, size = fs.statSync(pngPath).size, format = 'png';
  if (size > MAX_SHOT_BYTES) {
    const jpgPath = fileBase + '.jpg';
    let converted = false;
    try {
      execFileSync(PY, ['-c',
        'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); im.save(sys.argv[2], quality=85)',
        pngPath, jpgPath], { stdio: 'pipe' });
      converted = true;
    } catch (e) { console.log(`  (saveShot: PIL convert failed for ${fileBase}, falling back to re-screenshot)`); }
    if (!converted) await page.screenshot({ path: jpgPath, type: 'jpeg', quality: 85 });
    const jpgSize = fs.statSync(jpgPath).size;
    if (jpgSize < size) { fs.unlinkSync(pngPath); finalPath = jpgPath; size = jpgSize; format = 'jpeg'; }
    else fs.unlinkSync(jpgPath);
  }
  return { file: path.basename(finalPath), format, bytes: size, within256KiB: size <= MAX_SHOT_BYTES };
}

/**
 * Live-play bot: holds/releases WASD keys toward a target point and keeps the
 * mouse aimed at an aim point, optionally holding fire. Call once per tick.
 * `held` is a Set of key codes currently down (owned by the caller).
 */
export async function driveBot(page, held, { tx, ty, ax, ay, fire }) {
  const s = await state(page);
  if (!s || s.mode !== 'playing') return s;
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
  if (typeof ax === 'number' && typeof ay === 'number') await page.mouse.move(ax, ay);
  if (fire === true) { try { await page.mouse.down(); } catch { /* already down */ } }
  else if (fire === false) { try { await page.mouse.up(); } catch { /* already up */ } }
  return s;
}

export async function releaseAllKeys(page, held) {
  for (const k of [...held]) { await page.keyboard.up(k); held.delete(k); }
  try { await page.mouse.up(); } catch { /* noop */ }
}

/** Nearest enemy to the player (optionally filtered by kind). */
export function nearestEnemy(s, kinds = null) {
  let best = null, bd = Infinity;
  for (const e of s.enemies) {
    if (kinds && !kinds.includes(e.kind)) continue;
    const d = Math.hypot(e.x - s.px, e.y - s.py);
    if (d < bd) { bd = d; best = e; }
  }
  return best ? { ...best, dist: Math.round(bd) } : null;
}

/** Merge per-run counter maps into a cumulative map. */
export function mergeCounters(acc, run) {
  for (const [k, v] of Object.entries(run || {})) acc[k] = (acc[k] || 0) + v;
  return acc;
}

/**
 * True when the live run restarted UNDER the bot without an observed game
 * over: a stray mousedown landing in game-over mode triggers
 * spendCreditAndRestart (click = restart, by design). Previous poll was a
 * live run with score, current poll is a fresh run (score 0, wave 1).
 * Probes must bank the lost run's counters before continuing.
 */
export function detectRestart(prev, s) {
  return !!prev && !!s && prev.mode === 'playing' && s.mode === 'playing' && s.score === 0 && prev.score > 0 && s.wave === 1;
}
