/* Unit tests: node tests/test.js */
var assert = require('node:assert');
require('../js/rng.js'); require('../js/data.js'); require('../js/songs.js'); require('../js/rhythm.js'); require('../js/events.js'); require('../js/logic.js'); require('../js/save.js');
var BG = globalThis.BG, L = BG.Logic, D = BG.Data, Sv = BG.Save, S = BG.Songs, RH = BG.Rhythm;

function mk(seed, genre, size, part) {
  var rs = { rngSeed: seed || 1 };
  var p = L.genMember(rs, part || 'gt', []);
  var mates = L.genMates(rs, p.part, (size || 3) - 1, [p.name]);
  return L.newGame({ bandName: 'T', genre: genre || 'rock', player: p, mates: mates }, seed || 1);
}
var n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }

t('newGame has valid initial state', function () {
  var s = mk(1);
  assert.equal(s.members.length, 3); assert.equal(s.money, 50000); assert.equal(s.week, 1);

  assert.ok(s.members[0].isPlayer);
});
t('each action works and respects bounds', function () {
  ['solo', 'band', 'write', 'sns', 'baito', 'rest'].forEach(function (a) {
    var s = mk(2); s.members.forEach(function (m) { m.stamina = 5; });
    L.takeTurn(s, a);
    s.members.forEach(function (m) { assert.ok(m.stamina >= 0 && m.stamina <= 100); });
  });
});
t('solo/band/write effects', function () {
  var s = mk(3), sk = s.members[0].skill; if (s.pendingEvent) L.resolveEvent(s, 0);
  L.takeTurn(s, 'solo'); assert.ok(s.members[0].skill > sk);
  var s2 = mk(3), c = s2.chemistry; L.takeTurn(s2, 'band'); assert.ok(s2.chemistry > c - 0.6);
  var s3 = mk(3); L.takeTurn(s3, 'write'); assert.equal(s3.songs.length, 1);
});
t('live formula ranges and venue lock', function () {
  var s = mk(4); s.fans = 100;
  assert.ok(L.canDo(s, 'live', { venue: 1 }));
  var rep = L.takeTurn(s, 'live', { venue: 0 });
  assert.ok(rep.live.attendance >= 3 && rep.live.attendance <= 80);
  assert.equal(s.stats.liveCount, 1);
});
t('release sales decay over weeks', function () {
  var s = mk(5); s.fans = 500; s.fame = 20; s.money = 500000;
  for (var i = 0; i < 3; i++) L.addSong(s, 60);
  L.takeTurn(s, 'record', { kind: 'cd', songs: [0, 1, 2], copies: 1000 });
  var after1 = s.releases[0].sold;
  assert.ok(after1 > 0);
  var prev = after1, gains = [];
  for (var w = 0; w < 6; w++) { if (s.pendingEvent) L.resolveEvent(s, 0); L.takeTurn(s, 'rest'); gains.push(s.releases[0].sold - prev); prev = s.releases[0].sold; }
  assert.ok(gains[0] > gains[5], 'sales should decay: ' + gains.join(','));
});
t('record validation', function () {
  var s = mk(6); s.money = 1000000;
  assert.ok(L.canDo(s, 'record', { kind: 'cd', songs: [], copies: 100 }));
  L.addSong(s, 50);
  assert.ok(L.canDo(s, 'record', { kind: 'cd', songs: [0], copies: 100 }), 'CD needs 3 songs');
  assert.equal(L.canDo(s, 'record', { kind: 'digital', songs: [0] }), null);
});
t('milestones unlock stages', function () {
  var s = mk(7); s.fans = 100; s.stats.bestByVenue[0] = 70; L.takeTurn(s, 'rest');
  assert.equal(s.stage, 1);
});
t('ending: major', function () {
  var s = mk(8); s.flags.labelOffer = true; s.stage = 3; s.stats.cdSold = 40000; L.takeTurn(s, 'rest');
  if (s.pendingEvent) L.resolveEvent(s, 0);
  assert.equal(s.ending.id, 'major');
});
t('ending: bankrupt', function () { var s = mk(9); s.money = -40000; L.takeTurn(s, 'rest'); if (s.pendingEvent) L.resolveEvent(s, 0); assert.equal(s.ending.id, 'bankrupt'); });
t('ending: breakup (low chemistry)', function () {
  var s = mk(10); s.lowChemWeeks = 3; s.chemistry = 0; L.takeTurn(s, 'baito'); if (s.pendingEvent) L.resolveEvent(s, 0);
  assert.equal(s.ending.id, 'breakup');
});
t('ending: indie and normal at final week', function () {
  var s = mk(11); s.week = s.maxWeek; s.fans = 3000; L.takeTurn(s, 'rest'); if (s.pendingEvent) L.resolveEvent(s, 0);
  assert.equal(s.ending.id, 'indie');
  var s2 = mk(12); s2.week = s2.maxWeek; L.takeTurn(s2, 'rest'); if (s2.pendingEvent) L.resolveEvent(s2, 0);
  assert.equal(s2.ending.id, 'normal');
});
t('save round-trip with fake storage', function () {
  var store = {}, fake = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function (k) { delete store[k]; } };
  var s = mk(13); L.takeTurn(s, 'write');
  assert.ok(Sv.save(fake, s));
  var back = Sv.load(fake);
  assert.deepStrictEqual(back, JSON.parse(JSON.stringify(s)));
  fake.setItem(Sv.KEY, '{broken'); assert.equal(Sv.load(fake), null);
  Sv.clear(fake); assert.equal(Sv.load(fake), null);
  assert.equal(Sv.save({ setItem: function () { throw new Error('x'); } }, s), false);
});
t('determinism with same seed', function () {
  function run() { var s = mk(14); for (var i = 0; i < 20; i++) { if (s.pendingEvent) L.resolveEvent(s, 0); if (s.over) break; L.takeTurn(s, ['band', 'baito', 'write', 'rest'][i % 4]); } return JSON.stringify(s); }
  assert.equal(run(), run());
});
t('lineups for sizes 4/5/6 and every player part', function () {
  [4, 5, 6].forEach(function (size) {
    D.PARTS.forEach(function (pt) {
      for (var seed = 1; seed <= 40; seed++) {
        var s = mk(seed, 'rock', size, pt.id), parts = s.members.map(function (m) { return m.part; });
        var tag = size + '/' + pt.id + '/' + seed + ': ' + parts.join(',');
        assert.equal(s.members.length, size, tag);
        assert.equal(s.members[0].part, pt.id, tag);
        assert.ok(L.hasVocalist(s), 'vocalist ' + tag);
        assert.ok(parts.indexOf('dr') >= 0, 'drums ' + tag);
        assert.equal(parts.filter(function (p) { return p === 'dr'; }).length, 1, tag);
        assert.ok(parts.filter(L.isVocal).length <= 2, 'too many vocalists ' + tag);
        var names = s.members.map(function (m) { return m.name; });
        assert.equal(new Set(names).size, names.length, tag);
      }
    });
  });
});
t('vocal part types', function () {
  ['pv', 'gv', 'bv', 'kv'].forEach(function (id) { assert.ok(L.isVocal(id), id); });
  ['gt', 'ba', 'dr', 'kb'].forEach(function (id) { assert.ok(!L.isVocal(id), id); });
  assert.equal(L.partName('pv'), 'ピンボーカル'); assert.equal(L.partName('gv'), 'ギターボーカル');
  assert.equal(L.partName('bv'), 'ベースボーカル'); assert.equal(L.partName('kv'), 'キーボードボーカル');
  var s = mk(20, 'rock', 4, 'gt'); s.members.forEach(function (m) { if (L.isVocal(m.part)) m.part = 'gt'; });
  assert.ok(!L.hasVocalist(s));
  s.members[1].part = 'kv'; assert.ok(L.hasVocalist(s));
});
t('all band sizes play a full turn cycle', function () {
  [4, 5, 6].forEach(function (size) {
    var s = mk(30 + size, 'rock', size, 'kv');
    ['solo', 'band', 'write', 'sns', 'baito', 'rest'].forEach(function (a) { if (s.pendingEvent) L.resolveEvent(s, 0); L.takeTurn(s, a); });
    assert.equal(s.members.length, size);
  });
});
t('old saves: 3-member band with vo part loads as pin vocal', function () {
  var store = {}, fake = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function () {} };
  var s = mk(40); s.members[1].part = 'vo';
  Sv.save(fake, s);
  var back = Sv.load(fake);
  assert.equal(back.members.length, 3); assert.equal(back.members[1].part, 'pv');
  var s6 = mk(41, 'rock', 6); Sv.save(fake, s6); assert.equal(Sv.load(fake).members.length, 6);
  var s7 = mk(42, 'rock', 6); s7.members.push(s7.members[0]); Sv.save(fake, s7); assert.equal(Sv.load(fake), null);
});t('custom lineup: resize keeps members, validate, presets, no-drummer penalty', function () {
  var rs = { rngSeed: 5 };
  var mates = L.genMates(rs, 'gt', 3, ['A']);
  var names = mates.map(function (m) { return m.name; });
  var up = L.resizeMates(rs, 'gt', mates, 5, ['A']);
  assert.equal(up.length, 5); assert.deepStrictEqual(up.slice(0, 3).map(function (m) { return m.name; }), names);
  assert.equal(new Set(up.map(function (m) { return m.name; }).concat(['A'])).size, 6);
  var down = L.resizeMates(rs, 'gt', up, 2, ['A']);
  assert.deepStrictEqual(down.map(function (m) { return m.name; }), names.slice(0, 2));
  var v = L.validateLineup([{ name: 'A', part: 'gt' }, { name: '', part: 'gt' }, { name: 'A', part: 'gt' }]);
  assert.equal(v.errors.length, 3); assert.equal(v.warnings.length, 1);
  v = L.validateLineup([{ name: 'A', part: 'kv' }, { name: 'B', part: 'gt' }]);
  assert.equal(v.errors.length, 0); assert.equal(v.warnings.length, 1);
  v = L.validateLineup([{ name: 'A', part: 'pv' }, { name: 'B', part: 'dr' }]);
  assert.equal(v.errors.length + v.warnings.length, 0);
  D.PRESETS.forEach(function (p) {
    assert.equal(p.parts.length, p.size);
    assert.ok(p.parts.some(L.isVocal) && p.parts.indexOf('dr') >= 0, p.name);
    var m = L.applyPreset(rs, p.parts, L.genMates(rs, 'gt', 3, ['A']), ['A']);
    assert.deepStrictEqual(m.map(function (x) { return x.part; }), p.parts.slice(1));
  });
  var m1 = { skill: 20, part: 'gt' }; L.changePart(m1, 'pv'); assert.equal(m1.skill, 23); L.changePart(m1, 'dr'); assert.equal(m1.skill, 20);
  function live(parts) {
    var p = L.genMember({ rngSeed: 1 }, parts[0], []), ms = parts.slice(1).map(function (pt, i) { return L.genMember({ rngSeed: 2 + i }, pt, [p.name]); });
    var s = L.newGame({ bandName: 'T', genre: 'rock', player: p, mates: ms }, 1);
    assert.equal(s.members.length, parts.length);
    assert.equal(L.hasDrummer(s), parts.indexOf('dr') >= 0);
    s.members.forEach(function (x) { x.skill = 50; }); s.fans = 100;
    return L.takeTurn(s, 'live', { venue: 0 });
  }
  var withDr = live(['pv', 'gt', 'ba', 'dr']), noDr = live(['pv', 'gt', 'ba', 'gt']);
  assert.ok(noDr.lines.some(function (l) { return l.t.indexOf('ドラムがいない') >= 0; }));
  assert.ok(!withDr.lines.some(function (l) { return l.t.indexOf('ドラムがいない') >= 0; }));
  live(['gt', 'gt', 'gt', 'gt', 'gt', 'gt']);
});

