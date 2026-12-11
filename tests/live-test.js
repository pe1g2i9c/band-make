/* Headless Chrome check of the rhythm game (not part of the game). Needs puppeteer-core outside the project:
   PPDIR (default %TEMP%/pp) must contain node_modules/puppeteer-core. Run: node tests/live-test.js  (about 2 minutes) */
const path = require('path');
const fs = require('fs');
const PPDIR = process.env.PPDIR || path.join(process.env.TEMP || '.', 'pp');
const puppeteer = require(path.join(PPDIR, 'node_modules', 'puppeteer-core'));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'file:///' + ROOT.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('%3A', ':') + '/index.html';
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const check = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) problems.push(msg); };

async function newPage(browser, w, h, opts) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => problems.push('reqfail: ' + r.url()));
  if (opts && opts.stubAudio) await page.evaluateOnNewDocument(() => { window.AudioContext = function () { throw new Error('blocked'); }; window.webkitAudioContext = undefined; });
  return page;
}
const clickText = (page, sel, text) => page.evaluate((sel, text) => {
  const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(text) && !e.disabled);
  if (!el) return false; el.click(); return true;
}, sel, text);
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }, sel);
const hOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function openLiveStart(page, sound) {
  await page.goto(URL);
  await page.click('#btnNew');
  await page.type('#inBand', 'テストバンド');
  await page.type('#inName', 'タロウ');
  await page.click('#btnStart');
  await sleep(200);
  await page.evaluate(() => {
    const o = BG.LiveGame.start;
    BG.LiveGame.start = function (box, opts) { window.__opts = opts; window.__ctl = o(box, opts); return window.__ctl; };
  });
  if (sound) { await page.click('#btnSnd2'); await sleep(100); }
  const ok = await page.evaluate(() => { const b = [...document.querySelectorAll('#actions .act')].find((x) => x.querySelector('b').textContent === 'ライブ' && !x.disabled); if (!b) return false; b.click(); return true; });
  if (!ok) throw new Error('ライブ button disabled at start');
  await sleep(150);
}
const weekText = (page) => page.evaluate(() => document.getElementById('hdWeek').textContent);
const startPlay = async (page) => {
  await page.click('#btnRhythm');
  await page.waitForFunction(() => window.__ctl && window.__ctl.phase() === 'play', { timeout: 8000 });
};
const injectBot = (page, mode) => page.evaluate((mode) => {
  const sc = window.__opts.setChart, lanes = sc.lanes, keys = BG.Rhythm.LANE_KEYS[lanes];
  let idx = 0; window.__pressed = 0;
  const fireKey = (k, type) => document.dispatchEvent(new KeyboardEvent(type, { key: k === 'Space' ? ' ' : k.toLowerCase(), code: k === 'Space' ? 'Space' : 'Key' + k, bubbles: true, cancelable: true }));
  const pdown = (el, x) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x, clientY: 10 }));
  window.__bot = setInterval(() => {
    const ctl = window.__ctl; if (!ctl || ctl.phase() !== 'play') return;
    const now = ctl.now();
    while (idx < sc.notes.length && sc.notes[idx].t <= now) {
      const n = sc.notes[idx]; idx++;
      if (mode === 'none') continue;
      window.__pressed++;
      const m = idx % 3;
      if (m === 0) { fireKey(keys[n.lane], 'keydown'); fireKey(keys[n.lane], 'keyup'); }
      else if (m === 1) pdown(document.querySelectorAll('.lg-lane-btn')[n.lane]);
      else { const r = document.getElementById('cvLanes').getBoundingClientRect(); pdown(document.getElementById('cvLanes'), r.left + r.width * (n.lane + 0.5) / lanes); }
    }
  }, 3);
}, mode);

