/* WebAudio wrapper. Browser only. One shared AudioContext, created lazily on a user gesture.
   Every call is wrapped in try/catch: if audio is missing or blocked, available becomes false and the game keeps working. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var ctx = null, muted = true, timer = null, bk = null;
  var A = { available: null };

  function init() {
    if (ctx) return true;
    if (A.available === false) return false;
    try {
      var Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) { A.available = false; return false; }
      ctx = new Ctor();
      A.available = true;
      return true;
    } catch (e) { ctx = null; A.available = false; return false; }
  }
  function resume() {
    try {
      if (!init()) return false;
      if (ctx.state === 'suspended' && ctx.resume) { var p = ctx.resume(); if (p && p.catch) p.catch(function () { A.available = false; }); }
      return true;
    } catch (e) { A.available = false; return false; }
  }
  function setMuted(m) { muted = !!m; if (muted) stop(); else resume(); }
  function isMuted() { return muted; }

  function tone(freq, dur, type, vol, when) {
    var t0 = when === undefined ? ctx.currentTime : when;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function beep(freq, dur, type, vol) {
    if (muted) return;
    try { if (!init()) return; tone(freq, dur, type, vol || 0.04); } catch (e) { A.available = false; }
  }
  function tick(judge) {
    if (muted) return;
    try {
      if (!init()) return;
      if (judge === 'perfect') tone(1320, 0.05, 'triangle', 0.05);
      else if (judge === 'good') tone(880, 0.05, 'triangle', 0.04);
      else tone(150, 0.12, 'sawtooth', 0.03);
    } catch (e) { A.available = false; }
  }

  function noise(dur, when, vol) {
    var n = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = vol; src.connect(g); g.connect(ctx.destination); src.start(when);
  }
  /* Simple backing track. Game time 0 = the moment startBacking is called. setChart.sections: [{start,end,bpm}] in ms. */
  function startBacking(setChart) {
    stop();
    if (muted) return false;
    try {
      if (!init()) return false;
      resume();
      var t0 = ctx.currentTime + 0.1, secs = (setChart && setChart.sections) || [], si = 0, step = 0, nextT = 0, roots = [110, 110, 146.8, 164.8];
      bk = true;
      var total = ((setChart && setChart.totalMs) || 0) / 1000;
      function sched() {
        try {
          while (bk && si < secs.length) {
            var sec = secs[si], beat = 60 / (sec.bpm || 120), eighth = beat / 2;
            if (nextT < sec.start / 1000) nextT = sec.start / 1000;
            if (nextT >= sec.end / 1000) { si++; step = 0; continue; }
            if (t0 + nextT > ctx.currentTime + 0.4) break;
            var w = t0 + nextT, pos = step % 8;
            if (pos === 0 || pos === 4) { tone(70, 0.14, 'sine', 0.12, w); }
            if (pos === 2 || pos === 6) noise(0.08, w, 0.03);
            noise(0.03, w, 0.012);
            if (pos % 2 === 0) tone(roots[Math.floor(step / 8) % 4], eighth * 1.6, 'triangle', 0.05, w);
            nextT += eighth; step++;
          }
          if (si >= secs.length && (!total || ctx.currentTime > t0 + total + 1)) stop();
        } catch (e) { stop(); A.available = false; }
      }
      timer = setInterval(sched, 100); sched();
      return true;
    } catch (e) { stop(); A.available = false; return false; }
  }
  function stop() { bk = null; if (timer) { clearInterval(timer); timer = null; } }

  /* True once (the first time) when sound is wanted but the AudioContext is missing, blocked or still suspended. Marks audio unavailable. */
  var noticed = false;
  function problem() {
    if (muted || noticed) return false;
    var bad = A.available === false || !ctx || ctx.state !== 'running';
    if (!bad) return false;
    noticed = true; A.available = false; stop();
    return true;
  }
  A.problem = problem;
  A.init = init; A.resume = resume; A.setMuted = setMuted; A.isMuted = isMuted; A.beep = beep; A.tick = tick;
  A.startBacking = startBacking; A.stop = stop;
  BG.Audio = A;
})();