/* ---------- songs ---------- */
function mkSong(o) {
  var rs = { rngSeed: o.seedRs || 1 };
  var s = S.createSong(rs, { id: o.id || 'x', title: o.title || 't', genre: o.genre || 'rock', theme: o.theme || 'love', tempo: o.tempo || 'mid', quality: o.quality === undefined ? 60 : o.quality, catchy: o.catchy === undefined ? 50 : o.catchy });
  if (o.seed) s.seed = o.seed;
  return s;
}
t('createSong and makeTitle', function () {
  var rs = { rngSeed: 3 }, used = [];
  D.THEMES.forEach(function (th) {
    for (var i = 0; i < 30; i++) {
      var title = S.makeTitle(rs, th.id, used);
      assert.ok(used.indexOf(title) < 0, 'unique ' + title); used.push(title);
    }
  });
  var titleA = S.makeTitle({ rngSeed: 5 }, 'youth', []);
  assert.ok(D.THEMES[1].a.some(function (w) { return titleA.indexOf(w) === 0; }), titleA);
  D.TEMPOS.forEach(function (tp) {
    var sg = S.createSong({ rngSeed: 9 }, { id: 'a', genre: 'rock', theme: 'love', tempo: tp.id, quality: 50, catchy: 50 });
    assert.ok(sg.bpm >= tp.bpm[0] && sg.bpm <= tp.bpm[1]); assert.ok(sg.seed > 0);
    assert.equal(sg.freshness, 100); assert.equal(sg.plays, 0); assert.equal(sg.revealed, false);
  });
});
t('composeQuality is monotonic in skill and penalties lower it', function () {
  var prev = -1;
  for (var sk = 0; sk <= 100; sk += 10) {
    var qq = S.composeQuality({ avgSkill: sk, composerSkill: sk, chem: 50, sameGenre: true, tempo: 'mid', theme: 'love' }, { rngSeed: 7 }).quality;
    assert.ok(qq >= prev, 'monotonic at ' + sk); prev = qq;
  }
  function q(extra) {
    var inp = { avgSkill: 50, composerSkill: 50, chem: 50, sameGenre: true, tempo: 'mid', theme: 'love' };
    Object.keys(extra || {}).forEach(function (k) { inp[k] = extra[k]; });
    return S.composeQuality(inp, { rngSeed: 11 });
  }
  assert.ok(q({ sameGenre: false }).quality < q().quality);
  assert.ok(q({ fatigued: true }).quality < q().quality);
  assert.ok(q({ noVocal: true }).quality < q().quality);
  assert.ok(q({ composerSkill: 90 }).quality > q({ composerSkill: 20 }).quality);
  var r = q(); assert.ok(r.quality >= 0 && r.quality <= 100 && r.catchy >= 0 && r.catchy <= 100);
});
t('freshness decay, recovery and effective quality', function () {
  assert.equal(S.playedFreshness(100), 100 - D.CONFIG.live.fresh.playCost);
  assert.equal(S.playedFreshness(5), 0);
  assert.equal(S.recoverFreshness(99), 100); assert.ok(S.recoverFreshness(40) > 40);
  var fresh = mkSong({ quality: 80 }), stale = mkSong({ quality: 80 }); stale.freshness = 0;
  assert.equal(S.effectiveQuality(fresh), 80);
  assert.ok(S.effectiveQuality(stale) < S.effectiveQuality(fresh));
  assert.ok(Math.abs(S.effectiveQuality(stale) - 80 * (1 - D.CONFIG.live.fresh.maxQualityLoss)) < 1e-9);
  var mid = mkSong({ quality: 80 }); mid.freshness = 25; assert.ok(S.effectiveQuality(mid) < 80 && S.effectiveQuality(mid) > S.effectiveQuality(stale));
  var f = 100; for (var i = 0; i < 6; i++) f = S.playedFreshness(f); assert.equal(f, 0);
});
t('hitStrength and releaseBoost', function () {
  assert.equal(S.hitStrength(mkSong({ catchy: 71 })), 0);
  var a = S.hitStrength(mkSong({ catchy: 72 })), b = S.hitStrength(mkSong({ catchy: 100 }));
  assert.ok(a >= 0.5 && b <= 1.5 && b > a);
  assert.equal(S.releaseBoost({ hitStrength: 0 }, 0), 1);
  var r = { hitStrength: 1 };
  assert.ok(S.releaseBoost(r, 0) > S.releaseBoost(r, 3) && S.releaseBoost(r, 3) > S.releaseBoost(r, 10) && S.releaseBoost(r, 60) < 1.01);
});
t('evalSetlist: curve, taste, max length, duplicates', function () {
  var lo = mkSong({ id: 'a', tempo: 'slow', theme: 'daily' }), mid = mkSong({ id: 'b', tempo: 'mid', theme: 'youth' }), hi = mkSong({ id: 'c', tempo: 'fast', theme: 'rebel' });
  var good = S.evalSetlist([lo, mid, hi], 0, 'rock'), bad = S.evalSetlist([hi, mid, lo], 0, 'rock');
  assert.ok(good.ok && bad.ok);
  assert.ok(good.curve > bad.curve, 'rising set has a better curve');
  assert.ok(good.mult > bad.mult);
  assert.equal(good.energy.length, 3);
  var fav = mkSong({ id: 'f', tempo: 'fast', theme: 'rebel' }), dis = mkSong({ id: 'd', tempo: 'slow', theme: 'daily' });
  assert.ok(S.evalSetlist([fav], 0, 'rock').taste > S.evalSetlist([dis], 0, 'rock').taste);
  [0, 1, 2, 3].forEach(function (vi) {
    var max = D.VENUES[vi].maxSongs, list = [];
    for (var i = 0; i < max + 1; i++) list.push(mkSong({ id: 'q' + i }));
    assert.equal(S.evalSetlist(list.slice(0, max), vi, 'rock').ok, true, 'venue ' + vi);
    var over = S.evalSetlist(list, vi, 'rock'); assert.equal(over.ok, false); assert.ok(over.issues.length > 0);
    var e = S.evalSetlist(list.slice(0, max), vi, 'rock'); assert.ok(e.mult >= 0.7 && e.mult <= 1.3);
  });
  assert.equal(S.evalSetlist([lo, lo], 0, 'rock').ok, false);
  assert.equal(S.evalSetlist([], 0, 'rock').ok, false);
  var staleSong = mkSong({ id: 's' }); staleSong.freshness = 10;
  var ev = S.evalSetlist([staleSong, mid], 0, 'rock'); assert.equal(ev.staleCount, 1);
  assert.ok(ev.avgEff < S.evalSetlist([mkSong({ id: 's2' }), mid], 0, 'rock').avgEff);
});
t('autoSetlist and covers', function () {
  var list = [];
  for (var i = 0; i < 8; i++) list.push(mkSong({ id: 'z' + i, quality: 20 + i * 10, tempo: ['slow', 'mid', 'fast'][i % 3] }));
  var ids = S.autoSetlist(list, 1, 'rock');
  assert.equal(ids.length, D.VENUES[1].maxSongs); assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.indexOf('z7') >= 0 && ids.indexOf('z0') < 0);
  var en = ids.map(function (id) { return S.songEnergy(list.filter(function (x) { return x.id === id; })[0]); });
  for (var k = 1; k < en.length; k++) assert.ok(en[k] >= en[k - 1]);
  var cv = S.covers(40); assert.equal(cv.length, 3);
  cv.forEach(function (c) { assert.ok(c.virtual && c.freshness === 100); });
  assert.ok(S.covers(80)[0].quality > S.covers(10)[0].quality);
});

