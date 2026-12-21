'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const game = fs.readFileSync(__dirname + '/../../site/js/game.js', 'utf8');
function section(start, end) {
  const i = game.indexOf(start), j = game.indexOf(end, i);
  assert(i >= 0 && j > i);
  return game.slice(i, j);
}
const code = section('function overlap(', '\n') +
  section('function doUndo()', '// egg toss projectiles') +
  section('var mode = { won:', 'function hazardsStep(');
function player(nest = {}) {
  const ctx = { nest, world: {}, boxes: [], undo: [], spawn: [], me: {}, actors: [],
    nearA: [], near: () => ctx.nearA, abox: () => ({x:0,y:0,z:0,w:1,h:1,d:1}),
    clearTimeout, status(){}, log(){}, toast(){}, sfx(){}, afterEdit(){}, hex:x=>x,
    performance: {now:()=>ctx.time}, time:0 };
  vm.runInNewContext(code, ctx);
  return ctx;
}
const a = player({id:'lava-leap'});
const block = {x:1,y:2,z:3,w:1,h:1,d:1}, other = {...block,x:5};
a.boxes.push(block, other);
a.undo.push({k:'add',b:block});
a.applyEdit({op:'del',at:[1,2,3]});
a.doUndo();
assert.deepEqual(a.boxes,[other], 'undo after remote deletion');
a.undo.push({k:'del',b:block});
a.boxes.push({...block});
a.doUndo();
assert.equal(a.boxes.length,2,'occupied position');
for (const checkpoint of [1,2,1]) {
  a.nearA = [{...block,x:0,y:0,z:0,checkpoint}];
  a.modeStep(.016);
}
assert.equal(a.spawn._cp,2);
console.log('Undo and checkpoint tests passed');
const first = player({rounds:true}), late = player({rounds:true});
first.syncClock({seed:1,elapsed:0});
late.syncClock({seed:1,elapsed:15100});
for(let ms=0;ms<=16000;ms+=20) {
  first.time=ms;
  first.roundsStep(.02);
  if(ms>=15100) {
    late.time=ms-15100;
    late.roundsStep(.02);
  }
}
assert.equal(first.mode.round.id,'bricks');
assert.equal(first.mode.roundT,late.mode.roundT);
assert.equal(JSON.stringify(first.mode.hazards.at(-1)),JSON.stringify(late.mode.hazards.at(-1)));
assert.equal(late.mode.alive,false);
const hunt=player({timer:180});
hunt.mode.eggs=[{got:true}];
hunt.syncClock({seed:2,elapsed:179000});
hunt.syncHunt();
assert.equal(hunt.mode.timer,1);
hunt.time=2000; hunt.syncHunt();
assert.equal(hunt.mode.timer,0);
hunt.time=9000; hunt.syncHunt();
assert.equal(hunt.mode.timer,180);
console.log('Room clocks passed');
