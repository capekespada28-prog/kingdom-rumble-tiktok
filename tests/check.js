// Checks the game before it goes live. Usage: node tests/check.js [index.html|test.html]   (needs Playwright)
// The game runs on a fake clock, so minutes of play take seconds. Exit code 1 means: do not publish.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const file = process.argv[2] || 'test.html';
const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const mark = '      let audioCtx = null;';
if (html.split(mark).length !== 2) throw new Error('hook line not found in ' + file);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-'));
fs.writeFileSync(path.join(dir, file), html.replace(mark, `      window.__g = { s: state, enq: (e) => enqueueEvent(e), boss: (w) => spawnBoss(w), scale: () => raidScale(), wishes: () => wishes, save: () => saveFighters(), careers: () => careers, level: (id) => levelOf(careers[id]), title: (id) => titleOf(careers[id]), effects: (id) => ({ spin: spins.has(id), shake: state.quakeT > 0, grow: grows.has(id) }), view: () => ({ ...view }), perks: () => ({ guard: guards.size, spin: spins.size, armor: (id) => armor.get(id) || 0 }), top: () => arenaTop(), night: () => night, final: () => ({ next: finalNext, ids: [...finalists] }), gone: (id) => lastSeen.set(id, -1e12) };\n${mark}`));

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
  const url = (q, host) => `file://${dir}/${file}?mode=live&host=${host || 'me'}${q || ''}`;
  let failed = 0;
  const only = process.argv[3]; // node tests/check.js test.html refresh   runs only the checks with that word
  const part = process.env.PART && process.env.PART.split('/').map(Number); let seq = 0; // PART=1/3 runs the first third, so parts can run side by side
  const check = async (name, run, q, host) => {
    if (only && !name.includes(only)) return;
    if (part && seq++ % part[1] !== part[0] - 1) return;
    const ctx = await browser.newContext({ viewport: { width: 540, height: 960 } });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(clock);
    let out;
    try { await page.goto(url(q, host)); out = await run(page); } catch (e) { out = [false, e.message.split('\n').slice(0, 4).join(' ')]; }
    const ok = out[0] && !errors.length;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${out[1]}${errors.length ? ' ERRORS ' + errors.join('; ') : ''}`);
    await ctx.close();
  };
  // average over a few games, because fights are random
  const avg = async (page, n, fn, arg) => { let sum = 0; for (let i = 0; i < n; i++) { await page.evaluate(() => localStorage.clear()); await page.goto('about:blank'); await page.goto(url()); sum += await page.evaluate(fn, arg); } return Math.round(sum / n); };

  // six still fighters, one gift each time: what does everybody lose?
  const powers = (on) => (p) => p.evaluate((on) => {
    fill(6); const s = __g.s, T = (i) => s.tokens.get('u' + i), HP = [2000, 1000, 500, 150, 5000, 100];
    const set = (near) => { for (let i = 0; i < 6; i++) { const t = T(i); t.score = HP[i]; t.shield = 0; t.vx = t.vy = 0; t.tapUntil = 0; } };
    const hold = (sec, near) => { for (let k = 0; k < sec * 60; k++) { for (let i = 0; i < 6; i++) { const t = T(i); t.x = i === 0 ? 150 : 90 + (i % 2) * 300; t.y = 95 + Math.floor(i / 2) * 165; if (near && i === 1) { t.x = T(0).x + T(0).r + t.r + 24; t.y = T(0).y; } t.vx = t.vy = 0; } pump(1 / 60); } };
    const lost = () => HP.map((h, i) => h - T(i).score);
    const send = (g, c) => { gift('u0', g, c); pump(0.05); say('me', '!spin'); };
    set(); hold(1); set(); send('Rose', 1); hold(11, true); const spin = lost(); T(1).shield = 0;
    hold(1); set(); send('Finger Heart', 5); hold(4); const shake = lost();
    set(); send('Ten Coin Gift', 10); hold(1); const armor = __g.perks().armor('u0'); gift('u1', 'Finger Heart', 5); pump(0.05); say('me', '!spin'); hold(4); const left = __g.perks().armor('u0'), covered = HP[0] - T(0).score; hold(18); const gone = __g.perks().guard === 0;
    const none = (a) => a.every((v) => v === 0);
    return [on ? spin[1] >= 180 && spin[1] <= 220 && spin[0] === 0 && shake[0] === 0 && shake[4] === 300 && shake[1] === 271 && shake[2] >= 130 && shake[2] <= 150 && T(5).score > 0 && armor === 300 && left === 0 && covered === 0 && gone
      : none(spin) && none(shake) && armor === 0 && covered === 0 && gone, JSON.stringify({ hp: HP, lostToBlades: spin, lostToShake: shake, shield: [armor, left], covered, gone })];
  }, on);
  const soundCard = () => { // a stand-in audio card that writes down every note
        window.notes = [];
        const param = (on) => ({ setValueAtTime: (v) => on && on(v), exponentialRampToValueAtTime() {} });
        window.AudioContext = class { constructor() { this.state = 'running'; this.destination = {}; } get currentTime() { return performance.now() / 1000; } resume() { return Promise.resolve(); }
          createOscillator() { const o = { connect() {}, disconnect() {}, stop() {}, start: (t) => notes.push([Math.round(o.f), t]) }; o.frequency = param((v) => { o.f = v; }); return o; }
          createGain() { return { gain: param(), connect() {}, disconnect() {} }; } };
      };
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
        return [bots === 0 && start === 100 && got >= 30 && got <= 150 && waiting === 1 && !names.some((x) => /Chance|Burst|Clash/.test(x)), `${names.length} buttons, joins with ${start} HP, 15 taps = ${got} HP`]; }); })]
      : [check('live page has no fake viewers or gifts', async (p) => { await p.goto(`file://${dir}/${file}`); return p.evaluate(() => { pump(1); const t = [...document.querySelectorAll('button')].map((b) => b.textContent).join(); return [!/comment|taps x|Rose|Burst|Chance/.test(t), 'buttons checked']; }); })]),
    tapGain(6, SMALL, 0), tapGain(6, SMALL, 4), tapGain(43, BIG, 0), tapGain(43, BIG, 1),
    check('gifts and follows give nothing', (p) => p.evaluate(() => {
      say('a', 'hi'); pump(1); const b = hp('a'); gift('a', 'Rose', 1); gift('a', 'Lion', 30000); __g.enq({ event: 'follow', data: { uniqueId: 'z' } }); __g.enq({ event: 'member', data: { uniqueId: 'y' } }); pump(1);
      const s = __g.s; return [hp('a') === b && !s.tokens.has('z') && !s.tokens.has('y') && __g.wishes().length === 2, `HP ${b} -> ${hp('a')}, ${__g.wishes().length} gifts waiting for the host`]; })),
    check('no gift or coin prompts on screen', (p) => p.evaluate(() => { fill(8); const t = document.body.innerText; return [!/coin|send |gift/i.test(t), 'text checked']; })),
    check('each tap gives 2 to 10 HP', (p) => p.evaluate(() => {
      say('a', 'hi'); pump(1); const seen = new Set();
      for (let i = 0; i < 200; i++) { const b = hp('a'); tap('a', 1); pump(0.05); seen.add(hp('a') - b); }
      const b = hp('a'); tap('a', 3000); pump(0.1); const big = hp('a') - b;
      const c = hp('a'); for (let i = 0; i < 20; i++) { tap('a', 50000); pump(0.05); } const huge = hp('a') - c; // no cap on taps or HP
      return [[...seen].sort((x, y) => x - y).join() === '2,3,4,5,6,7,8,9,10' && big > 17400 && big < 18600 && huge > 5.98e6 && huge < 6.02e6, `one tap: ${[...seen].sort().join()}; 3,000 taps: ${big} HP; 1,000,000 taps: ${huge} HP`]; })),
    check('gifts are silent until the host command, then each has its own sound', async (p) => { // the live game must ignore these old link options
      if (file === 'index.html') await p.goto(p.url() + '&giftsfx=1&auto=1&power=1');
      await p.addInitScript(soundCard); await p.reload();
      return p.evaluate(() => {
        pump(1); let early = 0; const names = ['Rose', 'Finger Heart', 'Doughnut', 'Perfume', 'Little Crown', 'Boxing Gloves'];
        const tunes = names.map((g) => { notes.length = 0; gift('x', g, 7); pump(7); early += notes.length; notes.length = 0; say('me', 'dash'); pump(0.1); const t = notes.map((n) => n[0]).join('-'); pump(6); return t; });
        return [early === 0 && new Set(tunes).size === 6 && !tunes.includes('') && !__g.wishes().length, `notes before the command: ${early}; ${new Set(tunes).size} of 6 sounds differ`]; }); }),
    check('fancy names are not cut in half', (p) => p.evaluate(() => {
      const bold = Array.from('Luis Miguelena').map((c) => /[a-z]/.test(c) ? String.fromCodePoint(0x1D41A + c.charCodeAt(0) - 97) : /[A-Z]/.test(c) ? String.fromCodePoint(0x1D400 + c.charCodeAt(0) - 65) : c).join('');
      __g.enq({ event: 'chat', data: { uniqueId: 'l', nickname: bold, comment: 'hi' } }); pump(0.5);
      return [__g.s.tokens.get('l').handle === bold, __g.s.tokens.get('l').handle]; })),
    check('other words approve a wish', (p) => p.evaluate(() => {
      const left = ['!approve', '!yes', '!OK', '!spin'].map((m) => { gift('u1', 'Rose', 1); pump(0.2); say('me', m); pump(0.2); return __g.wishes().length; });
      gift('u1', 'Rose', 1); pump(0.2); say('u1', '!approve'); pump(0.2); const viewer = __g.wishes().length;
      return [left.join() === '0,0,0,0' && viewer === 1, `left after approving: ${left}, a viewer typing it: ${viewer} still waiting`]; })),
    check('!dash from a host handles the oldest gift', (p) => p.evaluate(() => {
      fill(3); gift('u1', 'Rose', 1); gift('u1', 'Doughnut', 30); pump(0.2); const n = () => __g.wishes().length;
      say('u2', '!dash'); pump(0.2); const a = n(); say('me', '!dash'); pump(0.2); const b = n(); say('me', '!dash'); pump(0.2); const c = n(); say('me', '!dash'); pump(0.2);
      return [`${a}${b}${c}${n()}` === '2100', `waiting: viewer ${a}, host ${b}, then ${c}`]; })),
    check('a second host account works', (p) => p.evaluate(() => { gift('u1', 'Rose', 1); pump(0.2); say('stranger', '!spin'); pump(0.2); const a = __g.wishes().length; say('Helper', '!spin'); pump(0.2); return [a === 1 && !__g.wishes().length, 'helper approved, stranger ignored']; }), '', 'me,@helper'),
    check('boss HP follows the room', (p) => p.evaluate(() => {
      fill(3); const few = __g.scale().hp; fill(20); const more = __g.scale().hp;
      for (const t of __g.s.tokens.values()) t.score = 5000; const strong = __g.scale().hp;
      return [few < more && more * 2 < strong, `3 new players ${few}, 20 new ${more}, 20 with 5K each ${strong}`]; })),
    ...[[8, 2], [43, 3]].map(([n, want]) => check(`boss wave at 7:00 (${n} players)`, (p) => p.evaluate(([n, want]) => {
      fill(n, [8500, 7200, 3300]); const s = __g.s, B = () => [...s.tokens.values()].filter((t) => t.isBoss);
      s.timeLeft = 422; pump(1); const early = B().length; pump(8); const b = B(), names = new Set(b.map((t) => t.handle)).size, hpOk = b.every((t) => t.raidMax >= 600);
      const low = []; for (const x of b) { const other = B().filter((t) => t !== x).map((t) => t.score); x.score = 1; pump(0); low.push(other.every((v) => v > 1)); x.score = x.raidMax; }
      b.forEach((t) => { t.score = 1e7; }); pump(30); const alive = [...s.tokens.values()].filter((t) => !t.isBoss).every((t) => t.score > 0);
      pump(50); const gone = B().length; let again = 0; for (let i = 0; i < 60; i++) { pump(1); again = Math.max(again, B().length); }
      return [early === 0 && b.length === want && names === want && hpOk && alive && gone === 0 && again <= 1, `${b.length} bosses with ${b[0] && b[0].raidMax} HP each, gone after the timer, later raids ${again}`]; }, [n, want]))),
    check('each wave boss rewards its own fighters', (p) => p.evaluate(() => {
      fill(8); const s = __g.s; __g.boss(true); const B = () => [...s.tokens.values()].filter((t) => t.isBoss), [a, b] = B();
      const t = s.tokens.get('u1'); a.hitters.clear(); b.hitters.clear(); a.hitters.add('u1'); s.timerPaused = true; const was = t.score;
      a.score = 1; let i = 0; while (s.tokens.has(a.id) && i++ < 600) pump(1 / 60); const left = B().length, got = t.score - was;
      return [left === 1 && got >= 250 && s.tokens.has(b.id), `first boss down, ${left} left, u1 got ${got}`]; })),
    check('a refresh after the wave does not repeat it', async (p) => {
      await p.evaluate(() => { fill(8); __g.s.timeLeft = 421; pump(90); __g.save(); }); await p.goto('about:blank'); await p.goto(url());
      return p.evaluate(() => { let max = 0; for (let i = 0; i < 15; i++) { pump(1); max = Math.max(max, [...__g.s.tokens.values()].filter((t) => t.isBoss).length); } return [max === 0 && __g.s.timeLeft < 420, `clock ${Math.round(__g.s.timeLeft)}, bosses ${max}`]; }); }),
    check('gifts only look nice without &power=1', powers(false)),
    ...(file === 'index.html' ? [check('the live game ignores power=1: no gift damage, no shield', powers(false), '&power=1')] : [
    check('gift powers with &power=1: blades, shake, shield', powers(true), '&power=1')]),
    check('taps and hits grow every 5 minutes', (p) => p.evaluate(() => {
      say('solo', 'hi'); pump(1); const s = __g.s, out = [];
      for (const left of [800, 500, 200]) { s.timeLeft = left; pump(0.1); const a = hp('solo'); tap('solo', 20000); pump(0.2); out.push((hp('solo') - a) / 20000); [...s.tokens.values()].filter((t) => t.isBoss).forEach((t) => s.tokens.delete(t.id)); }
      return [Math.abs(out[0] - 6) < 0.15 && Math.abs(out[1] - 7.5) < 0.15 && Math.abs(out[2] - 9) < 0.15, `average HP per tap: ${out.map((v) => v.toFixed(2)).join(', ')}`]; })),
    check('a beaten boss shows the hero and the real reward', (p) => p.evaluate(() => {
      fill(8); const s = __g.s; __g.boss(); const b = s.tokens.get('shadow_boss'); b.score = 1; let i = 0; while (s.tokens.has('shadow_boss') && i++ < 900) pump(1 / 60);
      const feed = JSON.stringify(s.koFeed), text = document.body.textContent; pump(2);
      return [feed.includes('SHADOW BOSS (+800)') && !feed.includes('(+0)') && !s.tokens.has('shadow_boss'), feed.slice(0, 120)]; })),
    ...(file !== 'index.html' ? [] : [['newer', 'v99.1', true], ['older', 'v1.0', false], ['missing', '', false]].map(([word, v, want]) => check(`automatic update: a ${word} version`, async (p) => {
      const page = fs.readFileSync(path.join(dir, file), 'utf8'), now = /const VERSION = 'v([\d.]+)'/.exec(page)[1]; let first = true;
      await p.route('http://game.example/**', (route) => {
        const old = first; first = false;
        if (!old && !v) return route.fulfill({ status: 404, body: 'gone' });
        route.fulfill({ contentType: 'text/html', body: old ? page : page.replace(`const VERSION = 'v${now}'`, `const VERSION = '${v}'`) });
      });
      await p.goto('http://game.example/index.html?mode=live&host=me');
      await p.evaluate(() => { fill(6, [5000]); gift('u1', 'Rose', 1); pump(0.2); __g.s.timeLeft = 1; pump(2); }); await p.waitForTimeout(700);
      const during = await p.evaluate(() => { const a = __g.s.phase; pump(12); return [a, __g.s.phase].join(); }); await p.waitForTimeout(6000);
      const r = await p.evaluate(() => ({ tag: document.getElementById('versionTag').textContent, players: __g.s.tokens.size, left: Math.round(__g.s.timeLeft), phase: __g.s.phase, gifts: __g.wishes().length, url: location.search }));
      return [during === 'ROUND_END,PLAY' && r.tag === (want ? v : `v${now}`) && r.players === 6 && r.gifts === 1 && r.phase === 'PLAY' && r.left > 880 && r.url.includes('host=me') && r.url.includes('v=991') === want, JSON.stringify(r)]; }))),
    check('!boss always gets an answer', async (p) => {
      const ask = (left, wait) => p.evaluate(([left, wait]) => { const s = __g.s; if (left) s.timeLeft = left; say('me', '!boss'); pump(wait); return [document.getElementById('welcome').textContent, [...s.tokens.values()].filter((t) => t.isBoss).length]; }, [left, wait]);
      await p.evaluate(() => fill(4)); await p.waitForTimeout(7500); // let the join banners finish
      const early = await ask(804, 0.3), none = await p.evaluate(() => { pump(2); return [...__g.s.tokens.values()].filter((t) => t.isBoss).length; });
      const later = await p.evaluate(() => { pump(30); return [...__g.s.tokens.values()].filter((t) => t.isBoss).length; }); await p.waitForTimeout(8000); // the skipped 30 seconds left banners waiting
      const on = await ask(0, 0.3); await p.evaluate(() => __g.s.tokens.delete('shadow_boss')); await p.waitForTimeout(4000);
      const late = await ask(60, 8);
      return [early[0] === 'Boss raid at 13:00' && early[1] === 0 && none === 0 && later === 1 && on[0] === 'A boss raid is already on!' && late[0] === 'No boss raid in the last 1:30' && late[1] === 0, `"${early[0]}" then ${later} boss; "${on[0]}"; "${late[0]}"`]; }),
    check('levels: paid once per round, kept after a refresh and a day away', async (p) => {
      const at = p.url();
      const play = (top) => p.evaluate((top) => { const s = __g.s; s.round.clear(); for (const t of s.tokens.values()) { t.score = t.id === top ? 9000 : 100; t.shield = 99; } s.timeLeft = 0.5; pump(1.5); }, top);
      await p.evaluate(() => { fill(5); gift('u4', 'Rose', 1); gift('u4', 'Lion', 30000); pump(0.5); });
      await play('u0'); const one = await p.evaluate(() => ({ phase: __g.s.phase, a: { ...__g.careers().u0 }, b: { ...__g.careers().u4 }, c: { ...__g.careers().u1 }, pod: document.getElementById('podiumList').textContent }));
      await p.reload(); await p.evaluate(() => pump(1)); const again = await p.evaluate(() => ({ ...__g.careers().u0 }));
      for (let i = 0; i < 2; i++) { await p.evaluate(() => { pump(12); for (let i = 0; i < 5; i++) say('u' + i, 'x'); pump(2); }); await play('u0'); }
      const three = await p.evaluate(() => [__g.careers().u0.streak, __g.title('u0')]);
      await p.evaluate(() => { pump(12); for (let i = 0; i < 5; i++) say('u' + i, 'x'); pump(2); }); await play('u1');
      const lost = await p.evaluate(() => [__g.careers().u0.streak, __g.careers().u0.wins, __g.careers().u1.streak]);
      await p.goto('about:blank'); const day = await p.context().newPage(); // a day later: the round is gone, the level stays
      await day.addInitScript(() => { const real = Date.now; Date.now = () => real() + 864e5; }); await day.addInitScript(clock); await day.goto(at); await day.evaluate(() => pump(0.5));
      const later = await day.evaluate(() => [__g.careers().u0.wins, __g.s.tokens.size]); await day.close();
      const ok = one.phase === 'ROUND_END' && one.a.wins === 1 && one.a.xp >= 70 && one.b.xp <= 20 + 2 * one.b.kos && one.b.xp - 2 * one.b.kos === one.c.xp - 2 * one.c.kos && one.pod.includes('Level up') && again.xp === one.a.xp && later.join() === '3,0' && three.join() === '3,3 wins in a row' && lost.join() === '0,3,1';
      return [ok, JSON.stringify({ a: one.a.xp, giver: one.b.xp, other: one.c.xp, again: again.xp, three, lost, later })]; }),
    check('levels give no HP or damage', (p) => p.evaluate(() => {
      __g.careers().vip = { xp: 90000, rounds: 99, wins: 20, streak: 0, kos: 500, raids: 50, blows: 9, at: 1 };
      say('vip', 'hi'); say('new', 'hi'); pump(0.4); const v = __g.s.tokens.get('vip'), n = __g.s.tokens.get('new');
      return [__g.level('vip') > 30 && v.score === n.score && v.r === n.r && (v.tier || 0) === (n.tier || 0), `level ${__g.level('vip')}: ${v.score} HP, new viewer: ${n.score} HP`]; })),
    check('!level answers once, not in a flood', async (p) => {
      await p.evaluate(() => { __g.careers().u0 = { xp: 2500, rounds: 9, wins: 3, streak: 0, kos: 5, raids: 1, blows: 0, at: 1 }; fill(1); }); await p.waitForTimeout(2200);
      const texts = await p.evaluate(() => { say('u0', '!level'); pump(0.3); const a = document.getElementById('welcome').textContent; for (let i = 0; i < 5; i++) say('u0', '!level'); pump(0.5); return a; }); await p.waitForTimeout(2200);
      const gone = await p.evaluate(() => document.getElementById('welcome').classList.contains('hidden'));
      return [texts === 'u0: Lv 11, Champion, 3 wins' && gone, texts]; }),
    ...[['off unless asked', undefined, false], [file === 'index.html' ? 'live ignores auto=1' : 'on with auto=1', 'auto=1', file !== 'index.html']].map(([word, q, on]) => check(`automatic wishes: ${word}`, async (p) => {
      if (q) { await p.goto(p.url() + '&' + q); }
      const r = await p.evaluate(() => { fill(3); const s = __g.s, left = () => __g.wishes().map((w) => w.userId + ':' + w.key).join(), hp0 = () => hp('u1');
        for (const t of s.tokens.values()) t.shield = 99; const before = hp0(); // shields stop the fighting, so only a gift could change HP
        gift('u1', 'Rose', 1); gift('u1', 'Rose', 1); gift('u2', 'Rose', 1); gift('u0', 'Lion', 30000); pump(0.3); const at0 = left();
        pump(5.2); const at5 = left(), gain = hp0() - before; pump(5.2); const at10 = left();
        gift('u0', 'Rose', 1); pump(0.3); s.timeLeft = 0.2; pump(7); const podium = left(); return { at0, at5, at10, podium, phase: s.phase, gain, perk: __g.perks().guard }; });
      const all = 'u1:spin,u1:spin,u2:spin,u0:thanks', good = on ? r.at5 === 'u2:spin,u0:thanks' && r.at10 === 'u0:thanks' : r.at5 === all && r.at10 === all;
      return [r.at0 === all && good && r.podium.endsWith('u0:spin') && r.phase === 'ROUND_END' && r.gain === 0 && r.perk === 0, JSON.stringify(r)]; })),
    ...[['small game', 12], ['crowd', 42]].map(([word, n]) => check(`a giant never covers a boss: ${word}`, (p) => p.evaluate((n) => {
      fill(n); const s = __g.s, grown = s.tokens.get('u1'); grown.color = '#00ff00'; grown.score = 90000; pump(4); __g.boss(); pump(0.5); // a full-grown giant and a beaten-down, smaller boss
      const boss = s.tokens.get('shadow_boss'), big = s.tokens.get('u1'), g = document.getElementById('rumbleCanvas').getContext('2d'); let worst = 0;
      for (let i = 0; i < 20; i++) {
        boss.score = Math.max(50, boss.raidMax * 0.05); big.score = 90000; big.x = boss.x + 2; big.y = boss.y; big.vx = boss.vx; big.vy = boss.vy; pump(1 / 60);
        const v = __g.view(), R = Math.round(boss.r * 0.5 * v.k), d = g.getImageData(Math.round(v.x + boss.x * v.k) - R, Math.round(v.y + boss.y * v.k) - R, 2 * R, 2 * R).data; let green = 0;
        for (let k = 0; k < d.length; k += 4) if (d[k] < 40 && d[k + 1] > 200 && d[k + 2] < 40) green++;
        worst = Math.max(worst, green / (d.length / 4));
      }
      return [worst < 0.02, `${Math.round(worst * 100)}% of the face covered at most`]; }, n))),
    ...[10, 32, 45].map((n) => check(`fighters keep moving in round 2 (${n} players)`, (p) => p.evaluate((n) => {
      const s = __g.s; fill(n); s.timeLeft = 0.2; pump(1); for (let i = 0; i < n; i++) say('u' + i, 'hi'); pump(25);
      let path = 0, c = 0, last = new Map(), still = new Map();
      for (let i = 0; i < 100; i++) { pump(0.1); for (const t of s.tokens.values()) { const q = last.get(t.id); if (q) { const d = Math.hypot(t.x - q[0], t.y - q[1]) * s.zoom; path += d; c++; still.set(t.id, (still.get(t.id) || 0) + d); } last.set(t.id, [t.x, t.y]); } }
      const speed = Math.round(path / c * 10), slowest = Math.round(Math.min(...still.values()) / 10);
      return [s.phase === 'PLAY' && s.timeLeft > 800 && s.tokens.size >= n && speed > 60 && slowest > 25, `average ${speed} px/s, slowest fighter ${slowest} px/s, ${s.tokens.size} fighters`]; }, n))),
    ...[8, 64].map((n) => check(`!find shows a fighter even behind a giant and a boss (${n} players)`, (p) => p.evaluate((n) => {
      fill(n, [9000, 5000, 3000]); const s = __g.s, me = () => s.tokens.get('u5'); __g.boss(); s.timeLeft = 700; pump(1);
      const cyan = (who) => { // arrow pixels right above the fighter
        const big = s.tokens.get('u0'), c = document.querySelector('#arenaFrame canvas') || document.querySelector('canvas'), v = __g.view();
        const t = me(); t.score = 60; t.shield = 9; t.x = big.x = 240; t.y = big.y = 260; pump(1 / 60);
        const x = Math.round(v.x + t.x * v.k), y = Math.round(v.y + t.y * v.k), d = c.getContext('2d').getImageData(Math.max(0, x - 60), Math.max(0, y - 160), 120, 170).data; let k = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 34) < 12 && Math.abs(d[i + 1] - 211) < 12 && Math.abs(d[i + 2] - 238) < 12) k++; return k; };
      const before = cyan(); say('u5', '!find'); pump(0.3); const on = cyan(); pump(5); const later = cyan(); pump(4); const after = cyan();
      return [on > 150 && later > 150 && before < 40 && after < 40, `arrow pixels: before ${before}, on ${on}, after 5 s ${later}, after 9 s ${after}`]; }, n))),
    ...[['beaten', 12], ['beaten', 45], ['escapes', 12]].map(([how, n]) => check(`Kingdom King finale: ${how} (${n} players)`, async (p) => {
      const r = await p.evaluate(([how, n]) => {
        fill(n, [6000, 4000]); const s = __g.s, B = () => [...s.tokens.values()].filter((t) => t.isBoss), out = {};
        s.timeLeft = 239; say('me', '!boss'); pump(40); out.quiet = B().length; s.timeLeft = 157; pump(1); out.early = B().length; pump(7.5);
        const k = B()[0]; out.king = B().map((t) => t.handle).join(); out.at = Math.round(s.timeLeft); out.hp = k.raidMax;
        if (how === 'beaten') { pump(4); k.score = 1; let i = 0; while (s.tokens.has(k.id) && i++ < 1200) pump(1 / 60); } else for (let i = 0; i < 95; i++) { if (s.tokens.has(k.id)) k.score = 1e7; pump(1); }
        out.goneAt = Math.round(s.timeLeft); s.timeLeft = Math.max(31, Math.min(s.timeLeft, 100)); pump(3); say('me', '!boss'); pump(8); out.again = B().length;
        const before = JSON.stringify(Object.values(__g.careers()).reduce((a, c) => a + (c.slays || 0), 0)); s.timeLeft = 0.2; pump(1);
        out.podium = document.getElementById('podiumList').textContent.match(/The King[^!]*!( King Slayer: \w+)?/); out.podium = out.podium && out.podium[0];
        out.slays = Object.values(__g.careers()).reduce((a, c) => a + (c.slays || 0), 0) - before; out.helped = Object.values(__g.careers()).filter((c) => c.kings).length; out.saved = Object.entries(localStorage).filter(([k]) => k.includes('king_v1')).map((e) => e[1]).join();
        pump(20); s.timeLeft = 154.5; pump(7); out.next = (B()[0] || {}).raidMax; out.podiumNext = s.phase; return out; }, [how, n]);
      const won = how === 'beaten';
      return [r.quiet === 0 && r.early === 0 && r.king === 'KINGDOM KING' && r.at >= 147 && r.at <= 151 && r.again === 0 && r.next > 0 && (won ? r.slays === 1 && r.helped > 0 && /King Slayer/.test(r.podium) && r.saved === '0' : r.slays === 0 && r.helped === 0 && r.goneAt >= 30 && /escaped/.test(r.podium) && r.saved === '1'), JSON.stringify(r)];
    })),
    ...[[24, 790], [45, 830], [60, 870]].map(([n, want]) => check(`the map grows with the room (${n} players)`, (p) => p.evaluate(([n, want]) => {
      fill(n); const s = __g.s, bottom = () => Math.round((s.worldH * s.zoom) + __g.top()); pump(15); const full = bottom(); __g.boss(); const b = s.tokens.get('shadow_boss'); let lowBoss = 0, low = 0;
      for (let i = 0; i < 12; i++) { b.score = b.raidMax; b.y = 5000; s.tokens.get('u7').y = 5000; pump(1 / 60); lowBoss = Math.max(lowBoss, __g.top() + (b.y + b.r) * s.zoom); const t = s.tokens.get('u7'); low = Math.max(low, __g.top() + (t.y + t.r) * s.zoom); pump(0.5); }
      return [Math.abs(full - want) <= 3 && lowBoss <= 791 && low <= full + 1, `bottom edge ${full} (want ${want}), lowest boss ${Math.round(lowBoss)}, lowest fighter ${Math.round(low)}`]; }, [n, want]))),
    ...[[8, 5], [42, 10], [110, 10]].map(([n, places]) => check(`Grand Final: ${places} finalists, one champion (${n} players)`, async (p) => {
      const r = await p.evaluate(([n, places]) => {
        const s = __g.s, out = {}, F = () => __g.final(), end = () => { for (let i = 0; i < n; i++) say('u' + i, 'hey'); pump(4); s.timeLeft = 0.2; pump(1); };
        fill(n); for (let i = 0; i < n; i++) __g.night()['u' + i] = { pts: 90000 - i * 500, kos: 1, handle: 'u' + i };
        say('u3', '!final'); pump(0.3); out.viewer = F().next; if (n === 42) end(); say('me', '!final'); pump(0.3); out.next = F().next; if (n !== 42) end();
        out.count = document.getElementById('podiumCountdown').textContent; pump(20); out.ids = F().ids.length; out.best = F().ids.every((id) => Number(id.slice(1)) < places); out.word = document.getElementById('roundWord').textContent;
        out.onMap = F().ids.every((id) => s.tokens.get(id).bench !== true); out.start = s.timeLeft > 860;
        __g.careers(); gift('u1', 'Rose', 1); say('me', '!restart'); pump(0.3); say('me', '!restart'); pump(1); out.restart = F().ids.length;
        for (let i = 0; i < n; i++) say('u' + i, 'hey'); pump(4);
        const out1 = 'u' + (places + 1), t = s.tokens.get(out1) || [...s.tokens.values()].find((x) => !F().ids.includes(x.id)); pump(7); s.timeLeft = 0.2; t.score = 90000; s.tokens.get('u2').score = 7000; pump(1);
        out.champ = document.querySelector('#podiumList .glass-pill').textContent; out.nights = Object.entries(__g.careers()).filter(([, c]) => c.nights).map((e) => e[0]).join(); out.after = [F().ids.length, Object.keys(__g.night()).length]; pump(20); out.normal = F().ids.length === 0 && !F().next; return out; }, [n, places]);
      return [!r.viewer && r.next && /GRAND FINAL/.test(r.count) && r.ids === places && r.best && /Final/.test(r.word) && r.onMap && r.start && r.restart === places && /CHAMPION OF THE NIGHT.*u2/.test(r.champ) && r.nights === 'u2' && r.after.join() === '0,0' && r.normal, JSON.stringify(r)];
    })),
    check('Grand Final: points, a finalist who leaves, and a refresh', async (p) => {
      const a = await p.evaluate(() => { const s = __g.s, F = () => __g.final(), out = {}; fill(8); s.round.get('u4').kos = 4; s.round.get('u5').kos = 2; s.timeLeft = 0.2; pump(1); out.pts = ['u4', 'u5'].map((i) => __g.night()[i].pts); out.line = /Best tonight/.test(document.getElementById('podiumList').textContent); pump(20);
        for (let i = 0; i < 7; i++) __g.night()['u' + i] = { pts: 90000 - i * 500, kos: 1, handle: 'u' + i }; say('me', '!final'); pump(0.5); s.timeLeft = 0.2; pump(20); out.ids = F().ids.join(); __g.gone('u1'); pump(1); out.swapped = F().ids.join(); __g.save(); return out; });
      await p.reload(); const b = await p.evaluate(() => { pump(1); return { ids: __g.final().ids.join(), night: Object.keys(__g.night()).length, word: document.getElementById('roundWord').textContent }; });
      return [a.pts[0] >= 8 && a.pts[1] >= 4 && a.line && a.ids === 'u0,u1,u2,u3,u4' && a.swapped === 'u0,u2,u3,u4,u5' && b.ids === a.swapped && b.night >= 7 && /Final/.test(b.word), JSON.stringify({ a, b })];
    }),
    check('dash, find and level work without "!", and normal chat does not', (p) => p.evaluate(() => {
      fill(8); const s = __g.s, me = () => s.tokens.get('u3'), bad = [];
      const did = (text) => { const t = me(); t.dashCd = 0; t.dashT = 0; t.findT = 0; say('u3', text); pump(0.05); return t.dashT > 0 ? 'dash' : t.findT > 0 ? 'find' : ''; };
      for (const [want, list] of [['dash', ['dash', 'Dash', 'DASH!!', ' dash ', '!dash', '! dash', '!Dash now', 'dash \u{1F525}', 'dash dash dash', '\uff01dash']], ['find', ['find', 'Find me', 'find yourself', '!find', 'FIND?']], ['', ['what is dash', 'dash is cool', 'i cant find it', 'dashboard', 'finding nemo', 'me', 'join', '\u0434\u0430\u0448 dash', 'level up my game']]]) for (const t of list) { const got = did(t); if (got !== want) bad.push(`${t} -> ${got || 'nothing'}`); }
      gift('u1', 'Rose', 1); pump(0.1); say('u2', 'dash'); pump(0.1); const viewer = __g.wishes().length; say('me', 'dash'); pump(0.2); const host = __g.wishes().length;
      const hint = [document.getElementById('hintRow').textContent, document.getElementById('packedHint').textContent].join();
      return [!bad.length && viewer === 1 && host === 0 && !/!/.test(hint), `wrong: ${bad.join('; ') || 'none'}; gifts waiting after a viewer's dash ${viewer}, after the host's ${host}`]; })),
    check('a boss is beaten once, even when many fighters hit it at the same moment', (p) => p.evaluate(() => {
      fill(8); const s = __g.s, F = () => [...s.tokens.values()].filter((t) => !t.isBoss), worst = { raids: 0, paid: 0 };
      for (let k = 0; k < 12; k++) { s.timeLeft = 700; __g.boss(); const b = s.tokens.get('shadow_boss'); pump(0.5); b.hitters.clear(); F().forEach((t) => { t.shield = 0; t.score = 1000; b.hitters.add(t.id); }); s.round.clear(); let i = 0;
        b.score = 1; while (s.tokens.has('shadow_boss') && i++ < 300) { F().forEach((t, j) => { const a = j * Math.PI / 4; t.x = b.x + Math.cos(a) * (b.r + t.r - 6); t.y = b.y + Math.sin(a) * (b.r + t.r - 6); t.vx = b.x - t.x; t.vy = b.y - t.y; }); pump(1 / 60); }
        for (const r of s.round.values()) worst.raids = Math.max(worst.raids, r.raids || 0); pump(2); }
      return [worst.raids === 1, `most rewards one fighter got for one boss: ${worst.raids}`]; })),
    check('HP rush: 10 s on screen, taps x3, then normal', (p) => p.evaluate(() => {
      const s = __g.s, text = () => { const e = document.getElementById('hostBanner'); return e.classList.contains('hidden') ? '' : e.textContent; };
      say('a', 'hi'); pump(9);
      const per = () => { for (const t of s.tokens.values()) t.shield = 9; const b = hp('a'); tap('a', 2000); pump(0.05); return (hp('a') - b) / 2000; }; // shields: a clash must not change the count
      const before = per(); s.timeLeft = 720.5; pump(1); const warn = text(), early = per(); pump(5); const on = text(), rush = per(); pump(10); const late = [text(), per()]; pump(9); const after = per();
      const starts = [800, 540, 300, 120].map((at) => { s.timeLeft = at + 0.5; pump(1); const r = /^HP RUSH/.test(text()); pump(30); return r ? 1 : 0; }).join('');
      say('x', '!rush'); pump(0.2); const viewer = text(); say('me', '!rush'); pump(0.2); const resting = text(); s.timeLeft = 200; pump(60); say('me', '!rush'); pump(0.2); const host = text();
      say('me', '!restart'); pump(0.2); say('me', '!restart'); pump(0.2); const reset = text();
      s.timeLeft = 31; pump(3); say('me', '!rush'); pump(7); const last = per() / 1.5; // the last 30 s already pay double
      const near = (v, w) => Math.abs(v - w) < w * 0.05; // 2,000 random taps vary by about 1%
      return [near(before, 6) && near(early, 6) && /^HP RUSH in \d/.test(warn) && /^HP RUSH x3/.test(on) && near(rush, 18) && late[0] === '' && near(late[1], 18) && near(after, 6) && starts === '0111' && !viewer && !resting && /^HP RUSH in/.test(host) && !reset && near(last, 18),
        JSON.stringify({ before, warn, early, on, rush, late, after, starts, resting, host, reset, last })]; })),
    check('no tap is lost: joining, just joined, waiting line, burst, chat break', (p) => p.evaluate(() => {
      const s = __g.s, out = {}, per = (got, n) => +(got / n).toFixed(1);
      tap('j', 1010); pump(0.3); out.joining = per(hp('j') - 100, 1000);
      say('n', 'hi'); tap('n', 1000); pump(0.02); out.justJoined = per(hp('n') - 100, 1000);
      for (let i = 0; i < 120; i++) say('w' + i, 'hi'); pump(9);
      const w = [...s.tokens.values()].find((t) => t.bench === true); let b = w.score; tap(w.id, 1000); pump(0.1); out.waiting = per(w.score - b, 1000);
      const all = [...s.tokens.values()].filter((t) => !t.isBoss), had = new Map(all.map((t) => [t.id, t.score])); // everyone taps at once, in 5 messages each
      for (const t of all) t.shield = 99;
      for (let k = 0; k < 5; k++) all.forEach((t) => tap(t.id, 200)); pump(0.5);
      const gains = all.map((t) => (hp(t.id) - had.get(t.id)) / 1000); out.burst = [Math.min(...gains).toFixed(1), Math.max(...gains).toFixed(1)].map(Number);
      say('me', '!pause'); pump(0.2); b = hp('j'); tap('j', 1000); pump(0.2); out.chatBreak = per(hp('j') - b, 1000);
      return [[out.joining, out.justJoined, out.waiting, ...out.burst, out.chatBreak].every((v) => v > 5.2 && v < 6.8), 'HP per tap (6 expected): ' + JSON.stringify(out)]; })),
    check('!restart: hosts only, asks first, keeps levels and gifts', async (p) => {
      await p.evaluate(() => { fill(8, [9000, 4000]); __g.careers().u0 = { xp: 2500, rounds: 9, wins: 3, streak: 2, kos: 5, raids: 1, blows: 0, at: 1 }; gift('u1', 'Rose', 1); gift('u2', 'Lion', 30000); __g.s.timeLeft = 400; __g.boss(true); pump(1); }); await p.waitForTimeout(17000); // let the join banners finish
      const look = () => p.evaluate(() => { const t = document.getElementById('welcome'); return { left: Math.round(__g.s.timeLeft), top: Math.max(...[...__g.s.tokens.values()].map((t) => t.score)), boss: [...__g.s.tokens.values()].filter((t) => t.isBoss).length, n: __g.s.tokens.size, gifts: __g.wishes().length, career: JSON.stringify(__g.careers().u0), text: t.classList.contains('hidden') ? '' : t.textContent }; });
      const type = async (who, wait) => { await p.evaluate(([who, wait]) => { say(who, '!restart'); pump(0.2); pump(wait); }, [who, wait || 0]); return look(); };
      const before = await look(); await type('u3'); const viewer = await type('u3'); await type('me'); await p.waitForTimeout(1000); const first = await look(); await p.evaluate(() => pump(16)); await p.waitForTimeout(9000);
      const late = await type('me'); const done = await type('me', 0.1); await p.waitForTimeout(2200); done.text = (await look()).text;
      const wave = await p.evaluate(() => { __g.s.timeLeft = 421; pump(8); return [...__g.s.tokens.values()].filter((t) => t.isBoss).length; });
      const stays = (r) => r.left < 401 && r.boss === 2;
      return [stays(viewer) && stays(first) && first.text === 'Type !restart again to confirm' && stays(late) && done.left > 895 && done.top <= 150 && done.boss === 0 && done.n === 8 && done.gifts === before.gifts && done.gifts === 2 && done.career === before.career && done.text.startsWith('Round restarted!') && wave === 2, JSON.stringify({ viewer: viewer.left, first: first.text, late: late.left, done: [done.left, done.top, done.boss, done.n, done.gifts, done.text], wave })]; }),
    check('join with 10 taps', (p) => p.evaluate(() => { tap('q', 9); pump(1); const a = __g.s.tokens.has('q'); tap('q', 1); pump(1); return [!a && __g.s.tokens.has('q'), '9 taps no, 10 taps yes']; })),
    ...[['in a small game', 5], ['in a crowd', 45], ['during a boss raid', 8, 'boss'], ['during a chat break', 5, 'pause'], ['on the winners screen', 5, 'podium'], ['with a second host', 5, 'second']].map(([word, n, when]) =>
      check(`host !dash starts each gift's effect ${word}`, async (p) => {
        await p.evaluate(([n, when]) => { fill(n); if (when === 'boss') { __g.boss(); pump(0.5); } if (when === 'pause') { say('me', '!pause'); pump(0.5); } }, [n, when]); await p.waitForTimeout(9500);
        const out = [];
        for (const [name, coins, key] of [['Rose', 1, 'spin'], ['Finger Heart', 5, 'shake'], ['Ten Coin Gift', 10, 'grow'], ['Doughnut', 30, 'thanks'], ['Lion', 29999, 'thanks']]) {
          const r = await p.evaluate(([name, coins, key, when]) => {
            const s = __g.s, id = { spin: 'u1', shake: 'u2', grow: 'u3', thanks: 'u4' }[key], text = document.getElementById('welcome');
            const send = (end, count) => __g.enq({ event: 'gift', data: { uniqueId: id, nickname: id, giftName: name, diamondCount: coins, repeatCount: count, giftType: 1, repeatEnd: end, msgId: Math.random() + id } });
            if (when === 'podium') { s.timeLeft = 0.2; pump(1); }
            send(false, 1); send(false, 2); send(true, 3); pump(0.3);
            const waiting = __g.wishes().length, early = __g.effects(id)[key] || false;
            say('u0', '!dash'); pump(0.2); const viewer = __g.wishes().length;
            say(when === 'second' ? 'other' : 'me', '!dash'); pump(0.3);
            for (let i = 0; when === 'podium' && i < 150 && __g.wishes().length; i++) pump(0.1); // it waits for the next round
            return { waiting, early, viewer, left: __g.wishes().length, on: key === 'thanks' ? null : __g.effects(id)[key] };
          }, [name, coins, key, when]);
          let banner = ''; for (let i = 0; i < 40 && !(banner = await p.evaluate((w) => { const t = document.getElementById('welcome').textContent; return t.startsWith(w) ? t : ''; }, { spin: 'Blade spin: u1', shake: 'Arena shake', grow: 'New giant: u3', thanks: 'Thank you, u4' }[key])); i++) await p.waitForTimeout(150);
          if (key === 'thanks') { r.on = !!banner; await p.waitForTimeout(3700); }
          out.push([name, r.waiting === 1 && !r.early && r.viewer === 1 && r.left === 0 && r.on && !!banner, r.on && banner ? '' : JSON.stringify(r)]);
        }
        return [out.every((o) => o[1]), out.map((o) => `${o[0]} ${o[1] ? 'ok' : 'NO ' + o[2]}`).join(', ')];
      }, undefined, when === 'second' ? 'me,other' : undefined)),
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