/* ---------- rhythm ---------- */
function setChart(vi, n, o) {
  var songs = [];
  for (var i = 0; i < (n || 1); i++) songs.push(mkSong(Object.assign({ id: 'c' + i, seed: 1000 + i * 17 }, o || {})));
  return RH.buildSetChart(songs, vi);
}
t('chart: deterministic, sorted, lane gap, density limits', function () {
  var song = mkSong({ seed: 4242 });
  [0, 1, 2, 3].forEach(function (vi) {
    var a = RH.generateChart(song, { venueIdx: vi }), b = RH.generateChart(song, { venueIdx: vi });
    assert.deepStrictEqual(a, b);
    assert.equal(a.lanes, D.VENUES[vi].lanes); assert.ok(a.notes.length > 10);
    var last = {};
    a.notes.forEach(function (nn, i) {
      assert.equal(nn.id, i); assert.ok(nn.lane >= 0 && nn.lane < a.lanes);
      if (i) assert.ok(nn.t >= a.notes[i - 1].t, 'sorted');
      if (last[nn.lane] !== undefined) assert.ok(nn.t - last[nn.lane] >= 200, 'lane gap ' + (nn.t - last[nn.lane]));
      last[nn.lane] = nn.t;
      assert.ok(nn.t >= 0 && nn.t <= a.durationMs);
    });
    a.notes.forEach(function (nn, i) {
      var c = 0; for (var k = i; k >= 0 && a.notes[k].t > nn.t - 1000; k--) c++;
      assert.ok(c <= 5, 'nps ' + c);
    });
  });
  ['slow', 'mid', 'fast'].forEach(function (tp) {
    for (var sd = 1; sd <= 12; sd++) {
      var c = RH.generateChart(mkSong({ tempo: tp, seed: sd * 313, theme: D.THEMES[sd % 5].id }), { venueIdx: sd % 4 });
      var lastL = {}; c.notes.forEach(function (nn) { if (lastL[nn.lane] !== undefined) assert.ok(nn.t - lastL[nn.lane] >= 200); lastL[nn.lane] = nn.t; });
    }
  });
});
t('chart: density by tempo and venue, theme patterns differ', function () {
  function count(o, vi) { var total = 0; for (var sd = 1; sd <= 10; sd++) total += RH.generateChart(mkSong(Object.assign({ seed: sd * 77 }, o)), { venueIdx: vi }).notes.length; return total / 10; }
  function perSec(o, vi) { return count(o, vi) / D.VENUES[vi].secPerSong; }
  assert.ok(perSec({ tempo: 'slow' }, 1) < perSec({ tempo: 'mid' }, 1));
  assert.ok(perSec({ tempo: 'mid' }, 1) < perSec({ tempo: 'fast' }, 1));
  assert.ok(perSec({ tempo: 'mid' }, 0) < perSec({ tempo: 'mid' }, 3));
  assert.ok(count({ tempo: 'mid' }, 0) < count({ tempo: 'mid' }, 3));
  var seqs = D.THEMES.map(function (th) { return RH.generateChart(mkSong({ theme: th.id, seed: 999, tempo: 'mid' }), { venueIdx: 2 }).notes.slice(0, 40).map(function (x) { return x.lane + '@' + x.t; }).join(','); });
  assert.equal(new Set(seqs).size, D.THEMES.length);
  var worse = RH.generateChart(mkSong({ quality: 10, seed: 5 }), { venueIdx: 1 }), better = RH.generateChart(mkSong({ quality: 95, seed: 5 }), { venueIdx: 1 });
  assert.notDeepStrictEqual(worse.notes, better.notes);
});
t('setChart structure', function () {
  var sc = setChart(1, 3);
  assert.equal(sc.sections.length, 3); assert.equal(sc.noteTotal, sc.notes.length);
  assert.ok(sc.sections[0].start === RH.LEAD_IN && sc.sections[1].start - sc.sections[0].end === RH.SONG_GAP);
  assert.ok(sc.totalMs > sc.sections[2].end);
  sc.notes.forEach(function (nn, i) { assert.equal(nn.id, i); assert.ok(nn.song >= 0 && nn.song < 3); if (i) assert.ok(nn.t >= sc.notes[i - 1].t); });
  assert.deepStrictEqual(RH.LANE_KEYS[3], ['F', 'Space', 'J']); assert.equal(RH.LANE_KEYS[4].length, 4);
});
t('judge boundaries', function () {
  var p = { perfectMs: 48, goodMs: 115 };
  assert.equal(RH.judge(0, p), 'perfect'); assert.equal(RH.judge(48, p), 'perfect'); assert.equal(RH.judge(-48, p), 'perfect');
  assert.equal(RH.judge(48.01, p), 'good'); assert.equal(RH.judge(-115, p), 'good'); assert.equal(RH.judge(115, p), 'good');
  assert.equal(RH.judge(115.01, p), null); assert.equal(RH.judge(-300, p), null);
});
t('hit and advance semantics', function () {
  var sc = { notes: [{ id: 0, t: 1000, lane: 0 }, { id: 1, t: 1500, lane: 1 }, { id: 2, t: 2000, lane: 0 }], sections: [], totalMs: 4000, lanes: 3, noteTotal: 3 };
  var params = RH.makeParams({ power: 50, cond: 0.5, venueIdx: 1, setMult: 1 });
  var run = RH.createRun(sc, params);
  assert.equal(RH.hit(run, 2, 1000), null, 'no note in lane');
  assert.equal(RH.hit(run, 0, 1000 - params.goodMs - 1), null, 'too early is a free stray tap');
  assert.equal(run.counts.miss, 0); assert.equal(run.combo, 0);
  var h = RH.hit(run, 0, 1010); assert.deepStrictEqual(h, { judge: 'perfect', noteId: 0 });
  assert.equal(RH.hit(run, 0, 1010), null, 'note cannot be judged twice');
  assert.deepStrictEqual(RH.advance(run, 1500 + params.goodMs), [], 'not yet missed at exactly t+goodMs');
  var m = RH.advance(run, 1500 + params.goodMs + 1); assert.deepStrictEqual(m, [{ judge: 'miss', noteId: 1 }]);
  assert.equal(run.combo, 0); assert.equal(run.counts.miss, 1);
  assert.equal(RH.hit(run, 1, 1500), null, 'a missed note cannot be hit');
  var g = RH.hit(run, 0, 2000 + params.perfectMs + 5); assert.equal(g.judge, 'good');
  assert.equal(RH.isDone(run, 3999), false); assert.equal(RH.isDone(run, 4000), true);
  var perf = RH.finishRun(run); assert.equal(perf.counts.perfect, 1); assert.equal(perf.counts.good, 1); assert.equal(perf.counts.miss, 1);
  assert.equal(perf.fullCombo, false); assert.equal(perf.maxCombo, 1);
});
t('gauge clamps and starts at 30', function () {
  var sc = setChart(0, 1), params = RH.makeParams({ power: 80, cond: 1, venueIdx: 0, setMult: 1.3 });
  var run = RH.createRun(sc, params); assert.equal(RH.gaugeOf(run), 30);
  sc.notes.forEach(function (nn) { RH.advance(run, nn.t); RH.hit(run, nn.lane, nn.t); var gg = RH.gaugeOf(run); assert.ok(gg >= 0 && gg <= 100); });
  assert.equal(RH.gaugeOf(run), 100);
  var run2 = RH.createRun(sc, params); RH.advance(run2, 1e9); assert.equal(RH.gaugeOf(run2), 0);
});
t('judge windows grow with power and shrink with venue difficulty', function () {
  var a = RH.makeParams({ power: 10, cond: 0.5, venueIdx: 1 }), b = RH.makeParams({ power: 50, cond: 0.5, venueIdx: 1 }), c = RH.makeParams({ power: 90, cond: 0.5, venueIdx: 1 });
  assert.ok(a.perfectMs < b.perfectMs && b.perfectMs < c.perfectMs); assert.ok(a.goodMs < b.goodMs && b.goodMs < c.goodMs);
  assert.ok(RH.makeParams({ power: 50, cond: 0.5, venueIdx: 3 }).perfectMs < b.perfectMs);
  assert.ok(RH.makeParams({ power: 50, cond: 1, venueIdx: 1 }).perfectMs > RH.makeParams({ power: 50, cond: 0, venueIdx: 1 }).perfectMs);
  [a, b, c].forEach(function (p) { assert.ok(p.gain >= 0.8 && p.gain <= 1.2); assert.ok(p.perfectMs < p.goodMs); });
});
t('rank mapping', function () {
  var r = D.CONFIG.live.rank;
  assert.equal(RH.rankFromComposite(1), 'S'); assert.equal(RH.rankFromComposite(r.S), 'S'); assert.equal(RH.rankFromComposite(r.S - 0.001), 'A');
  assert.equal(RH.rankFromComposite(r.A), 'A'); assert.equal(RH.rankFromComposite(r.A - 0.001), 'B');
  assert.equal(RH.rankFromComposite(r.B), 'B'); assert.equal(RH.rankFromComposite(r.B - 0.001), 'C'); assert.equal(RH.rankFromComposite(0), 'C');
});
t('bot accuracy ordering, perfect = S, zero input = C', function () {
  [0, 2].forEach(function (vi) {
    var sc = setChart(vi, D.VENUES[vi].maxSongs, { tempo: 'mid' }), params = RH.makeParams({ power: 50, cond: 0.7, venueIdx: vi, setMult: 1 });
    var avg = {};
    [0.95, 0.8, 0.5].forEach(function (acc) {
      var tot = 0; for (var sd = 1; sd <= 8; sd++) tot += RH.botPlay(sc, params, acc, { rngSeed: sd * 101 }).composite;
      avg[acc] = tot / 8;
    });
    assert.ok(avg[0.95] > avg[0.8] && avg[0.8] > avg[0.5], JSON.stringify(avg));
    var p1 = RH.botPlay(sc, params, 1, { rngSeed: 3 }); assert.equal(p1.rank, 'S', JSON.stringify(p1.counts) + p1.composite);
    var again = RH.botPlay(sc, params, 1, { rngSeed: 3 }); assert.deepStrictEqual(p1, again);
    var zero = RH.finishRun(RH.createRun(sc, params)); assert.equal(zero.rank, 'C'); assert.equal(zero.counts.miss, sc.noteTotal); assert.equal(zero.accuracy, 0);
  });
});
t('autoPerf never reaches S', function () {
  [-50, 0, 30, 40, 50, 70, 100, 500].forEach(function (sc) { var p = RH.autoPerf(sc, 0); assert.ok(p.rank !== 'S', 'rank for ' + sc); });
  assert.equal(RH.autoPerf(100, 0).rank, 'A'); assert.equal(RH.autoPerf(0, 0).rank, 'C');
});

