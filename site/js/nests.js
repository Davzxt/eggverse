/* Eggverse Nests (games). Each nest builds its own world out of boxes. All maps are original. */
(function (G) {
  'use strict';
  var hex = G.ShellEngine.hex;
  var PAL = {
    white: '#f2f0e6', yolk: '#f5a623', red: '#c4281c', yellow: '#f5cd30', green: '#4b974b', grass: '#3f8f3a', blue: '#0d69ac',
    lav: '#8b6fc9', brown: '#a0703c', dark: '#5e3d22', stone: '#a3a2a5', char: '#2b2b2e', sand: '#e4cf8f', teal: '#1fa39a',
    pink: '#ff7fb0', leaf: '#2f7d32', road: '#55575c', water: '#3b8fd6', gold: '#e8b923', orange: '#f06414'
  };
  function W() {
    var boxes = [];
    function add(x, y, z, w, h, d, c, o) { var b = { x: x, y: y, z: z, w: w, h: h, d: d, c: hex(PAL[c] || c) }; if (o) for (var k in o) b[k] = o[k]; boxes.push(b); return b; }
    function tree(x, z, s) { s = s || 1; add(x - 1, 0, z - 1, 2, 6 * s, 2, 'brown', { smooth: 1 }); add(x - 3, 6 * s, z - 3, 6, 4, 6, 'leaf'); add(x - 2, 6 * s + 4, z - 2, 4, 2, 4, 'leaf'); }
    return { boxes: boxes, add: add, tree: tree };
  }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

  var SKIES = {
    day: { top: hex('#2f6cc0'), horizon: hex('#c4def5'), cloud: .5, ambient: .55, fogNear: 300, fogFar: 1200, ground: hex('#9cc7ef') },
    warm: { top: hex('#4a78c9'), horizon: hex('#ffd9a8'), cloud: .5, cloudColor: hex('#fff1e0'), ambient: .58, fogNear: 250, fogFar: 1000, sun: [.7, .45, .3] },
    storm: { top: hex('#232a3d'), horizon: hex('#6b7487'), cloud: .9, cloudColor: hex('#8a93a6'), ambient: .5, fogNear: 90, fogFar: 330, ground: hex('#4a5060') },
    night: { top: hex('#0b1030'), horizon: hex('#2a3566'), cloud: .3, cloudColor: hex('#3a4470'), ambient: .42, fogNear: 110, fogFar: 380, ground: hex('#1c2240'), sun: [.3, .8, .4] },
    lava: { top: hex('#2c3f73'), horizon: hex('#e5a07a'), cloud: .45, cloudColor: hex('#ffd2b8'), ambient: .56, fogNear: 220, fogFar: 900 }
  };

  var NESTS = [
    {
      id: 'sunny-plate', shot: { eye: [36, 20, 44], target: [6, 2, -4] }, name: 'Sunny Baseplate', color: '#3f8f3a', tag: 'Build', tools: ['build', 'paint', 'delete'],
      blurb: 'A huge studded baseplate and a pile of bricks. Build anything you want; your creation is saved.',
      sky: SKIES.day,
      build: function () {
        var w = W(); w.add(-128, -1, -128, 256, 1, 256, 'green', { base: 1 });
        w.add(-6, 0, -6, 12, 1, 12, 'stone', { spawn: 1, base: 1 });
        var cols = ['red', 'blue', 'yellow', 'green', 'white', 'yolk', 'lav'];
        for (var i = 0; i < 14; i++) w.add(16 + (i % 4) * 4, Math.floor(i / 4), -10, 4, 1, 2, cols[i % cols.length]);
        w.tree(-30, -24); w.tree(-40, 18, 1.3); w.tree(34, 30);
        return { boxes: w.boxes, spawn: [0, 1, 0] };
      }
    },
    {
      id: 'lava-leap', shot: { eye: [22, 26, -24], target: [0, 4, 50] }, name: 'Lava Leap', color: '#f06414', tag: 'Obby', tools: [], camYaw: Math.PI,
      blurb: 'Hop across floating bricks over bubbling lava. Checkpoints save your progress. Reach the golden block!',
      sky: SKIES.lava, reward: 60,
      build: function () {
        var w = W(), r = rng(7);
        w.add(-60, -1, -20, 120, 1, 240, 'char', { base: 1 });
        w.add(-30, 0, 6, 60, .6, 200, '#ff4a1c', { lava: 1, kill: 1, noPick: 1 });
        w.add(-8, 0, -14, 16, 1, 20, 'stone', { spawn: 1, base: 1 });
        var z = 2, x = 0, y = 1, cols = ['yellow', 'lav', 'blue', 'white', 'green', 'pink', 'teal'], stage = 0;
        for (var i = 0; i < 34; i++) {
          var size = i > 22 ? 3 : 4;
          z += 6 + Math.floor(r() * 2); x = Math.max(-18, Math.min(18, x + Math.round((r() - .5) * 12))); y = Math.max(1, Math.min(14, y + Math.round((r() - .35) * 3)));
          if (i % 9 === 8) { stage++; w.add(x - 4, y - 1, z, 8, 1, 6, 'stone', { checkpoint: stage }); w.add(x - .5, y, z + 2.5, 1, 4, 1, 'gold', { flag: 1, noPick: 1 }); z += 4; continue; }
          var moving = i > 12 && i % 5 === 0;
          w.add(x - size / 2, y - 1, z, size, 1, size, cols[i % cols.length], moving ? { mover: { ax: 0, amp: 6, speed: .9 + r() * .5, ox: x - size / 2 } } : null);
          if (i > 16 && i % 7 === 3) w.add(x - 1, y, z + size / 2 - .5, 2, 2, 1, '#ff4a1c', { lava: 1, kill: 1, noPick: 1 });
        }
        w.add(x - 5, y - 1, z + 8, 10, 1, 10, 'gold', { win: 1 });
        w.add(-30, 0, -20, 1, 30, 230, 'stone', { smooth: 1 }); w.add(29, 0, -20, 1, 30, 230, 'stone', { smooth: 1 });
        return { boxes: w.boxes, spawn: [0, 1, -6] };
      }
    },
    {
      id: 'egg-hunt', shot: { eye: [50, 34, 70], target: [0, 4, 0] }, name: 'Meadow Egg Hunt', color: '#f5cd30', tag: 'Hunt', tools: [], timer: 180,
      blurb: 'Painted eggs are hidden all over the green hills. Find as many as you can before the timer runs out.',
      sky: SKIES.warm, eggReward: 5,
      build: function () {
        var w = W(), r = rng(42);
        w.add(-160, -1, -160, 320, 1, 320, 'grass', { base: 1 });
        // terraced hills
        for (var h = 0; h < 9; h++) {
          var cx = Math.round((r() - .5) * 220), cz = Math.round((r() - .5) * 220), rad = 18 + Math.round(r() * 18), lv = 2 + Math.round(r() * 3);
          for (var k = 0; k < lv; k++) { var s = rad - k * 5; if (s < 4) break; w.add(cx - s, k * 2, cz - s, s * 2, 2, s * 2, k % 2 ? 'green' : 'grass'); }
        }
        for (var t = 0; t < 40; t++) w.tree(Math.round((r() - .5) * 280), Math.round((r() - .5) * 280), .8 + r() * .7);
        w.add(-6, 0, -6, 12, 1, 12, 'sand', { spawn: 1, base: 1 });
        // pond
        w.add(30, 0, 30, 24, .3, 18, 'water', { smooth: 1, noPick: 1 });
        // place eggs on top of whatever is at random spots
        var eggs = [], cols = ['#ff7fb0', '#3b9be0', '#f5cd30', '#8b6fc9', '#4bd18a', '#ff9a3d', '#e84a5f'];
        for (var e = 0; e < 30; e++) {
          var ex = Math.round((r() - .5) * 260), ez = Math.round((r() - .5) * 260), top = 0;
          w.boxes.forEach(function (b) { if (ex >= b.x && ex <= b.x + b.w && ez >= b.z && ez <= b.z + b.d && b.y + b.h > top && !b.lava && b.h < 30) top = b.y + b.h; });
          eggs.push({ p: [ex, top + .9, ez], c: hex(cols[e % cols.length]), pat: [1, 2, 4, 5][e % 4], patC: hex('#ffffff') });
        }
        return { boxes: w.boxes, spawn: [0, 1, 0], eggs: eggs };
      }
    },
    {
      id: 'sky-storm', shot: { eye: [52, 34, 64], target: [0, 2, 0] }, name: 'Survive the Sky', color: '#55627a', tag: 'Survival', tools: [],
      blurb: 'Every round something new falls from the stormy sky. Stay alive on the island to earn Crumbs.',
      sky: SKIES.storm, reward: 25, rounds: true,
      build: function () {
        var w = W(), r = rng(99);
        w.add(-200, -6, -200, 400, 1, 400, 'water', { smooth: 1, noPick: 1, kill: 1, water: 1 });
        w.add(-40, -5, -40, 80, 5, 80, 'sand', { base: 1 });
        w.add(-36, 0, -36, 72, 1, 72, 'grass', { base: 1 });
        w.add(-5, 1, -5, 10, 1, 10, 'stone', { spawn: 1, base: 1 });
        // houses for shelter
        [[-24, -24], [14, -26], [-26, 12], [16, 16]].forEach(function (p, i) {
          var c = ['red', 'blue', 'yolk', 'lav'][i];
          w.add(p[0], 1, p[1], 10, 6, 1, 'white'); w.add(p[0], 1, p[1] + 9, 3, 6, 1, 'white'); w.add(p[0] + 7, 1, p[1] + 9, 3, 6, 1, 'white');
          w.add(p[0], 1, p[1] + 1, 1, 6, 8, 'white'); w.add(p[0] + 9, 1, p[1] + 1, 1, 6, 8, 'white'); w.add(p[0] - 1, 7, p[1] - 1, 12, 1, 12, c);
        });
        w.tree(0, -30); w.tree(-30, 0); w.tree(30, 0, 1.2); w.tree(0, 30);
        return { boxes: w.boxes, spawn: [0, 2, 0] };
      }
    },
    {
      id: 'egg-town', shot: { eye: [44, 26, 52], target: [10, 6, -10] }, name: 'Yolkton Town', color: '#0d69ac', tag: 'Hangout', tools: [],
      blurb: 'A sunny little town with roads, shops and a fountain. Hang out, chat and show off your Eggo.',
      sky: SKIES.day,
      build: function () {
        var w = W(), r = rng(5);
        w.add(-150, -1, -150, 300, 1, 300, 'green', { base: 1 });
        w.add(-150, 0, -6, 300, .2, 12, 'road', { smooth: 1, base: 1 }); w.add(-6, 0, -150, 12, .2, 300, 'road', { smooth: 1, base: 1 });
        for (var i = -140; i < 140; i += 10) { w.add(i, .2, -.25, 5, .05, .5, 'yellow', { smooth: 1, noPick: 1 }); w.add(-.25, .2, i, .5, .05, 5, 'yellow', { smooth: 1, noPick: 1 }); }
        w.add(-10, .2, -10, 20, .1, 20, 'stone', { smooth: 1, spawn: 1, base: 1 });
        // fountain
        w.add(-4, .3, -4, 8, 1.2, 8, 'stone'); w.add(-3, .3, -3, 6, 1.1, 6, 'water', { smooth: 1 }); w.add(-.5, 1.3, -.5, 1, 4, 1, 'white'); w.add(-1.5, 5, -1.5, 3, .6, 3, 'white');
        // buildings along roads
        var cols = ['red', 'blue', 'yolk', 'lav', 'teal', 'white', 'pink', 'brown'];
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q, qi) {
          for (var k = 0; k < 4; k++) {
            var hgt = 8 + Math.round(r() * 22), bw = 14 + Math.round(r() * 6), bx = q[0] > 0 ? 16 + k * 28 : -16 - k * 28 - bw, bz = q[1] > 0 ? 14 : -14 - 16;
            var c = cols[Math.floor(r() * cols.length)];
            w.add(bx, 0, bz, bw, hgt, 16, c, { smooth: 1 });
            for (var fy = 3; fy < hgt - 2; fy += 5) for (var fx = bx + 2; fx < bx + bw - 3; fx += 5) w.add(fx, fy, q[1] > 0 ? bz - .2 : bz + 16, 3, 3, .2, '#bfe3ff', { smooth: 1, noPick: 1, windowPane: 1 });
            w.add(bx - .5, hgt, bz - .5, bw + 1, 1, 17, 'char');
          }
        });
        // Market stall faces the plaza. Keep the approach clear for touch players.
        w.add(8, 0, -13, 7, .3, 8, 'brown');
        var stall = w.add(9, .3, -12, 1.2, 2.5, 6, 'teal');
        [8.8, 14].forEach(function (x) {
          [-12.5,-6].forEach(function (z) { w.add(x,.3,z,.5,7,.5,'brown'); });
        });
        for (var s = 0; s < 8; s++) {
          var color = s%2 ? 'white' : 'red';
          w.add(7.5,7,-13+s,8,1,1,color);
          w.add(7.5,6.2,-13+s,.5,.8,1,color);
        }
        for (var t = 0; t < 22; t++) { var a = r() * Math.PI * 2, d = 60 + r() * 70; w.tree(Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d), .9 + r() * .5); }
        return { boxes: w.boxes, spawn: [0, 1.5, 6], stall: stall, signs: [{ p: [10, 8.6, -9], text: 'HATS' }] };
      }
    }
  ];

  G.EggNests = { list: NESTS, byId: function (id) { for (var i = 0; i < NESTS.length; i++) if (NESTS[i].id === id) return NESTS[i]; return null; }, SKIES: SKIES, PAL: PAL };
})(window);
