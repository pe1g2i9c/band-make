/* Save/load with injected storage. No DOM access. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var KEY = 'bandgame_save_v1';

  function num(x) { return typeof x === 'number' && isFinite(x); }
  function valid(s) {
    if (!s || typeof s !== 'object' || (s.v !== 1 && s.v !== 2)) return false;
    if (!Array.isArray(s.members) || s.members.length < 3 || s.members.length > 6) return false;
    var nums = ['rngSeed', 'week', 'maxWeek', 'chemistry', 'money', 'fans', 'fame', 'stage'];
    for (var i = 0; i < nums.length; i++) if (!num(s[nums[i]])) return false;
    for (var j = 0; j < s.members.length; j++) {
      var m = s.members[j];
      if (!m || !num(m.skill) || !num(m.stamina) || !num(m.mood) || !m.color || typeof m.name !== 'string') return false;
    }
    return !!(s.band && s.stats && Array.isArray(s.songs) && Array.isArray(s.releases) && s.flags && Array.isArray(s.log) && s.eventLast);
  }

  /* v1 -> v2, in place. Idempotent for v2 states. */
  function migrate(state) {
    if (!state || state.v === 2) return state;
    var genre = state.band && state.band.genre;
    state.songs = state.songs.map(function (x, i) { return BG.Songs.migrateSong(x, i, genre); });
    state.releases.forEach(function (r) {
      if (!Array.isArray(r.songIds)) r.songIds = [];
      if (r.hitStrength === undefined) r.hitStrength = 0;
      r.revealed = true;
    });
    state.songCounter = state.songs.length;
    state.setlist = [];
    state.lastLive = null;
    var st = state.stats;
    ['rhythmLives', 'fullCombos', 'sRanks', 'hits'].forEach(function (k) { if (st[k] === undefined) st[k] = 0; });
    state.v = 2;
    return state;
  }

  BG.Save = {
    KEY: KEY,
    migrate: migrate,
    save: function (storage, state) {
      try {
        storage.setItem(KEY, JSON.stringify({ v: 2, savedAt: Date.now(), state: state }));
        return true;
      } catch (e) { return false; }
    },
    load: function (storage) {
      try {
        var raw = storage.getItem(KEY);
        if (!raw) return null;
        var d = JSON.parse(raw);
        if (!d || !valid(d.state)) return null;
        // old saves: the single vocal part 'vo' became the pin vocal 'pv'
        d.state.members.forEach(function (m) { if (m.part === 'vo') m.part = 'pv'; });
        return BG.Save.migrate(d.state);
      } catch (e) { return null; }
    },
    clear: function (storage) { try { storage.removeItem(KEY); } catch (e) { /* ignore */ } },
    has: function (storage) { return BG.Save.load(storage) !== null; }
  };
})();
