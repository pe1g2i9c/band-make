/* Headless Chrome UI check (not part of the game). Needs puppeteer-core installed outside the project:
   set PPDIR (default %TEMP%/pp) to a folder containing node_modules/puppeteer-core. Run: node tests/ui-test.js */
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
const stats = { write: 0, writeOpt: 0, live: 0, record: 0, songs: 0, rename: 0, setlist: 0, events: 0 };
const shot = {};

async function newPage(browser, w, h) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => problems.push('reqfail: ' + r.url()));
  return page;
}
const clickText = (page, sel, text) => page.evaluate((sel, text) => {
  const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(text) && !e.disabled);
  if (!el) return false; el.click(); return true;
}, sel, text);
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }, sel);
const hOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const modalOverflow = (page) => page.evaluate(() => { const m = document.querySelector('.modal'); return m ? m.scrollWidth > m.clientWidth + 1 : false; });
const snap = async (page, name, full) => { if (!shot[name]) { shot[name] = 1; await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: !!full }); } };

async function createBand(page) {
  await page.goto(URL);
  await page.click('#btnNew');
  await page.type('#inBand', 'テストバンド');
  await page.type('#inName', 'タロウ');
  await page.click('#btnStart');
  await sleep(200);
}

async function handlePopups(page) {
  for (let k = 0; k < 8; k++) {
    if (await visible(page, '#screen-end')) return 'end';
    if (await visible(page, '.modal.event')) { stats.events++; await page.evaluate(() => document.querySelector('.modal.event .choice').click()); await sleep(80); continue; }
    if (await visible(page, '.modal')) {
      if (await clickText(page, '.modal button', 'OK')) { await sleep(80); continue; }
      await page.evaluate(() => { const b = document.querySelector('.modal .btn-row .btn'); if (b) b.click(); });
      await sleep(80); continue;
    }
    break;
  }
  return 'ok';
}

