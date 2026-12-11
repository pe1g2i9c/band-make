/* Canvas pixel-art rendering. Browser only (receives a 2D context). */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var W = 320, H = 180;
  var FONT = '"MS Gothic", "Yu Gothic", monospace';

  function rect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); }
  function hash(n) {
    n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15);
    return (n >>> 0) / 4294967296;
  }

  /* ---------- character ---------- */
  function drawPerson(c, x, y, m, mode, t, i, energy) {
    var play = mode === 'live';
    var ef = (energy === undefined ? 0.5 : energy) * 2;   // 1 at the default energy 0.5
    var ph = t * (play ? 9 * (0.4 + 0.6 * ef) : 3) + i * 1.3, s = Math.sin(ph);
    var bob = play ? Math.round(Math.abs(s) * 3 * (0.5 + 0.5 * ef)) : (s > 0.5 ? 1 : 0);
    var by = y - bob, col = m.color, part = m.part;
    var dark = '#1b1b2b';
    // shadow
    c.globalAlpha = 0.3; rect(c, x - 6, y - 1, 12, 2, '#000'); c.globalAlpha = 1;
    // legs & torso
    rect(c, x - 3, by - 5, 3, 5, dark); rect(c, x, by - 5, 3, 5, dark);
    rect(c, x - 4, by - 14, 8, 9, col.outfit);
    rect(c, x - 4, by - 8, 8, 1, 'rgba(0,0,0,0.25)');
    // arms (default)
    rect(c, x - 6, by - 13, 2, 6, col.outfit); rect(c, x + 4, by - 13, 2, 6, col.outfit);
    rect(c, x - 6, by - 7, 2, 2, col.skin); rect(c, x + 4, by - 7, 2, 2, col.skin);
    // head
    rect(c, x - 4, by - 22, 8, 8, col.skin);
    // hair
    var hs = m.hairStyle || 0, hc = col.hair;
    if (hs === 0) { rect(c, x - 4, by - 23, 8, 3, hc); rect(c, x - 5, by - 22, 1, 3, hc); rect(c, x + 4, by - 22, 1, 3, hc); }
    else if (hs === 1) { rect(c, x - 5, by - 23, 10, 3, hc); rect(c, x - 5, by - 22, 2, 10, hc); rect(c, x + 3, by - 22, 2, 10, hc); }
    else if (hs === 2) { rect(c, x - 4, by - 23, 8, 2, hc); rect(c, x - 4, by - 26, 2, 3, hc); rect(c, x - 1, by - 27, 2, 4, hc); rect(c, x + 2, by - 26, 2, 3, hc); rect(c, x - 5, by - 22, 1, 2, hc); rect(c, x + 4, by - 22, 1, 2, hc); }
    else { rect(c, x - 5, by - 23, 10, 4, hc); rect(c, x - 5, by - 22, 2, 6, hc); rect(c, x + 3, by - 22, 2, 6, hc); }
    // face
    rect(c, x - 2, by - 18, 1, 2, '#111'); rect(c, x + 1, by - 18, 1, 2, '#111');
    var inst = part === 'gv' ? 'gt' : part === 'bv' ? 'ba' : part === 'kv' ? 'kb' : part === 'pv' ? 'vo' : part;
    var vocal = part === 'pv' || part === 'gv' || part === 'bv' || part === 'kv';
    if (vocal && play) rect(c, x - 1, by - 15, 2, 1, '#a02030');
    // instruments
    if (inst === 'gt' || inst === 'ba') {
      var long = inst === 'ba', body = inst === 'gt' ? '#c0392b' : '#2c3e50';
      rect(c, x - 4, by - 10, 9, 5, body); rect(c, x - 2, by - 8, 3, 1, '#ddd');
      rect(c, x + 4, by - 11, long ? 13 : 10, 2, '#8b5a2b');
      rect(c, x + (long ? 17 : 14), by - 13, 3, 4, '#222');
      var sx = Math.round(Math.sin(ph * 1.6) * 2);
      rect(c, x + sx - 1, by - 10, 3, 2, col.skin);
      rect(c, x + 7, by - 12, 3, 2, col.skin);
    } else if (inst === 'vo') {
      rect(c, x + 9, by - 22, 1, 22, '#888'); rect(c, x + 8, by - 25, 3, 3, '#ddd');
      var up = play ? Math.round(Math.sin(ph * 1.3) * 2) : 0;
      rect(c, x + 4, by - 18 - up, 2, 6, col.outfit); rect(c, x + 5, by - 21 - up, 4, 2, col.skin);
    } else if (inst === 'kb') {
      rect(c, x - 11, by - 9, 22, 3, '#f5f5f5');
      for (var k = 0; k < 8; k++) rect(c, x - 10 + k * 2.7, by - 9, 1, 2, '#111');
      rect(c, x - 10, by - 6, 2, 6, '#444'); rect(c, x + 8, by - 6, 2, 6, '#444');
      var hx = Math.round(Math.sin(ph * 1.4) * 4);
      rect(c, x - 5 + hx, by - 11, 2, 2, col.skin); rect(c, x + 3 - hx, by - 11, 2, 2, col.skin);
    } else if (inst === 'dr') {
      rect(c, x - 14, by - 17, 7, 1, '#f1c40f'); rect(c, x + 8, by - 17, 7, 1, '#f1c40f');
      rect(c, x - 11, by - 16, 1, 8, '#777'); rect(c, x + 11, by - 16, 1, 8, '#777');
      rect(c, x - 10, by - 12, 6, 4, '#d0d0d0'); rect(c, x + 4, by - 12, 6, 4, '#d0d0d0');
      rect(c, x - 6, by - 9, 12, 9, '#ececec'); rect(c, x - 2, by - 6, 4, 4, '#c0392b');
      var a = Math.sin(ph * 1.8) > 0;
      rect(c, x - 7, by - (a ? 17 : 13), 1, 6, '#d2a679'); rect(c, x + 6, by - (a ? 13 : 17), 1, 6, '#d2a679');
    }
    // instrument vocalists: mic on a stand in front of the face
    if (vocal && inst !== 'vo') {
      var px = inst === 'kb' ? x - 14 : x - 9;
      rect(c, px, by - 22, 1, 22, '#888');
      rect(c, px, by - 14, x - 5 - px, 1, '#888');
      rect(c, x - 6, by - 17, 3, 4, '#ddd'); rect(c, x - 5, by - 16, 1, 2, '#333');
    }
    // tired sweat
    if (m.stamina !== undefined && m.stamina < 15 && mode !== 'live') rect(c, x + 5, by - 20 + Math.round(Math.abs(s) * 2), 1, 2, '#6cf');
  }

  /* ---------- stage ---------- */
  var BG_COLORS = [['#1a1033', '#2b1b4d'], ['#0e1a3a', '#1d2f66'], ['#150a2e', '#3a1450'], ['#07102a', '#5a1a5a']];
  var BEAM = ['255,79,163', '79,195,255', '255,220,90', '140,255,170'];

  function slots(members) {
    var front = members.filter(function (m) { return m.part !== 'dr'; });
    var drums = members.filter(function (m) { return m.part === 'dr'; });
    // lead vocal goes to the centre, then guitar, keyboard, bass outward
    var order = { pv: 0, gv: 1, bv: 2, kv: 3, gt: 4, kb: 5, ba: 6 };
    function rank(m) { return order[m.part] === undefined ? 9 : order[m.part]; }
    front.sort(function (a, b) { return rank(a) - rank(b); });
    var n = front.length, xs = [];
    if (n === 1) xs = [160]; else for (var q = 0; q < n; q++) xs.push(Math.round(160 + (q - (n - 1) / 2) * (n >= 5 ? 52 : n === 4 ? 46 : 60)));
    var slotIdx = [];
    for (var z = 0; z < n; z++) slotIdx.push(z);
    var mid = (n - 1) / 2;
    slotIdx.sort(function (a, b) { return Math.abs(a - mid) - Math.abs(b - mid) || a - b; });
    var res = [];
    front.forEach(function (m, i) { res.push({ m: m, x: xs[slotIdx[i]], y: 143, i: i }); });
    drums.forEach(function (m, i) { res.unshift({ m: m, x: drums.length > 1 ? 160 + (i - (drums.length - 1) / 2) * 60 : 160, y: 126, i: 9 + i }); });
    return res;
  }

  function drawCrowd(c, n, t, live, energy) {
    var amp = 0.5 + 0.5 * (energy === undefined ? 0.5 : energy) * 2;
    for (var k = n - 1; k >= 0; k--) {
      var row = k % 3, idx = Math.floor(k / 3), per = Math.max(1, Math.ceil(n / 3));
      var px = ((idx + 0.5) / per) * (W - 16) + 8 + row * 4 + (hash(k) - 0.5) * 6;
      var py = 160 + row * 9;
      var j = live ? Math.round(Math.abs(Math.sin(t * 7 + k * 1.7)) * 3 * amp) : (Math.sin(t * 2 + k) > 0.6 ? 1 : 0);
      var hc = ['#222', '#4a2f1b', '#d9a441', '#e8508a', '#3a7bd5', '#333'][Math.floor(hash(k + 7) * 6)];
      var bc = ['#e63946', '#2a9d8f', '#f4a261', '#6a4cff', '#00b4d8', '#ff6fb5', '#555'][Math.floor(hash(k + 31) * 7)];
      py -= j;
      rect(c, px - 3, py - 7, 7, 8, bc);
      rect(c, px - 2, py - 12, 5, 5, '#e8c4a0'); rect(c, px - 2, py - 13, 5, 2, hc);
      if (live && hash(k + 3) > 0.45) {
        var up = Math.round(Math.sin(t * 7 + k) * 2);
        rect(c, px - 5, py - 12 - up, 1, 6, '#e8c4a0'); rect(c, px + 5, py - 12 + up, 1, 6, '#e8c4a0');
        if (hash(k + 11) > 0.6) rect(c, px - 5, py - 15 - up, 2, 3, ['#ff4fa3', '#4fc3ff', '#ffe05a'][k % 3]);
      }
    }
  }

  function drawStage(c, o, t) {
    c.imageSmoothingEnabled = false;
    var tier = Math.max(0, Math.min(3, o.tier || 0)), live = o.mode === 'live';
    var efs = (o.energy === undefined ? 0.5 : o.energy) * 2;   // efs = 1 at the default energy
    var pal = BG_COLORS[tier];
    var g = c.createLinearGradient(0, 0, 0, 120); g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
    c.fillStyle = g; c.fillRect(0, 0, W, 130);
    // back wall by tier
    if (tier === 0) {
      for (var y = 20; y < 112; y += 8) for (var x = ((y / 8) % 2) * 8; x < W; x += 16) rect(c, x, y, 15, 7, 'rgba(255,255,255,0.04)');
    } else if (tier === 1) {
      rect(c, 0, 0, 30, 112, '#6b1a2a'); rect(c, W - 30, 0, 30, 112, '#6b1a2a');
      for (var q = 0; q < 30; q += 6) { rect(c, q, 0, 2, 112, 'rgba(0,0,0,0.25)'); rect(c, W - 30 + q, 0, 2, 112, 'rgba(0,0,0,0.25)'); }
    } else if (tier === 2) {
      for (var sx = 0; sx < 8; sx++) rect(c, 50 + sx * 28, 10 + (sx % 2) * 4, 24, 14, 'hsl(' + ((t * 60 + sx * 40) % 360) + ',80%,50%)');
    } else {
      for (var gx = 0; gx < 20; gx++) for (var gy = 0; gy < 3; gy++) {
        var on = Math.sin(t * 3 + gx * 0.7 + gy) > 0;
        rect(c, 10 + gx * 15, 6 + gy * 9, 4, 4, on ? '#ffe9a0' : '#554');
      }
    }
    // banner
    var name = o.name || '';
    c.font = 'bold 13px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    var size = 13;
    while (c.measureText(name).width > 190 && size > 6) { size--; c.font = 'bold ' + size + 'px ' + FONT; }
    c.globalAlpha = 0.35; c.fillStyle = '#ff4fa3'; c.fillText(name, 161, 41); c.globalAlpha = 1;
    c.fillStyle = '#fff6c8'; c.fillText(name, 160, 40);
    // beams
    var nb = 2 + tier * 2;
    for (var b = 0; b < nb; b++) {
      var bx = (b + 0.5) * (W / nb), ang = Math.sin(t * 1.2 + b * 1.3) * 40 * (live ? 1.4 : 0.6);
      c.fillStyle = 'rgba(' + BEAM[b % 4] + ',' + (live ? 0.2 : 0.1) * (0.6 + 0.4 * efs) + ')';
      c.beginPath(); c.moveTo(bx - 2, 0); c.lineTo(bx + 2, 0); c.lineTo(bx + ang + 26, 136); c.lineTo(bx + ang - 26, 136); c.closePath(); c.fill();
    }
    // floor
    rect(c, 0, 112, W, 46, '#2a2238');
    for (var fx = 0; fx < W; fx += 20) rect(c, fx, 112, 1, 46, 'rgba(255,255,255,0.05)');
    rect(c, 0, 112, W, 1, '#ff4fa3');
    // amps
    [[18, 122], [286, 122]].forEach(function (a) {
      rect(c, a[0], a[1], 16, 22, '#111'); rect(c, a[0] + 3, a[1] + 3, 10, 7, '#333'); rect(c, a[0] + 3, a[1] + 12, 10, 7, '#333');
    });
    // members
    var ms = o.members || [];
    var sl = slots(ms.slice());
    var spread = o.spread || 0;
    sl.forEach(function (p, ix) {
      var px = p.x + (p.m.part === 'dr' ? 0 : (p.x < 160 ? -spread : spread));
      px = Math.max(20, Math.min(W - 20, px));
      drawPerson(c, px, p.y, p.m, o.mode, t, p.i, o.energy);
    });
    // front area
    var fg = c.createLinearGradient(0, 150, 0, H); fg.addColorStop(0, 'rgba(10,6,20,0.2)'); fg.addColorStop(1, 'rgba(10,6,20,0.9)');
    c.fillStyle = fg; c.fillRect(0, 150, W, 30);
    drawCrowd(c, Math.max(0, Math.min(80, Math.round((o.crowd || 0) * (live ? 0.4 + 0.6 * efs : 1)))), t, live, o.energy);
    // effects
    if (o.flash > 0) { c.fillStyle = 'rgba(255,255,255,' + (0.45 * Math.min(1, o.flash)).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
    if (live && o.flash === undefined && Math.sin(t * 6) > 0.96) { c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, 0, W, H); }
    var e = o.ending;
    if (e === 'major' || e === 'indie') {
      for (var k = 0; k < 50; k++) {
        var cx = hash(k) * W + Math.sin(t * 2 + k) * 6, cy = ((hash(k + 99) * H) + t * (30 + hash(k + 5) * 40)) % H;
        rect(c, cx, cy, 3, 3, e === 'major' ? ['#ffd700', '#ff4fa3', '#4fc3ff', '#7be0a0'][k % 4] : ['#fff6c8', '#ffd7f0'][k % 2]);
      }
    } else if (e === 'breakup' || e === 'bankrupt') {
      c.fillStyle = 'rgba(20,22,40,0.55)'; c.fillRect(0, 0, W, H);
      for (var r = 0; r < 70; r++) {
        var rx = hash(r) * W, ry = ((hash(r + 50) * H) + t * 160) % H;
        if (e === 'bankrupt' && r % 4 === 0) rect(c, rx, ry, 4, 4, '#f1c40f'); else rect(c, rx, ry, 1, 5, 'rgba(160,190,255,0.5)');
      }
    }
  }

  /* single character preview (96x96 canvas, drawn at 3x) */
  function drawPreview(c, m, t) {
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    var g = c.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, '#2b1b4d'); g.addColorStop(1, '#1a1033');
    c.fillStyle = g; c.fillRect(0, 0, 96, 96);
    c.setTransform(3, 0, 0, 3, 0, 0);
    rect(c, 0, 26, 32, 6, '#2a2238');
    drawPerson(c, 12, 28, m, 'live', t, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  BG.Render = {
    W: W, H: H, drawStage: drawStage, drawPreview: drawPreview, drawPerson: drawPerson,
    crowdFromFans: function (fans) { return Math.min(80, Math.round(3 * Math.pow(Math.max(0, fans), 0.45))); },
    crowdFromAttendance: function (a) { return Math.min(80, Math.round(2.2 * Math.sqrt(Math.max(0, a)))); }
  };
})();