(async () => {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

  /* 1. back out during countdown: no turn consumed. Then full perfect run with keys + pointers + canvas taps, sound ON. */
  let page = await newPage(browser, 1100, 800);
  await openLiveStart(page, true);
  const wk0 = await weekText(page);
  const lanesPre = await page.evaluate(() => ({ rhythm: !document.getElementById('btnRhythm').disabled, lat: document.getElementById('latVal').textContent }));
  check(lanesPre.rhythm, 'btnRhythm enabled');
  await page.click('#latPlus'); await page.click('#latPlus'); await page.click('#latMinus');
  check((await page.evaluate(() => document.getElementById('latVal').textContent)) === '10ms', 'latency +10ms');
  await page.click('#latMinus');
  await page.click('#btnRhythm'); await sleep(500);
  check(await visible(page, '#cvLiveStage') && await visible(page, '#cvLanes'), 'play view visible');
  await page.click('#btnLgQuit'); await sleep(200);
  check(await visible(page, '#livePre') && !(await visible(page, '#cvLanes')), 'cancel before start returns to pre-live');
  check((await weekText(page)) === wk0, 'cancel costs no turn (' + wk0 + ')');

  await page.click('#btnRhythm');
  await page.waitForFunction(() => window.__ctl && window.__ctl.phase() === 'play', { timeout: 8000 });
  const info = await page.evaluate(() => ({ lanes: window.__opts.setChart.lanes, notes: window.__opts.setChart.noteTotal, total: window.__opts.setChart.totalMs }));
  console.log('chart', JSON.stringify(info));
  await injectBot(page, 'perfect');
  await sleep(6000);
  await shot(page, 'live-play-pc-a');
  const mid = await page.evaluate(() => ({ combo: document.querySelector('.lg-combo').textContent, judge: document.querySelector('.lg-judge').textContent, gauge: document.querySelector('.lg-gauge-fill').style.width, song: document.querySelector('.lg-song').textContent, score: document.querySelector('.lg-score').textContent }));
  console.log('mid', JSON.stringify(mid));
  check(/COMBO/.test(mid.combo) && /PERFECT|GOOD/.test(mid.judge) && parseInt(mid.gauge, 10) > 30 && /♪/.test(mid.song), 'HUD updates (combo/judge/gauge/song)');
  // pause via Esc, then resume
  await page.keyboard.press('Escape'); await sleep(200);
  check(await visible(page, '#btnLgResume'), 'Esc pauses');
  await shot(page, 'live-play-pc-pause');
  await page.click('#btnLgResume'); await sleep(2300);
  check((await page.evaluate(() => window.__ctl.phase())) === 'play', 'resume returns to play');
  await sleep(10000);
  await shot(page, 'live-play-pc-b');
  await page.waitForFunction(() => document.getElementById('resRank'), { timeout: (info.total / 1000 + 20) * 1000 });
  const res = await page.evaluate(() => ({ rank: document.getElementById('resRank').textContent, text: document.getElementById('liveResult').innerText }));
  console.log('result', res.rank, res.text.replace(/\n+/g, ' | ').slice(0, 260));
  check(res.rank === 'S', 'perfect bot gets rank S (got ' + res.rank + ')');
  check(/リズムゲーム/.test(res.text) && /PERFECT/.test(res.text), 'result shows rhythm mode and counts');
  check(/フルコンボ/.test(res.text), 'full combo chip');
  await shot(page, 'live-play-pc-result');
  check(!(await hOverflow(page)), 'no h-overflow at 1100 (result)');
  await page.click('#btnLiveOk'); await sleep(200);
  check((await weekText(page)) !== wk0, 'turn applied after the set (' + (await weekText(page)) + ')');
  await page.close();

  /* 2. AudioContext throws + sound ON: plays silently, notice once, then quit midway => C */
  page = await newPage(browser, 1100, 800, { stubAudio: true });
  await openLiveStart(page, true);
  const wk1 = await weekText(page);
  await startPlay(page);
  await injectBot(page, 'none');
  await sleep(1500);
  const toastTxt = await page.evaluate(() => document.getElementById('toast').textContent);
  check(/音が出せない/.test(toastTxt), 'blocked-audio notice shown (' + toastTxt + ')');
  await sleep(4000);
  await page.keyboard.press('p'); await sleep(200);
  await page.click('#btnLgQuit2'); await sleep(100);
  check(await visible(page, '#btnLgQuitYes'), 'quit asks for confirmation');
  await page.click('#btnLgQuitNo'); await sleep(100);
  check(await visible(page, '#btnLgResume'), 'confirm "back" returns to pause');
  await page.click('#btnLgQuit2'); await page.click('#btnLgQuitYes'); await sleep(300);
  const q = await page.evaluate(() => ({ rank: document.getElementById('resRank') && document.getElementById('resRank').textContent, text: document.getElementById('liveResult').innerText }));
  check(q.rank === 'C' && /途中でやめた/.test(q.text), 'quit midway => C rank (got ' + q.rank + ')');
  await shot(page, 'live-play-pc-quit');
  await page.click('#btnLiveOk'); await sleep(200);
  check((await weekText(page)) !== wk1, 'quit consumes the turn');
  await page.close();

  /* 3. mobile 400px */
  page = await newPage(browser, 400, 800);
  await openLiveStart(page, false);
  await shot(page, 'live-play-mobile-pre');
  check(!(await hOverflow(page)), 'no h-overflow at 400 (pre-live)');
  await startPlay(page);
  await injectBot(page, 'perfect');
  await sleep(5000);
  await shot(page, 'live-play-mobile-a');
  check(!(await hOverflow(page)), 'no h-overflow at 400 (play)');
  const geo = await page.evaluate(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; }; return { stage: r('#cvLiveStage'), lanes: r('#cvLanes'), btn: r('.lg-lane-btn'), vh: innerHeight }; });
  console.log('mobile geometry', JSON.stringify(geo));
  check(geo.btn[1] <= geo.vh + 40, 'lane buttons near/inside viewport at 400x800');
  await page.keyboard.press('Escape'); await sleep(150);
  await page.click('#btnLgQuit2'); await page.click('#btnLgQuitYes'); await sleep(300);
  check(await visible(page, '#resRank'), 'mobile quit shows result');
  check(!(await hOverflow(page)), 'no h-overflow at 400 (result)');
  await page.close();

  await browser.close();
  console.log('PROBLEMS:', JSON.stringify(problems, null, 1));
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
