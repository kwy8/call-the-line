// Check for the badminton prototype (?sport=badminton) in src/game.html, run in Node with a stubbed page and canvas.
//   npm run check
// For both chairs and every shot it makes shuttles with the game's own code and asserts, against numbers written out here:
//   - the launch is inside the shot's contact-height and speed ranges, from the far side (a serve from behind the far
//     short service line and the diagonally opposite court; a smash aimed downward)
//   - re-flown by this script's own integrator at a finer step, it clears the net between the posts and lands where intended
//   - the drawn path starts at the hit, ends on the landing spot, and the cork then stays there while the shuttle tips
//     onto its side within 150 ms, never through the floor
//   - in/out and the margin match the 20 mm cork patch traced against the judged line
//   - the shuttle is in the picture (and below the HUD) from the hit to the call, in landscape and portrait, and the view holds still on
//     the line from first contact
// and that a whole point plays (the call window opens at first contact at 30-240 Hz, replay, review, accuracy per shot),
// nothing is written to storage, and without the parameter the badminton code doesn't exist. Prints landing speed and
// descent angle ranges per shot. Exits 1 on any failure.
import { readFileSync } from 'node:fs';
const PER_CASE = 400;

const html = readFileSync(new URL('../src/game.html', import.meta.url), 'utf8');
const src = html.match(/<script>([\s\S]*)<\/script>/)[1].replace(/\}\)\(\);\s*$/, `window.__ctl={ S, badminton, proj, cam, makeCall, handsTop,
  get ball(){ return ball; }, get replay(){ return replay; }, get W(){ return W; }, get H(){ return H; }, get FPX(){ return FPX; } };})();`);
