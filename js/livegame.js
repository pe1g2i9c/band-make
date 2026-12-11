/* Rhythm game screen for the live. Browser only. Uses BG.Rhythm for judging, BG.Render for the stage, BG.Audio (optional) for sound.
   BG.LiveGame.start(box, {setChart, params, members, bandName, tier, crowd, offsetMs, muted, notify, onFinish(perf, mode), onCancel()}) -> {destroy()} */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var Rh = BG.Rhythm, Rn = BG.Render, Au = BG.Audio;
  var LW = 320, LH = 400, HIT_Y = 335, SPEED = 0.28;   // lane canvas logical size, hit line y, scroll speed (px per ms)
  var COLORS = ['#ff4fa3', '#4fc3ff', '#ffe05a', '#8cffaa'];
  var JUDGE_TEXT = { perfect: 'PERFECT', good: 'GOOD', miss: 'MISS' };

  function noteY(t, now) { return HIT_Y - (t - now) * SPEED; }
  function laneOfX(x, width, lanes) { return Math.max(0, Math.min(lanes - 1, Math.floor(x / width * lanes))); }
  function keyLane(e, lanes) {
    var keys = Rh.LANE_KEYS[lanes] || [];
    var k = e.code === 'Space' ? 'Space' : (e.key && e.key.length === 1 ? e.key.toUpperCase() : '');
    return k ? keys.indexOf(k) : -1;
  }
  /* sections of the set chart relative to game time `now` (ms), for restarting the backing track after a pause */
  function shiftChart(sc, now) {
    var secs = [];
    sc.sections.forEach(function (s) {
      if (s.end > now) secs.push({ songId: s.songId, title: s.title, bpm: s.bpm, start: Math.max(0, s.start - now), end: s.end - now });
    });
    return { sections: secs, totalMs: Math.max(0, sc.totalMs - now) };
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  function start(box, o) {
    var sc = o.setChart, params = o.params, lanes = sc.lanes, run = Rh.createRun(sc, params);
    var offset = o.offsetMs || 0;
    var reduce = false;
    try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* ignore */ }

    /* ---------- DOM ---------- */
    box.innerHTML = '';
    var cvStage = el('canvas', 'stage-canvas lg-stage'); cvStage.id = 'cvLiveStage'; cvStage.width = 320; cvStage.height = 180;
    var cvLanes = el('canvas', 'lg-lanes'); cvLanes.id = 'cvLanes'; cvLanes.width = LW; cvLanes.height = LH;
    var songEl = el('div', 'lg-song'), gaugeFill = el('div', 'lg-gauge-fill'), comboEl = el('div', 'lg-combo', ''), judgeEl = el('div', 'lg-judge', '');
    var scoreEl = el('div', 'lg-score', '0'), countEl = el('div', 'lg-count', '');
    var gauge = el('div', 'lg-gauge'); gauge.setAttribute('role', 'progressbar'); gauge.setAttribute('aria-label', 'テンション');
    gauge.appendChild(gaugeFill);
    var hud = el('div', 'lg-hud');
    hud.appendChild(songEl);
    var gl = el('div', 'lg-gauge-row'); gl.appendChild(el('span', 'lg-label', 'テンション')); gl.appendChild(gauge); hud.appendChild(gl);
    var info = el('div', 'lg-info'); info.appendChild(comboEl); info.appendChild(scoreEl); hud.appendChild(info);
    hud.appendChild(judgeEl);
    var btnPause = el('button', 'btn small', '⏸ ポーズ (Esc)'); btnPause.type = 'button'; btnPause.id = 'btnLgPause';
    var btnCancel = el('button', 'btn small', 'やめる'); btnCancel.type = 'button'; btnCancel.id = 'btnLgQuit';
    var tools = el('div', 'lg-tools'); tools.appendChild(btnPause); tools.appendChild(btnCancel);
    var keys = Rh.LANE_KEYS[lanes] || [];
    var btnRow = el('div', 'lg-btns lanes' + lanes), laneBtns = [];
    for (var i = 0; i < lanes; i++) {
      var b = el('button', 'lg-lane-btn', keys[i] === 'Space' ? 'SPACE' : keys[i]); b.type = 'button'; b.setAttribute('data-lane', String(i));
      b.style.setProperty('--lc', COLORS[i % 4]); b.setAttribute('aria-label', 'レーン' + (i + 1));
      laneBtns.push(b); btnRow.appendChild(b);
    }
    var overlay = el('div', 'lg-overlay'); overlay.hidden = true;
    var left = el('div', 'lg-left'), right = el('div', 'lg-right'), wrap = el('div', 'lg-wrap');
    left.appendChild(cvStage); left.appendChild(hud); left.appendChild(tools);
    var laneBox = el('div', 'lg-lanebox'); laneBox.appendChild(cvLanes); laneBox.appendChild(countEl); laneBox.appendChild(overlay);
    right.appendChild(laneBox); right.appendChild(btnRow);
    wrap.appendChild(left); wrap.appendChild(right); box.appendChild(wrap);
    var sctx = cvStage.getContext('2d'), lctx = cvLanes.getContext('2d');

    /* ---------- state ---------- */
    var phase = 'count', started = false, cdEnd = 0, t0 = 0, pauseNow = 0, raf = 0, closed = false, noticeTimer = 0;
    var energy = 0.3, flash = 0, lastCombo = 0, lastFrame = 0, judgeShown = '', fx = [], downAt = [];
    for (var d = 0; d < lanes; d++) downAt.push(-1e9);

    function perfNow() { return performance.now(); }
    function gameNow() { return perfNow() - t0 - offset; }
    function curNow() { return phase === 'play' ? gameNow() : pauseNow; }

    function beginCount() {
      phase = 'count'; cdEnd = perfNow() + (started ? 2000 : 3000);
      overlay.hidden = true; btnPause.disabled = false;
    }
    function startPlay() {
      phase = 'play'; t0 = perfNow() - (pauseNow + offset);
      var first = !started; started = true;
      try { if (Au && !Au.isMuted()) Au.startBacking(shiftChart(sc, pauseNow + 100)); } catch (e) { /* ignore audio errors */ }
      if (first) {
        noticeTimer = setTimeout(function () {
          try { if (Au && Au.problem && Au.problem() && o.notify) o.notify('音が出せない環境です。画面だけで遊べます'); } catch (e) { /* ignore */ }
        }, 700);
      }
    }
    function doPause() {
      if (closed || phase === 'pause' || phase === 'confirm') return;
      if (phase === 'play') pauseNow = gameNow();
      phase = 'pause';
      try { if (Au) Au.stop(); } catch (e) { /* ignore */ }
      showPause(false);
    }
    function showPause(confirming) {
      overlay.innerHTML = ''; overlay.hidden = false;
      var t = el('div', 'lg-ov-title', confirming ? '途中でやめる？' : 'ポーズ中');
      overlay.appendChild(t);
      if (confirming) {
        overlay.appendChild(el('p', 'lg-ov-text', 'ここでやめると、残りの音符はミス扱いでCランクの結果になります。今週のライブは終わります。'));
        var y = el('button', 'btn primary', 'やめて結果へ'); y.type = 'button'; y.id = 'btnLgQuitYes';
        var n = el('button', 'btn', 'もどる'); n.type = 'button'; n.id = 'btnLgQuitNo';
        y.onclick = function () { quit(); };
        n.onclick = function () { phase = 'pause'; showPause(false); };
        var r = el('div', 'btn-row'); r.appendChild(n); r.appendChild(y); overlay.appendChild(r);
        phase = 'confirm';
      } else {
        var rs = el('button', 'btn primary', '再開'); rs.type = 'button'; rs.id = 'btnLgResume';
        var q = el('button', 'btn', 'やめる'); q.type = 'button'; q.id = 'btnLgQuit2';
        rs.onclick = function () { resume(); };
        q.onclick = function () { showPause(true); };
        var r2 = el('div', 'btn-row'); r2.appendChild(q); r2.appendChild(rs); overlay.appendChild(r2);
      }
    }
    function resume() { if (phase !== 'pause') return; beginCount(); }
    function quit() {
      var perf = Rh.finishRun(run);
      perf.rank = 'C'; perf.composite = Math.min(perf.composite, 0.35);
      end();
      if (o.onFinish) o.onFinish(perf, 'quit');
    }
    function cancel() {
      end();
      if (o.onCancel) o.onCancel();
    }
    function finish() {
      var perf = Rh.finishRun(run);
      end();
      if (o.onFinish) o.onFinish(perf, 'rhythm');
    }
    function end() {
      if (closed) return;
      closed = true; phase = 'done';
      cancelAnimationFrame(raf); clearTimeout(noticeTimer);
      document.removeEventListener('keydown', onKeyDown); document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVis); window.removeEventListener('blur', onBlur);
      try { if (Au) Au.stop(); } catch (e) { /* ignore */ }
      box.innerHTML = '';
    }

    /* ---------- input ---------- */
    function showJudge(j) {
      judgeEl.textContent = JUDGE_TEXT[j]; judgeEl.className = 'lg-judge ' + j;
      if (!reduce) { void judgeEl.offsetWidth; judgeEl.classList.add('pop'); }
    }
    function press(lane) {
      downAt[lane] = perfNow();
      if (phase !== 'play') return;
      var r = Rh.hit(run, lane, gameNow());
      if (r) { showJudge(r.judge); try { if (Au) Au.tick(r.judge); } catch (e) { /* ignore */ } fx.push({ lane: lane, j: r.judge, at: perfNow() }); }
    }
    function onKeyDown(e) {
      if (closed) return;
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (e.repeat) return;
        e.preventDefault();
        if (phase === 'pause') resume(); else if (phase === 'play' || phase === 'count') doPause();
        return;
      }
      var lane = keyLane(e, lanes);
      if (lane < 0) return;
      e.preventDefault();
      if (e.repeat) return;
      laneBtns[lane].classList.add('down');
      press(lane);
    }
    function onKeyUp(e) {
      if (e.code === 'Space') e.preventDefault();
      var lane = keyLane(e, lanes);
      if (lane >= 0) laneBtns[lane].classList.remove('down');
    }
    function onVis() { if (document.hidden) doPause(); }
    function onBlur() { doPause(); }
    document.addEventListener('keydown', onKeyDown); document.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVis); window.addEventListener('blur', onBlur);
    cvLanes.style.touchAction = 'none'; btnRow.style.touchAction = 'none';
    cvLanes.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var r = cvLanes.getBoundingClientRect();
      var lane = laneOfX(e.clientX - r.left, r.width, lanes);
      laneBtns[lane].classList.add('down'); press(lane);
      setTimeout(function () { laneBtns[lane].classList.remove('down'); }, 90);
    });
    laneBtns.forEach(function (b, lane) {
      b.style.touchAction = 'none';
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); b.classList.add('down'); press(lane); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, function () { b.classList.remove('down'); }); });
    });
    btnPause.onclick = function () { btnPause.blur(); if (phase === 'pause') resume(); else doPause(); };
    btnCancel.onclick = function () {
      btnCancel.blur();
      if (!started) cancel();
      else { doPause(); showPause(true); }
    };

    /* ---------- drawing ---------- */
    function drawLanes(now) {
      var c = lctx, lw = LW / lanes, p = perfNow(), i;
      c.fillStyle = '#120a24'; c.fillRect(0, 0, LW, LH);
      for (i = 0; i < lanes; i++) {
        c.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)'; c.fillRect(i * lw, 0, lw, LH);
        var age = p - downAt[i];
        if (age < 140) { c.globalAlpha = 0.5 * (1 - age / 140); c.fillStyle = COLORS[i % 4]; c.fillRect(i * lw, HIT_Y - 120, lw, 150); c.globalAlpha = 1; }
        c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(i * lw, 0, 1, LH);
      }
      c.fillStyle = '#ff4fa3'; c.fillRect(0, HIT_Y - 1, LW, 3);
      c.fillStyle = 'rgba(255,79,163,0.18)'; c.fillRect(0, HIT_Y + 2, LW, LH - HIT_Y);
      var notes = sc.notes, horizon = (HIT_Y + 30) / SPEED;
      for (i = run.ptr; i < notes.length; i++) {
        var n = notes[i];
        if (n.t - now > horizon) break;
        if (run.judged[i]) continue;
        var y = noteY(n.t, now);
        c.fillStyle = COLORS[n.lane % 4]; c.fillRect(n.lane * lw + 5, y - 7, lw - 10, 14);
        c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(n.lane * lw + 5, y - 7, lw - 10, 3);
        if (n.chord) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(n.lane * lw + 6, y - 6, lw - 12, 12); }
      }
      fx = fx.filter(function (f) { return p - f.at < 260; });
      fx.forEach(function (f) {
        var k = (p - f.at) / 260;
        c.globalAlpha = 1 - k; c.strokeStyle = f.j === 'perfect' ? '#fff6a0' : '#8cf'; c.lineWidth = 3;
        c.strokeRect(f.lane * lw + 3 - k * 4, HIT_Y - 9 - k * 4, lw - 6 + k * 8, 18 + k * 8);
        c.globalAlpha = 1;
      });
    }
    function updateHud(now) {
      var g = Math.round(run.gauge);
      gaugeFill.style.width = g + '%'; gauge.setAttribute('aria-valuenow', String(g));
      comboEl.textContent = run.combo > 1 ? run.combo + ' COMBO' : '';
      scoreEl.textContent = Math.round(run.score).toLocaleString('ja-JP');
      var idx = 0, secs = sc.sections;
      while (idx < secs.length - 1 && secs[idx].end < now) idx++;
      var s = secs[idx];
      var txt = s ? '♪ ' + s.title + ' (' + (idx + 1) + '/' + secs.length + ')' : '';
      if (songEl.textContent !== txt) songEl.textContent = txt;
    }
    function frame() {
      if (closed) return;
      raf = requestAnimationFrame(frame);
      var p = perfNow(), dt = lastFrame ? Math.min(0.1, (p - lastFrame) / 1000) : 0.016;
      lastFrame = p;
      if (phase === 'count') {
        var rem = cdEnd - p;
        if (rem <= 0) { countEl.textContent = ''; startPlay(); }
        else countEl.textContent = String(Math.ceil(rem / 1000));
      }
      var now = curNow();
      if (phase === 'play') {
        var misses = Rh.advance(run, now);
        if (misses.length) { showJudge('miss'); try { if (Au) Au.tick('miss'); } catch (e) { /* ignore */ } }
        if (!reduce && ((lastCombo < 10 && run.combo >= 10) || (lastCombo < 30 && run.combo >= 30) || (lastCombo < 50 && run.combo >= 50))) flash = 1;
        lastCombo = run.combo;
        if (Rh.isDone(run, now)) { finish(); return; }
      } else if (phase !== 'count') countEl.textContent = '';
      var target = run.gauge / 100;
      energy += (target - energy) * Math.min(1, dt * 3);
      flash = Math.max(0, flash - dt * 2.5);
      Rn.drawStage(sctx, { members: o.members, name: o.bandName, crowd: o.crowd, tier: o.tier, mode: 'live', energy: energy, flash: flash }, p / 1000);
      drawLanes(now);
      updateHud(now);
    }
    beginCount();
    raf = requestAnimationFrame(frame);
    return { destroy: function () { end(); }, now: curNow, phase: function () { return phase; }, run: run };
  }

  BG.LiveGame = { start: start, noteY: noteY, laneOfX: laneOfX, keyLane: keyLane, shiftChart: shiftChart, HIT_Y: HIT_Y, SPEED: SPEED };
})();
