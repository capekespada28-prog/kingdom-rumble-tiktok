// Checks the game before it goes live. Usage: node tests/check.js [index.html|test.html]   (needs Playwright)
// The game runs on a fake clock, so minutes of play take seconds. Exit code 1 means: do not publish.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const file = process.argv[2] || 'test.html';
const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const mark = '      let audioCtx = null;';
if (html.split(mark).length !== 2) throw new Error('hook line not found in ' + file);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-'));
fs.writeFileSync(path.join(dir, file), html.replace(mark, `      window.__g = { s: state, enq: (e) => enqueueEvent(e), boss: () => spawnBoss(), scale: () => raidScale(), wishes: () => wishes, save: () => saveFighters() };\n${mark}`));

const clock = () => {
  let T = 1000, q = [];
  performance.now = () => T;
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.pump = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { T += 1000 / 60; const a = q; q = []; a.forEach((f) => f(T)); } };
  window.say = (id, comment) => __g.enq({ event: 'chat', data: { uniqueId: id, nickname: id, comment, msgId: Math.random() + id } });
  window.tap = (id, n) => __g.enq({ event: 'like', data: { uniqueId: id, nickname: id, likeCount: n, msgId: Math.random() + id } });
  window.gift = (id, giftName, diamondCount) => __g.enq({ event: 'gift', data: { uniqueId: id, nickname: id, giftName, diamondCount, repeatCount: 1, giftType: 1, repeatEnd: true, msgId: Math.random() + id } });
  window.fill = (n, hp = []) => { for (let i = 0; i < n; i++) say('u' + i, 'hi'); pump(1.5); hp.forEach((v, i) => { __g.s.tokens.get('u' + i).score = v; }); pump(7); };
  window.hp = (id) => __g.s.tokens.get(id).score;
};
const BIG = [14000, 12000, 8100, 5500, 5300, 4500, 4100, 2200, 1900, 1500, 1000, 820, 720, 610, 590];
const SMALL = [2700, 725, 275, 122];

