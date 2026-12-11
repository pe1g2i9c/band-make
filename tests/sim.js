/* Balance simulation: node tests/sim.js [runsPerStrategy] */
require('../js/rng.js'); require('../js/data.js'); require('../js/songs.js'); require('../js/rhythm.js'); require('../js/events.js'); require('../js/logic.js'); require('../js/save.js');
var BG = globalThis.BG, L = BG.Logic, R = BG.RNG, D = BG.Data, RH = BG.Rhythm;
/* Optional tuning overrides for experiments, e.g. TUNE="live.hit.boost=0;live.rank.A=0.7" node tests/sim.js 200 4 */
(process.env.TUNE || '').split(';').filter(Boolean).forEach(function (kv) {
  var p = kv.split('='), keys = p[0].split('.'), o = BG.Data.CONFIG;
  for (var i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = parseFloat(p[1]);
});
var RUNS = parseInt(process.argv[2] || '500', 10);
var SIZES = parseInt(process.argv[3], 10) > 0 ? [parseInt(process.argv[3], 10)] : [4, 5, 6];
var SIZE = 4;
var CUSTOM = process.argv[4] === 'custom';  // random odd lineups (any parts, duplicates, maybe no drummer/vocalist)

function newState(seed, genre, part) {
  var rs = { rngSeed: seed * 7919 + 13 };
  var p = L.genMember(rs, part || D.PARTS[seed % D.PARTS.length].id, []);
  var mates = L.genMates(rs, p.part, SIZE - 1, [p.name]);
  if (CUSTOM) {
    var used = [p.name];
    mates = [];
    for (var i = 1; i < SIZE; i++) { var pt = i === 1 && seed % 5 === 0 ? 'gt' : R.pick(rs, D.PARTS).id; if (seed % 7 === 0) pt = 'gt'; var mm = L.genMember(rs, pt, used); used.push(mm.name); mates.push(mm); }
    if (seed % 7 === 0) p = L.changePart(p, 'gt');
  }
  return L.newGame({ bandName: 'Sim', genre: genre || D.GENRES[seed % D.GENRES.length].id, player: p, mates: mates }, seed);
}

function bestVenue(s) {
  var best = -1;
  for (var v = 0; v <= s.stage; v++) {
    var att = L.estimateAttendance(s, v), vn = D.VENUES[v];
    if (att * vn.price - vn.fee > 0 && s.money >= vn.fee + 3000) best = v;
  }
  return best;
}
function minStamina(s) { return Math.min.apply(null, s.members.map(function (m) { return m.stamina; })); }

var CYCLE = ['sns', 'band', 'write', 'solo', 'sns', 'band'];
var BOTS = {
  idle: function () { return { a: 'rest' }; },
  work: function () { return { a: 'baito' }; },
  random: function (s, rs) {
    var acts = ['solo', 'band', 'write', 'live', 'sns', 'baito', 'rest', 'record'];
    var a = R.pick(rs, acts);
    if (a === 'live') return { a: 'live', p: { venue: R.int(rs, 0, s.stage) } };
    if (a === 'record') return recordParams(s, rs) || { a: 'rest' };
    return { a: a };
  },
  liveSpam: function (s) {
    for (var v = s.stage; v >= 0; v--) if (s.money >= D.VENUES[v].fee) return { a: 'live', p: { venue: v } };
    return { a: 'baito' };
  },
  restLive: function (s) { return s.week % 2 ? { a: 'rest' } : BOTS.liveSpam(s); },
  balanced: function (s, rs) {
    if (minStamina(s) < 20) return { a: 'rest' };
    if (s.money < 10000) return { a: 'baito' };
    var un = L.unreleasedSongs(s);
    if (un.length >= 3 && s.money > 130000) return { a: 'record', p: { kind: 'cd', songs: un.slice(0, 3), copies: 300 } };
    var k = s.week % 5;
    if (k === 4) { var bv = bestVenue(s); if (bv >= 0) return { a: 'live', p: { venue: bv } }; }
    return { a: CYCLE[s.week % CYCLE.length] };
  },
  heuristic: function (s, rs) { return smart(s, rs, 0.80); },
  heuristicAuto: function (s, rs) { return smart(s, rs, null); },
  heuristicHi: function (s, rs) { return smart(s, rs, 0.95); },
  heuristicLo: function (s, rs) { return smart(s, rs, 0.55); }
};

function writeParams(s, rs) {
  return { genre: R.chance(rs, 0.7) ? s.band.genre : R.pick(rs, D.GENRES).id, theme: R.pick(rs, D.THEMES).id, tempo: R.pick(rs, D.TEMPOS).id };
}
/* Plays the live with a rhythm bot of the given accuracy (null = skip the minigame, auto result). */
function liveAct(s, rs, venue, acc) {
  if (acc === null) return { a: 'live', p: { venue: venue } };
  var ids = L.defaultSetlist(s, venue), ctx = L.liveContext(s, venue, ids);
  var perf = RH.botPlay(ctx.chart, ctx.params, acc, rs);
  return { a: 'live', p: { venue: venue, setlist: ids, result: Object.assign({ mode: 'rhythm' }, perf) } };
}
function smart(s, rs, acc) {
  {
    if (minStamina(s) < 25) return { a: 'rest' };
    if (s.money < 14000) return { a: 'baito' };
    var un = L.unreleasedSongs(s), lastRel = s.releases.length ? s.releases[s.releases.length - 1].week : -99;
    if (un.length >= 3 && s.fans >= 80 && s.week - lastRel >= 4) {
      var copies = s.fans > 900 ? 1000 : s.fans > 250 ? 300 : 100;
      if (s.fans > 2500 && s.stage >= 2) copies = 3000;
      while (copies > 100 && s.money < L.recordCost('cd', copies) + 20000) copies = copies === 3000 ? 1000 : copies === 1000 ? 300 : 100;
      if (s.money >= L.recordCost('cd', copies) + 20000) return { a: 'record', p: { kind: 'cd', songs: un.slice(0, 3), copies: copies } };
    }
    if (un.length >= 1 && s.fans >= 40 && s.money > 50000 && s.week - lastRel >= 3 && un.length < 3) return { a: 'record', p: { kind: 'digital', songs: un.slice(0, 1) } };
    var bv = bestVenue(s);
    if (bv >= 0 && s.week % 3 !== 1) return liveAct(s, rs, bv, acc);
    if (un.length < 3 && s.week % 4 === 2) return { a: 'write', p: writeParams(s, rs) };
    var act = CYCLE[s.week % CYCLE.length];
    return act === 'write' ? { a: 'write', p: writeParams(s, rs) } : { a: act };
  }
}

function recordParams(s, rs) {
  var un = L.unreleasedSongs(s);
  if (!un.length) return null;
  if (un.length >= 3 && R.chance(rs, 0.5)) return { a: 'record', p: { kind: 'cd', songs: un.slice(0, 3), copies: 100 } };
  return { a: 'record', p: { kind: 'digital', songs: un.slice(0, 1) } };
}

function check(s, where) {
  function bad(x) { return typeof x !== 'number' || !isFinite(x); }
  var nums = { money: s.money, fans: s.fans, fame: s.fame, chemistry: s.chemistry, week: s.week };
  Object.keys(nums).forEach(function (k) { if (bad(nums[k])) throw new Error(where + ': ' + k + ' invalid ' + nums[k]); });
  if (s.fans < 0 || s.fame < 0 || s.fame > 100 || s.chemistry < 0 || s.chemistry > 100) throw new Error(where + ': stat out of bounds');
  s.members.forEach(function (m) {
    ['skill', 'stamina', 'mood'].forEach(function (k) {
      if (bad(m[k]) || m[k] < 0 || m[k] > 100) throw new Error(where + ': member ' + k + ' out of bounds ' + m[k]);
    });
  });
  s.songs.forEach(function (x) {
    if (bad(x.quality) || x.quality < 0 || x.quality > 100) throw new Error(where + ': song quality');
    if (bad(x.freshness) || x.freshness < 0 || x.freshness > 100 || bad(x.plays) || x.plays < 0) throw new Error(where + ': song freshness/plays');
  });
  if (s.money > 1e9) throw new Error(where + ': runaway money');
}

var tally = { S: 0, A: 0, B: 0, C: 0 };
function play(botName, seed) {
  var s = newState(seed), rs = { rngSeed: seed * 31 + 5 }, guard = 0;
  if (s.members.length !== SIZE || (!CUSTOM && (!L.hasVocalist(s) || !s.members.some(function (m) { return m.part === 'dr'; })))) throw new Error('bad lineup ' + s.members.map(function (m) { return m.part; }));
  while (!s.over) {
    if (++guard > 400) throw new Error('did not terminate');
    if (s.pendingEvent) {
      var d = BG.Events.describe(s);
      var idx = botName === 'random' ? R.int(rs, 0, d.choices.length - 1) : 0;
      L.resolveEvent(s, idx); check(s, botName + '#' + seed + ' event'); continue;
    }
    var act = BOTS[botName](s, rs);
    if (L.canDo(s, act.a, act.p)) act = { a: 'rest' };
    var rep = L.takeTurn(s, act.a, act.p);
    if (rep.live) tally[rep.live.rating]++;
    check(s, botName + '#' + seed + ' w' + s.week);
  }
  return s;
}

var endings = {}, endingsBySize = {}, failures = 0, totalRuns = 0, majorRate = {};
SIZES.forEach(function (size) {
SIZE = size; console.log('--- band size ' + size + ' ---');
endingsBySize[size] = {}; majorRate[size] = {};
Object.keys(BOTS).forEach(function (b) {
  var dist = { major: 0, indie: 0, breakup: 0, bankrupt: 0, normal: 0 }, fans = 0, money = 0, sold = 0, wk = 0, st = [0, 0, 0, 0], ok = 0;
  tally = { S: 0, A: 0, B: 0, C: 0 };
  for (var seed = 1; seed <= RUNS; seed++) {
    try {
      var s = play(b, seed);
      dist[s.ending.id]++; endings[s.ending.id] = (endings[s.ending.id] || 0) + 1;
      endingsBySize[size][s.ending.id] = (endingsBySize[size][s.ending.id] || 0) + 1;
      fans += s.fans; money += s.money; sold += s.stats.cdSold + s.stats.digitalSold; wk += s.ending.week; st[s.stage]++;
      totalRuns++; ok++;
    } catch (e) { failures++; console.log('FAIL', b, seed, e.message); }
  }
  var n = Math.max(1, ok);
  majorRate[size][b] = dist.major / n * 100;
  console.log(b.padEnd(14), JSON.stringify(dist), 'major%=' + (dist.major / n * 100).toFixed(1),
    'avgFans=' + Math.round(fans / n), 'avgMoney=' + Math.round(money / n), 'avgSold=' + Math.round(sold / n),
    'avgWeek=' + Math.round(wk / n), 'stages=' + st.join('/'), 'ranks=' + ['S', 'A', 'B', 'C'].map(function (k) { return tally[k]; }).join('/'));
});
});
console.log('total runs:', totalRuns, 'failures:', failures);
console.log('endings reached:', JSON.stringify(endings));
var missing = [];
SIZES.forEach(function (size) {
  Object.keys(D.ENDINGS).forEach(function (k) { if (!endingsBySize[size][k]) missing.push(k + '@' + size); });
});
if (missing.length) console.log('MISSING endings:', missing.join(','));

/* balance targets (reported; failures/NaN/missing endings are the hard exit conditions) */
var targetMisses = [];
function target(ok, msg) { if (!ok) targetMisses.push(msg); }
SIZES.forEach(function (size) {
  var m = majorRate[size];
  target(m.heuristic >= 15 && m.heuristic <= 35, size + ': heuristic major ' + m.heuristic.toFixed(1) + '% not in 15-35');
  target(m.heuristicHi >= m.heuristic, size + ': heuristicHi ' + m.heuristicHi.toFixed(1) + ' < heuristic');
  target(m.heuristic > m.heuristicLo, size + ': heuristic <= heuristicLo');
  target(m.heuristicAuto < m.heuristic && m.heuristicAuto >= 8, size + ': heuristicAuto ' + m.heuristicAuto.toFixed(1) + ' not in [8, heuristic)');
  ['idle', 'work', 'random', 'liveSpam', 'restLive'].forEach(function (b) { target(m[b] < 3, size + ': ' + b + ' major ' + m[b].toFixed(1) + '% >= 3'); });
});
console.log(targetMisses.length ? 'BALANCE TARGETS MISSED:\n  ' + targetMisses.join('\n  ') : 'balance targets: all met');
process.exit(failures || missing.length ? 1 : 0);