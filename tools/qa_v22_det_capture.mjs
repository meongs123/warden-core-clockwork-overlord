// v2.2 determinism capture 2x: same ?seed=123, same dwell, screenshot twice, diff sha256.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { serve, launchBrowser, sleep } from './probe_common.mjs';

const PORT = 8949;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  const server = await serve(PORT);
  const browser = await launchBrowser();
  const shots = [];
  for (let i = 1; i <= 2; i++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(`http://127.0.0.1:${PORT}/index.html?seed=123`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => !!window.__prism, null, { timeout: 10000 });
    await page.mouse.click(640, 360); // start immediately (seeded opening)
    await sleep(500);
    const buf = await page.screenshot({ type: 'png' });
    fs.writeFileSync(`qa-v22-det-cap${i}.png`, buf);
    shots.push(sha(buf));
    console.log(`capture ${i}: ${buf.length} bytes sha256=${shots[i - 1]}`);
    await page.close();
  }
  console.log(`IDENTICAL: ${shots[0] === shots[1]}`);
  await browser.close();
  server.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
