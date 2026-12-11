/* Song creation, quality, freshness and setlist evaluation. Pure, no DOM. Depends on BG.Data and BG.RNG. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var D = BG.Data, R = BG.RNG, LV = D.CONFIG.live;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function tempoOf(id) { return find(D.TEMPOS, id) || D.TEMPOS[1]; }
  function themeOf(id) { return find(D.THEMES, id) || D.THEMES[0]; }
  function genreEnergy(id) { return id === 'punk' || id === 'metal' ? 0.05 : id === 'jazz' ? -0.05 : 0; }

  function makeTitle(rs, themeId, used) {
    var th = themeOf(themeId), title, tries = 0;
    used = used || [];
    do { title = R.pick(rs, th.a) + R.pick(rs, th.b); tries++; } while (used.indexOf(title) >= 0 && tries < 60);
    var n = 2, base = title;
    while (used.indexOf(title) >= 0) title = base + n++;
    return title;
  }

  function createSong(rs, o) {
    var tp = tempoOf(o.tempo), th = themeOf(o.theme);
    var q = Math.round(clamp(o.quality, 0, 100));
    return {
      id: o.id, title: o.title !== undefined ? o.title : makeTitle(rs, th.id, []),
      quality: q, genre: o.genre || 'rock', theme: th.id, tempo: tp.id, bpm: R.int(rs, tp.bpm[0], tp.bpm[1]),
      catchy: Math.round(clamp(o.catchy !== undefined ? o.catchy : 50, 0, 100)), revealed: false,
      freshness: 100, plays: 0, composer: o.composer || 0, writtenWeek: o.week || 1,
      released: false, releaseWeek: null, hit: false, hitStrength: 0,
      seed: R.int(rs, 1, 1073741823), titleEdited: false
    };
  }

  /* inp: {avgSkill, composerSkill, composerPart, composerTrait, chem, sameGenre, genreBonus, tempo, theme, fatigued, noVocal} */
  function composeQuality(inp, rs) {
    var notes = [];
    var avg = inp.avgSkill || 0, cs = inp.composerSkill !== undefined ? inp.composerSkill : avg;
    var q = 10 + 0.45 * (0.6 * avg + 0.4 * cs) + 0.25 * (inp.chem || 0) + (inp.genreBonus || 0);
    if (inp.sameGenre === false) { q -= 5; notes.push('バンドの得意ジャンルと違うため質が少し下がった'); }
    if (inp.composerPart === 'gt' || inp.composerPart === 'kb' || inp.composerPart === 'pv' || inp.composerPart === 'gv' || inp.composerPart === 'kv') {
      q += 2; notes.push('作曲担当のパートが曲作りに向いている');
    }
    if (inp.composerTrait === 'whim') {
      var sw = R.range(rs, -10, 10); q += sw;
      notes.push(sw >= 0 ? '気まぐれな作曲者が冴えた' : '気まぐれな作曲者がスランプだった');
    }
    q += R.range(rs, -8, 8);
    if (inp.fatigued) { q -= 8; notes.push('疲労で集中できなかった'); }
    if (inp.noVocal) { q -= 6; notes.push('ボーカルがいない'); }
    q = Math.round(clamp(q, 0, 100));
    var catchy = R.range(rs, 30, 90) + 0.15 * (q - 50) + themeOf(inp.theme).catchy + tempoOf(inp.tempo).catchy;
    return { quality: q, catchy: Math.round(clamp(catchy, 0, 100)), notes: notes };
  }

  function hitStrength(song) {
    var th = LV.hit.threshold;
    if (!song || song.catchy === undefined || song.catchy < th) return 0;
    return clamp(0.5 + (song.catchy - th) / (100 - th), 0.5, 1.5);
  }
  function releaseBoost(release, weeksSince) {
    var st = (release && release.hitStrength) || 0;
    if (st <= 0) return 1;
    return 1 + st * LV.hit.boost * Math.pow(LV.hit.fade, Math.max(0, weeksSince));
  }

  function songEnergy(song) {
    return clamp(tempoOf(song.tempo).energy + themeOf(song.theme).energy + genreEnergy(song.genre), 0, 1);
  }
  function staleness(f) {
    var b = LV.fresh.staleBelow;
    return f >= b ? 0 : clamp((b - f) / b, 0, 1);
  }
  function effectiveQuality(song) {
    var f = song.freshness === undefined ? 100 : song.freshness;
    return song.quality * (1 - LV.fresh.maxQualityLoss * staleness(f));
  }
  function playedFreshness(f) { return Math.max(0, f - LV.fresh.playCost); }
  function recoverFreshness(f) { return Math.min(100, f + LV.fresh.weeklyRecover); }
  function isStale(song) { return (song.freshness === undefined ? 100 : song.freshness) < LV.fresh.staleBelow; }

  function covers(avgSkill) {
    var q = Math.round(30 + avgSkill * 0.3);
    function cv(id, title, tempo, theme) {
      return { id: id, title: title, quality: q, genre: 'rock', theme: theme, tempo: tempo, bpm: tempo === 'slow' ? 84 : tempo === 'mid' ? 112 : 156,
        catchy: 50, revealed: true, freshness: 100, plays: 0, composer: 0, writtenWeek: 0, released: true, releaseWeek: null,
        hit: false, hitStrength: 0, seed: id === 'cv1' ? 101 : id === 'cv2' ? 202 : 303, titleEdited: false, virtual: true };
    }
    return [cv('cv1', 'カバー: 定番バラード', 'slow', 'love'), cv('cv2', 'カバー: みんなの青春ソング', 'mid', 'youth'), cv('cv3', 'カバー: 疾走ロックナンバー', 'fast', 'rebel')];
  }

  function songTaste(song, venueIdx) {
    var a = D.VENUES[venueIdx].audience;
    var w = ((a.tempo[song.tempo] || 0.75) + (a.theme[song.theme] || 0.75)) / 2;
    return clamp((w - 0.5) / 0.5, 0, 1);
  }

  function idealCurve(n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(n === 1 ? 0.9 : i === n - 1 ? 0.9 : 0.45 + 0.5 * i / (n - 1));
    return out;
  }

  function evalSetlist(songs, venueIdx, bandGenre) {
    var v = D.VENUES[venueIdx], max = v.maxSongs, n = songs.length, issues = [];
    var ids = {}, dup = false;
    songs.forEach(function (x) { if (ids[x.id]) dup = true; ids[x.id] = true; });
    if (n === 0) issues.push('曲が1曲も選ばれていません');
    if (dup) issues.push('同じ曲が重複しています');
    if (n > max) issues.push(v.name + 'では最大' + max + '曲までです');
    var energy = songs.map(songEnergy), ideal = idealCurve(n), dev = 0, eff = 0, taste = 0, stale = 0, match = 0;
    songs.forEach(function (x, i) {
      dev += Math.abs(energy[i] - ideal[i]); eff += effectiveQuality(x); taste += songTaste(x, venueIdx);
      if (isStale(x)) stale++;
      if (x.genre === bandGenre) match++;
    });
    var curve = n ? clamp(1 - dev / n, 0, 1) : 0;
    var avgEff = n ? eff / n : 0;
    taste = n ? clamp(taste / n + 0.1 * (match / n - 0.5), 0, 1) : 0;
    var lengthFactor = n ? 0.7 + 0.3 * Math.min(1, n / max) : 0.7;
    var mult = clamp(lengthFactor * (0.9 + 0.2 * taste) * (0.92 + 0.16 * curve) * (0.85 + 0.30 * avgEff / 100), LV.setMultMin, LV.setMultMax);
    return { ok: issues.length === 0, issues: issues, avgEff: avgEff, taste: taste, curve: curve, staleCount: stale, lengthFactor: lengthFactor, mult: mult, energy: energy };
  }

  /* Best songs by effective quality / taste (active hits get a bonus), ordered by energy so the set builds to a peak. */
  function autoSetlist(songs, venueIdx, bandGenre) {
    var max = D.VENUES[venueIdx].maxSongs;
    var scored = songs.map(function (x, i) {
      var sc = effectiveQuality(x) * (0.85 + 0.3 * songTaste(x, venueIdx)) + (x.hit ? 10 : 0) + (x.genre === bandGenre ? 1 : 0);
      return { s: x, sc: sc, i: i };
    });
    scored.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    var top = scored.slice(0, max).map(function (e) { return e.s; });
    top.sort(function (a, b) { return songEnergy(a) - songEnergy(b); });
    return top.map(function (x) { return x.id; });
  }

  /* v1 song {title, quality, released} -> v2 song. Idempotent for songs that already have an id. */
  function migrateSong(old, index, bandGenre) {
    if (old && old.id) return old;
    var th = D.THEMES[index % D.THEMES.length];
    return {
      id: 's' + (index + 1), title: old.title, quality: old.quality, genre: bandGenre || 'rock', theme: th.id, tempo: 'mid', bpm: 112,
      catchy: Math.round(clamp(old.quality, 0, 100)), revealed: !!old.released, freshness: 100, plays: 0, composer: 0, writtenWeek: 1,
      released: !!old.released, releaseWeek: null, hit: false, hitStrength: 0, seed: index * 7919 + 13, titleEdited: false
    };
  }

  BG.Songs = {
    createSong: createSong, makeTitle: makeTitle, composeQuality: composeQuality, hitStrength: hitStrength, releaseBoost: releaseBoost,
    songEnergy: songEnergy, effectiveQuality: effectiveQuality, playedFreshness: playedFreshness, recoverFreshness: recoverFreshness,
    isStale: isStale, covers: covers, songTaste: songTaste, evalSetlist: evalSetlist, autoSetlist: autoSetlist, migrateSong: migrateSong,
    tempoOf: tempoOf, themeOf: themeOf
  };
})();
