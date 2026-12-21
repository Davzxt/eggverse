/* Yolkton market, residents and fountain. Only loaded into a town session. */
(function (G) {
  'use strict';
  var M = G.ShellEngine.M,
    skies = G.EggNests.SKIES;
  function create(world, engine, store, sound, notify, changed) {
    var dialog = document.getElementById('market'),
      cards = document.getElementById('marketItems');
    var balance = document.getElementById('marketBalance'),
      note = document.getElementById('marketNote');
    var stock = ['hat_yolkcap', 'hat_straw', 'hat_party', 'hat_chick'];
    var prompt = { key: 'E', text: 'Browse hats', obj: 'Sunny’s stall', box: world.stall };
    var busy = false,
      chosen = null,
      lastSky = -1,
      lit = null;
    var windows = world.boxes.filter(function (b) {
      return b.windowPane;
    });
    function paint() {
      var profile = store.get();
      balance.textContent = profile.crumbs + ' Crumbs';
      Array.from(cards.children).forEach(function (card) {
        var item = card.item,
          button = card.querySelector('button');
        var owned = store.owns(item.id),
          wearing = profile.avatar.hat === item.id;
        button.textContent = wearing
          ? 'Remove'
          : owned
            ? 'Wear'
            : chosen === item.id
              ? 'Confirm · ' + item.price
              : 'Buy · ' + item.price;
        button.disabled = busy || (!owned && profile.crumbs < item.price);
      });
    }
    function select(item) {
      if (busy) return;
      if (!store.owns(item.id) && chosen !== item.id) {
        chosen = item.id;
        note.textContent = 'Spend ' + item.price + ' Crumbs on ' + item.name + '?';
        paint();
        return;
      }
      chosen = null;
      busy = true;
      paint();
      store
        .buy(item)
        .then(function () {
          store.equip(item);
          changed(store.get().avatar);
          sound('coin');
          note.textContent = (store.get().avatar.hat === item.id ? 'Wearing ' : 'Removed ') + item.name;
        })
        .catch(function (err) {
          note.textContent = err.message;
        })
        .finally(function () {
          busy = false;
          paint();
        });
    }
    function open(catalog) {
      if (dialog.open || !catalog) return;
      if (document.pointerLockElement) document.exitPointerLock();
      if (!cards.children.length)
        stock.forEach(function (id) {
          var item = catalog.byId[id],
            card = document.createElement('article');
          if (!item) return;
          card.item = item;
          var image = document.createElement('img'),
            name = document.createElement('b'),
            button = document.createElement('button');
          image.alt = '';
          image.src = G.Eggo.itemThumb(item, catalog, 128);
          name.textContent = item.name;
          button.onclick = function () {
            select(item);
          };
          card.append(image, name, button);
          cards.appendChild(card);
        });
      note.textContent = 'Choose a hat to try a new look.';
      chosen = null;
      paint();
      dialog.showModal();
      sound('click');
    }
    function mix(a, b, t) {
      return a.map(function (v, i) {
        return v + (b[i] - v) * t;
      });
    }
    function daylight(time) {
      var second = Math.floor(time * 4);
      if (second === lastSky) return;
      lastSky = second;
      var angle = (time * Math.PI) / 300,
        height = Math.cos(angle);
      var dark = height < 0,
        sky = dark ? skies.night : skies.day,
        t = Math.min(1, Math.abs(height) * 3);
      engine.setSky({
        top: mix(skies.warm.top, sky.top, t),
        horizon: mix(skies.warm.horizon, sky.horizon, t),
        ground: mix([0.89, 0.65, 0.44], sky.ground, t),
        cloud: skies.warm.cloud + (sky.cloud - skies.warm.cloud) * t,
        ambient: 0.49 + height * 0.13,
        sun: M.norm([Math.sin(angle), 0.22 + Math.abs(height), 0.35]),
        cloudColor: mix([1, 0.84, 0.68], dark ? [0.24, 0.29, 0.44] : [1, 1, 1], t),
      });
      if (lit === dark) return;
      lit = dark;
      windows.forEach(function (b, i) {
        b.c = dark ? (i % 3 ? [1, 0.78, 0.37] : [0.15, 0.2, 0.32]) : [0.75, 0.89, 1];
      });
      notify();
    }
    var people = ['hat_straw', 'hat_yolkcap', 'hat_party'].map(function (hat, i) {
      return {
        hat: hat,
        shell: 'shell_plain',
        face: 'face_smile',
        colors: {
          shell: '#fff4cf',
          torso: ['#169f92', '#cd563e', '#675bb9'][i],
          larm: '#fff4cf',
          rarm: '#fff4cf',
          lleg: '#304363',
          rleg: '#304363',
        },
      };
    });
    function draw(list, time, catalog) {
      if (!catalog) return;
      daylight(time);
      for (var i = 0; i < 16; i++) {
        var a = ((i % 4) * Math.PI) / 2,
          u = (time * 1.1 + Math.floor(i / 4) / 4) % 1;
        list.push({
          mesh: 'sphere',
          m: M.chain(
            M.T(Math.sin(a) * u * 2.8, 5.7 + 4 * u - 8.4 * u * u, Math.cos(a) * u * 2.8),
            M.S(0.32, 0.45, 0.32),
          ),
          c: [0.46, 0.83, 1],
          glow: 0.2,
        });
      }
      people.forEach(function (avatar, i) {
        // Walk the clear east and west sidewalks and pause at each end.
        var phase = (time + i * 7) % 24,
          going = phase < 12,
          progress = Math.min(1, (phase % 12) / 10);
        var z = (going ? progress : 1 - progress) * 70 - 35;
        var state =
          i === 0
            ? { p: [11, 0.3, -9], yaw: -Math.PI / 2, emote: time % 9 < 2 ? 'wave' : null }
            : {
                p: [i === 1 ? -9 : 7, 0.3, z],
                yaw: going ? 0 : Math.PI,
                walk: progress < 1 ? 1 : 0,
                phase: time * 7,
              };
        state.t = time + i;
        list.push.apply(list, G.Eggo.build(avatar, catalog, state));
      });
    }
    return {
      prompt: prompt,
      open: open,
      draw: draw,
      active: function () {
        return dialog.open;
      },
    };
  }
  G.EggTown = { create: create };
})(window);