function mulberry32(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function boot({ search = '?sport=badminton', seed = 1, frames = [], timers = [], view = { width: 720, height: 405, landscape: true } } = {}) {
  const noop = () => {}, els = {}, writes = [], clock = { now: 0, id: 0 };
  const ctx = new Proxy({}, { get: (_, k) => /Gradient$/.test(k) ? () => ({ addColorStop: noop }) : noop, set: () => true });
  const el = id => els[id] ||= { id, style: {}, dataset: {}, hidden: false, disabled: false, textContent: '', innerHTML: '', classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
    parentElement: { hidden: false }, children: [], addEventListener: noop, focus: noop, setAttribute: noop, getContext: () => ctx, getBoundingClientRect: () => view, width: 0, height: 0 };
  const window = { addEventListener: noop, devicePixelRatio: 1, matchMedia: q => ({ matches: view.landscape && q.includes('landscape') }) };
  const M = Object.create(Math); M.random = mulberry32(seed);
  const globals = { window, document: { getElementById: el, addEventListener: noop, querySelector: () => ({ outerHTML: '' }), querySelectorAll: () => [], createDocumentFragment: () => ({ appendChild: noop }) },
    localStorage: { getItem: () => null, setItem: (...a) => writes.push(a), removeItem: noop }, performance: { now: () => clock.now }, location: { search, hash: '', href: 'https://example.test/' }, navigator: {}, Math: M,
    requestAnimationFrame: fn => { fn.id = ++clock.id; frames.push(fn); return fn.id; }, cancelAnimationFrame: id => { const i = frames.findIndex(f => f.id === id); if (i >= 0) frames.splice(i, 1); }, setTimeout: fn => timers.push(fn), clearTimeout: noop, setInterval: noop, clearInterval: noop };
  new Function(...Object.keys(globals), src)(...Object.values(globals));
  return Object.assign(window.__ctl, { els, writes, frames, timers, clock });
}
const failures = []; let failed = 0;
const check = (ok, msg) => { if (!ok && ++failed <= 30) failures.push(msg); };

// ---------- The spec, in this script's own numbers ----------
const NET_Y = 6.70, HALF = 3.05, LINE = 0.04, LENGTH = 13.40, PATCH = 0.010, CORK = 0.013, BACK = 0.072, SKIRT = 0.0325, g = 9.81, VT = 6.8;
const SPEC = { clear: { z: [2.3, 2.8], v: [45, 65] }, smash: { z: [2.6, 3.0], v: [70, 100] }, drive: { z: [1.4, 1.9], v: [35, 50] }, flick: { z: [0, 1.1] } };
const netTop = x => 1.524 + (1.55 - 1.524) * Math.min(1, Math.abs(x) / HALF);
const within = (v, [a, b]) => v >= a - 1e-9 && v <= b + 1e-9;
function refly(b) {   // full 3D, midpoint steps of 0.5 ms
  let p = [b.xo, b.yo, b.zo], c = Math.cos(b.angle), v = [b.v * c * b.ux, b.v * c * b.uy, b.v * Math.sin(b.angle)], net = null, t = 0; const h = 0.0005;
  const acc = v => { const k = g / (VT * VT) * Math.hypot(...v); return [-k * v[0], -k * v[1], -g - k * v[2]]; };
  for (;;) {
    const a = acc(v), m = v.map((x, i) => x + a[i] * h / 2), am = acc(m), q = p.map((x, i) => x + m[i] * h), w = v.map((x, i) => x + am[i] * h);
    if (p[1] > NET_Y && q[1] <= NET_Y) { const k = (p[1] - NET_Y) / (p[1] - q[1]); net = [p[0] + (q[0] - p[0]) * k, p[2] + (q[2] - p[2]) * k]; }
    if (q[2] <= CORK) { const k = (p[2] - CORK) / (p[2] - q[2]); return { x: p[0] + (q[0] - p[0]) * k, y: p[1] + (q[1] - p[1]) * k, t: t + h * k, net, speed: Math.hypot(...w), descent: Math.atan2(-w[2], Math.hypot(w[0], w[1])) }; }
    p = q; v = w; t += h;
  }
}

// ---------- Every chair and shot ----------
const games = { landscape: boot(), portrait: boot({ view: { width: 720, height: 900, landscape: false } }) };
const { badminton: B } = games.landscape, stats = {}; let count = 0, ins = 0, minClear = Infinity, worst = 0;
for (const seat of Object.keys(B.SEATS)) for (const shot of Object.keys(B.SHOTS)) for (let i = 0; i < PER_CASE; i++) {
  const b = B.make(seat, shot), tag = `${seat} ${shot} ${i} (m=${(b.m * 1000).toFixed(1)} mm)`, f = refly(b), st = stats[shot] ||= { speed: [], descent: [], time: [], height: [] };
  count++; ins += b.isIn;
  // the launch
  check(within(b.zo, SPEC[shot].z) && (!SPEC[shot].v || within(b.v, SPEC[shot].v)), `${tag}: contact ${b.zo.toFixed(2)} m at ${b.v.toFixed(0)} m/s is outside the shot's ranges`);
  check(b.yo > NET_Y && b.yo <= LENGTH && Math.abs(b.xo) <= HALF, `${tag}: hit from (${b.xo}, ${b.yo}), not inside the far court`);
  if (shot === 'smash') check(b.angle < 0, `${tag}: a smash must be aimed downward`);
  if (shot === 'clear') check(b.angle > 0 && b.yo > LENGTH - 3.35 && f.descent > 60 * Math.PI / 180, `${tag}: not a clear from the rear court coming down steeply`);
  if (shot === 'flick') check(b.yo > NET_Y + 1.98 && b.xo * b.xL < 0, `${tag}: serve not from behind the short service line, diagonally opposite`);
  // the flight, re-flown independently
  const off = Math.hypot(f.x - b.xL, f.y - b.yL) * 1000; worst = Math.max(worst, off);
  check(off < 1, `${tag}: lands ${off.toFixed(2)} mm from the intended spot`);
  check(f.net && Math.abs(f.net[0]) < HALF, `${tag}: crosses the net at x = ${f.net?.[0]}, not between the posts`);
  minClear = Math.min(minClear, f.net[1] - netTop(f.net[0]));
  check(f.net[1] - netTop(f.net[0]) > SKIRT, `${tag}: only ${((f.net[1] - netTop(f.net[0])) * 1000).toFixed(0)} mm over the net`);
  check(f.y > 0.04 - 0.3 && b.yL < NET_Y, `${tag}: lands at y = ${f.y}`);
  st.speed.push(f.speed); st.descent.push(f.descent * 180 / Math.PI); st.time.push(f.t);
  // the drawn path: from the hit, onto the spot, then tipping over without moving
  const p0 = B.at(b, b.t0), p1 = B.at(b, -1e-9), c = B.at(b, 0), r = B.at(b, 0.15), late = B.at(b, 3);
  check(Math.hypot(p0.x - b.xo, p0.y - b.yo, p0.z - b.zo) < 1e-6 && Math.abs(-b.t0 - f.t) < 0.001, `${tag}: the path must start at the hit, ${f.t.toFixed(3)} s before landing`);
  check(Math.hypot(p1.x - c.x, p1.y - c.y, p1.z - c.z) < 1e-4 && Math.hypot(...p1.dir.map((v, k) => v - c.dir[k])) < 1e-3, `${tag}: the shuttle jumps at landing`);
  check([c, r, late].every(q => q.x === b.xL && q.y === b.yL && q.z === CORK), `${tag}: the cork must stay where it landed`);
  check(JSON.stringify(r.dir) === JSON.stringify(late.dir), `${tag}: still tipping after 150 ms`);
  for (let t = 0; t <= 0.15; t += 0.01) { const d = B.at(b, t).dir, low = CORK - d[2] * BACK - SKIRT * Math.hypot(d[0], d[1]); check(low > -1e-6, `${tag}: the skirt goes ${(-low * 1000).toFixed(1)} mm through the floor`); }
  check(Math.abs(CORK - r.dir[2] * BACK - SKIRT * Math.hypot(r.dir[0], r.dir[1])) < 1e-6, `${tag}: not resting on its side`);
  // the verdict: trace the cork's patch against the judged line (sideline x in [HALF-LINE, HALF], back boundary y in [0, LINE])
  let gap = Infinity; for (let k = 0; k < 720; k++) { const a = k / 360 * Math.PI; gap = Math.min(gap, seat === 'sideline' ? b.xL + PATCH * Math.cos(a) - HALF : -(b.yL + PATCH * Math.sin(a))); }
  check((gap <= 0) === b.isIn, `${tag}: the patch ${gap <= 0 ? 'touches' : 'misses'} the line but isIn=${b.isIn}`);
  check(Math.abs(gap - b.m) < 1e-6, `${tag}: measured gap ${(gap * 1000).toFixed(2)} mm differs from the margin`);
  check(Math.abs(b.m) >= 0.02 && Math.abs(b.m) <= 0.22, `${tag}: margin outside tennis Club's 20-220 mm`);
  // only the judged line can decide the call
  if (seat === 'sideline') check(b.yL - PATCH > (shot === 'flick' ? 0.76 + LINE : LINE), `${tag}: also near another line`);
  else check(Math.abs(b.xL) + PATCH < 2.59 - LINE, `${tag}: also near the singles sideline`);
  // in the picture all the way
  for (const [name, G] of Object.entries(games)) {
    const V = G.badminton, land = { x: b.xL, y: b.yL }, rail = G.H * 0.05, top = name === 'landscape' ? 0.2 : 0.02;   // landscape: below the HUD, down to the 800x450 iframe
    for (let k = 0; k <= 60; k++) {
      const t = b.t0 * (1 - k / 60), p = V.at(b, t); V.look(V.SEATS[seat], land, p); const q = G.proj(p.x, p.y, p.z);
      check(q.d > 0.5 && q.sx > 12 && q.sx < G.W - 12 && q.sy > top * G.H && q.sy < G.H - rail, `${tag} ${name}: out of the picture ${(-t).toFixed(2)} s before landing (${q.sx.toFixed(0)}, ${q.sy.toFixed(0)}, d ${q.d.toFixed(1)})`);
      st.height.push(p.z);
    }
    const held = [0, 0.05, 0.15, 2].map(t => { V.look(V.SEATS[seat], land, V.at(b, t)); return [G.cam.yaw, G.cam.pitch, G.FPX]; });
    V.look(V.SEATS[seat], land, null);
    check(held.every(h => Math.abs(h[0] - G.cam.yaw) < 1e-12 && Math.abs(h[1] - G.cam.pitch) < 1e-12 && h[2] === G.FPX && h[2] === 1400), `${tag} ${name}: the view must hold still on the line from first contact`);
  }
}
check(ins > 0.4 * count && ins < 0.6 * count, `${ins} of ${count} shuttles are in, expected about half`);

// ---------- A whole session, at several refresh rates ----------
for (const hz of [30, 60, 144, 240]) {
  const frames = [], timers = [], s = boot({ seed: hz, frames, timers }), { S } = s;
  const tick = () => { s.clock.now += 1000 / hz; for (const f of frames.splice(0)) f(s.clock.now); };
  const until = (done, what) => { const end = s.clock.now + 10000; while (!done()) { if (s.clock.now > end) throw new Error(`${hz} Hz: stuck waiting for ${what}`); tick(); } };
  s.els.go.onclick();
  const asked = {};
  for (let n = 0; n < 12; n++) {
    const b = s.ball, due = s.clock.now + 700 - b.t0 * 1000, right = n % 3 !== 0; timers.length = 0;
    s.makeCall('in'); check(S.phase === 'flight', `${hz} Hz: a call before landing must be ignored`);
    until(() => S.phase !== 'flight', 'first contact');
    check(s.clock.now >= due - 1e-6 && s.clock.now - due <= 1000 / hz + 1e-6, `${hz} Hz: the call window opened ${(s.clock.now - due).toFixed(1)} ms after first contact`);
    for (let i = 0; i < hz * 3; i++) tick();
    check(S.phase === 'window' && !s.els.btnIn.disabled, `${hz} Hz: practice must wait for the call`);
    s.makeCall(b.isIn === right ? 'in' : 'out'); (asked[b.shot] ||= [0, 0])[1]++; asked[b.shot][0] += right;
    timers.shift()(); const t0 = s.clock.now; check(s.replay, `${hz} Hz: no replay after the call`);
    until(() => !s.replay, 'the replay to end');
    const want = (Math.min(0.5, -b.t0) + 0.15) / 0.25 + 0.6, took = (s.clock.now - t0) / 1000;
    check(Math.abs(took - want) < 3 / hz, `${hz} Hz: the 1/4 speed replay took ${took.toFixed(2)} s, expected ${want.toFixed(2)} s`);
    check(s.els.card.innerHTML.includes(`by ${Math.round(Math.abs(b.m) * 1000)} mm`) && s.els.card.innerHTML.includes(right ? 'Good call' : 'Overruled'), `${hz} Hz: the review must show the verdict and margin`);
    s.els.nx.onclick();
  }
  for (const k of Object.keys(s.badminton.SHOTS)) { const [ok, n] = asked[k] || [0, 0], t = s.badminton.tally[k]; check(t.ok === ok && t.n === n, `${hz} Hz: ${k} accuracy is ${t.ok}/${t.n}, expected ${ok}/${n}`); }
  check(s.writes.length === 0, `${hz} Hz: badminton wrote to storage: ${s.writes.map(w => w[0]).join(', ')}`);
}
{ const seats = new Set(Array.from({ length: 20 }, (_, i) => { const s = boot({ seed: i + 1 }); s.els.go.onclick(); return s.ball.seat; })); check(seats.size === 2, `only ${[...seats]} in 20 sessions, expected both chairs`); }
for (const search of ['', '?sport=tennis', '?sport=']) check(boot({ search }).badminton === null, `badminton must not exist for "${search}"`);

if (failed) { console.error(`badminton check failed: ${failed} problem(s)`); for (const f of failures) console.error('  ' + f); process.exit(1); }
const range = a => { const s = [...a].sort((x, y) => x - y), q = p => s[Math.floor(p * (s.length - 1))]; return d => `${q(0).toFixed(d)}-${q(1).toFixed(d)} (median ${q(0.5).toFixed(d)})`; };
console.log(`badminton check passed: ${count} shuttles, 2 chairs, 4 shots; least net clearance ${(minClear * 1000).toFixed(0)} mm; at most ${worst.toFixed(2)} mm from the intended spot when re-flown; verdicts match the cork patch; in the picture throughout`);
for (const [k, s] of Object.entries(stats)) console.log(`  ${k.padEnd(6)} landing ${range(s.speed)(1)} m/s, descent ${range(s.descent)(0)} deg, flight ${range(s.time)(2)} s, peak ${Math.max(...s.height).toFixed(1)} m`);
