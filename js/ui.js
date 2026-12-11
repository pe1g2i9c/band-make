/* DOM / input / screens. Browser only. */
(function () {
  var BG = globalThis.BG, D = BG.Data, L = BG.Logic, Sv = BG.Save, Rn = BG.Render, S = BG.Songs, Au = BG.Audio;
  var G = null;            // current game state
  var cfg = null;          // band creation config
  var liveUI = null;       // pre-live screen state {venue, ids}
  var endScene = null;
  var soundOn = false;

  function $(id) { return document.getElementById(id); }
  function h(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'disabled') { if (v) e.disabled = true; }
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function yen(n) { return L.yen(n); }
  function storage() { try { return window.localStorage; } catch (e) { return null; } }
  function trait(m) { return L.traitOf(m); }

  /* ---------- sound ---------- */
  function beep(freq, dur, type) {
    if (!soundOn) return;
    try { Au.beep(freq, dur, type); } catch (e) { /* ignore audio errors */ }
  }
  function jingle(list) { list.forEach(function (f, i) { setTimeout(function () { beep(f, 0.12); }, i * 110); }); }
  function setSound(on) {
    soundOn = on;
    try { Au.setMuted(!on); } catch (e) { /* ignore audio errors */ }
    $('btnSound').textContent = 'サウンド: ' + (on ? 'ON' : 'OFF');
    $('btnSnd2').textContent = '音: ' + (on ? 'ON' : 'OFF');
    if (on) beep(660, 0.1);
  }

  /* ---------- helpers ---------- */
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.className = 'show';
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = ''; }, 2600);
  }
  function showScreen(id) {
    ['title', 'create', 'main', 'live', 'end'].forEach(function (n) { $('screen-' + n).classList.toggle('active', n === id); });
    window.scrollTo(0, 0);
  }
  function closeModal() { $('modalRoot').innerHTML = ''; }
  function openModal(title, bodyNodes, opts) {
    opts = opts || {};
    var root = $('modalRoot'); root.innerHTML = '';
    var box = h('div', { class: 'modal' + (opts.cls ? ' ' + opts.cls : ''), role: 'dialog', 'aria-modal': 'true' }, [h('h3', { text: title })].concat(bodyNodes));
    var ov = h('div', { class: 'overlay' }, [box]);
    root.appendChild(ov);
    return box;
  }
  function saveGame(quiet) {
    var st = storage();
    if (!G || G.over) return;
    if (st && Sv.save(st, G)) { if (!quiet) toast('保存しました'); }
    else if (!quiet || !saveGame._warned) { saveGame._warned = true; toast('保存できませんでした (このまま続行できます)'); }
  }
  function stageOpts(s, mode) {
    return { members: s.members, name: s.band.name, crowd: Rn.crowdFromFans(s.fans), tier: s.stage, mode: mode };
  }

  /* ---------- render loop ---------- */
  var demo = null;
  function makeDemo() {
    var rs = { rngSeed: 4242 };
    var p = L.genMember(rs, 'pv', []); var m = L.genMates(rs, 'pv', 4, [p.name]);
    return [p].concat(m).map(function (x) { x.stamina = 80; return x; });
  }
  var previewMember = function () { return { part: cfg.player.part, hairStyle: cfg.player.hairStyle, color: cfg.player.color }; };
  var scenes = {
    cvTitle: function (c, t) { Rn.drawStage(c, { members: demo, name: 'BAND ROAD', crowd: 40, tier: 1, mode: 'live' }, t); },
    cvLineup: function (c, t) {
      if (cfg) Rn.drawStage(c, { members: [cfg.player].concat(cfg.mates), name: cfg.bandName || 'BAND NAME', crowd: 10, tier: 0, mode: 'live' }, t);
    },
    cvCreate: function (c, t) { if (cfg) Rn.drawPreview(c, previewMember(), t); },
    cvMain: function (c, t) { if (G) Rn.drawStage(c, stageOpts(G, 'idle'), t); },
    cvEnd: function (c, t) {
      if (!endScene) return;
      Rn.drawStage(c, endScene, t);
    }
  };
  function loop(ms) {
    var t = ms / 1000;
    Object.keys(scenes).forEach(function (id) {
      var c = $(id);
      if (c && c.offsetParent !== null) scenes[id](c.getContext('2d'), t);
    });
    requestAnimationFrame(loop);
  }

  /* ---------- title ---------- */
  function refreshTitle() {
    var st = storage();
    $('btnContinue').disabled = !(st && Sv.has(st));
  }
  function toTitle() { refreshTitle(); showScreen('title'); }

  /* ---------- creation ---------- */
  function resetCfg() {
    cfg = {
      rs: { rngSeed: (Date.now() & 0x7fffffff) || 1 }, bandName: '', genre: 'rock', size: 4,
      player: { name: '', part: 'gt', hairStyle: 0, color: { hair: D.PALETTE.hair[0], skin: D.PALETTE.skin[0], outfit: D.PALETTE.outfit[3] } },
      mates: []
    };
    regenMates();
  }
  function regenMates() {
    cfg.mates = L.genMates(cfg.rs, cfg.player.part, cfg.size - 1, [cfg.player.name]);
    renderMates();
  }
  var HAIR_NAMES = ['ショート', 'ロング', 'ツンツン', 'ボブ'];
  function lineupList() {
    return [{ name: cfg.player.name, part: cfg.player.part }].concat(cfg.mates.map(function (m) { return { name: m.name, part: m.part }; }));
  }
  function updateLineup() {
    var box = $('lineupMsg'), v = L.validateLineup(lineupList());
    box.innerHTML = '';
    v.errors.forEach(function (t) { box.appendChild(h('div', { class: 'warn-text', text: '⚠ ' + t })); });
    v.warnings.forEach(function (t) { box.appendChild(h('div', { class: 'soft-warn', text: 'ℹ ' + t })); });
    return v;
  }
  function refreshPresets() {
    var box = $('presetBtns'); box.innerHTML = '';
    D.PRESETS.forEach(function (p) {
      if (p.size !== cfg.size) return;
      box.appendChild(h('button', { type: 'button', class: 'btn tiny', text: p.name, onclick: function () {
        cfg.player.part = p.parts[0];
        cfg.mates = L.applyPreset(cfg.rs, p.parts, cfg.mates, [cfg.player.name]);
        syncPlayer(); renderMates();
      } }));
    });
  }
  function selectEl(opts, value, onchange) {
    var sel = h('select', {}, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    sel.value = value;
    sel.addEventListener('change', function () { onchange(sel.value); });
    return sel;
  }
  function colorEl(label, value, onchange) {
    var inp = h('input', { type: 'color', value: value });
    inp.addEventListener('input', function () { onchange(inp.value); });
    return h('label', {}, [label + ' ', inp]);
  }
  function buildCreate() {
    var gc = $('genreCards'); gc.innerHTML = '';
    D.GENRES.forEach(function (g) {
      var card = h('label', { class: 'card genre' }, [
        h('input', { type: 'radio', name: 'genre', value: g.id }),
        h('b', { text: g.name }), h('span', { text: g.desc })
      ]);
      card.querySelector('input').addEventListener('change', function () { cfg.genre = g.id; syncGenre(); });
      gc.appendChild(card);
    });
    var sel = $('inPart'); sel.innerHTML = '';
    D.PARTS.forEach(function (p) { sel.appendChild(h('option', { value: p.id, text: p.name })); });
    var sb = $('sizeBtns'); sb.innerHTML = '';
    D.SIZES.forEach(function (n) {
      sb.appendChild(h('button', { type: 'button', class: 'seg-btn', 'data-n': String(n), text: n + '人', onclick: function () {
        cfg.size = n;
        cfg.mates = L.resizeMates(cfg.rs, cfg.player.part, cfg.mates, n - 1, [cfg.player.name]);
        syncPlayer(); renderMates();
      } }));
    });
    var hb = $('hairBtns'); hb.innerHTML = '';
    for (var i = 0; i < 4; i++) (function (i) {
      hb.appendChild(h('button', { type: 'button', class: 'seg-btn', 'data-i': String(i), text: ['ショート', 'ロング', 'ツンツン', 'ボブ'][i], onclick: function () { cfg.player.hairStyle = i; syncPlayer(); } }));
    })(i);
  }
  function syncGenre() {
    var inputs = $('genreCards').querySelectorAll('input');
    for (var i = 0; i < inputs.length; i++) { inputs[i].checked = inputs[i].value === cfg.genre; inputs[i].parentNode.classList.toggle('sel', inputs[i].checked); }
  }
  function syncPlayer() {
    $('inBand').value = cfg.bandName; $('inName').value = cfg.player.name; $('inPart').value = cfg.player.part;
    var zs = $('sizeBtns').querySelectorAll('button');
    for (var k = 0; k < zs.length; k++) zs[k].classList.toggle('on', Number(zs[k].getAttribute('data-n')) === cfg.size);
    $('colHair').value = cfg.player.color.hair; $('colSkin').value = cfg.player.color.skin; $('colOutfit').value = cfg.player.color.outfit;
    var bs = $('hairBtns').querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', Number(bs[i].getAttribute('data-i')) === cfg.player.hairStyle);
    syncGenre(); refreshPresets();
  }
  function renderMates() {
    var box = $('mateCards'); box.innerHTML = '';
    cfg.mates.forEach(function (m, i) {
      var skillEl = h('span', { text: 'スキル ' + Math.round(m.skill) });
      var descEl = h('small', { text: D.TRAITS[m.trait].desc });
      var input = h('input', { maxlength: '12', value: m.name, placeholder: 'メンバー' + (i + 2) + 'の名前', 'aria-label': 'メンバー' + (i + 2) + 'の名前' });
      input.addEventListener('input', function () { m.name = input.value; updateLineup(); });
      var partSel = selectEl(D.PARTS.map(function (p) { return [p.id, p.name]; }), m.part, function (v) {
        L.changePart(m, v); skillEl.textContent = 'スキル ' + Math.round(m.skill); updateLineup();
      });
      partSel.setAttribute('aria-label', 'メンバー' + (i + 2) + 'のパート');
      var traitSel = selectEl(Object.keys(D.TRAITS).map(function (k) { return [k, D.TRAITS[k].name]; }), m.trait, function (v) {
        m.trait = v; descEl.textContent = D.TRAITS[v].desc;
      });
      traitSel.setAttribute('aria-label', 'メンバー' + (i + 2) + 'の性格');
      var hairSel = selectEl(HAIR_NAMES.map(function (n, k) { return [String(k), n]; }), String(m.hairStyle || 0), function (v) { m.hairStyle = Number(v); });
      hairSel.setAttribute('aria-label', 'メンバー' + (i + 2) + 'の髪型');
      box.appendChild(h('div', { class: 'card mate' }, [
        h('div', { class: 'mate-top' }, [
          h('b', { class: 'mate-no', text: 'メンバー' + (i + 2) }), partSel,
          h('button', { class: 'btn tiny', type: 'button', text: 'おまかせ', title: 'パートはそのまま、名前・性格・見た目をランダムにする', onclick: function () {
            var others = cfg.mates.map(function (x) { return x.name; }).concat([cfg.player.name]);
            cfg.mates[i] = L.genMember(cfg.rs, m.part, others); renderMates();
          } })
        ]),
        h('div', { class: 'mate-top' }, [input, traitSel]),
        h('div', { class: 'mate-info' }, [skillEl, descEl]),
        h('details', { class: 'look' }, [
          h('summary', { text: '見た目' }),
          h('div', { class: 'look-body' }, [
            h('label', {}, ['髪型 ', hairSel]),
            h('div', { class: 'colors' }, [
              colorEl('髪', m.color.hair, function (v) { m.color.hair = v; }),
              colorEl('肌', m.color.skin, function (v) { m.color.skin = v; }),
              colorEl('服', m.color.outfit, function (v) { m.color.outfit = v; })
            ])
          ])
        ])
      ]));
    });
    updateLineup();
  }
  function startCreate() {
    resetCfg(); syncPlayer(); showScreen('create');
  }
  function startGame() {
    var name = cfg.bandName.trim(), pn = cfg.player.name.trim();
    if (!name) return toast('バンド名を入力してください');
    if (name.length > 12) return toast('バンド名は12文字までです');
    if (!pn) return toast('あなたの名前を入力してください');
    var v = updateLineup();
    if (v.errors.length) return toast(v.errors[0]);
    cfg.mates.forEach(function (m) { m.name = m.name.trim(); });
    var player = { name: pn, part: cfg.player.part, hairStyle: cfg.player.hairStyle, color: cfg.player.color };
    G = L.newGame({ bandName: name, genre: cfg.genre, player: player, mates: cfg.mates }, cfg.rs.rngSeed);
    saveGame(true);
    enterMain();
    jingle([523, 659, 784]);
  }

  /* ---------- main screen ---------- */
  function bar(label, value, cls, text) {
    return h('div', { class: 'bar-row' }, [
      h('span', { class: 'bar-label', text: label }),
      h('div', { class: 'bar' }, [h('div', { class: 'fill ' + cls, style: 'width:' + Math.max(0, Math.min(100, value)) + '%' })]),
      h('span', { class: 'bar-val', text: text !== undefined ? text : String(Math.round(value)) })
    ]);
  }
  function enterMain() { showScreen('main'); renderMain(); }

  function renderMain() {
    var s = G, st = s.stats;
    $('hdName').textContent = s.band.name;
    $('hdWeek').textContent = '第' + Math.min(s.week, s.maxWeek) + '週 / ' + s.maxWeek;
    $('hdVenue').textContent = '解禁会場: ' + D.VENUES[s.stage].name;
    var mo = $('hdMoney'); mo.textContent = yen(s.money); mo.classList.toggle('neg', s.money < 0);

    var sp = $('statsPanel'); sp.innerHTML = '';
    var un = L.unreleasedSongs(s).length;
    sp.appendChild(h('h3', { text: 'バンドの状態' }));
    sp.appendChild(h('div', { class: 'kpis' }, [
      kpi('ファン', Math.round(s.fans).toLocaleString('ja-JP') + '人'),
      kpi('曲', '未発表' + un + ' / 計' + s.songs.length + (st.hits ? ' ★' + st.hits : ''),
        h('button', { class: 'btn tiny', id: 'btnSongs', type: 'button', text: '🎵 曲・セットリスト', onclick: function () { openSongsModal(); } })),
      kpi('CD', st.cdSold.toLocaleString('ja-JP') + '枚'),
      kpi('配信', st.digitalSold.toLocaleString('ja-JP') + 'DL'),
      kpi('ライブ', st.liveCount + '回'),
      kpi('グッズ', st.merchSold.toLocaleString('ja-JP') + '個')
    ]));
    sp.appendChild(bar('知名度', s.fame, 'fame', s.fame.toFixed(1)));
    sp.appendChild(bar('チームの仲', s.chemistry, 'chem'));
    var mem = h('div', { class: 'members' });
    s.members.forEach(function (m) {
      var tr = trait(m);
      mem.appendChild(h('div', { class: 'member' + (m.isPlayer ? ' me' : '') }, [
        h('div', { class: 'm-head' }, [
          h('b', { text: m.name + (m.isPlayer ? ' (あなた)' : '') }),
          h('span', { class: 'chip', text: L.partName(m.part) }),
          h('span', { class: 'chip alt', title: tr.desc, text: tr.name })
        ]),
        bar('スキル', m.skill, 'skill'), bar('体力', m.stamina, m.stamina < 15 ? 'low' : 'stam'), bar('気分', m.mood, m.mood < 20 ? 'low' : 'mood')
      ]));
    });
    sp.appendChild(mem);

    var ac = $('actions'); ac.innerHTML = '';
    D.ACTIONS.forEach(function (a) {
      var why = a.id === 'live' ? (L.canDo(s, 'live', { venue: 0 })) : a.id === 'record' ? L.canDo(s, 'record') : L.canDo(s, a.id);
      ac.appendChild(h('button', { class: 'act btn' + (why ? ' off' : ''), disabled: !!why, title: why || a.hint, onclick: function () { onAction(a.id); } }, [
        h('span', { class: 'act-icon', text: a.icon }), h('b', { text: a.label }), h('small', { text: why || a.hint })
      ]));
    });

    var ms = $('milestones'); ms.innerHTML = '';
    D.MILESTONES.forEach(function (m, i) {
      var done = i < 3 ? s.stage > i : (s.over && s.ending && s.ending.id === 'major');
      var cur = !done && (i === s.stage || (i === 3 && s.stage >= 3));
      ms.appendChild(h('div', { class: 'ms' + (done ? ' done' : '') + (cur ? ' cur' : ''), title: m.desc }, [
        h('span', { class: 'ms-mark', text: done ? '★' : String(i + 1) }), h('span', { text: m.name })
      ]));
    });

    var ll = $('logList'); ll.innerHTML = '';
    s.log.slice(0, 6).forEach(function (e) { ll.appendChild(h('li', { text: 'W' + e.week + ' ' + e.text })); });
  }
  function kpi(label, val, extra) { return h('div', { class: 'kpi' }, [h('small', { text: label }), h('b', { text: val }), extra || null]); }

  /* ---------- actions ---------- */
  function onAction(id) {
    beep(440, 0.06);
    if (id === 'live') return openLive();
    if (id === 'record') return openRecordMenu();
    if (id === 'write') return openWriteMenu();
    perform(id, {});
  }
  function perform(action, params) {
    var rep;
    try { rep = L.takeTurn(G, action, params); }
    catch (e) { toast(e.message || '実行できません'); return false; }
    saveGame(true);
    if (rep.live) showLiveResult(rep);
    else showReport(rep);
    return true;
  }

  /* ---------- options (input latency) ---------- */
  function getOpts() {
    try { var o = JSON.parse(storage().getItem('bandgame_opts') || '{}'); return { latency: Math.max(-150, Math.min(150, Math.round(Number(o.latency) || 0))) }; }
    catch (e) { return { latency: 0 }; }
  }
  function setLatency(v) {
    v = Math.max(-150, Math.min(150, Math.round(v)));
    try { storage().setItem('bandgame_opts', JSON.stringify({ latency: v })); } catch (e) { /* storage unavailable: keep for this session only */ }
    sessionLatency = v;
    return v;
  }
  var sessionLatency = null;
  function latency() { return sessionLatency === null ? getOpts().latency : sessionLatency; }

  function startRhythm() {
    var st = liveUI, ctx = L.liveContext(G, st.venue, st.ids), why = L.canDo(G, 'live', { venue: st.venue, setlist: st.ids.slice() });
    if (why || !ctx.chart) { toast(why || 'セットリストを確認してください'); return; }
    G.setlist = st.ids.slice(); saveGame(true);
    try { Au.resume(); } catch (e) { /* ignore audio errors */ }
    var play = $('livePlay'), venue = st.venue, ids = st.ids.slice();
    $('livePre').hidden = true; $('liveResult').hidden = true; play.hidden = false;
    BG.LiveGame.start(play, {
      setChart: ctx.chart, params: ctx.params, members: G.members, bandName: G.band.name, tier: venue,
      crowd: Rn.crowdFromAttendance(ctx.estAttendance), offsetMs: latency(), notify: toast,
      onFinish: function (perf, mode) {
        play.hidden = true; play.innerHTML = '';
        if (!perform('live', { venue: venue, setlist: ids, result: Object.assign({ mode: mode }, perf) })) renderPreLive();
      },
      onCancel: function () { play.hidden = true; play.innerHTML = ''; renderPreLive(); }
    });
  }

  /* ---------- song helpers / shared components ---------- */
  function nameOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name; return id; }
  function chip(text, cls) { return h('span', { class: 'chip' + (cls ? ' ' + cls : ''), text: text }); }
  function songChips(song) {
    return h('span', { class: 'chips' }, [
      chip(nameOf(D.GENRES, song.genre)), chip(nameOf(D.THEMES, song.theme), 'alt'), chip(nameOf(D.TEMPOS, song.tempo) + ' ' + song.bpm)
    ]);
  }
  function hitBadge(song) {
    if (song.virtual) return null;
    if (!song.revealed) return chip('？', 'unk');
    return song.hit ? chip('ヒット', 'hit') : null;
  }
  function chooseRow(list, selected, onpick) {
    var row = h('div', { class: 'seg' });
    list.forEach(function (o) {
      row.appendChild(h('button', { type: 'button', class: 'seg-btn' + (o[0] === selected ? ' on' : ''), text: o[1], onclick: function () { onpick(o[0]); } }));
    });
    return row;
  }
  function candidateSongs() { return G.songs.concat(S.covers(L.avgSkill(G))); }
  function workingIds(venue) {
    var ids = [], seen = {};
    (G.setlist || []).forEach(function (id) { if (!seen[id] && L.songById(G, id)) { seen[id] = true; ids.push(id); } });
    return ids.length ? ids : L.defaultSetlist(G, venue);
  }

  /* song card: chips, quality, freshness bar, plays, hit badge or ？, inline rename */
  function songCard(song, onChange) {
    var card = h('div', { class: 'scard' + (song.virtual ? ' cover' : '') }), renaming = false;
    function draw() {
      card.innerHTML = '';
      var head = h('div', { class: 'scard-head' });
      if (renaming) {
        var inp = h('input', { maxlength: '20', value: song.title, 'aria-label': '曲名' });
        var save = function () {
          if (L.renameSong(G, song.id, inp.value)) { saveGame(true); toast('曲名を変更しました'); renaming = false; draw(); if (onChange) onChange(); }
          else toast('曲名を入力してください');
        };
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
        head.appendChild(inp);
        head.appendChild(h('button', { class: 'btn tiny primary', type: 'button', text: '保存', onclick: save }));
        head.appendChild(h('button', { class: 'btn tiny', type: 'button', text: 'やめる', onclick: function () { renaming = false; draw(); } }));
      } else {
        head.appendChild(h('b', { class: 'scard-title', text: song.title }));
        var hb = hitBadge(song);
        if (hb) head.appendChild(hb);
        if (!song.virtual) head.appendChild(h('button', { class: 'btn tiny', type: 'button', text: '名前変更', onclick: function () { renaming = true; draw(); } }));
      }
      card.appendChild(head);
      var info = h('div', { class: 'scard-info' }, [songChips(song), h('span', { class: 'muted', text: '質 ' + song.quality + ' / 演奏 ' + (song.plays || 0) + '回' + (song.virtual ? '' : song.released ? ' / 発表済' : ' / 未発表') })]);
      card.appendChild(info);
      if (song.virtual) card.appendChild(h('small', { class: 'muted', text: 'カバー曲 (飽きられない)' }));
      else {
        var f = song.freshness === undefined ? 100 : song.freshness;
        card.appendChild(bar('鮮度', f, f < D.CONFIG.live.fresh.staleBelow ? 'low' : 'stam', String(Math.round(f))));
      }
    }
    draw();
    return card;
  }

  function idealEnergy(n, i) { return n === 1 ? 0.9 : i === n - 1 ? 0.9 : 0.45 + 0.5 * i / (n - 1); }
  function evalPanel(ev, songs, venue) {
    var box = h('div', { class: 'evalbox' });
    var n = songs.length;
    var taste = ev.taste >= 0.7 ? '◎ ばっちり' : ev.taste >= 0.45 ? '○ まずまず' : '△ ズレている';
    var curve = ev.curve >= 0.85 ? '◎ 良い流れ' : ev.curve >= 0.7 ? '○ まずまず' : '△ 流れが弱い';
    box.appendChild(h('div', { class: 'eval-top' }, [
      h('b', { text: 'セットの評価 ×' + ev.mult.toFixed(2) }),
      h('span', { class: 'muted', text: ' (平均の質 ' + Math.round(ev.avgEff) + ')' })
    ]));
    var graph = h('div', { class: 'curve', role: 'img', 'aria-label': '曲ごとの盛り上がりグラフ' });
    songs.forEach(function (x, i) {
      var e = ev.energy[i], ideal = idealEnergy(n, i);
      graph.appendChild(h('div', { class: 'curve-col', title: x.title }, [
        h('div', { class: 'curve-bar', style: 'height:' + Math.round(e * 100) + '%' }),
        h('div', { class: 'curve-ideal', style: 'bottom:' + Math.round(ideal * 100) + '%' })
      ]));
    });
    if (!n) graph.appendChild(h('small', { class: 'muted', text: '曲がありません' }));
    box.appendChild(h('div', { class: 'curve-wrap' }, [graph, h('small', { class: 'muted', text: '棒=曲の盛り上がり / 線=理想の流れ (だんだん盛り上げて最後はクライマックス)' })]));
    box.appendChild(h('div', { class: 'eval-rows' }, [
      h('span', { text: '客層とのマッチ ' + taste }), h('span', { text: '曲順の流れ ' + curve }),
      h('span', { text: '曲数 ' + n + ' / ' + D.VENUES[venue].maxSongs })
    ]));
    ev.issues.forEach(function (t) { box.appendChild(h('div', { class: 'warn-text', text: '⚠ ' + t })); });
    songs.forEach(function (x) {
      if (S.isStale(x)) box.appendChild(h('div', { class: 'soft-warn', text: '「' + x.title + '」は飽きられ気味 (鮮度 ' + Math.round(x.freshness) + ')。休ませると回復します' }));
    });
    return box;
  }

  /* setlist editor: st = {venue, ids}. Edits are saved to G.setlist. onchange is called after each edit. */
  function setlistPanel(st, onchange) {
    var box = h('div', { class: 'setlist' });
    function commit() { G.setlist = st.ids.slice(); saveGame(true); draw(); if (onchange) onchange(); }
    function move(i, d) {
      var j = i + d; if (j < 0 || j >= st.ids.length) return;
      var t = st.ids[i]; st.ids[i] = st.ids[j]; st.ids[j] = t; commit();
    }
    function draw() {
      box.innerHTML = '';
      var v = D.VENUES[st.venue], songs = st.ids.map(function (id) { return L.songById(G, id); }).filter(function (x) { return !!x; });
      box.appendChild(h('div', { class: 'field-title', text: 'セットリスト (' + st.ids.length + ' / ' + v.maxSongs + '曲)' }));
      var list = h('ol', { class: 'sl-list' });
      st.ids.forEach(function (id, i) {
        var x = L.songById(G, id); if (!x) return;
        list.appendChild(h('li', { class: 'sl-row' }, [
          h('span', { class: 'sl-no', text: String(i + 1) }),
          h('span', { class: 'sl-title', text: x.title }), hitBadge(x),
          h('span', { class: 'sl-btns' }, [
            h('button', { class: 'btn tiny', type: 'button', text: '▲', 'aria-label': '上へ', disabled: i === 0, onclick: function () { move(i, -1); } }),
            h('button', { class: 'btn tiny', type: 'button', text: '▼', 'aria-label': '下へ', disabled: i === st.ids.length - 1, onclick: function () { move(i, 1); } }),
            h('button', { class: 'btn tiny', type: 'button', text: '✕', 'aria-label': '外す', onclick: function () { st.ids.splice(i, 1); commit(); } })
          ])
        ]));
      });
      if (!st.ids.length) list = h('p', { class: 'muted', text: 'まだ曲がありません。下の一覧から追加してください。' });
      box.appendChild(list);
      box.appendChild(h('div', { class: 'btn-row left' }, [
        h('button', { class: 'btn tiny', type: 'button', text: 'おまかせで組む', onclick: function () { st.ids = S.autoSetlist(candidateSongs(), st.venue, G.band.genre); commit(); } }),
        h('button', { class: 'btn tiny', type: 'button', text: '空にする', onclick: function () { st.ids = []; commit(); } })
      ]));
      box.appendChild(evalPanel(S.evalSetlist(songs, st.venue, G.band.genre), songs, st.venue));
      box.appendChild(h('div', { class: 'field-title', text: '追加できる曲' }));
      var pool = h('div', { class: 'sl-pool' });
      candidateSongs().forEach(function (x) {
        if (st.ids.indexOf(x.id) >= 0) return;
        pool.appendChild(h('div', { class: 'sl-row' }, [
          h('span', { class: 'sl-title', text: x.title }), hitBadge(x), songChips(x),
          h('span', { class: 'muted sl-q', text: '質' + x.quality + (x.virtual ? '' : ' 鮮' + Math.round(x.freshness === undefined ? 100 : x.freshness)) }),
          h('button', { class: 'btn tiny', type: 'button', text: '追加', disabled: st.ids.length >= v.maxSongs, onclick: function () { st.ids.push(x.id); commit(); } })
        ]));
      });
      box.appendChild(pool);
    }
    box.redraw = draw;
    draw();
    return box;
  }

  function venueTabs(st, onpick) {
    var row = h('div', { class: 'seg' });
    for (var v = 0; v <= G.stage; v++) (function (v) {
      row.appendChild(h('button', { type: 'button', class: 'seg-btn' + (v === st.venue ? ' on' : ''), text: D.VENUES[v].name, onclick: function () { onpick(v); } }));
    })(v);
    return row;
  }

  /* 曲一覧 / セットリスト (modal, reachable from the stats panel) */
  function openSongsModal() {
    var st = { venue: G.stage, ids: workingIds(G.stage) };
    var box = openModal('🎵 曲・セットリスト', [], { cls: 'wide songs-modal' });
    function draw() {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      box.appendChild(h('div', { class: 'field-title', text: '会場 (セットリストの曲数上限が変わります)' }));
      box.appendChild(venueTabs(st, function (v) { st.venue = v; draw(); }));
      box.appendChild(h('div', { class: 'field-title', text: '曲一覧 (' + G.songs.length + '曲)' }));
      var cards = h('div', { class: 'scards' });
      if (!G.songs.length) cards.appendChild(h('p', { class: 'muted', text: 'まだ自作曲がありません。「曲作り」で作ろう。' }));
      var panel = setlistPanel(st);
      G.songs.slice().reverse().forEach(function (x) { cards.appendChild(songCard(x, function () { panel.redraw(); })); });
      box.appendChild(cards);
      box.appendChild(panel);
      box.appendChild(h('div', { class: 'btn-row' }, [h('button', { class: 'btn primary', type: 'button', text: '閉じる', onclick: function () { closeModal(); renderMain(); } })]));
    }
    draw();
  }

  /* 曲作りモーダル */
  function openWriteMenu() {
    var why0 = L.canDo(G, 'write');
    if (why0) { toast(why0); return; }
    var st = { genre: G.band.genre, theme: '', tempo: 'mid', composer: L.bestComposer(G) };
    var box = openModal('どんな曲を作る？', []);
    function draw() {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      box.appendChild(h('div', { class: 'field-title', text: 'ジャンル' }));
      box.appendChild(chooseRow(D.GENRES.map(function (g) { return [g.id, g.name + (g.id === G.band.genre ? ' (得意)' : '')]; }), st.genre, function (v) { st.genre = v; draw(); }));
      box.appendChild(h('div', { class: 'field-title', text: 'テーマ' }));
      box.appendChild(chooseRow([['', 'おまかせ']].concat(D.THEMES.map(function (t) { return [t.id, t.name]; })), st.theme, function (v) { st.theme = v; draw(); }));
      box.appendChild(h('div', { class: 'field-title', text: 'テンポ' }));
      box.appendChild(chooseRow(D.TEMPOS.map(function (t) { return [t.id, t.name + ' (' + t.bpm[0] + '-' + t.bpm[1] + ')']; }), st.tempo, function (v) { st.tempo = v; draw(); }));
      box.appendChild(h('div', { class: 'field-title', text: '作曲担当' }));
      var sel = selectEl(G.members.map(function (m, i) { return [String(i), m.name + ' (' + L.partName(m.part) + ') スキル' + Math.round(m.skill)]; }), String(st.composer), function (v) { st.composer = Number(v); });
      sel.setAttribute('aria-label', '作曲担当');
      sel.className = 'wide-select';
      box.appendChild(sel);
      box.appendChild(h('p', { class: 'muted small', text: 'スキルが高い人が作ると質が上がります。テンポとテーマで、ライブ向きの盛り上がりや客層との相性が変わります。' }));
      var p = { genre: st.genre, tempo: st.tempo, composer: st.composer };
      if (st.theme) p.theme = st.theme;
      box.appendChild(h('div', { class: 'btn-row' }, [
        h('button', { class: 'btn', type: 'button', text: 'やめる', onclick: closeModal }),
        h('button', { class: 'btn', type: 'button', text: 'おまかせで作る', onclick: function () { closeModal(); perform('write', {}); } }),
        h('button', { class: 'btn primary', type: 'button', text: 'この内容で作る', onclick: function () { closeModal(); perform('write', p); } })
      ]));
    }
    draw();
  }

  function openRecordMenu() {
    var un = L.unreleasedSongs(G);
    if (!un.length) { toast('未発表の曲がありません。曲作りをしよう'); return; }
    var st = { kind: 'digital', copies: 100, sel: [] };
    var box = openModal('レコーディング', []);
    function draw() {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      var info = h('p', { class: 'muted' });
      box.appendChild(h('div', { class: 'seg' }, [
        h('button', { class: 'seg-btn' + (st.kind === 'digital' ? ' on' : ''), text: '配信 (¥' + D.CONFIG.digitalCost.toLocaleString('ja-JP') + ')', onclick: function () { st.kind = 'digital'; draw(); } }),
        h('button', { class: 'seg-btn' + (st.kind === 'cd' ? ' on' : ''), text: 'CD (3曲必要)', onclick: function () { st.kind = 'cd'; draw(); } })
      ]));
      if (st.kind === 'cd') {
        var row = h('div', { class: 'seg' });
        D.CONFIG.cdOptions.forEach(function (n) {
          row.appendChild(h('button', { class: 'seg-btn' + (st.copies === n ? ' on' : ''), text: n.toLocaleString('ja-JP') + '枚', onclick: function () { st.copies = n; draw(); } }));
        });
        box.appendChild(h('div', { class: 'field-title', text: 'プレス枚数' })); box.appendChild(row);
      }
      box.appendChild(h('div', { class: 'field-title', text: '収録曲 (1〜3曲)' }));
      var list = h('div', { class: 'songs' });
      un.forEach(function (i) {
        var song = G.songs[i], on = st.sel.indexOf(i) >= 0;
        list.appendChild(h('button', { type: 'button', class: 'song' + (on ? ' on' : ''), onclick: function () {
          var k = st.sel.indexOf(i);
          if (k >= 0) st.sel.splice(k, 1); else if (st.sel.length < 3) st.sel.push(i);
          draw();
        } }, [h('span', { class: 'song-title', text: (on ? '✔ ' : '') + song.title }), songChips(song), h('small', { text: '質 ' + song.quality + ' / キャッチー度 ？' })]));
      });
      box.appendChild(list);
      var cost = L.recordCost(st.kind, st.copies);
      var p = { kind: st.kind, copies: st.kind === 'cd' ? st.copies : 0, songs: st.sel.slice() };
      var why = st.sel.length ? L.canDo(G, 'record', p) : '曲を選んでください';
      var q = st.sel.length ? Math.round(st.sel.reduce(function (a, i) { return a + G.songs[i].quality; }, 0) / st.sel.length) : 0;
      info.textContent = '制作費 ' + yen(cost) + ' / 所持金 ' + yen(G.money) + (q ? ' / 平均の質 ' + q : '');
      box.appendChild(info);
      if (why) box.appendChild(h('p', { class: 'warn-text', text: why }));
      box.appendChild(h('div', { class: 'btn-row' }, [
        h('button', { class: 'btn', text: 'やめる', onclick: closeModal }),
        h('button', { class: 'btn primary', text: 'リリースする', disabled: !!why, onclick: function () { closeModal(); perform('record', p); } })
      ]));
    }
    draw();
  }

  function linesNode(lines) {
    return h('ul', { class: 'report' }, lines.map(function (l) { return h('li', { class: l.c, text: l.t }); }));
  }
  function actionLabel(id) { for (var i = 0; i < D.ACTIONS.length; i++) if (D.ACTIONS[i].id === id) return D.ACTIONS[i].label; return id; }

  function showReport(rep) {
    renderMain();
    var good = rep.lines.some(function (l) { return l.t.indexOf('マイルストーン') >= 0; });
    if (good) jingle([523, 659, 784, 1046]); else beep(520, 0.08);
    var nodes = [linesNode(rep.lines)], inp = null;
    function rename() {
      var cur = L.songById(G, rep.song.id);
      if (cur && inp.value.trim() && inp.value.trim().slice(0, 20) !== cur.title && L.renameSong(G, rep.song.id, inp.value)) { saveGame(true); renderMain(); return true; }
      return false;
    }
    if (rep.song) {
      inp = h('input', { id: 'inSongTitle', maxlength: '20', value: rep.song.title, 'aria-label': '曲名' });
      nodes.push(h('div', { class: 'rename-row' }, [
        h('label', {}, ['曲名 ', inp]),
        h('button', { class: 'btn tiny', type: 'button', text: '変更', onclick: function () { if (rename()) toast('曲名を変更しました'); } })
      ]));
    }
    nodes.push(h('div', { class: 'btn-row' }, [h('button', { class: 'btn primary', text: 'OK', onclick: function () { if (inp) rename(); afterReport(); } })]));
    openModal('第' + rep.week + '週: ' + actionLabel(rep.action), nodes);
  }
  function afterReport() {
    closeModal(); renderMain();
    if (G.pendingEvent) showEvent();
    else if (G.over) showEnding();
  }

  function showEvent() {
    var d = BG.Events.describe(G);
    beep(330, 0.1); setTimeout(function () { beep(440, 0.1); }, 100);
    var btns = d.choices.map(function (c, i) {
      return h('button', { class: 'btn choice', onclick: function () {
        var msg = L.resolveEvent(G, i);
        saveGame(true); renderMain();
        openModal(d.title, [h('p', { text: msg }), h('div', { class: 'btn-row' }, [h('button', { class: 'btn primary', text: 'OK', onclick: function () {
          closeModal(); renderMain(); if (G.over) showEnding();
        } })])]);
      } }, [h('b', { text: c.label }), c.hint ? h('small', { text: c.hint }) : null]);
    });
    openModal('イベント: ' + d.title, [h('p', { text: d.text })].concat(btns), { cls: 'event' });
  }

  /* ---------- live screen (#screen-live): pre-live -> result ---------- */
  function favorites(weights, list) {
    var best = 0, out = [];
    list.forEach(function (x) { best = Math.max(best, weights[x.id] || 0); });
    list.forEach(function (x) { if ((weights[x.id] || 0) >= Math.max(0.9, best - 0.001)) out.push(x.name); });
    return out.join('・');
  }
  function openLive() {
    var v = 0;
    for (var i = 0; i <= G.stage; i++) if (G.money >= D.VENUES[i].fee) v = i;
    liveUI = { venue: v, ids: workingIds(v) };
    renderPreLive();
    showScreen('live');
  }
  function keyHelp(lanes) { return BG.Rhythm.LANE_KEYS[lanes].map(function (k) { return k === 'Space' ? 'スペース' : k; }).join(' '); }
  function renderPreLive() {
    var st = liveUI, box = $('livePre');
    box.innerHTML = ''; box.hidden = false; $('livePlay').hidden = true; $('liveResult').hidden = true;
    var v = D.VENUES[st.venue], info = h('div', { class: 'live-info' }), btns = h('div', { class: 'btn-row' });
    function refresh() {
      var ctx = L.liveContext(G, st.venue, st.ids), gn = L.genreOf(G);
      info.innerHTML = '';
      info.appendChild(h('div', { class: 'kpis live-kpis' }, [
        kpi('会場', v.name + ' (定員' + v.cap.toLocaleString('ja-JP') + ')'),
        kpi('想定動員', ctx.estAttendance.toLocaleString('ja-JP') + '人'),
        kpi('入場料', yen(v.price * gn.priceMult)),
        kpi('想定チケット収入', yen(ctx.estIncome)),
        kpi('会場費 (終演後に精算)', yen(v.fee)),
        kpi('セット評価', '×' + ctx.eval.mult.toFixed(2))
      ]));
      info.appendChild(h('p', { class: 'muted', text: '客層: ' + v.audience.label + ' / 好きなテンポ: ' + favorites(v.audience.tempo, D.TEMPOS) + ' / 好きなテーマ: ' + favorites(v.audience.theme, D.THEMES) }));
      var why = L.canDo(G, 'live', { venue: st.venue, setlist: st.ids.slice() });
      btns.innerHTML = '';
      btns.appendChild(h('button', { class: 'btn', id: 'btnLiveBack', type: 'button', text: 'やめる', onclick: function () { renderMain(); showScreen('main'); } }));
      btns.appendChild(h('button', { class: 'btn primary', id: 'btnRhythm', type: 'button', disabled: !!why, title: why || '', text: '🎮 開演！(リズムゲーム)', onclick: startRhythm }));
      btns.appendChild(h('button', { class: 'btn', id: 'btnAuto', type: 'button', disabled: !!why, title: why || '', text: 'オートで進める (評価が下がる)', onclick: function () {
        G.setlist = st.ids.slice();
        perform('live', { venue: st.venue, setlist: st.ids.slice() });
      } }));
      if (why) info.appendChild(h('p', { class: 'warn-text', text: '⚠ ' + why }));
    }
    box.appendChild(h('h2', { text: '🎤 ライブの準備' }));
    box.appendChild(h('div', { class: 'field-title', text: '会場' }));
    box.appendChild(venueTabs(st, function (nv) { st.venue = nv; renderPreLive(); }));
    box.appendChild(info);
    box.appendChild(setlistPanel(st, refresh));
    var latEl = h('b', { id: 'latVal', text: latency() + 'ms' }), sndBtn = h('button', { class: 'btn tiny', id: 'btnSnd3', type: 'button', text: '音: ' + (soundOn ? 'ON' : 'OFF'), onclick: function () { setSound(!soundOn); sndBtn.textContent = '音: ' + (soundOn ? 'ON' : 'OFF'); } });
    function lat(d) { return function () { latEl.textContent = setLatency(latency() + d) + 'ms'; }; }
    box.appendChild(h('div', { class: 'field-title', text: 'リズムゲームの設定' }));
    box.appendChild(h('div', { class: 'lg-opts' }, [
      sndBtn,
      h('span', { class: 'lg-lat' }, [
        'タイミング補正 ',
        h('button', { class: 'btn tiny', id: 'latMinus', type: 'button', text: '−10', 'aria-label': '補正を減らす', onclick: lat(-10) }), latEl,
        h('button', { class: 'btn tiny', id: 'latPlus', type: 'button', text: '+10', 'aria-label': '補正を増やす', onclick: lat(10) })
      ]),
      h('small', { class: 'muted', text: '押すのが遅れがちなら+、早すぎるなら−。キー: ' + keyHelp(D.VENUES[st.venue].lanes) + ' / タップ可 / Esc・Pでポーズ' })
    ]));
    box.appendChild(btns);
    refresh();
  }

  function showLiveResult(rep) {
    renderMain();
    var lv = rep.live, r = lv.result, box = $('liveResult');
    $('livePre').hidden = true; $('livePlay').hidden = true; box.hidden = false; box.innerHTML = '';
    var net = lv.ticket - lv.fee + lv.merchRev - lv.merch * D.CONFIG.merchCost;
    box.appendChild(h('h2', { text: lv.venueName + ' LIVE 結果' }));
    box.appendChild(h('div', { class: 'rank res-rank' }, [
      h('span', { class: 'rank-badge r' + lv.rating, id: 'resRank', text: lv.rating }),
      h('span', { text: 'スコア ' + r.score.toLocaleString('ja-JP') }),
      r.mode === 'auto' ? chip('オート演奏') : r.mode === 'quit' ? chip('途中でやめた') : chip('リズムゲーム'),
      r.fullCombo ? chip('フルコンボ', 'hit') : null
    ]));
    var counts = r.counts || { perfect: 0, good: 0, miss: 0 };
    var rows = [['動員', lv.attendance.toLocaleString('ja-JP') + ' / ' + lv.cap.toLocaleString('ja-JP') + '人']];
    if (r.mode !== 'auto') rows.push(['PERFECT / GOOD / MISS', counts.perfect + ' / ' + counts.good + ' / ' + counts.miss], ['最大コンボ', String(r.maxCombo)]);
    rows.push(
      ['チケット収入', yen(lv.ticket)], ['グッズ', lv.merch + '個 (' + yen(lv.merchRev) + ')'], ['会場費', '-' + yen(lv.fee)],
      ['今回の収支', (net >= 0 ? '+' : '-') + yen(Math.abs(net))], ['ファン', '+' + lv.fans + '人'], ['知名度', '+' + lv.fame]
    );
    var tb = h('table', { class: 'result-table' });
    rows.forEach(function (x) { tb.appendChild(h('tr', {}, [h('th', { text: x[0] }), h('td', { text: x[1] })])); });
    box.appendChild(tb);
    box.appendChild(h('div', { class: 'field-title', text: '演奏した曲' }));
    box.appendChild(h('ol', { class: 'played' }, lv.songsPlayed.map(function (t) { return h('li', { text: t }); })));
    rep.lines.forEach(function (l) {
      if (l.t.indexOf('ヒット') >= 0) box.appendChild(h('div', { class: 'good hit-line', text: l.t }));
    });
    lv.songIds.forEach(function (id) {
      var x = L.songById(G, id);
      if (x && !x.virtual && S.isStale(x)) box.appendChild(h('div', { class: 'soft-warn', text: '「' + x.title + '」は飽きられ気味です (鮮度 ' + Math.round(x.freshness) + ')。しばらく休ませよう。' }));
    });
    if (lv.eval && lv.eval.mult < 0.95) box.appendChild(h('div', { class: 'soft-warn', text: 'セットリストの評価が低めでした (×' + lv.eval.mult.toFixed(2) + ')。曲順や客層との相性を見直そう。' }));
    var det = h('details', { class: 'look' }, [h('summary', { text: '今週のログ' }), linesNode(rep.lines)]);
    box.appendChild(det);
    box.appendChild(h('div', { class: 'btn-row' }, [h('button', { class: 'btn primary big', id: 'btnLiveOk', type: 'button', text: 'OK', onclick: function () {
      box.hidden = true; showScreen('main'); afterReport();
    } })]));
    if (lv.rating === 'S' || lv.rating === 'A') jingle([523, 659, 784, 1046]); else beep(440, 0.1);
    showScreen('live');
  }

  /* ---------- ending ---------- */
  function showEnding() {
    var s = G, e = D.ENDINGS[s.ending.id], sum = L.summary(s);
    var st = Storage_clear();
    $('endTitle').textContent = e.title; $('endTitle').className = 'end-' + e.tone;
    $('endText').textContent = e.text;
    $('endRank').innerHTML = '';
    $('endRank').appendChild(h('span', { class: 'rank-badge r' + sum.rank, text: sum.rank }));
    $('endRank').appendChild(h('span', { text: ' スコア ' + sum.score.toLocaleString('ja-JP') }));
    var rows = [
      ['バンド名', s.band.name + ' (' + L.genreOf(s).name + ')'],
      ['プレイ週数', s.ending.week + '週'],
      ['CD販売数', s.stats.cdSold.toLocaleString('ja-JP') + '枚'],
      ['配信ダウンロード', s.stats.digitalSold.toLocaleString('ja-JP') + 'DL'],
      ['総販売数 (CD+配信)', sum.sold.toLocaleString('ja-JP')],
      ['グッズ販売', s.stats.merchSold.toLocaleString('ja-JP') + '個'],
      ['総収入', yen(s.stats.totalRevenue)],
      ['最大動員', s.stats.bestLiveAttendance.toLocaleString('ja-JP') + '人 (' + s.stats.liveCount + '公演)'],
      ['ファン数', Math.round(s.fans).toLocaleString('ja-JP') + '人'],
      ['知名度', s.fame.toFixed(1)],
      ['制作した曲', s.songs.length + '曲 / リリース' + s.releases.length + '回'],
      ['ヒット曲', (s.stats.hits || 0) + '曲'],
      ['ライブS評価', (s.stats.sRanks || 0) + '回 / フルコンボ ' + (s.stats.fullCombos || 0) + '回'],
      ['最終所持金', yen(s.money)]
    ];
    var tb = $('endTable'); tb.innerHTML = '';
    rows.forEach(function (r) { tb.appendChild(h('tr', {}, [h('th', { text: r[0] }), h('td', { text: r[1] })])); });
    var id = s.ending.id;
    endScene = {
      members: s.members, name: s.band.name, tier: s.stage, ending: id,
      crowd: id === 'breakup' || id === 'bankrupt' ? 3 : Rn.crowdFromFans(s.fans),
      mode: id === 'major' || id === 'indie' ? 'live' : 'idle', spread: id === 'breakup' ? 30 : 0
    };
    if (id === 'major' || id === 'indie') jingle([523, 659, 784, 1046, 784, 1046]); else jingle([392, 330, 262]);
    void st;
    showScreen('end');
  }
  function Storage_clear() { var st = storage(); if (st) Sv.clear(st); return st; }

  /* ---------- init ---------- */
  function init() {
    demo = makeDemo();
    buildCreate();
    $('btnNew').onclick = startCreate;
    $('btnContinue').onclick = function () {
      var st = storage(), s = st && Sv.load(st);
      if (!s) { toast('セーブデータがありません'); return; }
      G = s; enterMain();
      if (G.pendingEvent) showEvent();
    };
    $('btnSound').onclick = function () { setSound(!soundOn); };
    $('btnSnd2').onclick = function () { setSound(!soundOn); };
    $('btnBack').onclick = toTitle;
    $('btnStart').onclick = startGame;
    $('btnShuffleAll').onclick = regenMates;
    $('inBand').oninput = function (e) { cfg.bandName = e.target.value; };
    $('inName').oninput = function (e) { cfg.player.name = e.target.value; updateLineup(); };
    $('inPart').onchange = function (e) { cfg.player.part = e.target.value; updateLineup(); };
    $('colHair').oninput = function (e) { cfg.player.color.hair = e.target.value; };
    $('colSkin').oninput = function (e) { cfg.player.color.skin = e.target.value; };
    $('colOutfit').oninput = function (e) { cfg.player.color.outfit = e.target.value; };
    $('btnSave').onclick = function () { saveGame(false); };
    $('btnQuit').onclick = function () { saveGame(true); G = null; toTitle(); };
    $('btnAgain').onclick = function () { endScene = null; startCreate(); };
    $('btnToTitle').onclick = function () { endScene = null; G = null; toTitle(); };
    refreshTitle();
    if (!storage()) toast('このブラウザではセーブが使えません。保存なしで遊べます');
    requestAnimationFrame(loop);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
