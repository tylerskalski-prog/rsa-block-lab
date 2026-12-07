// Checks explorer.html's Lambert W / root solver against the mpmath oracle,
// then screenshots it. Run after `python check_numbers.py` (which writes oracle.json):
//   node test_explorer.js
// Needs Playwright with Chromium.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const oracle = JSON.parse(fs.readFileSync(path.join(__dirname, 'oracle.json'), 'utf8'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, 'explorer.html'));
  await page.waitForTimeout(400);

  let worst = 0, worstAt = '', n = 0, fails = 0;
  for (const [y, roots] of Object.entries(oracle.multi)) {
    const got = await page.evaluate(yy => rootsFor(yy).map(r => [r.k, r.z[0], r.z[1]]), +y);
    for (const [k, re, im] of got) {
      const [wr, wi] = roots[String(k)];
      const err = Math.hypot(re - wr, im - wi) / Math.max(1, Math.hypot(wr, wi));
      n++;
      if (err > worst) { worst = err; worstAt = `y=${y} k=${k}`; }
      if (err > 1e-12) { fails++; console.log(`FAIL y=${y} k=${k}: got ${re}, ${im}  want ${wr}, ${wi}`); }
    }
  }
  console.log(`root checks: ${n - fails}/${n} within 1e-12 (worst rel. error ${worst.toExponential(2)} at ${worstAt})`);

  // UI state at the default y = 18
  const summary = await page.textContent('#summary');
  console.log('summary:', summary.replace(/\s+/g, ' '));
  const firstNeg = summary.includes('Re zk < 0: ±7');
  console.log(firstNeg ? 'PASS first negative real part at k = ±7' : 'FAIL first-negative k');
  await page.screenshot({ path: path.join(__dirname, 'assets', 'explorer_screenshot.png') });

  // sheet 1: hovering z_1 must read |z^z| = 10^18.0000 and arg = 0
  await page.$eval('#ns', el => { el.value = 1; el.dispatchEvent(new Event('input')); });
  const pos = await page.evaluate(() => {
    const r = rootsFor(18).find(q => q.k === 1).z;
    // same mapping as the page: centre and span from the default view
    const st = document.getElementById('stage').getBoundingClientRect();
    return { r, st: { x: st.left, y: st.top, w: st.width, h: st.height } };
  });
  const span = Math.max(23, 20 * pos.st.w / pos.st.h);
  const sx = pos.st.x + pos.st.w / 2 + (pos.r[0] - 6.5) * pos.st.w / span;
  const sy = pos.st.y + pos.st.h / 2 - pos.r[1] * pos.st.w / span;
  await page.mouse.move(sx, sy);
  const ro = await page.textContent('#readout');
  const m = ro.match(/10\^(-?[\d.]+),\s+arg = (-?[\d.]+)/);
  const okSheet = m && Math.abs(+m[1] - 18) < 0.05 && Math.abs(+m[2]) < 0.05;
  console.log((okSheet ? 'PASS' : 'FAIL') + ' sheet-1 readout at z_1: ' + ro.replace(/\n/g, ' | '));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, 'assets', 'explorer_sheet1_screenshot.png') });

  // phone layout
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto('file://' + path.join(__dirname, 'explorer.html'));
  await phone.waitForTimeout(400);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(overflow ? 'FAIL phone layout overflows horizontally' : 'PASS phone layout fits 390 px');

  console.log(errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors');
  await browser.close();
  process.exit(fails || !firstNeg || !okSheet || overflow || errors.length ? 1 : 0);
})();