async function turn(page, i, tag) {
  const act = (label) => page.evaluate((label) => {
    const b = [...document.querySelectorAll('#actions .act')].find((x) => x.querySelector('b').textContent === label && !x.disabled);
    if (!b) return false; b.click(); return true;
  }, label);
  const kp = await page.evaluate(() => document.querySelector('#statsPanel .kpis').textContent);
  const hasSongs = +(/計(\d+)/.exec(kp) || [0, 0])[1];
  const unreleased = +(/未発表(\d+)/.exec(kp) || [0, 0])[1];
  const money = await page.evaluate(() => document.getElementById('hdMoney').textContent);
  const m = parseInt(money.replace(/[^\d]/g, ''), 10) * (money.includes('-') ? -1 : 1);
  const c = i % 6;
  if (c === 0 || (c === 3 && hasSongs < 6)) {
    if (await act('曲作り')) {
      stats.write++;
      if (!(await visible(page, '.modal'))) return;
      if (i % 4 === 0) {
        await clickText(page, '.modal .seg-btn', 'パンク');
        await clickText(page, '.modal .seg-btn', '反抗');
        await clickText(page, '.modal .seg-btn', 'ファスト');
        await page.evaluate(() => { const s = document.querySelector('.modal select'); s.value = String(s.options.length - 1); s.dispatchEvent(new Event('change')); });
        await snap(page, tag + '-write');
        await clickText(page, '.modal button', 'この内容で作る'); stats.writeOpt++;
      } else await clickText(page, '.modal button', 'おまかせで作る');
      await sleep(100);
      if (await visible(page, '#inSongTitle')) {
        await snap(page, tag + '-writereport');
        await page.evaluate(() => { document.getElementById('inSongTitle').value = 'ナイトテスト' + Math.floor(Math.random() * 99); });
        await clickText(page, '.modal button', '変更'); stats.rename++;
      }
    }
  } else if (c === 1) {
    if (hasSongs && i > 2) {
      const cov = await page.evaluate(() => { const m = document.querySelector('.modal'); return m ? m.textContent.slice(0, 80) : ''; }); if (cov) { problems.push('modal still open before songs: ' + cov); await handlePopups(page); } await page.click('#btnSongs'); stats.songs++;
      await sleep(100);
      await snap(page, tag + '-songs');
      if (await modalOverflow(page)) problems.push('songs modal horizontal overflow (' + tag + ')');
      await clickText(page, '.modal .scard .btn', '名前変更');
      await page.evaluate(() => { const e = document.querySelector('.scard-head input'); if (e) e.value = 'リネーム曲'; });
      await clickText(page, '.modal .scard .btn', '保存');
      await clickText(page, '.modal .sl-pool .btn', '追加'); stats.setlist++;
      await clickText(page, '.modal .sl-row .btn', '▲');
      const cl = await clickText(page, '.modal .btn', '閉じる'); const still = await visible(page, '.modal'); if (!cl || still) problems.push('songs modal close failed cl=' + cl + ' still=' + still);
    } else await act('バンド練習');
  } else if (c === 2) {
    if (m > 25000 && (await act('ライブ'))) {
      stats.live++;
      await sleep(100);
      await snap(page, tag + '-prelive', true);
      if (await hOverflow(page)) problems.push('prelive horizontal overflow (' + tag + ')');
      if (i % 12 === 2) { await clickText(page, '#livePre .sl-btns .btn', '✕'); await clickText(page, '#livePre .btn', 'おまかせで組む'); }
      if (!(await clickText(page, '#btnAuto', 'オート'))) { await clickText(page, '#btnLiveBack', 'やめる'); return; }
      await sleep(150);
      if (!(await visible(page, '#resRank'))) problems.push('no result screen at turn ' + i);
      await snap(page, tag + '-result', true);
      if (await hOverflow(page)) problems.push('result horizontal overflow (' + tag + ')');
      await page.click('#btnLiveOk');
    } else await act('個人練習');
  } else if (c === 4) {
    if (unreleased > 0 && m > 30000) {
      if (await act('レコーディング')) {
        stats.record++;
        await sleep(80);
        await snap(page, tag + '-record');
        await clickText(page, '.modal .song', '');
        if (!(await clickText(page, '.modal button', 'リリースする'))) await clickText(page, '.modal button', 'やめる');
      }
    } else await act('バイト');
  } else if (!(await act('バイト'))) await act('休む');
  await sleep(60);
  return handlePopups(page);
}

const V1 = {
  v: 1, rngSeed: 12345, week: 9, maxWeek: 104, band: { name: 'Old', genre: 'punk' },
  members: [
    { id: 0, name: 'A', part: 'vo', color: { hair: '#000', skin: '#fff', outfit: '#f00' }, hairStyle: 0, skill: 30, stamina: 80, mood: 70, trait: 'hot', isPlayer: true },
    { id: 1, name: 'B', part: 'gt', color: { hair: '#000', skin: '#fff', outfit: '#f00' }, hairStyle: 1, skill: 25, stamina: 80, mood: 70, trait: 'cool', isPlayer: false },
    { id: 2, name: 'C', part: 'dr', color: { hair: '#000', skin: '#fff', outfit: '#f00' }, hairStyle: 2, skill: 28, stamina: 80, mood: 70, trait: 'maker', isPlayer: false }
  ],
  chemistry: 40, money: 70000, fans: 50, fame: 3,
  songs: [{ title: '古い曲', quality: 55, released: true }, { title: '未発表', quality: 40, released: false }],
  releases: [{ title: '古い曲', kind: 'digital', week: 5, quality: 55, sold: 100, copies: 0, cost: 20000 }],
  stats: { cdSold: 0, digitalSold: 100, merchSold: 3, liveCount: 2, totalRevenue: 1, totalExpense: 1, bestLiveAttendance: 20, bestByVenue: [20, 0, 0, 0] },
  stage: 0, flags: { labelOffer: false, declines: 0, indieRoute: false }, conflicts: 0, lowChemWeeks: 0, eventLast: {}, poorNextLive: false,
  practicedBand: false, forceEnding: null, log: [], pendingEvent: null, over: false, ending: null
};