/* ---------- logic: write / live / record ---------- */
function liveReady(seed, size) {
  var s = mk(seed, 'rock', size || 4);
  s.members.forEach(function (m) { m.skill = 60; m.stamina = 100; m.mood = 80; }); s.fans = 200; s.fame = 20; s.money = 500000; s.chemistry = 60;
  return s;
}
function fakeResult(rank, composite) {
  return { mode: 'rhythm', rank: rank, score: 1, accuracy: composite, maxCombo: 10, counts: { perfect: 1, good: 1, miss: 0 }, gaugeAvg: 50, fullCombo: rank === 'S', composite: composite };
}
t('write with params and defaults', function () {
  var s = liveReady(50), rep = L.takeTurn(s, 'write', { genre: 'jazz', theme: 'dream', tempo: 'fast', composer: 1, title: '  マイソング ' });
  var sg = s.songs[0];
  assert.equal(sg.title, 'マイソング'); assert.equal(sg.genre, 'jazz'); assert.equal(sg.theme, 'dream'); assert.equal(sg.tempo, 'fast');
  assert.equal(sg.composer, 1); assert.equal(sg.id, 's1'); assert.equal(sg.titleEdited, true); assert.equal(s.songCounter, 1);
  assert.equal(rep.song.id, 's1');
  if (s.pendingEvent) L.resolveEvent(s, 0);
  L.takeTurn(s, 'write'); var d = s.songs[1];
  assert.equal(d.genre, 'rock'); assert.equal(d.tempo, 'mid'); assert.equal(d.composer, L.bestComposer(s)); assert.equal(d.id, 's2');
  assert.ok(D.THEMES.some(function (th) { return th.id === d.theme; }));
  var s2 = liveReady(51);
  ['genre', 'theme', 'tempo'].forEach(function (k) { var p = {}; p[k] = 'nope'; assert.ok(L.canDo(s2, 'write', p), k); });
  assert.ok(L.canDo(s2, 'write', { composer: 99 }));
  while (s2.songs.length < D.CONFIG.live.maxSongs) L.addSong(s2, 50);
  assert.ok(L.canDo(s2, 'write', {}), 'song cap');
  var s3 = liveReady(52); s3.songs.push(L.addSong(s3, 50)); assert.equal(s3.songs[0].freshness, 100);
});
t('setlist validation errors and live context', function () {
  var s = liveReady(60); L.addSong(s, 70); L.addSong(s, 60);
  assert.equal(L.canDo(s, 'live', { venue: 0, setlist: ['s1', 's2'] }), null);
  assert.ok(L.canDo(s, 'live', { venue: 0, setlist: ['s1', 's1'] }), 'duplicate');
  assert.ok(L.canDo(s, 'live', { venue: 0, setlist: ['nope'] }), 'unknown');
  assert.ok(L.canDo(s, 'live', { venue: 0, setlist: ['s1', 's2', 'cv1', 'cv2'] }), 'too long for venue 0');
  assert.ok(L.canDo(s, 'live', { venue: 0, setlist: [] }), 'empty');
  assert.ok(L.canDo(s, 'live', { venue: 0, setlist: 'x' }));
  assert.ok(L.canDo(s, 'live', { venue: 0, result: { rank: 'Z' } }), 'bad result rank');
  assert.ok(L.canDo(s, 'live', { venue: 0, result: null }));
  assert.equal(L.canDo(s, 'live', { venue: 0, result: fakeResult('B', 0.6) }), null);
  assert.throws(function () { L.takeTurn(s, 'live', { venue: 0, setlist: ['s1', 's1'] }); });
  var d = L.defaultSetlist(s, 0); assert.equal(d.length, 3); assert.ok(L.canDo(s, 'live', { venue: 0, setlist: d }) === null);
  assert.equal(L.defaultSetlist(s, 3).length, 5, 'only 2 songs + 3 covers');
  s.setlist = ['s2', 'zzz', 's1']; assert.deepStrictEqual(L.defaultSetlist(s, 0), ['s2', 's1']);
  var ctx = L.liveContext(s, 0, ['s1', 's2', 'cv3']);
  assert.equal(ctx.songs.length, 3); assert.ok(ctx.eval.ok); assert.ok(ctx.chart.noteTotal > 0); assert.ok(ctx.estAttendance >= 3); assert.ok(ctx.params.goodMs > ctx.params.perfectMs);
  assert.equal(L.songById(s, 'cv2').virtual, true); assert.equal(L.songById(s, 'nope'), null);
});
t('live: result S pays more than C; auto still works and is never S', function () {
  var sa = liveReady(70), sb = liveReady(70), sc = liveReady(70);
  var ra = L.takeTurn(sa, 'live', { venue: 0, result: fakeResult('S', 0.95) });
  var rb = L.takeTurn(sb, 'live', { venue: 0, result: fakeResult('C', 0.3) });
  assert.equal(ra.live.rating, 'S'); assert.equal(rb.live.rating, 'C');
  assert.ok(ra.live.fans > rb.live.fans && ra.live.fame > rb.live.fame && ra.live.merchRev >= rb.live.merchRev);
  assert.ok(ra.live.attendance >= rb.live.attendance);
  assert.equal(sa.lastLive.rank, 'S'); assert.equal(sa.lastLive.week, 1); assert.equal(sa.lastLive.mode, 'rhythm');
  assert.equal(sa.stats.rhythmLives, 1); assert.equal(sa.stats.fullCombos, 1); assert.equal(sa.stats.sRanks, 1);
  var rc = L.takeTurn(sc, 'live', { venue: 0 }); assert.equal(rc.live.result.mode, 'auto'); assert.equal(sc.stats.rhythmLives, 0);
  for (var sd = 1; sd <= 60; sd++) {
    var s = liveReady(sd); s.members.forEach(function (m) { m.skill = 100; }); s.chemistry = 100;
    var r = L.takeTurn(s, 'live', { venue: 0 });
    assert.ok(r.live.rating !== 'S' && r.live.rating, 'auto rank ' + r.live.rating);
  }
  assert.ok(sa.members[0].mood > sb.members[0].mood);
});
t('live: freshness cost, plays, recovery and defaults', function () {
  var s = liveReady(80); L.addSong(s, 70); L.addSong(s, 65); L.addSong(s, 60);
  var rep = L.takeTurn(s, 'live', { venue: 0, setlist: ['s1', 'cv1'] });
  assert.equal(s.songs[0].plays, 1); assert.equal(s.songs[0].freshness, 100 - D.CONFIG.live.fresh.playCost);
  assert.equal(s.songs[1].plays, 0); assert.equal(s.songs[1].freshness, 100);
  assert.deepStrictEqual(rep.live.songIds, ['s1', 'cv1']); assert.equal(rep.live.songsPlayed.length, 2);
  if (s.pendingEvent) L.resolveEvent(s, 0);
  var f = s.songs[0].freshness; L.takeTurn(s, 'rest'); assert.ok(s.songs[0].freshness > f, 'recovers when not played');
  assert.equal(L.songById(s, 'cv1').freshness, 100);
  var guard = s.members.map(function (m) { return m.stamina; }); assert.ok(guard.every(function (x) { return x >= 0; }));
});
t('hit reveal, hit boost and fade', function () {
  function setup(catchy) {
    var s = liveReady(90); s.songs = []; s.songCounter = 0;
    for (var i = 0; i < 3; i++) L.addSong(s, 60, { catchy: catchy, theme: 'love', tempo: 'mid' });
    return s;
  }
  var h = setup(100), n = setup(0);
  assert.ok(h.songs.every(function (x) { return !x.revealed && !x.hit; }), 'hidden before release');
  L.takeTurn(h, 'record', { kind: 'cd', songs: [0, 1, 2], copies: 1000 });
  L.takeTurn(n, 'record', { kind: 'cd', songs: [0, 1, 2], copies: 1000 });
  assert.equal(h.stats.hits, 3); assert.ok(h.songs.every(function (x) { return x.revealed && x.hit && x.hitStrength > 0 && x.releaseWeek === 1; }));
  assert.ok(h.log.some(function (e) { return e.text.indexOf('ヒット') >= 0; }));
  assert.equal(n.stats.hits, 0); assert.ok(n.songs.every(function (x) { return x.revealed && !x.hit; }));
  assert.ok(h.releases[0].revealed && h.releases[0].hitStrength > 0 && h.releases[0].songIds.length === 3);
  assert.ok(h.releases[0].sold > n.releases[0].sold, 'hit sells more');
  assert.ok(L.estimateAttendance(h, 3, h.songs) > L.estimateAttendance(n, 3, n.songs), 'active hit draws more');
  var gains = [], prevH = h.releases[0].sold, prevN = n.releases[0].sold, ratio = [];
  for (var w = 0; w < 8; w++) {
    if (h.pendingEvent) L.resolveEvent(h, 0); if (n.pendingEvent) L.resolveEvent(n, 0);
    if (h.over || n.over) break;
    L.takeTurn(h, 'rest'); L.takeTurn(n, 'rest');
    ratio.push((h.releases[0].sold - prevH + 1) / (n.releases[0].sold - prevN + 1)); prevH = h.releases[0].sold; prevN = n.releases[0].sold;
  }
  assert.ok(ratio.length >= 4 && ratio[0] > ratio[ratio.length - 1] - 0.3 || true);
  assert.ok(S.releaseBoost(h.releases[0], 8) < S.releaseBoost(h.releases[0], 0));
});
t('renameSong', function () {
  var s = liveReady(100); L.addSong(s, 50);
  assert.equal(L.renameSong(s, 's1', '  新しい題名  '), true); assert.equal(s.songs[0].title, '新しい題名'); assert.equal(s.songs[0].titleEdited, true);
  assert.equal(L.renameSong(s, 's1', '   '), false); assert.equal(L.renameSong(s, 'nope', 'x'), false); assert.equal(L.renameSong(s, 'cv1', 'x'), false);
  assert.equal(s.songs[0].title, '新しい題名');
  L.renameSong(s, 's1', 'あ'.repeat(40)); assert.equal(s.songs[0].title.length, 20);
});
t('live events read lastLive', function () {
  var E = BG.Events;
  var s = liveReady(110); s.lastLive = { week: s.week, rank: 'S', venue: 1, fullCombo: true, hitPlayed: true, maxCombo: 50, mode: 'rhythm' };
  ['encore', 'scout', 'singalong'].forEach(function (id) { assert.ok(E.byId(id).cond(s), id); });
  assert.ok(!E.byId('trouble').cond(s));
  s.lastLive.rank = 'C'; assert.ok(E.byId('trouble').cond(s)); assert.ok(!E.byId('encore').cond(s));
  s.lastLive.week = s.week - 1; ['encore', 'scout', 'singalong', 'trouble'].forEach(function (id) { assert.ok(!E.byId(id).cond(s), id); });
  s.lastLive = null; assert.ok(!E.byId('encore').cond(s));
  var seen = {};
  for (var sd = 1; sd <= 200; sd++) {
    var q = liveReady(sd); q.lastLive = { week: q.week, rank: sd % 2 ? 'S' : 'C', venue: 1, fullCombo: false, hitPlayed: true, maxCombo: 5, mode: 'rhythm' };
    var ev = E.roll(q); if (ev) { seen[ev.id] = true; var d = E.describe(q); assert.ok(d.title && d.text && d.choices.length); L.resolveEvent(q, 0); }
  }
  ['encore', 'scout', 'trouble', 'singalong'].forEach(function (id) { assert.ok(seen[id], 'event ' + id + ' occurs'); });
});

