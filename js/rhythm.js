/* Rhythm chart generation, judging, run state and bot. Pure, seeded, no DOM, no clock. Depends on BG.Data and BG.RNG. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var D = BG.Data, R = BG.RNG, LV = D.CONFIG.live;

  var LANE_KEYS = { 3: ['F', 'Space', 'J'], 4: ['D', 'F', 'J', 'K'] };
  var LEAD_IN = 1500, SONG_GAP = 2000, MIN_LANE_GAP = 200, MAX_NPS = 5;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  /* power: 0-100 band power, cond: 0-1 condition, setMult: setlist multiplier. */
  function makeParams(o) {
    var v = D.VENUES[o.venueIdx || 0];
    var power = clamp(o.power === undefined ? 50 : o.power, 0, 100);
    var cond = clamp(o.cond === undefined ? 0.5 : o.cond, 0, 1);
    var setMult = o.setMult === undefined ? 1 : o.setMult;
    var k = clamp(0.85 + 0.30 * power / 100 + 0.1 * (cond - 0.5), 0.75, 1.25) / Math.sqrt(v.diff);
    return {
      perfectMs: LV.perfectMs * k, goodMs: LV.goodMs * k, lanes: v.lanes,
      gain: clamp((0.8 + 0.4 * power / 100) * Math.sqrt(setMult), 0.8, 1.2), diff: v.diff
    };
  }

  function judge(deltaMs, params) {
    var d = Math.abs(deltaMs);
    if (d <= params.perfectMs) return 'perfect';
    if (d <= params.goodMs) return 'good';
    return null;
  }

  /* ---------- chart ---------- */
  function sectionOf(f) {
    if (f < 0.1) return { kind: 'intro', mult: 0.4 };
    if (f < 0.35) return { kind: 'verse', mult: 0.8 };
    if (f < 0.6) return { kind: 'chorus', mult: 1.15 };
    if (f < 0.75) return { kind: 'verse', mult: 0.8 };
    if (f < 0.92) return { kind: 'chorus', mult: 1.15 };
    return { kind: 'outro', mult: 0.6 };
  }

  function generateChart(song, o) {
    var vi = (o && o.venueIdx) || 0, v = D.VENUES[vi];
    var gn = find(D.GENRES, song.genre), tp = find(D.TEMPOS, song.tempo), th = find(D.THEMES, song.theme);
    var rs = { rngSeed: song.seed | 0 };
    var beatMs = 60000 / song.bpm, step = beatMs / 2, lanes = v.lanes, dur = v.secPerSong * 1000;
    var density = tp.density * gn.density * v.diff;
    var startT = beatMs * 2, endT = dur - beatMs;
    var nSteps = Math.max(16, Math.floor((endT - startT) / step) + 1);
    var mut = (1 - clamp(song.quality, 0, 100) / 100) * 0.5;
    var chordP = th.pattern === 'sync' ? 0.15 : gn.sync * 0.25;

    function otherLane(l) { return (l + 1 + R.int(rs, 0, lanes - 2)) % lanes; }
    function makeMotif(sec) {
      var cells = [], prev = Math.floor(lanes / 2), dir = 1, base = clamp(density * sec.mult * 0.8, 0.05, 0.85);
      for (var j = 0; j < 16; j++) {
        var p = base, lane = prev;
        if (th.pattern === 'sync') p = j % 2 ? clamp(base * 1.3, 0, 0.9) : base * 0.7;
        else if (th.pattern === 'steady') p = j % 2 ? 0 : clamp(base * 1.5, 0, 0.9);
        else if (th.pattern === 'stairs' && j >= 12) p = Math.max(p, 0.85);
        var on = R.chance(rs, p);
        if (th.pattern === 'step') {
          lane = prev + (R.chance(rs, 0.5) ? 1 : -1);
          if (lane < 0 || lane >= lanes) lane = prev - (lane - prev);
        } else if (th.pattern === 'run') lane = (prev + 1) % lanes;
        else if (th.pattern === 'sync') lane = otherLane(prev);
        else if (th.pattern === 'steady') lane = R.chance(rs, 0.5) ? prev : otherLane(prev);
        else {
          lane = prev + dir;
          if (lane < 0 || lane >= lanes) { dir = -dir; lane = prev + dir; }
        }
        lane = clamp(lane, 0, lanes - 1);
        if (on) prev = lane;
        cells.push({ on: on, lane: lane, chord: on && R.chance(rs, chordP) });
      }
      return cells;
    }

    var motifs = {}, notes = [], lastT = [];
    for (var l = 0; l < lanes; l++) lastT.push(-1e9);
    function nps(t) {
      var c = 0;
      for (var k = notes.length - 1; k >= 0 && notes[k].t > t - 1000; k--) c++;
      return c;
    }
    function put(t, lane, used, chord) {
      for (var a = 0; a < lanes; a++) {
        var ln = (lane + a) % lanes;
        if (used.indexOf(ln) >= 0 || t - lastT[ln] < MIN_LANE_GAP) continue;
        if (nps(t) >= MAX_NPS) return -1;
        notes.push({ id: 0, t: t, lane: ln, chord: chord });
        lastT[ln] = t; used.push(ln);
        return ln;
      }
      return -1;
    }
    for (var b = 0; b < nSteps; b += 16) {
      var sec = sectionOf(b / nSteps);
      var motif = motifs[sec.kind] || (motifs[sec.kind] = makeMotif(sec));
      for (var j = 0; j < 16 && b + j < nSteps; j++) {
        var cell = { on: motif[j].on, lane: motif[j].lane, chord: motif[j].chord };
        if (R.chance(rs, mut)) {
          if (cell.on) { if (R.chance(rs, 0.5)) cell.on = false; else cell.lane = R.int(rs, 0, lanes - 1); }
          else if (R.chance(rs, 0.4)) { cell.on = true; cell.lane = R.int(rs, 0, lanes - 1); cell.chord = false; }
        }
        if (!cell.on) continue;
        var t = Math.round(startT + (b + j) * step), used = [];
        var first = put(t, cell.lane, used, false);
        if (first >= 0 && cell.chord) {
          var second = put(t, otherLane(first), used, true);
          if (second >= 0) notes[notes.length - 2].chord = true;
        }
      }
    }
    notes.forEach(function (n, i) { n.id = i; });
    return { songId: song.id, bpm: song.bpm, beatMs: beatMs, lanes: lanes, durationMs: dur, notes: notes };
  }

  function buildSetChart(songs, venueIdx) {
    var v = D.VENUES[venueIdx], offset = LEAD_IN, notes = [], sections = [];
    songs.forEach(function (sg, si) {
      var ch = generateChart(sg, { venueIdx: venueIdx });
      ch.notes.forEach(function (n) { notes.push({ id: notes.length, t: n.t + offset, lane: n.lane, chord: n.chord, song: si }); });
      sections.push({ songId: sg.id, title: sg.title, bpm: sg.bpm, start: offset, end: offset + ch.durationMs });
      offset += ch.durationMs + SONG_GAP;
    });
    var totalMs = (sections.length ? sections[sections.length - 1].end : LEAD_IN) + 1500;
    return { notes: notes, sections: sections, totalMs: totalMs, lanes: v.lanes, noteTotal: notes.length };
  }

  /* ---------- run ---------- */
  function createRun(sc, params) {
    var lanes = [], judged = [], i;
    for (i = 0; i < sc.lanes; i++) lanes.push([]);
    sc.notes.forEach(function (n, idx) { lanes[n.lane].push(idx); judged.push(0); });
    return {
      chart: sc, params: params, judged: judged, lanes: lanes, lanePtr: lanes.map(function () { return 0; }), ptr: 0,
      counts: { perfect: 0, good: 0, miss: 0 }, combo: 0, maxCombo: 0, gauge: 30, gaugeSum: 0, gaugeN: 0, score: 0, judgedCount: 0
    };
  }
  function unitOf(run) { return run.chart.noteTotal ? 100 / run.chart.noteTotal : 0; }
  function sample(run) { run.gaugeSum += run.gauge; run.gaugeN++; run.judgedCount++; }
  function applyHit(run, j) {
    run.counts[j]++;
    run.combo++; if (run.combo > run.maxCombo) run.maxCombo = run.combo;
    var cm = run.combo >= 30 ? 1.3 : run.combo >= 10 ? 1.15 : 1;
    run.gauge = clamp(run.gauge + (j === 'perfect' ? 1.7 : 0.9) * unitOf(run) * run.params.gain * cm, 0, 100);
    run.score += (j === 'perfect' ? 1000 : 600) * (1 + Math.min(run.combo, 50) / 100);
    sample(run);
  }
  function applyMiss(run) {
    run.counts.miss++; run.combo = 0;
    run.gauge = clamp(run.gauge - 1.6 * unitOf(run), 0, 100);
    sample(run);
  }

  function hit(run, lane, nowMs) {
    var list = run.lanes[lane];
    if (!list) return null;
    var good = run.params.goodMs, p = run.lanePtr[lane];
    while (p < list.length && run.judged[list[p]]) p++;
    run.lanePtr[lane] = p;
    for (var k = p; k < list.length; k++) {
      var idx = list[k];
      if (run.judged[idx]) continue;
      var note = run.chart.notes[idx], d = nowMs - note.t;
      if (d > good) continue;
      if (d < -good) return null;
      var j = judge(d, run.params);
      if (!j) return null;
      run.judged[idx] = 1;
      applyHit(run, j);
      return { judge: j, noteId: note.id };
    }
    return null;
  }

  function advance(run, nowMs) {
    var out = [], notes = run.chart.notes, good = run.params.goodMs;
    while (run.ptr < notes.length && notes[run.ptr].t + good < nowMs) {
      if (!run.judged[run.ptr]) {
        run.judged[run.ptr] = 1;
        applyMiss(run);
        out.push({ judge: 'miss', noteId: notes[run.ptr].id });
      }
      run.ptr++;
    }
    return out;
  }

  function isDone(run, nowMs) { return nowMs >= run.chart.totalMs; }
  function gaugeOf(run) { return run.gauge; }

  function rankFromComposite(c) {
    var r = LV.rank;
    return c >= r.S ? 'S' : c >= r.A ? 'A' : c >= r.B ? 'B' : 'C';
  }

  /* Unplayed notes count as misses (also used for quitting). */
  function finishRun(run) {
    advance(run, Infinity);
    var n = run.chart.noteTotal, c = run.counts;
    var accuracy = n ? (c.perfect + 0.6 * c.good) / n : 0;
    var gaugeAvg = run.gaugeN ? run.gaugeSum / run.gaugeN : run.gauge;
    var composite = 0.55 * accuracy + 0.25 * gaugeAvg / 100 + 0.20 * (n ? run.maxCombo / n : 0);
    return {
      counts: { perfect: c.perfect, good: c.good, miss: c.miss }, noteTotal: n, accuracy: accuracy, maxCombo: run.maxCombo,
      fullCombo: n > 0 && c.miss === 0, gaugeAvg: gaugeAvg, gaugeFinal: run.gauge, composite: composite,
      rank: rankFromComposite(composite), score: Math.round(run.score)
    };
  }

  var RANK_ORDER = ['C', 'B', 'A', 'S'];
  var AUTO_COMPOSITE = { C: 0.35, B: 0.6, A: 0.8, S: 0.95 };
  /* score: the classic 0-100ish live score. Skipping the minigame costs autoPenalty and caps the rank. */
  function autoPerf(score, venueIdx) {
    var sc = score - LV.autoPenalty;
    var rank = sc >= 62 ? 'S' : sc >= 46 ? 'A' : sc >= 32 ? 'B' : 'C';
    if (RANK_ORDER.indexOf(rank) > RANK_ORDER.indexOf(LV.autoMaxRank)) rank = LV.autoMaxRank;
    return {
      counts: { perfect: 0, good: 0, miss: 0 }, noteTotal: 0, accuracy: 0, maxCombo: 0, fullCombo: false, gaugeAvg: 0, gaugeFinal: 0,
      composite: AUTO_COMPOSITE[rank], rank: rank, score: Math.round(sc * 100), venue: venueIdx
    };
  }

  function gauss(rs) {
    var u = Math.max(1e-9, R.next(rs)), v = R.next(rs);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* Plays the chart through the same hit/advance API the UI uses. */
  function botPlay(sc, params, accuracy, rs) {
    var run = createRun(sc, params), sigma = 20 + (1 - accuracy) * 140, pMiss = (1 - accuracy) * 0.5, ev = [];
    sc.notes.forEach(function (n) {
      if (R.next(rs) < pMiss) return;
      ev.push({ t: n.t + gauss(rs) * sigma, lane: n.lane, i: n.id });
    });
    ev.sort(function (a, b) { return a.t - b.t || a.i - b.i; });
    ev.forEach(function (e) { advance(run, e.t); hit(run, e.lane, e.t); });
    return finishRun(run);
  }

  BG.Rhythm = {
    LANE_KEYS: LANE_KEYS, LEAD_IN: LEAD_IN, SONG_GAP: SONG_GAP, makeParams: makeParams, judge: judge, generateChart: generateChart,
    buildSetChart: buildSetChart, createRun: createRun, hit: hit, advance: advance, isDone: isDone, gaugeOf: gaugeOf,
    finishRun: finishRun, rankFromComposite: rankFromComposite, autoPerf: autoPerf, botPlay: botPlay
  };
})();
