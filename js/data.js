/* Game constants. No DOM access. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  BG.Data = {
    CONFIG: {
      maxWeek: 104,
      startMoney: 50000,
      startFans: 5,
      startChem: 30,
      weeklyExpense: 3000,
      labelExtraExpense: 2000,
      bankruptLine: -30000,
      snsCost: 2000,
      baitoPay: 12000,
      cdPress: 60000,
      cdPerCopy: 150,
      digitalCost: 20000,
      cdNet: 1000,
      digitalNet: 175,
      merchPrice: 2000,
      merchCost: 900,
      cdOptions: [100, 300, 1000, 3000],
      milestones: {
        m1: { attRatio: 0.8, fans: 60 },
        m2: { fans: 400, att: 300 },
        m3: { fans: 2000, fame: 50 },
        major: { sold: 30000, fame: 95, stage: 3 }
      },
      indie: { fans: 2500, fame: 60 },
      label: { fame: 35, fans: 300, advance: 500000 },
      rank: { S: 1200, A: 600, B: 250 },
      live: {
        perfectMs: 48, goodMs: 115, autoPenalty: 10, autoMaxRank: 'A', setMultMin: 0.7, setMultMax: 1.3,
        rank: { S: 0.82, A: 0.60, B: 0.40 },
        fresh: { playCost: 18, weeklyRecover: 3, staleBelow: 50, maxQualityLoss: 0.35 },
        hit: { threshold: 72, fade: 0.88, drawBonus: 0.08, drawCap: 0.2, boost: 0.25 },
        maxSongs: 40, eventChance: 0.5, fameScale: 0.6
      }
    },
    GENRES: [
      { id: 'rock', density: 1.0, sync: 0.1, name: 'ロック', desc: 'バランス型。クセがなく育てやすい。', cdMult: 1, snsMult: 1, liveMult: 1, skillMult: 1, fanMult: 1, priceMult: 1, qualityBonus: 0 },
      { id: 'punk', density: 1.1, sync: 0.15, name: 'パンク', desc: 'ファンが増えやすいがCDは売れにくい。ライブ向き。', cdMult: 0.9, snsMult: 1, liveMult: 1.05, skillMult: 1, fanMult: 1.25, priceMult: 1, qualityBonus: 0 },
      { id: 'pop', density: 0.95, sync: 0.05, name: 'ポップ', desc: 'CDがよく売れる。上達はゆっくり。', cdMult: 1.2, snsMult: 1, liveMult: 1, skillMult: 0.9, fanMult: 1, priceMult: 1, qualityBonus: 0 },
      { id: 'metal', density: 1.1, sync: 0.1, name: 'メタル', desc: 'ライブの動員が強いがSNSは苦手。', cdMult: 1, snsMult: 0.9, liveMult: 1.1, skillMult: 1, fanMult: 1, priceMult: 1, qualityBonus: 0 },
      { id: 'jazz', density: 1.0, sync: 0.25, name: 'ジャズ', desc: '曲の質が高く単価も高いが、ファンは増えにくい。', cdMult: 1, snsMult: 1, liveMult: 1, skillMult: 1, fanMult: 0.85, priceMult: 1.15, qualityBonus: 5 }
    ],
    /* vocal: counts as a vocalist. inst: instrument family (null = none).
       skillBonus: starting skill bonus. practice: practice gain multiplier. */
    PARTS: [
      { id: 'pv', name: 'ピンボーカル', vocal: true, inst: null, skillBonus: 3, practice: 1 },
      { id: 'gv', name: 'ギターボーカル', vocal: true, inst: 'gt', skillBonus: 0, practice: 1.08 },
      { id: 'bv', name: 'ベースボーカル', vocal: true, inst: 'ba', skillBonus: 0, practice: 1.08 },
      { id: 'kv', name: 'キーボードボーカル', vocal: true, inst: 'kb', skillBonus: 0, practice: 1.08 },
      { id: 'gt', name: 'ギター', vocal: false, inst: 'gt', skillBonus: 0, practice: 1 },
      { id: 'ba', name: 'ベース', vocal: false, inst: 'ba', skillBonus: 0, practice: 1 },
      { id: 'dr', name: 'ドラム', vocal: false, inst: 'dr', skillBonus: 0, practice: 1 },
      { id: 'kb', name: 'キーボード', vocal: false, inst: 'kb', skillBonus: 0, practice: 1 }
    ],
    SIZES: [4, 5, 6],
    /* Preset lineups. parts[0] is the player's part, the rest are bandmates. */
    PRESETS: [
      { size: 4, name: 'ボーカル+ギター+ベース+ドラム', parts: ['pv', 'gt', 'ba', 'dr'] },
      { size: 4, name: 'ギターボーカル+ベース+ドラム+キーボード', parts: ['gv', 'ba', 'dr', 'kb'] },
      { size: 5, name: 'ギターボーカル+ギター+ベース+ドラム+キーボード', parts: ['gv', 'gt', 'ba', 'dr', 'kb'] },
      { size: 5, name: 'ピンボーカル+ギター2+ベース+ドラム', parts: ['pv', 'gt', 'gt', 'ba', 'dr'] },
      { size: 6, name: 'ピンボーカル+ギター2+ベース+ドラム+キーボード', parts: ['pv', 'gt', 'gt', 'ba', 'dr', 'kb'] },
      { size: 6, name: 'ピン+ギターボーカル+ギター+ベース+ドラム+キーボード', parts: ['pv', 'gv', 'gt', 'ba', 'dr', 'kb'] }
    ],
    TRAITS: {
      hot: { name: '熱血', desc: '練習の伸び+20%。ただし気分が下がりやすい。', practice: 1.2, moodDrop: 2 },
      cool: { name: 'クール', desc: '気分が安定している。', practice: 1, stable: true },
      maker: { name: 'ムードメーカー', desc: 'バンド練習での仲の伸び+20%。', practice: 1, chem: 1.2 },
      whim: { name: '気まぐれ', desc: '気分の波が大きく、スキルの伸びにバラつきがある。', practice: 1, swing: true },
      diligent: { name: '努力家', desc: '個人練習の伸び+30%。', practice: 1, solo: 1.3 }
    },
    ACTIONS: [
      { id: 'solo', icon: '🎸', label: '個人練習', hint: '自分のスキルを上げる' },
      { id: 'band', icon: '🥁', label: 'バンド練習', hint: '全員のスキルと仲を上げる' },
      { id: 'write', icon: '📝', label: '曲作り', hint: '新曲を作る' },
      { id: 'live', icon: '🎤', label: 'ライブ', hint: '収入とファンを得る' },
      { id: 'sns', icon: '📱', label: 'SNS/宣伝', hint: 'ファン増加 (¥2,000)' },
      { id: 'baito', icon: '💴', label: 'バイト', hint: 'お金を稼ぐ' },
      { id: 'rest', icon: '🛌', label: '休む', hint: '体力と気分を回復' },
      { id: 'record', icon: '💿', label: 'レコーディング', hint: 'CD/配信をリリース' }
    ],
    VENUES: [
      { name: 'ライブハウス', cap: 80, price: 1500, fee: 10000, maxSongs: 3, lanes: 3, diff: 0.85, secPerSong: 20,
        audience: { label: '熱心な音楽ファン', tempo: { slow: 0.6, mid: 0.8, fast: 1.0 }, theme: { love: 0.6, youth: 0.9, rebel: 1.0, daily: 0.7, dream: 0.6 } } },
      { name: 'ホール', cap: 400, price: 2000, fee: 60000, maxSongs: 4, lanes: 3, diff: 1.0, secPerSong: 24,
        audience: { label: '幅広い世代', tempo: { slow: 0.9, mid: 1.0, fast: 0.6 }, theme: { love: 1.0, youth: 0.8, rebel: 0.5, daily: 0.9, dream: 0.8 } } },
      { name: 'フェス会場', cap: 3000, price: 2800, fee: 500000, maxSongs: 5, lanes: 4, diff: 1.15, secPerSong: 28,
        audience: { label: 'ノリ重視の若者', tempo: { slow: 0.5, mid: 0.8, fast: 1.0 }, theme: { love: 0.6, youth: 1.0, rebel: 0.9, daily: 0.5, dream: 0.8 } } },
      { name: 'ドーム', cap: 10000, price: 3500, fee: 1500000, maxSongs: 6, lanes: 4, diff: 1.3, secPerSong: 30,
        audience: { label: '全国の大観衆', tempo: { slow: 0.7, mid: 1.0, fast: 0.8 }, theme: { love: 1.0, youth: 0.9, rebel: 0.6, daily: 0.6, dream: 1.0 } } }
    ],
    TEMPOS: [
      { id: 'slow', name: 'スロー', bpm: [72, 92], energy: 0.3, density: 0.55, catchy: 0 },
      { id: 'mid', name: 'ミドル', bpm: [100, 125], energy: 0.6, density: 0.75, catchy: 3 },
      { id: 'fast', name: 'ファスト', bpm: [140, 175], energy: 0.9, density: 0.95, catchy: 1 }
    ],
    THEMES: [
      { id: 'love', name: '恋愛', energy: -0.05, pattern: 'step', catchy: 4,
        a: ['甘い', '切ない', '君だけの', '初恋の', '二人の', '震える', '触れた', '好きだよの'],
        b: ['ラブソング', '約束', 'キス', '体温', 'ハート', '手紙', '魔法', '夜景'] },
      { id: 'youth', name: '青春', energy: 0.05, pattern: 'run', catchy: 3,
        a: ['放課後の', '夏色の', '走り出す', '青い', '制服の', '駆け抜ける', '十七歳の', '夕焼けの'],
        b: ['スニーカー', 'グラウンド', '自転車', '花火', 'チャイム', 'ストライド', '屋上', 'ランナー'] },
      { id: 'rebel', name: '反抗', energy: 0.1, pattern: 'sync', catchy: 1,
        a: ['壊れた', '叫べ', '逆らう', '燃える', '黒い', '止まらない', '鎖を断つ', '狂った'],
        b: ['ノイズ', 'ロケット', 'ハイウェイ', 'バイオレット', 'リベリオン', 'サイレン', '革命', 'ブルース'] },
      { id: 'daily', name: '日常', energy: -0.1, pattern: 'steady', catchy: 2,
        a: ['いつもの', '朝焼けの', '雨上がりの', '眠れない', 'ありふれた', '帰り道の', '日曜日の', 'ゆるやかな'],
        b: ['コーヒー', '改札', 'ランチ', 'ベランダ', '散歩道', '日記', 'ため息', 'カーテン'] },
      { id: 'dream', name: '夢', energy: 0, pattern: 'stairs', catchy: 3,
        a: ['遠い', '光る', '終わらない', '果てしない', '透明な', '名前のない', '星降る', '目覚めの'],
        b: ['シグナル', 'ミラー', 'パレード', 'ステージ', '銀河', '翼', '地図', 'ドリーム'] }
    ],
    MILESTONES: [
      { id: 'm1', name: 'ライブハウス満員', desc: 'ライブハウスで8割以上埋めてファン60人以上' },
      { id: 'm2', name: 'ホール公演成功', desc: 'ホールで300人以上を集めファン400人以上' },
      { id: 'm3', name: 'フェス出演', desc: 'ファン2,000人以上かつ知名度50以上' },
      { id: 'm4', name: 'メジャーデビュー', desc: 'レーベル契約＋大ヒット(販売3万枚 or 知名度95)' }
    ],
    NAMES: ['ハル', 'ユウキ', 'ミナ', 'リク', 'サクラ', 'ケンタ', 'アヤ', 'ソウ', 'ナナ', 'タクミ', 'レン', 'ミオ', 'ダイ', 'ユイ', 'ショウ', 'カナ', 'トモ', 'ヒカル', 'マナ', 'ジン'],
    TITLE_A: ['青い', '夜明けの', '壊れた', '透明な', '最後の', '光る', 'ひとりの', '赤い', '真夏の', '終わらない', '名前のない', '雨上がりの'],
    TITLE_B: ['ロケット', 'ラブソング', 'ハイウェイ', 'スニーカー', 'ブルース', '花火', 'シグナル', 'ミラー', 'ランナー', 'パレード', '約束', 'ノイズ'],
    PALETTE: {
      hair: ['#2b2b2b', '#6b3b1f', '#d9a441', '#e8508a', '#4aa3ff', '#7be0a0', '#f2f2f2'],
      skin: ['#ffd9b8', '#f0b98d', '#c98b5a', '#8d5a3a'],
      outfit: ['#e63946', '#2a9d8f', '#f4a261', '#6a4cff', '#00b4d8', '#ff6fb5', '#333a4d']
    },
    ENDINGS: {
      major: { title: 'メジャーデビュー！', tone: 'good', text: 'レーベルとの契約が決まり、バンドはついにメジャーの舞台へ。小さなライブハウスで始めた夢が、全国に届く音になった。' },
      indie: { title: 'インディーズの伝説', tone: 'good', text: '大きな契約はなくても、あなたたちの音楽は多くのファンに愛された。「あのバンドを知っているか」と語り継がれる存在になった。' },
      breakup: { title: '解散', tone: 'bad', text: 'ステージで鳴り響いていた音は、もう揃わない。仲間との溝は埋まらず、バンドは静かに幕を下ろした。' },
      bankrupt: { title: '破産', tone: 'bad', text: '借金が膨らみ、機材も売り払うことになった。音楽を続ける余力は残っていなかった。' },
      normal: { title: 'ふつうのバンド', tone: 'normal', text: '大ブレイクはしなかったけれど、仲間と音を鳴らした2年間はかけがえのない思い出になった。これからも続けていこう。' }
    }
  };
})();




