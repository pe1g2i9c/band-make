/* Pure game logic. No DOM access. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var D = BG.Data, R = BG.RNG, C = D.CONFIG, LV = C.live, S = BG.Songs, RH = BG.Rhythm;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mean(arr) { var t = 0; for (var i = 0; i < arr.length; i++) t += arr[i]; return arr.length ? t / arr.length : 0; }
  function yen(n) { return (n < 0 ? '-' : '') + '¥' + Math.abs(Math.round(n)).toLocaleString('ja-JP'); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function dim(skill) { return Math.max(0.2, 1.1 - skill / 110); }

  function genreOf(s) {
    for (var i = 0; i < D.GENRES.length; i++) if (D.GENRES[i].id === s.band.genre) return D.GENRES[i];
    return D.GENRES[0];
  }
  function avgSkill(s) { return mean(s.members.map(function (m) { return m.skill; })); }
  function bandPower(s) { return 0.6 * avgSkill(s) + 0.4 * s.chemistry; }
  function condition(s) { return mean(s.members.map(function (m) { return (m.stamina * 0.5 + m.mood * 0.5) / 100; })); }
  function traitOf(m) { return D.TRAITS[m.trait] || D.TRAITS.cool; }
  function partInfo(id) {
    for (var i = 0; i < D.PARTS.length; i++) if (D.PARTS[i].id === id) return D.PARTS[i];
    return { id: id, name: id, vocal: false, inst: null, skillBonus: 0, practice: 1 };
  }
  function partName(id) { return partInfo(id).name; }
  function isVocal(id) { return !!partInfo(id).vocal; }
  function hasVocalist(s) { return s.members.some(function (m) { return isVocal(m.part); }); }
  function hasDrummer(s) { return s.members.some(function (m) { return m.part === 'dr'; }); }

  function log(s, text) {
    s.log.unshift({ week: s.week, text: text });
    if (s.log.length > 30) s.log.length = 30;
  }
  function line(rep, t, c) { rep.lines.push({ t: t, c: c || '' }); }

  function clampAll(s) {
    s.members.forEach(function (m) {
      m.skill = clamp(m.skill, 0, 100); m.stamina = clamp(m.stamina, 0, 100); m.mood = clamp(m.mood, 0, 100);
    });
    s.chemistry = clamp(s.chemistry, 0, 100);
    s.fame = clamp(s.fame, 0, 100);
    s.fans = Math.max(0, Math.round(s.fans));
    s.money = Math.round(s.money);
  }

  /* ---------- creation ---------- */
  function pickColors(rs) {
    return { hair: R.pick(rs, D.PALETTE.hair), skin: R.pick(rs, D.PALETTE.skin), outfit: R.pick(rs, D.PALETTE.outfit) };
  }
  function genMember(rs, part, usedNames) {
    var name, tries = 0;
    do { name = R.pick(rs, D.NAMES); tries++; } while (usedNames && usedNames.indexOf(name) >= 0 && tries < 30);
    return {
      name: name, part: part, trait: R.pick(rs, Object.keys(D.TRAITS)),
      skill: R.int(rs, 15, 35) + partInfo(part).skillBonus, hairStyle: R.int(rs, 0, 3), color: pickColors(rs)
    };
  }
  /* Choose parts for n bandmates (band size n+1): at least one vocalist, drums,
     then bass / guitar / keyboard / second guitar. Instrument vocalists also cover their instrument. */
  function pickVocalPart(rs) {
    var r = R.next(rs);
    return r < 0.45 ? 'pv' : r < 0.7 ? 'gv' : r < 0.85 ? 'bv' : 'kv';
  }
  function planParts(rs, playerPart, n) {
    var size = n + 1, roster = [playerPart], mates = [], need = {};
    function add(p) { if (roster.length < size) { roster.push(p); mates.push(p); } }
    function famCount(f) { return roster.filter(function (p) { return partInfo(p).inst === f; }).length; }
    ['v', 'dr', 'ba', 'gt', 'kb', 'gt'].forEach(function (w) {
      if (w === 'v') { if (!roster.some(isVocal)) add(pickVocalPart(rs)); return; }
      need[w] = (need[w] || 0) + 1;
      if (famCount(w) < need[w]) add(w);
    });
    var extras = ['kb', 'gt', 'ba'], k = 0;
    while (roster.length < size) add(extras[k++ % extras.length]);
    R.shuffle(rs, mates);
    return mates;
  }
  function genMates(rs, playerPart, n, usedNames) {
    var parts = planParts(rs, playerPart, n);
    var used = (usedNames || []).slice(), out = [];
    for (var i = 0; i < n; i++) {
      var m = genMember(rs, parts[i], used);
      used.push(m.name); out.push(m);
    }
    return out;
  }

  /* ---------- custom lineup helpers ---------- */
  function nextPart(rs, roster) {
    if (!roster.some(isVocal)) return pickVocalPart(rs);
    function has(f) { return roster.some(function (p) { return partInfo(p).inst === f; }); }
    if (!has('dr')) return 'dr';
    if (!has('ba')) return 'ba';
    if (!has('gt')) return 'gt';
    if (!has('kb')) return 'kb';
    return ['gt', 'kb', 'gt'][roster.length % 3];
  }
  /* Keep existing bandmates; trim or add new ones so there are n. */
  function resizeMates(rs, playerPart, mates, n, usedNames) {
    var out = mates.slice(0, n);
    while (out.length < n) {
      var roster = [playerPart].concat(out.map(function (m) { return m.part; }));
      var used = (usedNames || []).concat(out.map(function (m) { return m.name; }));
      out.push(genMember(rs, nextPart(rs, roster), used));
    }
    return out;
  }
  function changePart(m, part) {
    m.skill = clamp(m.skill - partInfo(m.part).skillBonus + partInfo(part).skillBonus, 0, 100);
    m.part = part;
    return m;
  }
  /* parts[0] is the player's; bandmates keep name/look/trait and only change part. */
  function applyPreset(rs, parts, mates, usedNames) {
    var out = [];
    for (var i = 1; i < parts.length; i++) {
      var old = mates[i - 1];
      if (old) out.push(changePart(old, parts[i]));
      else out.push(genMember(rs, parts[i], (usedNames || []).concat(out.map(function (m) { return m.name; }))));
    }
    return out;
  }
  /* list: [{name, part}]. errors block starting; warnings do not. */
  function validateLineup(list) {
    var errors = [], warnings = [];
    var names = list.map(function (m) { return String(m.name || '').trim(); });
    if (names.some(function (n) { return !n; })) errors.push('名前が空のメンバーがいます。全員の名前を入力してください。');
    if (names.some(function (n, i) { return n && names.indexOf(n) !== i; })) errors.push('メンバーの名前が重複しています。');
    if (!list.some(function (m) { return isVocal(m.part); })) errors.push('ボーカルがいません。ボーカル系のパートを1人以上入れてください。');
    if (!list.some(function (m) { return m.part === 'dr'; })) warnings.push('ドラムがいません。ライブの出来が少し下がります。');
    return { errors: errors, warnings: warnings };
  }

  function newGame(cfg, seed) {
    var s = {
      v: 2, rngSeed: seed | 0, week: 1, maxWeek: C.maxWeek,
      band: { name: cfg.bandName, genre: cfg.genre },
      members: [], chemistry: C.startChem, money: C.startMoney, fans: C.startFans, fame: 0,
      songs: [], releases: [], songCounter: 0, setlist: [], lastLive: null,
      stats: { cdSold: 0, digitalSold: 0, merchSold: 0, liveCount: 0, totalRevenue: 0, totalExpense: 0, bestLiveAttendance: 0, bestByVenue: [0, 0, 0, 0], rhythmLives: 0, fullCombos: 0, sRanks: 0, hits: 0 },
      stage: 0, flags: { labelOffer: false, declines: 0, indieRoute: false },
      conflicts: 0, lowChemWeeks: 0, eventLast: {}, poorNextLive: false, practicedBand: false, forceEnding: null,
      log: [], pendingEvent: null, over: false, ending: null
    };
    var p = cfg.player;
    var all = [p].concat(cfg.mates);
    all.forEach(function (m, i) {
      s.members.push({
        id: i, name: m.name, part: m.part, color: m.color, hairStyle: m.hairStyle || 0,
        skill: m.skill !== undefined ? m.skill : R.int(s, 15, 35) + partInfo(m.part).skillBonus,
        stamina: 100, mood: 70,
        trait: m.trait || R.pick(s, Object.keys(D.TRAITS)), isPlayer: i === 0
      });
    });
    log(s, band(s) + '、結成！ ここから始まる。');
    return s;
  }
  function band(s) { return '「' + s.band.name + '」'; }

  /* ---------- songs / titles ---------- */
  /* meta (optional): {genre, theme, tempo, composer, title, catchy}. Missing fields get defaults. */
  function addSong(s, quality, meta) {
    meta = meta || {};
    var theme = meta.theme || R.pick(s, D.THEMES).id;
    var tempo = meta.tempo || R.pick(s, D.TEMPOS).id;
    var title = meta.title || S.makeTitle(s, theme, s.songs.map(function (x) { return x.title; }));
    var q = Math.round(clamp(quality, 0, 100));
    var catchy = meta.catchy !== undefined ? meta.catchy : clamp(R.range(s, 30, 90) + 0.15 * (q - 50), 0, 100);
    s.songCounter = (s.songCounter || 0) + 1;
    var song = S.createSong(s, {
      id: 's' + s.songCounter, title: title, genre: meta.genre || s.band.genre, theme: theme, tempo: tempo,
      quality: q, catchy: catchy, composer: meta.composer || 0, week: s.week
    });
    s.songs.push(song);
    return song;
  }
  function songById(s, id) {
    for (var i = 0; i < s.songs.length; i++) if (s.songs[i].id === id) return s.songs[i];
    var cv = S.covers(avgSkill(s));
    for (var j = 0; j < cv.length; j++) if (cv[j].id === id) return cv[j];
    return null;
  }
  function renameSong(s, id, title) {
    var song = null;
    for (var i = 0; i < s.songs.length; i++) if (s.songs[i].id === id) song = s.songs[i];
    var t = String(title === undefined || title === null ? '' : title).trim().slice(0, 20);
    if (!song || !t) return false;
    song.title = t; song.titleEdited = true;
    return true;
  }
  function setlistSongs(s, ids) {
    var out = [];
    for (var i = 0; i < ids.length; i++) { var x = songById(s, ids[i]); if (!x) return null; out.push(x); }
    return out;
  }
  /* Saved preferred setlist (valid entries only, trimmed to the venue), else an automatic one. */
  function defaultSetlist(s, venueIdx) {
    var max = D.VENUES[venueIdx].maxSongs, seen = {}, ids = [];
    (s.setlist || []).forEach(function (id) {
      if (ids.length < max && !seen[id] && songById(s, id)) { seen[id] = true; ids.push(id); }
    });
    if (ids.length) return ids;
    return S.autoSetlist(s.songs.concat(S.covers(avgSkill(s))), venueIdx, s.band.genre);
  }
  function activeHitBonus(s, songs) {
    var h = LV.hit, b = 0;
    songs.forEach(function (x) {
      if (x.hit && x.releaseWeek !== null && x.releaseWeek !== undefined) b += h.drawBonus * Math.min(1, x.hitStrength || 0) * Math.pow(h.fade, Math.max(0, s.week - x.releaseWeek));
    });
    return Math.min(h.drawCap, b);
  }

  /* ---------- availability ---------- */
  function unreleasedSongs(s) {
    var out = [];
    s.songs.forEach(function (x, i) { if (!x.released) out.push(i); });
    return out;
  }
  function recordCost(kind, copies) {
    return kind === 'cd' ? C.cdPress + C.cdPerCopy * copies : C.digitalCost;
  }
  function canDo(s, action, params) {
    if (s.over) return 'ゲームは終了しています';
    if (s.pendingEvent) return 'イベントの対応が先です';
    if (action === 'live') {
      var vi = params && params.venue !== undefined ? params.venue : 0;
      if (vi > s.stage || vi < 0 || !D.VENUES[vi]) return 'まだ使えない会場です';
      if (s.money < D.VENUES[vi].fee) return '会場費が足りません';
      if (params && params.setlist !== undefined) {
        if (!Array.isArray(params.setlist)) return 'セットリストが不正です';
        var sl = setlistSongs(s, params.setlist);
        if (!sl) return '存在しない曲がセットリストに含まれています';
        var ev = S.evalSetlist(sl, vi, s.band.genre);
        if (!ev.ok) return ev.issues[0];
      }
      if (params && params.result !== undefined) {
        var rr = params.result;
        if (!rr || typeof rr !== 'object' || ['S', 'A', 'B', 'C'].indexOf(rr.rank) < 0) return 'ライブ結果が不正です';
        if (rr.mode !== undefined && ['rhythm', 'auto', 'quit'].indexOf(rr.mode) < 0) return 'ライブ結果が不正です';
      }
    } else if (action === 'write') {
      if (s.songs.length >= LV.maxSongs) return '曲が多すぎます (上限' + LV.maxSongs + '曲)';
      if (params) {
        if (params.genre !== undefined && !D.GENRES.some(function (g) { return g.id === params.genre; })) return 'ジャンルが不正です';
        if (params.theme !== undefined && !D.THEMES.some(function (g) { return g.id === params.theme; })) return 'テーマが不正です';
        if (params.tempo !== undefined && !D.TEMPOS.some(function (g) { return g.id === params.tempo; })) return 'テンポが不正です';
        if (params.composer !== undefined && !(params.composer >= 0 && params.composer < s.members.length && params.composer % 1 === 0)) return '作曲担当が不正です';
      }
    } else if (action === 'sns') {
      if (s.money < C.snsCost) return '宣伝費が足りません';
    } else if (action === 'record') {
      var un = unreleasedSongs(s).length;
      if (un < 1) return '未発表の曲がありません';
      if (params && params.kind) {
        var songs = params.songs || [];
        if (!songs.length || songs.length > 3) return '曲を1〜3曲選んでください';
        for (var i = 0; i < songs.length; i++) if (!s.songs[songs[i]] || s.songs[songs[i]].released) return '選べない曲が含まれています';
        if (params.kind === 'cd' && songs.length < 3) return 'CDには3曲必要です';
        if (s.money < recordCost(params.kind, params.copies || 100)) return 'お金が足りません';
      }
    }
    return null;
  }

  /* ---------- live ---------- */
  function drawBase(s) { return s.fans * 0.35 + s.fame * 3; }
  /* songs (optional): song objects of the set; defaults to the default setlist. */
  function estimateAttendance(s, vi, songs) {
    var v = D.VENUES[vi], g = genreOf(s);
    if (!songs) songs = setlistSongs(s, defaultSetlist(s, vi)) || [];
    var a = Math.round(drawBase(s) * (0.7 + bandPower(s) / 100) * g.liveMult * (1 + activeHitBonus(s, songs)));
    return Math.max(3, Math.min(v.cap, a));
  }
  var RATING_MULT = { S: 1.3, A: 1.1, B: 1, C: 0.8 };
  var MERCH_MULT = { S: 1.2, A: 1.05, B: 1, C: 0.85 };

  /* Everything the UI/tests need to preview and play a live. ids defaults to the default setlist. */
  function liveContext(s, venueIdx, ids) {
    var v = D.VENUES[venueIdx], g = genreOf(s);
    ids = ids || defaultSetlist(s, venueIdx);
    var songs = setlistSongs(s, ids) || [];
    var ev = S.evalSetlist(songs, venueIdx, s.band.genre);
    var fatigued = s.members.some(function (m) { return m.stamina < 15; });
    var power = bandPower(s) - (hasVocalist(s) ? 0 : 6) - (hasDrummer(s) ? 0 : 6);
    var params = RH.makeParams({ power: power, cond: condition(s) - (fatigued ? 0.15 : 0), venueIdx: venueIdx, setMult: ev.mult });
    var att = estimateAttendance(s, venueIdx, songs);
    return {
      venue: v, venueIdx: venueIdx, songIds: ids, songs: songs, eval: ev, params: params,
      chart: ev.ok ? RH.buildSetChart(songs, venueIdx) : null,
      estAttendance: att, estIncome: Math.round(att * v.price * g.priceMult), fee: v.fee
    };
  }

  function doLive(s, rep, ctx, params) {
    var vi = params.venue || 0, v = D.VENUES[vi], g = genreOf(s);
    var bp = bandPower(s), cond = condition(s);
    var ids = params.setlist || defaultSetlist(s, vi);
    var songs = setlistSongs(s, ids);
    var ev = S.evalSetlist(songs, vi, s.band.genre);
    var hitBonus = activeHitBonus(s, songs);
    var att0 = drawBase(s) * (0.7 + bp / 100) * (0.9 + 0.2 * R.next(s)) * g.liveMult * (1 + hitBonus);
    var score = bp * 0.7 + cond * 30 + R.range(s, -5, 5) - (s.poorNextLive ? 20 : 0) - (ctx.fatigue < 1 ? 8 : 0) - (hasVocalist(s) ? 0 : 4) - (hasDrummer(s) ? 0 : 4);
    var perf, mode;
    if (params.result) {
      perf = params.result; mode = perf.mode || 'rhythm';
    } else { perf = RH.autoPerf(score, vi); mode = 'auto'; }
    var rating = perf.rank;
    var norm = perf.composite !== undefined ? clamp(perf.composite, 0, 1) : { S: 0.95, A: 0.8, B: 0.6, C: 0.35 }[rating];
    var att = Math.max(3, Math.min(v.cap, Math.round(att0 * (0.92 + 0.16 * norm))));
    var wasPoor0 = s.poorNextLive;
    var rm = RATING_MULT[rating] * (params.result && wasPoor0 ? 0.85 : 1);
    var ticket = Math.round(att * v.price * g.priceMult);
    var merch = Math.round(att * 0.15 * (0.5 + s.fame / 100) * MERCH_MULT[rating]);
    var merchRev = merch * C.merchPrice, merchCost = merch * C.merchCost;
    var fanGain = att * (0.03 + bp / 1200) * rm * ev.mult * g.fanMult / (1 + s.fans / 4000);
    var fameGain = (0.4 + att / v.cap * 0.8 + bp / 200) * rm * ev.mult * LV.fameScale;
    s.money += ticket - v.fee + merchRev - merchCost;
    s.stats.totalRevenue += ticket + merchRev;
    s.stats.totalExpense += v.fee + merchCost;
    s.stats.merchSold += merch;
    s.stats.liveCount += 1;
    s.stats.bestLiveAttendance = Math.max(s.stats.bestLiveAttendance, att);
    s.stats.bestByVenue[vi] = Math.max(s.stats.bestByVenue[vi], att);
    s.fans += fanGain; s.fame += fameGain;
    s.members.forEach(function (m) {
      m.stamina -= 15;
      m.mood += rating === 'S' ? 5 : rating === 'A' ? 3 : rating === 'B' ? 0 : -4;
    });
    if (rating === 'S' || rating === 'A') s.chemistry += 1;
    var wasPoor = s.poorNextLive; s.poorNextLive = false;
    var hitPlayed = false, playedIds = [], playedTitles = [];
    songs.forEach(function (x) {
      playedIds.push(x.id); playedTitles.push(x.title);
      if (x.hit) hitPlayed = true;
      if (x.virtual) return;
      x.plays = (x.plays || 0) + 1; x.freshness = S.playedFreshness(x.freshness === undefined ? 100 : x.freshness);
    });
    var result = {
      mode: mode, rank: rating, score: Math.round(perf.score || 0), accuracy: perf.accuracy || 0, maxCombo: perf.maxCombo || 0,
      counts: perf.counts || { perfect: 0, good: 0, miss: 0 }, gaugeAvg: perf.gaugeAvg || 0, fullCombo: !!perf.fullCombo
    };
    s.lastLive = { week: s.week, rank: rating, venue: vi, fullCombo: result.fullCombo, hitPlayed: hitPlayed, maxCombo: result.maxCombo, mode: mode };
    if (mode === 'rhythm') s.stats.rhythmLives += 1;
    if (result.fullCombo) s.stats.fullCombos += 1;
    if (rating === 'S') s.stats.sRanks += 1;
    rep.live = {
      venue: vi, venueName: v.name, attendance: att, cap: v.cap, ticket: ticket, merch: merch, merchRev: merchRev, fee: v.fee,
      fans: Math.round(fanGain), fame: r1(fameGain), rating: rating, poor: wasPoor, result: result,
      songsPlayed: playedTitles, songIds: playedIds, eval: ev, hitBonus: hitBonus
    };
    line(rep, v.name + 'でライブ！ 動員 ' + att + '/' + v.cap + '人 (評価 ' + rating + (mode === 'auto' ? '・オート' : '') + ')', rating === 'C' ? 'warn' : 'good');
    if (!hasDrummer(s)) line(rep, 'ドラムがいないのでリズムが安定しなかった…', 'warn');
    if (wasPoor) line(rep, '壊れた機材のせいで演奏がボロボロだった…', 'bad');
    line(rep, 'チケット ' + yen(ticket) + ' / グッズ ' + merch + '個 ' + yen(merchRev) + ' / 会場費 -' + yen(v.fee));
    line(rep, 'ファン +' + Math.round(fanGain) + ' / 知名度 +' + r1(fameGain), 'good');
  }

  /* ---------- actions ---------- */
  function doSolo(s, rep, ctx) {
    var p = s.members[0], t = traitOf(p);
    var swing = t.swing ? R.range(s, 0.5, 1.6) : 1;
    var gain = (3 + R.range(s, 0, 2)) * ctx.effort * ctx.fatigue * (t.practice || 1) * (t.solo || 1) * partInfo(p.part).practice * ctx.g.skillMult * dim(p.skill) * swing;
    p.skill += gain; p.stamina -= 12; p.mood -= 2;
    line(rep, p.name + 'は黙々と個人練習。スキル +' + r1(gain), 'good');
  }
  function doBand(s, rep, ctx) {
    var skipped = 0;
    s.members.forEach(function (m) {
      if (m.mood < 20 && R.chance(s, 0.5)) { skipped++; s.chemistry -= 2; line(rep, m.name + 'はやる気が出ず練習をサボった…', 'bad'); return; }
      var t = traitOf(m), swing = t.swing ? R.range(s, 0.5, 1.6) : 1;
      var gain = (1.5 + R.range(s, 0, 1)) * ctx.effort * ctx.fatigue * (t.practice || 1) * partInfo(m.part).practice * ctx.g.skillMult * dim(m.skill) * swing;
      m.skill += gain; m.stamina -= 10; m.mood -= (t.moodDrop || 1);
    });
    var maker = s.members.some(function (m) { return traitOf(m).chem; }) ? 1.2 : 1;
    var cg = 3 * ctx.effort * ctx.fatigue * maker * Math.max(0.3, 1.15 - s.chemistry / 100);
    s.chemistry += cg; s.practicedBand = true;
    line(rep, 'バンド練習。全員のスキルが上がり、仲 +' + r1(cg), 'good');
  }
  function bestComposer(s) {
    var best = 0;
    s.members.forEach(function (m, i) { if (m.skill > s.members[best].skill) best = i; });
    return best;
  }
  /* params: {genre, theme, tempo, composer, title}; every field is optional. */
  function doWrite(s, rep, ctx, params) {
    var genreId = params.genre || s.band.genre;
    var gd = D.GENRES.filter(function (x) { return x.id === genreId; })[0] || ctx.g;
    var theme = params.theme || R.pick(s, D.THEMES).id;
    var tempo = params.tempo || 'mid';
    var ci = params.composer !== undefined ? params.composer : bestComposer(s), cm = s.members[ci];
    var cq = S.composeQuality({
      avgSkill: avgSkill(s), composerSkill: cm.skill, composerPart: cm.part, composerTrait: cm.trait, chem: s.chemistry,
      sameGenre: genreId === s.band.genre, genreBonus: gd.qualityBonus, tempo: tempo, theme: theme,
      fatigued: ctx.fatigue < 1, noVocal: !hasVocalist(s)
    }, s);
    var title = typeof params.title === 'string' && params.title.trim() ? params.title.trim().slice(0, 20) : undefined;
    var song = addSong(s, cq.quality, { genre: genreId, theme: theme, tempo: tempo, composer: ci, title: title, catchy: cq.catchy });
    if (title) song.titleEdited = true;
    s.members.forEach(function (m) { m.stamina -= 8; m.mood += 2; });
    rep.song = { id: song.id, title: song.title, quality: song.quality, genre: song.genre, theme: song.theme, tempo: song.tempo, bpm: song.bpm, composer: ci, notes: cq.notes };
    line(rep, '新曲「' + song.title + '」が完成！ (質 ' + song.quality + ')', 'good');
    cq.notes.forEach(function (n) { line(rep, n); });
  }
  function doSns(s, rep, ctx) {
    var base = 8 + 0.4 * s.fame + s.fans * 0.04 + R.range(s, 0, 10);
    var gain = base * ctx.g.snsMult * ctx.g.fanMult * ctx.fatigue / (1 + s.fans / 4000);
    var viral = R.chance(s, 0.08);
    if (viral) { gain *= 3; s.fame += 3; }
    s.fame += 0.2;
    s.fans += gain; s.money -= C.snsCost; s.stats.totalExpense += C.snsCost;
    s.members[0].stamina -= 5;
    line(rep, viral ? 'SNSが大バズり！ ファン +' + Math.round(gain) + ' / 知名度 +3' : 'SNSで宣伝。ファン +' + Math.round(gain), 'good');
    line(rep, '宣伝費 -' + yen(C.snsCost));
  }
  function doBaito(s, rep) {
    var pay = Math.round(C.baitoPay + R.range(s, -1500, 1500));
    s.money += pay; s.stats.totalRevenue += pay;
    s.members[0].stamina -= 15; s.members[0].mood -= 3;
    line(rep, 'バイトで ' + yen(pay) + ' を稼いだ。');
  }
  function doRest(s, rep) {
    s.members.forEach(function (m) { m.stamina += 35; m.mood += 10; });
    s.chemistry += 1;
    line(rep, 'ゆっくり休んだ。体力と気分が回復した。', 'good');
  }
  function doRecord(s, rep, ctx, params) {
    var songs = params.songs.map(function (i) { return s.songs[i]; });
    var kind = params.kind, copies = kind === 'cd' ? (params.copies || 100) : 0;
    var cost = recordCost(kind, copies);
    var q = mean(songs.map(function (x) { return x.quality; }));
    songs.forEach(function (x) { x.released = true; x.releaseWeek = s.week; });
    s.money -= cost; s.stats.totalExpense += cost;
    var title = songs[0].title + (songs.length > 1 ? ' 他' : '');
    s.releases.push({ title: title, kind: kind, week: s.week, quality: q, sold: 0, copies: copies, cost: cost, songIds: songs.map(function (x) { return x.id; }), hitStrength: 0, revealed: false });
    s.members.forEach(function (m) { m.stamina -= 5; });
    line(rep, (kind === 'cd' ? 'CD' : '配信') + '「' + title + '」をリリース！ (質 ' + Math.round(q) + ' / 制作費 -' + yen(cost) + ')', 'good');
  }

  /* ---------- weekly processing ---------- */
  function processSales(s, rep) {
    var g = genreOf(s), cdTotal = 0, dgTotal = 0, revenue = 0;
    var playedNow = (rep.live && rep.live.songIds) || [];
    s.songs.forEach(function (x) {
      if (playedNow.indexOf(x.id) < 0) x.freshness = S.recoverFreshness(x.freshness === undefined ? 100 : x.freshness);
    });
    s.releases.forEach(function (r) {
      if (!r.revealed) {
        r.revealed = true; r.hitStrength = 0;
        (r.songIds || []).forEach(function (id) {
          var x = songById(s, id);
          if (!x || x.revealed) return;
          x.revealed = true;
          var hs = S.hitStrength(x);
          x.hit = hs > 0; x.hitStrength = hs;
          if (hs > 0) {
            s.stats.hits += 1; r.hitStrength = Math.max(r.hitStrength, hs);
            log(s, '「' + x.title + '」がヒット！');
            line(rep, '★「' + x.title + '」がヒット！ 売れ行きが伸びている', 'good');
          }
        });
      }
      var weeks = s.week - r.week;
      var decay = Math.pow(r.kind === 'cd' ? 0.82 : 0.75, weeks);
      var mult = r.kind === 'cd' ? g.cdMult * (s.flags.labelOffer ? 1.25 : 1) : 1;
      var base = (s.fans * 0.25 + s.fame * 8) * (0.4 + r.quality / 100) * mult * S.releaseBoost(r, weeks);
      var sold = Math.max(0, Math.round(base * decay * R.range(s, 0.8, 1.2) * (weeks === 0 ? 2 : 1)));
      if (r.kind === 'cd') sold = Math.min(sold, r.copies - r.sold);
      if (sold <= 0) return;
      r.sold += sold;
      if (r.kind === 'cd') { cdTotal += sold; revenue += sold * C.cdNet; } else { dgTotal += sold; revenue += sold * C.digitalNet; }
      s.fans += 0.05 * sold / (1 + s.fans / 4000);
      s.fame += Math.min(0.3, sold / 3000);
    });
    s.stats.cdSold += cdTotal; s.stats.digitalSold += dgTotal;
    s.money += revenue; s.stats.totalRevenue += revenue;
    if (cdTotal + dgTotal > 0) line(rep, '今週の売上: CD ' + cdTotal + '枚 / 配信 ' + dgTotal + 'DL (' + yen(revenue) + ')', 'good');
  }

  function processPassive(s, rep) {
    var exp = C.weeklyExpense + (s.flags.labelOffer ? C.labelExtraExpense : 0);
    s.money -= exp; s.stats.totalExpense += exp;
    s.members.forEach(function (m) {
      m.stamina += 3;
      var t = traitOf(m);
      if (t.swing) m.mood += R.range(s, -10, 10);
      else m.mood += (60 - m.mood) * (t.stable ? 0.12 : 0.05);
    });
    s.fame -= 0.1 + s.fame * 0.004;
    if (!s.practicedBand) s.chemistry -= 0.5;
    if (condition(s) < 0.3) s.chemistry -= 0.5;
    clampAll(s);
    line(rep, '生活費・スタジオ代 -' + yen(exp));
  }

  function checkMilestones(s, rep) {
    var M = C.milestones, V = D.VENUES;
    function reach(st, idx) {
      s.stage = st;
      var m = D.MILESTONES[idx];
      line(rep, '★ マイルストーン達成: ' + m.name + '！', 'good');
      log(s, '★ ' + m.name + ' を達成！');
    }
    if (s.stage === 0 && s.stats.bestByVenue[0] >= V[0].cap * M.m1.attRatio && s.fans >= M.m1.fans) reach(1, 0);
    if (s.stage === 1 && s.fans >= M.m2.fans && s.stats.bestByVenue[1] >= M.m2.att) reach(2, 1);
    if (s.stage === 2 && s.fans >= M.m3.fans && s.fame >= M.m3.fame) reach(3, 2);
  }

  function isMajor(s) {
    var M = C.milestones.major;
    return s.flags.labelOffer && s.stage >= M.stage && (s.stats.cdSold + s.stats.digitalSold >= M.sold || s.fame >= M.fame);
  }

  function finish(s, id) {
    s.over = true; s.ending = { id: id, week: Math.min(s.week, s.maxWeek) };
    log(s, 'エンディング: ' + D.ENDINGS[id].title);
  }
  function checkEnding(s) {
    if (s.over) return;
    if (isMajor(s)) return finish(s, 'major');
    if (s.money < C.bankruptLine) return finish(s, 'bankrupt');
    var lowMood = s.members.some(function (m) { return m.mood <= 5; });
    if (s.forceEnding === 'breakup' || s.lowChemWeeks >= 3 || (lowMood && s.chemistry <= 15)) return finish(s, 'breakup');
    if (s.week > s.maxWeek) {
      if (s.fans >= C.indie.fans || s.fame >= C.indie.fame) return finish(s, 'indie');
      return finish(s, 'normal');
    }
  }

  function takeTurn(s, action, params) {
    params = params || {};
    var why = canDo(s, action, params);
    if (why) throw new Error(why);
    var rep = { action: action, week: s.week, lines: [], live: null };
    var ctx = {
      g: genreOf(s),
      effort: 0.6 + 0.4 * condition(s),
      fatigue: s.members.some(function (m) { return m.stamina < 15; }) ? 0.5 : 1
    };
    s.practicedBand = false;
    if (ctx.fatigue < 1 && action !== 'rest' && action !== 'baito') line(rep, '疲労がたまっている… 効果が半減した', 'warn');
    switch (action) {
      case 'solo': doSolo(s, rep, ctx); break;
      case 'band': doBand(s, rep, ctx); break;
      case 'write': doWrite(s, rep, ctx, params); break;
      case 'live': doLive(s, rep, ctx, params); break;
      case 'sns': doSns(s, rep, ctx); break;
      case 'baito': doBaito(s, rep); break;
      case 'rest': doRest(s, rep); break;
      case 'record': doRecord(s, rep, ctx, params); break;
      default: throw new Error('unknown action');
    }
    clampAll(s);
    processSales(s, rep);
    processPassive(s, rep);
    s.lowChemWeeks = s.chemistry <= 5 ? s.lowChemWeeks + 1 : 0;
    log(s, rep.lines[0] ? rep.lines[0].t : '');
    BG.Events.roll(s);
    checkMilestones(s, rep);
    s.week += 1;
    clampAll(s);
    if (!s.pendingEvent) checkEnding(s);
    return rep;
  }

  function resolveEvent(s, idx) {
    if (!s.pendingEvent) return '';
    var msg = BG.Events.apply(s, idx);
    s.pendingEvent = null;
    clampAll(s);
    log(s, msg);
    checkEnding(s);
    return msg;
  }

  /* ---------- result ---------- */
  function summary(s) {
    var sold = s.stats.cdSold + s.stats.digitalSold;
    var id = s.ending ? s.ending.id : 'normal';
    var score = Math.round(sold / 50 + s.fans / 10 + s.fame * 3 + Math.min(300, s.stats.totalRevenue / 100000) + s.stats.liveCount * 1 + (id === 'major' ? 250 : id === 'indie' ? 120 : 0));
    var rank = score >= C.rank.S ? 'S' : score >= C.rank.A ? 'A' : score >= C.rank.B ? 'B' : 'C';
    return { sold: sold, score: score, rank: rank };
  }

  BG.Logic = {
    clamp: clamp, genreOf: genreOf, avgSkill: avgSkill, bandPower: bandPower, condition: condition,
    traitOf: traitOf, partName: partName, partInfo: partInfo, isVocal: isVocal, hasVocalist: hasVocalist, hasDrummer: hasDrummer, nextPart: nextPart, resizeMates: resizeMates, changePart: changePart, applyPreset: applyPreset, validateLineup: validateLineup, planParts: planParts, yen: yen, genMember: genMember, genMates: genMates, newGame: newGame,
    addSong: addSong, songById: songById, renameSong: renameSong, defaultSetlist: defaultSetlist, liveContext: liveContext, bestComposer: bestComposer, canDo: canDo, unreleasedSongs: unreleasedSongs, recordCost: recordCost,
    estimateAttendance: estimateAttendance, takeTurn: takeTurn, resolveEvent: resolveEvent,
    checkEnding: checkEnding, isMajor: isMajor, summary: summary, clampAll: clampAll
  };
})();


