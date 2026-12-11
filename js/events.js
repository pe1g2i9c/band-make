/* Random events. No DOM access. Logic is looked up lazily (BG.Logic) at call time. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var R = BG.RNG, D = BG.Data;

  function yen(n) { return '¥' + Math.round(n).toLocaleString('ja-JP'); }
  function allStamina(s, d) { s.members.forEach(function (m) { m.stamina -= d; }); }
  function allMood(s, d) { s.members.forEach(function (m) { m.mood += d; }); }
  function thisWeekLive(s) { return !!(s.lastLive && s.lastLive.week === s.week); }

  var LIST = [
    {
      id: 'conflict', title: 'メンバー衝突', gap: 6,
      weight: function (s) { return s.chemistry < 50 ? 4 : 2; },
      cond: function () { return true; },
      init: function (s) {
        var a = R.int(s, 0, s.members.length - 1), b = (a + R.int(s, 1, s.members.length - 1)) % s.members.length;
        return { a: a, b: b };
      },
      text: function (s, d) { return s.members[d.a].name + 'と' + s.members[d.b].name + 'が、曲の方向性をめぐって言い合いになった。'; },
      choices: [
        { label: 'とことん話し合う', hint: '仲+5 / 全員体力-5', apply: function (s) { s.chemistry += 5; allStamina(s, 5); return '腹を割って話し、少し絆が深まった。'; } },
        { label: '見なかったことにする', hint: '仲-10', apply: function (s) {
          s.chemistry -= 10; s.conflicts += 1;
          if (s.chemistry < 10 && s.conflicts >= 2) { s.forceEnding = 'breakup'; return '空気は最悪になり、メンバーの一人が脱退を告げた…。'; }
          return '気まずい空気が流れている。';
        } }
      ]
    },
    {
      id: 'viral', title: 'SNSがバズった！', gap: 8, weight: function () { return 2; },
      cond: function (s) { return s.fans >= 10; },
      text: function () { return 'ライブ動画が思わぬ形で拡散されている。通知が止まらない！'; },
      choices: [
        { label: 'この波に乗る', hint: 'ファン大幅増加 / 知名度+3', apply: function (s) {
          var f = Math.round(R.range(s, 50, 200)); s.fans += f; s.fame += 3; return 'ファンが' + f + '人増え、知名度も上がった！';
        } }
      ]
    },
    {
      id: 'equipment', title: '機材故障', gap: 8, weight: function () { return 2; },
      cond: function () { return true; },
      init: function (s) { return { cost: Math.round(R.range(s, 10000, 30000) / 1000) * 1000 }; },
      text: function (s, d) { return 'ギターアンプが突然壊れた。修理には' + yen(d.cost) + 'かかるらしい。'; },
      choices: [
        { label: '修理する', hint: function (s, d) { return '費用 ' + yen(d.cost); }, apply: function (s, d) { s.money -= d.cost; s.stats.totalExpense += d.cost; return yen(d.cost) + 'を払って修理した。'; } },
        { label: '壊れたまま使う', hint: '次のライブの出来が悪くなる', apply: function (s) { s.poorNextLive = true; return '次のライブは音が不安だ…。'; } }
      ]
    },
    {
      id: 'label', title: 'レーベルからのオファー', gap: 8, weight: function () { return 8; },
      cond: function (s) {
        var c = D.CONFIG.label;
        return s.fame >= c.fame && s.fans >= c.fans && !s.flags.labelOffer && !s.flags.indieRoute;
      },
      text: function () { return '音楽レーベルの担当者が接触してきた。「うちでメジャーを目指しませんか？」契約金として前金が出るが、毎週の事務所手数料もかかる。'; },
      choices: [
        { label: '契約を受ける', hint: '前金+¥500,000 / 毎週の支出+¥2,000 / CD売上+25%', apply: function (s) {
          s.flags.labelOffer = true; s.money += D.CONFIG.label.advance; s.stats.totalRevenue += D.CONFIG.label.advance; s.fame += 2;
          return '契約成立！前金' + yen(D.CONFIG.label.advance) + 'を受け取った。メジャーデビューが見えてきた。';
        } },
        { label: '断ってインディーズを貫く', hint: '知名度+3 (2回断るとインディー路線)', apply: function (s) {
          s.flags.declines += 1; s.fame += 3;
          if (s.flags.declines >= 2) { s.flags.indieRoute = true; return '「自分たちの音楽は自分たちで」。インディー路線を貫くことにした。'; }
          return '誘いは断った。自分たちの力でやってみせる。';
        } }
      ]
    },
    {
      id: 'street', title: '路上ライブのチャンス', gap: 6, weight: function () { return 2; },
      cond: function () { return true; },
      text: function () { return '駅前の広場が空いている。ゲリラで路上ライブをやってみる？'; },
      choices: [
        { label: 'やってみる', hint: 'ファン増加 / 全員体力-8', apply: function (s) {
          var f = Math.round(R.range(s, 10, 40) * (1 + s.fans / 800)); s.fans += f; s.fame += 0.5; allStamina(s, 8);
          return '路上ライブは大盛況。ファンが' + f + '人増えた！';
        } },
        { label: '見送る', hint: '', apply: function () { return '今日はやめておいた。'; } }
      ]
    },
    {
      id: 'sick', title: 'メンバーが体調不良', gap: 6, weight: function () { return 2; },
      cond: function () { return true; },
      init: function (s) { return { who: R.int(s, 0, s.members.length - 1) }; },
      text: function (s, d) { return s.members[d.who].name + 'が熱を出してしまった。'; },
      choices: [
        { label: 'ゆっくり休ませる', hint: '本人の体力-30 / 仲+2', apply: function (s, d) { s.members[d.who].stamina -= 30; s.chemistry += 2; return s.members[d.who].name + 'は寝込んだが、みんなの気遣いが嬉しかったようだ。'; } },
        { label: '薬を買って乗り切る', hint: '¥5,000 / 本人の体力-10', apply: function (s, d) { s.money -= 5000; s.stats.totalExpense += 5000; s.members[d.who].stamina -= 10; return '薬でなんとか持ち直した。'; } }
      ]
    },
    {
      id: 'rival', title: '対バンのお誘い', gap: 8, weight: function () { return 2; },
      cond: function (s) { return s.fans >= 30; },
      text: function () { return '他のバンドから対バンの誘いが来た。お客さんを分け合うチャンスだ。'; },
      choices: [
        { label: '受ける', hint: '遠征費¥3,000 / 全員体力-10 / ファン増加', apply: function (s) {
          var f = Math.round(10 + s.fans * 0.1); s.fans += f; s.fame += 1; allStamina(s, 10); s.money -= 3000; s.stats.totalExpense += 3000;
          return '対バンでファンが' + f + '人増えた。';
        } },
        { label: '断る', hint: '', apply: function () { return '今回は見送った。'; } }
      ]
    },
    {
      id: 'crisis', title: '解散の危機', gap: 4, weight: function () { return 10; },
      cond: function (s) { return s.chemistry < 15; },
      text: function () { return 'メンバーの間に深い溝ができている。このままでは解散してしまうかもしれない…。'; },
      choices: [
        { label: '全員で集まって話す', hint: '仲+10 / ¥5,000 / 全員体力-10', apply: function (s) { s.chemistry += 10; s.money -= 5000; s.stats.totalExpense += 5000; allStamina(s, 10); return '朝まで語り合い、もう一度やろうと誓った。'; } },
        { label: '何もしない', hint: '仲-5', apply: function (s) {
          s.chemistry -= 5; s.conflicts += 1;
          if (s.conflicts >= 2) { s.forceEnding = 'breakup'; return 'とうとう、メンバーが「もう無理だ」と言い残して去っていった…。'; }
          return '誰も口を開かなかった。';
        } }
      ]
    },
    {
      id: 'windfall', title: '臨時収入', gap: 10, weight: function () { return 1.5; },
      cond: function () { return true; },
      text: function () { return '親戚から「応援している」とお小遣いが届いた。'; },
      choices: [
        { label: 'ありがたく受け取る', hint: '', apply: function (s) { var m = Math.round(R.range(s, 10000, 30000) / 1000) * 1000; s.money += m; s.stats.totalRevenue += m; return yen(m) + 'をもらった。'; } }
      ]
    },
    {
      id: 'inspire', title: 'ひらめき', gap: 6, weight: function () { return 2; },
      cond: function (s) { return s.songs.length < 30; },
      text: function () { return '帰り道、突然メロディが降ってきた！'; },
      choices: [
        { label: '急いで曲にする', hint: '新曲が1曲増える / 体力-5', apply: function (s) {
          var avg = BG.Logic.avgSkill(s);
          var q = Math.max(5, Math.min(100, 25 + avg * 0.5 + R.range(s, 0, 15) + BG.Logic.genreOf(s).qualityBonus));
          var song = BG.Logic.addSong(s, q); s.members[0].stamina -= 5;
          return '新曲「' + song.title + '」(質' + Math.round(q) + ')が完成した！';
        } },
        { label: 'メモだけ残す', hint: '', apply: function () { return 'メロディは忘れてしまった…。'; } }
      ]
    },
    {
      id: 'letter', title: 'ファンレター', gap: 8, weight: function () { return 2; },
      cond: function (s) { return s.fans >= 20; },
      text: function () { return 'ライブ会場で、手書きのファンレターを受け取った。'; },
      choices: [
        { label: 'みんなで読む', hint: '全員の気分+8 / ファン+5', apply: function (s) { allMood(s, 8); s.fans += 5; return '胸が熱くなった。もっと頑張ろう！'; } }
      ]
    },
    {
      id: 'magazine', title: '音楽雑誌の取材', gap: 10, weight: function () { return 1.5; },
      cond: function (s) { return s.fans >= 100 && s.fame >= 10; },
      text: function () { return '地元の音楽雑誌から取材の依頼。広告枠も買えるらしい。'; },
      choices: [
        { label: '広告枠も買う', hint: '¥10,000 / 知名度+3 / ファン+60', apply: function (s) { s.money -= 10000; s.stats.totalExpense += 10000; s.fame += 3; s.fans += 60; return '大きく紹介され、反響があった！'; } },
        { label: '普通に取材を受ける', hint: '知名度+1 / ファン+20', apply: function (s) { s.fame += 1; s.fans += 20; return '小さな記事が載った。'; } }
      ]
    },
    {
      id: 'encore', title: 'アンコール！', gap: 6, weight: function () { return 6; },
      cond: function (s) { return thisWeekLive(s) && (s.lastLive.rank === 'S' || s.lastLive.rank === 'A'); },
      text: function () { return '客席からアンコールの声が鳴りやまない！'; },
      choices: [
        { label: 'もう1曲やる', hint: '全員体力-10 / ファン増加 / 気分+5', apply: function (s) {
          var f = Math.round(8 + s.fans * 0.04); s.fans += f; s.fame += 0.5; allStamina(s, 10); allMood(s, 5);
          return 'アンコールは大盛り上がり。ファンが' + f + '人増えた！';
        } },
        { label: '余韻を残して終わる', hint: '', apply: function () { return '潔く幕を下ろした。'; } }
      ]
    },
    {
      id: 'scout', title: '関係者の目に留まった', gap: 10, weight: function () { return 4; },
      cond: function (s) { return thisWeekLive(s) && (s.lastLive.rank === 'S' || s.lastLive.rank === 'A') && s.lastLive.venue >= 1; },
      text: function () { return '客席にいた音楽関係者が名刺を渡してきた。「いいステージでした」'; },
      choices: [
        { label: '挨拶してつながりを作る', hint: '知名度+3 / ファン+10', apply: function (s) { s.fame += 3; s.fans += 10; return '業界での名前が少し知られるようになった。'; } },
        { label: '丁寧にお礼だけ伝える', hint: '知名度+1', apply: function (s) { s.fame += 1; return '名刺を大事にしまった。'; } }
      ]
    },
    {
      id: 'trouble', title: '本番でトラブル', gap: 6, weight: function () { return 6; },
      cond: function (s) { return thisWeekLive(s) && s.lastLive.rank === 'C'; },
      init: function (s) { return { cost: Math.round(R.range(s, 5000, 15000) / 1000) * 1000 }; },
      text: function (s, d) { return 'ライブ中にマイクが不調になり、演奏もバラバラだった。機材を見直すには' + yen(d.cost) + 'かかりそうだ。'; },
      choices: [
        { label: '機材を見直す', hint: function (s, d) { return '費用 ' + yen(d.cost) + ' / 仲+2'; }, apply: function (s, d) { s.money -= d.cost; s.stats.totalExpense += d.cost; s.chemistry += 2; return '機材を整備して、次こそはと気持ちを切り替えた。'; } },
        { label: '気にしない', hint: '仲-3', apply: function (s) { s.chemistry -= 3; return 'ギスギスした空気のまま、その日は解散した。'; } }
      ]
    },
    {
      id: 'singalong', title: '客席の大合唱', gap: 6, weight: function () { return 6; },
      cond: function (s) { return thisWeekLive(s) && s.lastLive.hitPlayed && s.lastLive.rank !== 'C'; },
      text: function () { return 'ヒット曲のサビで、客席が一斉に歌い出した！'; },
      choices: [
        { label: 'マイクを客席に向ける', hint: 'ファン増加 / 全員の気分+8', apply: function (s) {
          var f = Math.round(15 + s.fans * 0.05); s.fans += f; s.fame += 1; allMood(s, 8);
          return '会場が一つになった。ファンが' + f + '人増えた！';
        } }
      ]
    },
    {
      id: 'rent', title: 'スタジオ料金の値上げ', gap: 12, weight: function () { return 1; },
      cond: function () { return true; },
      text: function () { return 'いつも使っている練習スタジオが料金を改定した。'; },
      choices: [
        { label: '仕方ない', hint: '¥10,000', apply: function (s) { s.money -= 10000; s.stats.totalExpense += 10000; return '追加で¥10,000を払った。'; } }
      ]
    }
  ];

  var Events = {
    list: LIST,
    byId: function (id) { for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i]; return null; },
    roll: function (s) {
      var chance = s.lastLive && s.lastLive.week === s.week ? D.CONFIG.live.eventChance : 0.35;
      if (!R.chance(s, chance)) return null;
      var pool = [], total = 0;
      LIST.forEach(function (e) {
        var last = s.eventLast[e.id];
        if (last !== undefined && s.week - last < (e.gap || 6)) return;
        if (!e.cond(s)) return;
        var w = typeof e.weight === 'function' ? e.weight(s) : e.weight;
        pool.push([e, w]); total += w;
      });
      if (!pool.length) return null;
      var r = R.next(s) * total, pick = pool[pool.length - 1][0];
      for (var i = 0; i < pool.length; i++) { r -= pool[i][1]; if (r <= 0) { pick = pool[i][0]; break; } }
      s.eventLast[pick.id] = s.week;
      s.pendingEvent = { id: pick.id, data: pick.init ? pick.init(s) : {} };
      return s.pendingEvent;
    },
    describe: function (s) {
      var p = s.pendingEvent, e = Events.byId(p.id);
      return {
        title: e.title, text: e.text(s, p.data),
        choices: e.choices.map(function (c) { return { label: c.label, hint: typeof c.hint === 'function' ? c.hint(s, p.data) : (c.hint || '') }; })
      };
    },
    apply: function (s, idx) {
      var p = s.pendingEvent, e = Events.byId(p.id);
      var c = e.choices[idx] || e.choices[0];
      return c.apply(s, p.data);
    }
  };
  BG.Events = Events;
})();