(async () => {
  const browser = await chromium.launch();
  const url = (q) => `file://${dir}/${file}?mode=live&host=me${q || ''}`;
  let failed = 0;
  const check = async (name, run, q) => {
    const ctx = await browser.newContext({ viewport: { width: 540, height: 960 } });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(clock);
    let out;
    try { await page.goto(url(q)); out = await run(page); } catch (e) { out = [false, e.message.split('\n')[0]]; }
    const ok = out[0] && !errors.length;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${out[1]}${errors.length ? ' ERRORS ' + errors.join('; ') : ''}`);
    await ctx.close();
  };
  // average over a few games, because fights are random
  const avg = async (page, n, fn, arg) => { let sum = 0; for (let i = 0; i < n; i++) { await page.evaluate(() => localStorage.clear()); await page.goto('about:blank'); await page.goto(url()); sum += await page.evaluate(fn, arg); } return Math.round(sum / n); };

  const tapGain = (players, hps, who) => check(`taps raise HP (${players} players, #${who + 1})`, async (p) => {
    const net = await avg(p, 4, ([n, h, id]) => { fill(n, h); const a = hp(id); for (let i = 0; i < 20; i++) { tap(id, 15); pump(2); } return hp(id) - a; }, [players, hps, 'u' + who]);
    return [net >= 400, `300 taps in 40s = ${net} HP (want 400 or more)`];
  });

  await Promise.all([
    ...(file === 'test.html' ? [check('tester panel follows live rules', async (p) => {
      await p.goto(`file://${dir}/${file}`);
      return p.evaluate(() => {
        pump(1); const all = () => [...document.querySelectorAll('#bridgePanel .grid button')], press = (t) => { all().find((b) => b.textContent.startsWith(t)).click(); pump(0.1); };
        press('+10 comment'); const bots = [...__g.s.tokens.values()].filter((t) => t.isBot).length, start = hp('viewer1');
        const top = [...__g.s.tokens.values()].sort((a, b) => b.score - a.score)[0], b = top.score; press('Leader taps x15'); const got = top.score - b;
        press('Rose'); const waiting = __g.wishes().length; press('!do');
        const names = all().map((x) => x.textContent); all().forEach((x) => { x.click(); pump(0.2); });
        return [bots === 0 && start === 100 && got >= 15 && got <= 75 && waiting === 1 && !names.some((x) => /Chance|Burst|Clash/.test(x)), `${names.length} buttons, joins with ${start} HP, 15 taps = ${got} HP`]; }); })]
      : [check('live page has no fake viewers or gifts', async (p) => { await p.goto(`file://${dir}/${file}`); return p.evaluate(() => { pump(1); const t = [...document.querySelectorAll('button')].map((b) => b.textContent).join(); return [!/comment|taps x|Rose|Burst|Chance/.test(t), 'buttons checked']; }); })]),
    tapGain(6, SMALL, 0), tapGain(6, SMALL, 4), tapGain(43, BIG, 0), tapGain(43, BIG, 1),
    check('gifts and follows give nothing', (p) => p.evaluate(() => {
      say('a', 'hi'); pump(1); const b = hp('a'); gift('a', 'Rose', 1); gift('a', 'Lion', 30000); __g.enq({ event: 'follow', data: { uniqueId: 'z' } }); __g.enq({ event: 'member', data: { uniqueId: 'y' } }); pump(1);
      const s = __g.s; return [hp('a') === b && !s.tokens.has('z') && !s.tokens.has('y') && __g.wishes().length === 2, `HP ${b} -> ${hp('a')}, ${__g.wishes().length} gifts waiting for the host`]; })),
    check('no gift or coin prompts on screen', (p) => p.evaluate(() => { fill(8); const t = document.body.innerText; return [!/coin|send |gift/i.test(t), 'text checked']; })),
    check('each tap gives 1 to 5 HP', (p) => p.evaluate(() => {
      say('a', 'hi'); pump(1); const seen = new Set();
      for (let i = 0; i < 200; i++) { const b = hp('a'); tap('a', 1); pump(0.05); seen.add(hp('a') - b); }
      const b = hp('a'); tap('a', 3000); pump(0.1); const big = hp('a') - b;
      const c = hp('a'); for (let i = 0; i < 20; i++) { tap('a', 50000); pump(0.05); } const huge = hp('a') - c; // no cap on taps or HP
      return [[...seen].sort().join() === '1,2,3,4,5' && big > 8500 && big < 9500 && huge > 2.99e6 && huge < 3.01e6, `one tap: ${[...seen].sort().join()}; 3,000 taps: ${big} HP; 1,000,000 taps: ${huge} HP`]; })),
    check('each gift has its own sound', async (p) => {
      await p.addInitScript(() => { // a stand-in audio card that writes down every note
        window.notes = [];
        const param = (on) => ({ setValueAtTime: (v) => on && on(v), exponentialRampToValueAtTime() {} });
        window.AudioContext = class { constructor() { this.state = 'running'; this.destination = {}; } get currentTime() { return performance.now() / 1000; } resume() { return Promise.resolve(); }
          createOscillator() { const o = { connect() {}, disconnect() {}, stop() {}, start: (t) => notes.push([Math.round(o.f), t]) }; o.frequency = param((v) => { o.f = v; }); return o; }
          createGain() { return { gain: param(), connect() {}, disconnect() {} }; } };
      });
      await p.reload();
      return p.evaluate(() => {
        pump(1); const heard = (run) => { pump(6); notes.length = 0; run(); pump(0.1); return notes.map((n) => n[0]).join('-'); };
        const names = ['Rose', 'Finger Heart', 'Doughnut', 'Perfume', 'Little Crown', 'Boxing Gloves'], tunes = names.map((g) => heard(() => gift('x', g, 7)));
        const again = heard(() => gift('y', 'Doughnut', 7)) === tunes[2];
        const waiting = __g.wishes().length, effect = heard(() => say('me', '!do'));
        pump(6); notes.length = 0; for (let i = 0; i < 60; i++) gift('z', 'Rose', 1); pump(0.5); const flood = notes.length / 3;
        return [new Set(tunes).size === 6 && !tunes.includes('') && again && waiting === 7 && !!effect && flood >= 3 && flood <= 12, `${new Set(tunes).size} of 6 tunes differ, approval sound ${effect}, 60 roses at once play ${flood} tunes`]; }); }),
    check('fancy names are not cut in half', (p) => p.evaluate(() => {
      const bold = Array.from('Luis Miguelena').map((c) => /[a-z]/.test(c) ? String.fromCodePoint(0x1D41A + c.charCodeAt(0) - 97) : /[A-Z]/.test(c) ? String.fromCodePoint(0x1D400 + c.charCodeAt(0) - 65) : c).join('');
      __g.enq({ event: 'chat', data: { uniqueId: 'l', nickname: bold, comment: 'hi' } }); pump(0.5);
      return [__g.s.tokens.get('l').handle === bold, __g.s.tokens.get('l').handle]; })),
    check('other words approve a wish', (p) => p.evaluate(() => {
      const left = ['!approve', '!yes', '!OK'].map((m) => { gift('u1', 'Rose', 1); pump(0.2); say('me', m); pump(0.2); return __g.wishes().length; });
      gift('u1', 'Rose', 1); pump(0.2); say('u1', '!approve'); pump(0.2); const viewer = __g.wishes().length;
      return [left.join() === '0,0,0' && viewer === 1, `left after approving: ${left}, a viewer typing it: ${viewer} still waiting`]; })),
    check('join with 10 taps', (p) => p.evaluate(() => { tap('q', 9); pump(1); const a = __g.s.tokens.has('q'); tap('q', 1); pump(1); return [!a && __g.s.tokens.has('q'), '9 taps no, 10 taps yes']; })),
    check('!dash moves a fighter in a crowd', (p) => p.evaluate(() => { fill(43); let sum = 0; for (let i = 0; i < 43; i++) { const t = __g.s.tokens.get('u' + i); say('u' + i, '!dash'); const x = t.x, y = t.y; pump(0.5); sum += Math.hypot(t.x - x, t.y - y); } return [sum / 43 > 30, `${Math.round(sum / 43)} px`]; })),
    ...[[3, []], [43, BIG], [100, BIG]].map(([n, h]) => check(`boss can be beaten (${n} players)`, async (p) => {
      const won = await avg(p, 5, ([k, v]) => { fill(k, v); __g.boss(); const b = __g.s.tokens.get('shadow_boss'); for (let t = 0; t < 62 && __g.s.tokens.has('shadow_boss'); t++) pump(1); return b.score <= 0 ? 100 : 0; }, [n, h]);
      return [won >= 20, `${won}% won`]; })),
    check('host chat commands', (p) => p.evaluate(() => {
      fill(5); const s = __g.s, w = () => document.getElementById('welcome').textContent;
      gift('u1', 'Doughnut', 30); pump(0.2); say('stranger', '!thank'); pump(0.2); const safe = __g.wishes().length === 1;
      say('me', '!thank'); pump(0.2); const thanked = __g.wishes().length === 0;
      gift('u1', 'Rose', 1); pump(0.2); say('me', '!do'); pump(0.2); const did = __g.wishes().length === 0;
      say('me', '!pause'); pump(0.2); const paused = s.pauseT > 0; say('me', '!resume'); pump(0.2);
      return [safe && thanked && did && paused && !(s.pauseT > 0), JSON.stringify({ safe, thanked, did, paused })]; })),
    check('rounds restart by themselves', (p) => p.evaluate(() => { fill(6, [5000]); pump(45); const end = __g.s.phase; pump(12); return [end === 'ROUND_END' && __g.s.phase === 'PLAY' && hp('u0') < 2000, `${end}, then ${__g.s.phase}`]; }), '&round=50'),
    check('a refresh keeps the round', async (p) => {
      const before = await p.evaluate(() => { fill(6, [5000, 900]); gift('u3', 'Rose', 1); pump(60); __g.save(); return [__g.s.timeLeft, hp('u0')]; });
      await p.reload();
      const after = await p.evaluate(() => [__g.s.timeLeft, hp('u0'), __g.s.tokens.size, __g.wishes().length]);
      return [Math.abs(after[0] - before[0]) < 2 && Math.abs(after[1] - before[1]) < 2 && after[2] === 6 && after[3] === 1, `clock ${Math.round(before[0])} -> ${Math.round(after[0])}s, HP ${before[1]} -> ${after[1]}, ${after[2]} fighters, ${after[3]} gift`]; }),
    check('a new stream starts fresh', async (p) => {
      await p.evaluate(() => { fill(6, [5000]); pump(60); __g.save(); });
      // the page saves itself while closing, so age the save from the next page, before the game reads it
      await p.addInitScript(() => { const k = Object.keys(localStorage).find((x) => x.includes('round')); if (k) { const d = JSON.parse(localStorage.getItem(k)); d.at -= 3600e3; localStorage.setItem(k, JSON.stringify(d)); } });
      await p.reload();
      const r = await p.evaluate(() => { const n = __g.s.tokens.size; say('u0', 'hi'); pump(1); return [n, hp('u0'), __g.s.timeLeft]; });
      return [r[0] === 0 && r[1] <= 100 && r[2] > 895, `${r[0]} fighters, returning viewer has ${r[1]} HP`]; }),
    check('a damaged save does no harm', async (p) => { await p.addInitScript(() => { for (const k of Object.keys(localStorage)) if (/round|fighters/.test(k)) localStorage.setItem(k, '{"at":' + Date.now() + ',"here":5,"wishes":{}}'); }); await p.evaluate(() => { fill(3); __g.save(); }); await p.reload(); return p.evaluate(() => { fill(3); return [__g.s.tokens.size === 3, 'still plays']; }); }),
  ]);
  await browser.close();
  fs.rmSync(dir, { recursive: true });
  console.log(failed ? `${failed} FAILED: do not publish` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})();