(async () => {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox'] });
  let page = await newPage(browser, 1100, 800);
  await createBand(page);
  await snap(page, 'pc-main', true);
  let r = 'ok';
  for (let i = 0; i < 60 && r !== 'end'; i++) {
    try { r = (await turn(page, i, 'pc')) || 'ok'; } catch (e) { console.log('turn', i, 'failed:', e.message); await page.screenshot({ path: path.join(OUT, 'fail.png') }); console.log(JSON.stringify(problems)); console.log(await page.evaluate(() => document.querySelector('#modalRoot').innerText.slice(0, 600))); console.log(JSON.stringify(problems)); process.exit(1); }
    if (await hOverflow(page)) problems.push('pc main overflow at turn ' + i);
    if (!(await visible(page, '#screen-main')) && !(await visible(page, '#screen-end'))) await handlePopups(page);
  }
  console.log('after loop:', (await page.evaluate(() => document.querySelector('#statsPanel .kpis') && document.querySelector('#statsPanel .kpis').textContent)), JSON.stringify(stats), 'end:', r);
  await snap(page, 'pc-main-late', true);
  await page.reload(); await sleep(200);
  const cont = await page.evaluate(() => !document.getElementById('btnContinue').disabled);
  console.log('continue enabled:', cont);
  if (cont) { await page.click('#btnContinue'); await sleep(200); console.log('continued ok:', (await visible(page, '#screen-main')) || (await visible(page, '.modal.event'))); }
  await page.close();

  page = await newPage(browser, 1100, 800);
  await page.goto(URL);
  await page.evaluate((v1) => localStorage.setItem('bandgame_save_v1', JSON.stringify({ v: 1, savedAt: 1, state: v1 })), V1);
  await page.reload(); await sleep(200);
  await page.click('#btnContinue'); await sleep(200);
  await page.click('#btnSongs'); await sleep(100);
  console.log('v1 song cards:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.scard-title')].map((e) => e.textContent))));
  await snap(page, 'pc-v1songs');
  await clickText(page, '.modal .btn', '閉じる');
  await clickText(page, '#actions .act', '曲作り'); await clickText(page, '.modal button', 'おまかせで作る'); await sleep(100); await handlePopups(page);
  await clickText(page, '#actions .act', 'ライブ'); await sleep(100);
  await clickText(page, '#btnAuto', 'オート'); await sleep(150);
  console.log('v1 live result visible:', await visible(page, '#resRank'));
  await page.click('#btnLiveOk'); await sleep(100); await handlePopups(page);
  await page.close();

  for (const k of Object.keys(stats)) stats[k] = 0;
  for (const k of Object.keys(shot)) if (k.startsWith('pc')) shot[k] = 1;
  page = await newPage(browser, 400, 800);
  await createBand(page);
  await snap(page, 'mobile-main', true);
  r = 'ok';
  for (let i = 0; i < 30 && r !== 'end'; i++) {
    r = (await turn(page, i, 'mobile')) || 'ok';
    if (await hOverflow(page)) problems.push('mobile main overflow at turn ' + i);
  }
  await snap(page, 'mobile-main-late', true);
  console.log('mobile stats', JSON.stringify(stats));
  await page.close();

  page = await newPage(browser, 1100, 800);
  await page.evaluateOnNewDocument(() => { window.AudioContext = function () { throw new Error('blocked'); }; window.webkitAudioContext = undefined; });
  await createBand(page);
  await page.click('#btnSnd2'); await sleep(100);
  await clickText(page, '#actions .act', 'バイト'); await sleep(100); await handlePopups(page);
  await page.close();

  await browser.close();
  console.log('PROBLEMS:', JSON.stringify(problems, null, 1));
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
