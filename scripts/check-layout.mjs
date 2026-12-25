// Layout check in headless Chromium (Playwright): builds www/, then at 390x844 (a phone in portrait) and the CrazyGames
// iframe sizes 800x450, 1280x720 and 1920x1080 (DPR 1) plays through the screens a player meets and, on each, asserts
// that the page doesn't scroll, the card on screen fits without scrolling, no visible element sits outside the
// viewport, and the tournament pill names the court that is really painted behind it.
//   npm run check:layout   (also part of npm run check; needs npx playwright install chromium)
// Screens: the first visit's tournament card, a ball in play (with the coaching overlay), the review card, promotion,
// the next tournament's card, game over, Rules, Stats, the menu, the practice card, practice, every later tournament up
// to champion, and the daily at each level: intro, leaderboard, name card, review and results, and the format test.
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import { serveWww, withStateHook } from './serve-www.mjs';

const SIZES = [[390, 844], [800, 450], [1280, 720], [1920, 1080]];
execSync('node scripts/build.mjs', { stdio: 'ignore' });
const server = await serveWww(withStateHook);
const browser = await chromium.launch();
const failures = [];
let screens = 0;

// Everything wrong with the current screen: page scroll, a scrolling card, elements outside the viewport
const problems = page => page.evaluate(() => {
  const vw = innerWidth, vh = innerHeight, bad = [], se = document.scrollingElement;
  if (se.scrollHeight > vh + 1 || se.scrollWidth > vw + 1) bad.push(`page scrolls (${se.scrollWidth} x ${se.scrollHeight})`);
  const ov = document.getElementById('overlay');
  if (!ov.hidden && ov.scrollHeight > ov.clientHeight + 1) bad.push(`card scrolls (${ov.scrollHeight} px in ${ov.clientHeight})`);
  for (const el of document.querySelectorAll('body *')) {
    if (!el.getClientRects().length || el.closest('[hidden]')) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || +st.opacity === 0) continue;
    const r = el.getBoundingClientRect(); if (!r.width && !r.height) continue;
    if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
      bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} outside the viewport (${Math.round(r.left)}, ${Math.round(r.top)}, ${Math.round(r.width)} x ${Math.round(r.height)})`);
  }
  return bad.slice(0, 6);
});

// Remember the ground colour last painted on the court canvas. Each tier has its own (TIERS[].out, darkened at night),
// so it tells which tournament's court is on screen without trusting the state the pill is written from.
const watchPaint = () => {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle');
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'fillStyle', { ...d, set(v) {
    if (this.canvas.id === 'court' && window.__ctl) {
      const { TIERS, shade } = window.__ctl, i = TIERS.findIndex(T => v === T.out || v === shade(T.out, 0.55));
      if (i >= 0) window.__painted = i;
    }
    d.set.call(this, v);
  } });
};
// Where the pill disagrees with the painted court: surface, swatch colour, or the tournament's name
const pillProblems = page => page.evaluate(() => {
  const T = window.__ctl.TIERS[window.__painted], $ = id => document.getElementById(id), bad = [];
  if (!T) return ['pill: no court painted'];
  const name = $('tName').textContent, prog = $('tProg').textContent, probe = document.createElement('i');
  probe.style.background = T.court;
  if (prog.split(' · ')[0] !== T.surf || $('tSw').style.background !== probe.style.background || !(name === T.name || /^(Daily #\d+|Practice · \w+|Format test)$/.test(name)))
    bad.push(`pill says "${name} · ${prog}" over the ${T.name} court (${T.surf})`);
  return bad;
});

// One date per daily level: Club (clay), National (blue hard), Pro (grass)
const DAILIES = ['2026-12-30', '2026-12-25', '2026-12-26'], levels = new Set();

for (const [w, h] of SIZES) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(watchPaint);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|fonts\.)/, r => r.abort());   // no leaderboard calls; fonts allowed
  const shown = sel => page.locator(sel).first().isVisible();
  const expect = async (name, sel) => {
    await page.locator(sel).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => failures.push(`${w}x${h} ${name}: ${sel} never appeared`));
    await page.waitForTimeout(150); screens++;
    for (const p of [...await problems(page), ...await pillProblems(page)]) failures.push(`${w}x${h} ${name}: ${p}`);
  };
  // one ball: wait for the call window, call it right or wrong, then wait for the review card (after any replay)
  const call = async right => {
    await page.waitForFunction(() => !document.getElementById('btnIn').disabled, null, { timeout: 10000 });
    const isIn = await page.evaluate(() => window.__ctl.ball.isIn);
    await page.locator(isIn === right ? '#btnIn' : '#btnOut').click();
    await page.locator('#nx').waitFor({ state: 'visible', timeout: 10000 });
  };
  await page.goto(server.url);
  await expect('first visit: tournament card', '#go');
  await page.locator('#go').click();
  await page.waitForFunction(() => !document.getElementById('btnIn').disabled, null, { timeout: 10000 });
  await expect('ball in play', '#btnIn');
  for (let i = 0; i < 10; i++) {
    await call(true);
    if (i === 0) await expect('review card', '#nx');
    await page.locator('#nx').click();
  }
  await expect('promotion', '#go');
  await page.locator('#go').click();
  await expect('next tournament card', '#go');
  await page.locator('#go').click();
  for (let i = 0; i < 3; i++) { await call(false); await page.locator('#nx').click(); }
  await expect('game over', '#again');
  await page.locator('#rulesBtn').click(); await expect('rules', '#go'); await page.locator('#go').click();
  await page.locator('#statsBtn').click(); await expect('stats', '#go'); await page.locator('#go').click();
  await page.locator('#home').click(); if (!(await shown('#practice'))) await page.locator('#home').click();
  await expect('menu', '#practice');
  await page.locator('#practice').click(); await expect('practice card', '#back'); await page.locator('#back').click();
  await page.locator('#practice').click(); await page.locator('[data-level="2"]').click(); await page.locator('#go').click();
  await call(true); await expect('practice review', '#nx');
  await page.locator('#home').click(); await expect('menu after practice', '#practice');
  // the whole ladder: one ball per tournament, moved on to its last call
  const lastCall = n => page.evaluate(n => { window.__ctl.S.call = n; }, n);
  const tiers = await page.evaluate(() => window.__ctl.TIERS.map(T => ({ name: T.name, calls: T.calls })));
  await page.locator('#go').click();
  for (const [i, T] of tiers.entries()) {
    await expect(`${T.name} card`, '#go'); await page.locator('#go').click();
    await lastCall(T.calls); await call(true); await page.locator('#nx').click();
    if (i < tiers.length - 1) { await expect(`promotion from ${T.name}`, '#go'); await page.locator('#go').click(); }
  }
  await expect('champion', '#again');
  await page.locator('#home').click(); await expect('menu after champion', '#practice');
  for (const date of DAILIES) {
    await page.evaluate(() => { localStorage.removeItem('ctl.daily'); localStorage.removeItem('ctl.player'); });
    await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
    await page.locator('#daily').click(); await expect(`daily intro ${date}`, '#go');
    levels.add(await page.evaluate(() => window.__ctl.S.tier));
    await page.locator('#lb').click(); await expect(`leaderboard ${date}`, '#board'); await page.locator('#go').click();
    await page.locator('#go').click(); await expect(`name card ${date}`, '#skip'); await page.locator('#skip').click();
    await lastCall(20); await call(true); await expect(`daily review ${date}`, '#nx');
    await page.locator('#nx').click(); await expect(`daily results ${date}`, '#back');
    await page.locator('#back').click(); await expect(`menu after daily ${date}`, '#practice');
  }
  // the hidden format test: the seat card, the verdict on the court, paused, failed in the HUD, and the fullest result
  await page.goto(server.url + '?test=100'); await expect('format test: seat card', '#go'); await page.locator('#go').click();
  const testCall = async right => {
    await page.waitForFunction(() => !document.getElementById('btnIn').disabled, null, { timeout: 10000 });
    await page.locator(await page.evaluate(() => window.__ctl.ball.isIn) === right ? '#btnIn' : '#btnOut').click();
  };
  await expect('format test: ball in play', '#pause');
  await testCall(false); await expect('format test: verdict', '#pause'); await page.locator('#pause').click();
  await page.waitForTimeout(1100); await expect('format test: paused', '#pause'); await page.locator('#pause').click();
  await page.evaluate(() => { const { S } = window.__ctl, X = S.test, names = ['Right sideline', 'Left sideline', 'Baseline', 'Service line'];   // on to ball 100 with 99 calls logged
    while (X.log.length < 99) { const i = X.log.length; X.log.push({ seat: names[i % 4], call: i % 2 ? 'in' : 'out', right: i > 6, m: 0.02, v: { word: 'Long', mm: 20 } }); } S.call = 100; });
  await testCall(true); await expect('format test: failed', '#pause'); await expect('format test: result', '#again');
  await page.locator('#home').click(); await page.locator('#practice').waitFor({ timeout: 10000 }).catch(() => failures.push(`${w}x${h}: Menu must leave the format test for the normal menu`));
  await context.close();
}
await browser.close(); server.close();
if (levels.size !== 3) failures.push(`the daily dates cover ${levels.size} of 3 levels: pick others`);

if (failures.length) {
  console.error(`layout check failed: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`layout check passed: ${screens} screens at ${SIZES.map(s => s.join('x')).join(', ')}; no page scroll, no card scroll, nothing outside the viewport, the pill matches the painted court`);
