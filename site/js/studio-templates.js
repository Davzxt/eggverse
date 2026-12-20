/* Starter Nests for Eggverse Studio. Each returns fresh project data { parts, scripts, settings }. */
(function (G) {
  'use strict';
  function P(name, x, y, z, w, h, d, c, o) { var p = { name: name, x: x, y: y, z: z, w: w, h: h, d: d, c: c }; if (o) for (var k in o) p[k] = o[k]; return p; }
  var T = [
    {
      id: 'baseplate', name: 'Baseplate', color: '#4b974b', desc: 'An empty studded plate. Build anything.',
      make: function () {
        return { parts: [P('Baseplate', -64, -1, -64, 128, 1, 128, '#4b974b'), P('Spawn', -4, 0, -4, 8, 1, 8, '#a3a2a5', { spawn: 1 })],
          scripts: [{ name: 'Main', source: '-- Welcome to Eggverse Studio!\n-- This script runs when someone plays your Nest.\n\nplayers.added:connect(function(player)\n  player:message("Welcome, " .. player.name .. "!")\nend)\n' }],
          settings: { sky: 'day', maxPlayers: 12, tools: [] } };
      }
    },
    {
      id: 'obby', name: 'Obby', color: '#f06414', desc: 'Jump across platforms over lava, with checkpoints and a timer.',
      make: function () {
        var parts = [P('Floor', -40, -1, -20, 80, 1, 160, '#2b2b2e'), P('Lava', -30, 0, 10, 60, .6, 120, '#ff4a1c', { lava: 1 }), P('Spawn', -6, 0, -16, 12, 1, 14, '#a3a2a5', { spawn: 1 })];
        var cols = ['#f5cd30', '#8b6fc9', '#0d69ac', '#f2f0e6', '#4b974b', '#ff7fb0'], x = 0, y = 1, z = 4;
        for (var i = 0; i < 14; i++) {
          z += 7; x = ((i * 37) % 21) - 10; y = 1 + (i % 4);
          if (i === 6) { parts.push(P('Checkpoint', x - 4, y - 1, z, 8, 1, 6, '#a3a2a5', { checkpoint: 1 })); z += 3; continue; }
          parts.push(P(i === 9 ? 'Spinner' : 'Step', x - 2, y - 1, z, 4, 1, 4, cols[i % cols.length]));
        }
        parts.push(P('Finish', x - 5, y - 1, z + 9, 10, 1, 10, '#e8b923', { win: 1 }));
        return { parts: parts, scripts: [{ name: 'Timer', source: '-- Shows how long the run takes and saves your best time.\nplayers.added:connect(function(player)\n  if not player.isLocal then return end\n  local start = time()\n  local best = data.get(player, "best")\n  if best then player:setStat("Best", best) end\n  world.find("Finish").touched:connect(function(p)\n    if p ~= player then return end\n    local t = math.floor((time() - start) * 10) / 10\n    ui.announce("Finished in " .. t .. "s!", 4)\n    sound.play("win")\n    if not best or t < best then\n      best = t\n      data.set(player, "best", t)\n      player:setStat("Best", t)\n    end\n  end)\nend)\n' },
          { name: 'MovingStep', source: '-- Makes the step called "Spinner" slide left and right.\nlocal part = world.find("Spinner")\nlocal home = part.position\nlocal t = 0\nwhile true do\n  t = t + 0.05\n  part.position = home + vec(math.sin(t) * 6, 0, 0)\n  wait(0.05)\nend\n' }],
          settings: { sky: 'lava', maxPlayers: 16, tools: [] } };
      }
    },
    {
      id: 'coins', name: 'Coin Collector', color: '#e8b923', desc: 'Collect coins that come back after a while. Uses stats and saved data.',
      make: function () {
        var parts = [P('Grass', -60, -1, -60, 120, 1, 120, '#3f8f3a'), P('Spawn', -4, 0, -4, 8, 1, 8, '#e4cf8f', { spawn: 1 })];
        for (var i = 0; i < 16; i++) { var a = i / 16 * Math.PI * 2, r = 14 + (i % 3) * 10; parts.push(P('Coin', Math.round(Math.cos(a) * r), 1, Math.round(Math.sin(a) * r), 1, 1, 1, '#f5cd30', { noCollide: 1 })); }
        parts.push(P('Tower', 30, 0, 30, 6, 12, 6, '#a0703c'), P('Coin', 32, 13, 32, 1, 1, 1, '#f5cd30', { noCollide: 1 }));
        return { parts: parts, scripts: [{ name: 'Coins', source: '-- Touch a coin to collect it. Coins come back after 8 seconds.\nplayers.added:connect(function(player)\n  player:setStat("Coins", data.get(player, "coins") or 0)\nend)\n\nfor _, coin in ipairs(world.findAll("Coin")) do\n  coin.touched:connect(function(player)\n    if not coin.visible then return end\n    coin.visible = false\n    sound.play("coin")\n    local total = player:addStat("Coins", 1)\n    data.set(player, "coins", total)\n    wait(8)\n    coin.visible = true\n  end)\nend\n' }],
          settings: { sky: 'warm', maxPlayers: 12, tools: [] } };
      }
    },
    {
      id: 'hangout', name: 'Hangout', color: '#0d69ac', desc: 'A plaza with a fountain and a day/night cycle sign.',
      make: function () {
        var parts = [P('Ground', -60, -1, -60, 120, 1, 120, '#4b974b'), P('Plaza', -16, 0, -16, 32, .2, 32, '#a3a2a5', { spawn: 1, smooth: 1 }),
          P('FountainBase', -4, .2, -4, 8, 1.2, 8, '#a3a2a5'), P('Water', -3, .2, -3, 6, 1.1, 6, '#3b8fd6', { water: 1, smooth: 1 }), P('Pillar', -.5, 1.4, -.5, 1, 4, 1, '#f2f0e6'),
          P('Bench', 10, 0, -2, 2, 1, 6, '#a0703c'), P('Bench', -12, 0, -2, 2, 1, 6, '#a0703c'), P('Lamp', 12, 0, 12, 1, 8, 1, '#2b2b2e'), P('LampLight', 11, 8, 11, 3, 1, 3, '#fff6b0')];
        return { parts: parts, scripts: [{ name: 'Greeter', source: '-- Says hi when people chat "hello".\nplayers.chatted:connect(function(player, text)\n  if text:lower():find("hello") or text:lower():find("hi") then\n    ui.toast("The fountain waves at " .. player.name .. "!")\n  end\nend)\n\n-- The lamp blinks gently.\nlocal light = world.find("LampLight")\nevery(1.5, function()\n  light.color = light.color == "#fff6b0" and "#ffd65a" or "#fff6b0"\nend)\n' }],
          settings: { sky: 'day', maxPlayers: 24, tools: [] } };
      }
    }
  ];
  G.EggStudioTemplates = T;
})(window);
