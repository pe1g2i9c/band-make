/* Seeded RNG (mulberry32) operating on state.rngSeed. No DOM access. */
(function () {
  var BG = (globalThis.BG = globalThis.BG || {});
  var R = {
    next: function (s) {
      s.rngSeed = (s.rngSeed + 0x6d2b79f5) | 0;
      var t = s.rngSeed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range: function (s, a, b) { return a + R.next(s) * (b - a); },
    int: function (s, a, b) { return Math.floor(R.range(s, a, b + 1)); },
    chance: function (s, p) { return R.next(s) < p; },
    pick: function (s, arr) { return arr[Math.floor(R.next(s) * arr.length)]; },
    shuffle: function (s, arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(R.next(s) * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
  };
  BG.RNG = R;
})();