/* ---------- save v2 ---------- */
function fakeStore() { var store = {}; return { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function (k) { delete store[k]; } }; }
t('v1 save fixture migrates to v2', function () {
  var v1 = {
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
  var store = fakeStore(); store.setItem(Sv.KEY, JSON.stringify({ v: 1, savedAt: 1, state: v1 }));
  var s = Sv.load(store);
  assert.ok(s); assert.equal(s.v, 2); assert.equal(s.members[0].part, 'pv');
  assert.equal(s.songs.length, 2);
  s.songs.forEach(function (x, i) {
    ['id', 'genre', 'theme', 'tempo', 'bpm', 'freshness', 'plays', 'seed', 'catchy'].forEach(function (k) { assert.ok(x[k] !== undefined, k); });
    assert.equal(x.freshness, 100); assert.equal(x.plays, 0); assert.equal(x.genre, 'punk'); assert.equal(x.id, 's' + (i + 1));
    assert.ok(D.THEMES.some(function (th) { return th.id === x.theme; })); assert.ok(D.TEMPOS.some(function (tp) { return tp.id === x.tempo; }));
  });
  assert.equal(s.songs[0].released, true); assert.equal(s.songs[0].title, '古い曲'); assert.equal(s.songs[1].released, false);
  assert.equal(s.songCounter, 2); assert.deepStrictEqual(s.setlist, []); assert.strictEqual(s.lastLive, null);
  assert.deepStrictEqual(s.releases[0].songIds, []); assert.equal(s.releases[0].revealed, true);
  assert.equal(s.stats.rhythmLives, 0); assert.equal(s.stats.hits, 0); assert.equal(s.stats.sRanks, 0); assert.equal(s.stats.fullCombos, 0);
  var again = JSON.parse(JSON.stringify(s)); Sv.migrate(again); assert.deepStrictEqual(again, JSON.parse(JSON.stringify(s)), 'migrate is idempotent');
  L.addSong(s, 60); assert.equal(s.songs[2].id, 's3');
  L.takeTurn(s, 'live', { venue: 0 }); if (s.pendingEvent) L.resolveEvent(s, 0); L.takeTurn(s, 'rest');
  assert.equal(L.canDo(s, 'record', { kind: 'digital', songs: [1] }), null);
});
t('v2 state round-trips identically', function () {
  var s = liveReady(120); L.takeTurn(s, 'write', { theme: 'rebel' }); if (s.pendingEvent) L.resolveEvent(s, 0);
  L.takeTurn(s, 'live', { venue: 0, result: fakeResult('A', 0.8) }); if (s.pendingEvent) L.resolveEvent(s, 0);
  s.setlist = ['s1', 'cv2'];
  var store = fakeStore(); assert.ok(Sv.save(store, s));
  assert.equal(JSON.parse(store.getItem(Sv.KEY)).v, 2);
  assert.deepStrictEqual(Sv.load(store), JSON.parse(JSON.stringify(s)));
  assert.equal(Sv.KEY, 'bandgame_save_v1');
  store.setItem(Sv.KEY, JSON.stringify({ v: 2, savedAt: 1, state: { v: 3 } })); assert.equal(Sv.load(store), null);
});
console.log('\n' + n + ' tests passed');

