'use strict';
const assert = require('node:assert/strict');
global.window = global.self = global;
const fengari = require('../../site/vendor/fengari-web.js');
require('../../site/js/lua-roblox.js');
const ops = [];
const runtime = require('../../site/js/lua-core.js').create(fengari, batch=>ops.push(...batch), {budget:2000000});
const tree = [{c:'StarterPack',n:'StarterPack',p:-1}];
for(let i=0;i<12;i++){
  const p = tree.length;
  tree.push({c:'Tool',n:'Rod'+i,p:0},{c:'Part',n:'Handle',p,g:{x:0,y:0,z:0,w:1,h:2,d:1,c:'#abcdef',shape:'mesh',mesh:'mesh_1'}},
    {c:'SpecialMesh',n:'Mesh',p:p+1,a:{meshId:'rbxassetid://12345'}},{c:'LocalScript',n:'Use',p});
}
const scripts=[{name:'Use',node:4,cls:'LocalScript',source:'local t=script.Parent; t.Activated:Connect(function() print(t.Handle.Mesh.MeshId) end)'}];
function send(m){
  runtime.dispatch(m);
  runtime.dispatch({t:'tick',dt:.02,players:[]});
  for(const o of ops) assert.notEqual(o.op,'error',o.text);
}
send({t:'init',tree,scripts,parts:[],players:[{id:'me',name:'Tester',isMe:true,x:0,y:0,z:0}]});
const gear=()=>ops.filter(o=>o.op==='gear').at(-1).tools;
const ids=gear().map(o=>o.id);
assert.equal(ids.length,12);
send({t:'equip',id:ids[0]});
assert.deepEqual(gear().map(o=>o.id),ids);
assert.equal(ops.find(o=>o.op==='held').model[0].mesh,'mesh_1');
send({t:'act',id:ids[0],down:true});
assert(ops.some(o=>o.text==='rbxassetid://12345'),JSON.stringify(ops.slice(-2)).slice(-350));
send({t:'run',name:'Drop copy',source:'game.Players.LocalPlayer.Character.Rod0.Handle:Clone().Parent = workspace'});
assert(ops.some(o=>o.op==='new' && o.part.shape==='mesh' && o.part.mesh==='mesh_1'));
console.log('Tools passed');

// A small original place in XML, including a mesh used only by a tool.
global.DOMParser = require('@xmldom/xmldom').DOMParser;
const item = (cls, name, props='', children='') =>
  `<Item class="${cls}"><Properties><string name="Name">${name}</string>${props}</Properties>${children}</Item>`;
const value = (name,v) => item('StringValue',name,`<string name="Value">${v}</string>`);
const geometry = '<CoordinateFrame name="CFrame"><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame><Vector3 name="size"><X>1</X><Y>2</Y><Z>1</Z></Vector3>';
const meshes = item('Folder','EggverseMeshes','',item('Folder','Rod','',
  value('Id','rbxassetid://12345')+value('1','EGM1;3;1;0,0,0,1,0,0,0,1,0;0,1,2')));
const hold = item('ProximityPrompt','Ring','<float name="HoldDuration">0.5</float><token name="KeyboardKeyCode">102</token>');
const pad = item('Part','Pad',geometry,item('ClickDetector','Detector','<float name="MaxActivationDistance">8</float>')+hold);
const pack = item('StarterPack','StarterPack','',item('Tool','Rod','',item('Part','Handle',geometry,
  item('SpecialMesh','Mesh','<Content name="MeshContent"><url>rbxassetid://12345</url></Content>'))));
const gui = item('StarterGui','StarterGui','',item('ScreenGui','Screen','',item('Folder','Wrapper','',
  item('TextButton','Go','<string name="Text">Go</string><int name="LayoutOrder">4</int>'))));
const source = `
local p = game.Players.LocalPlayer
local h = p.Character.Humanoid
assert(h.WalkSpeed==21 and h.JumpPower==58 and workspace.Gravity==120)
h.Jumping:Connect(function(active) if active then print("jumped") end end)
workspace.Gravity=87
h.Jump=true
workspace.Pad.Ring.Triggered:Connect(function() print("ring") end)
workspace.Pad.Ring.PromptButtonHoldEnded:Connect(function() print("released") end)
h.HealthChanged:Connect(function(v) print("hp"..math.floor(v)) end)
h.MoveToFinished:Connect(function(v) print("done"..tostring(v)) end)
workspace.Pad.Detector.RightMouseClick:Connect(function() print("right") end)
p.PlayerGui.Screen.Wrapper.Go.Activated:Connect(function() h:MoveTo(Vector3.new(6,0,8)) end)`;
const playerScripts = item('StarterPlayer','StarterPlayer','<float name="CharacterWalkSpeed">21</float><float name="CharacterJumpPower">58</float>',item('StarterPlayerScripts','StarterPlayerScripts','',
  item('LocalScript','Interact','<ProtectedString name="Source">'+source+'</ProtectedString>')));
const xml = '<roblox version="4">'+item('Workspace','Workspace','<float name="Gravity">120</float>',pad+meshes)+pack+gui+playerScripts+'</roblox>';
const data = require('../../site/js/rbx-import.js').convert(Buffer.from(xml),'fixture.rbxlx').data;
assert.equal(data.tree.find(n=>n.c==='SpecialMesh').a.meshId,'rbxassetid://12345');
assert(!data.tree.find(n=>n.n==='Handle').g.mesh && data.tree.some(n=>n.a && n.a.mt)); // a mesh changes the look of its part, never its size
const events=[];
const engine = require('../../site/js/lua-core.js').create(fengari,b=>events.push(...b),{budget:2000000});
const tester={id:'me',name:'Tester',isMe:true,x:0,y:0,z:0,health:100};
function step(msg){
  engine.dispatch(msg);
  engine.dispatch({t:'tick',players:[tester],dt:.05});
  for(const ev of events) assert.notEqual(ev.op,'error',ev.text);
}
step({...data,t:'init',parts:data.parts.map((p,i)=>({...p,id:i+1})),players:[tester]});
assert(events.some(o=>o.op==='gravity' && o.value===87));
assert(events.some(o=>o.cmd==='jumpNow'));
tester.airborne=true;
tester.vy=30;
const pr=events.find(o=>o.op==='prompt');
assert.equal(pr.key,'F');
assert.equal(pr.hold,.5);
for(const phase of ['begin','cancel','begin','held','release']) step({t:'prompt',id:pr.id,phase});
assert.equal(events.filter(o=>o.text==='ring').length,1);
assert.equal(events.filter(o=>o.text==='released').length,2);
const button = events.filter(o=>o.op==='gui').at(-1).nodes.find(n=>n.c==='TextButton');
assert.equal(button.v.LayoutOrder,4);
step({t:'gui',id:button.id,ev:'click'});
assert(events.some(o=>o.cmd==='moveTo' && o.x===6 && o.z===8));
tester.health=75;
step({t:'arrived',success:true});
step({t:'click',event:'RightMouseClick',pid:1,distance:10});
step({t:'click',event:'RightMouseClick',pid:1,distance:5});
for(const text of ['right','hp75','donetrue','jumped']) assert.equal(events.filter(o=>o.text===text).length,1,text);
console.log('XML conversion, GUI, Humanoid and ClickDetector passed');

// Loading runs through the first yield. Modules stay lazy and event handlers stay active.
require('../../site/js/lua.js');
const legacy = EggLua.luau(`
export type Options = {
  value: boolean?,
  handler: () -> ()
}
local settings = {} :: Options
local function test(callback: (() -> ())): (boolean, boolean)
  local v = if true then false else true
  for key: string, entry: {[string]: any} in pairs({}) do print(key) end
  return v, if true then false else true
end
local a,b=test()
assert(a == false and b == false)
local folder = Instance.new("Folder")
local child = Instance.new("Folder", folder)
child.Name = "Child"
local ref = Instance.new("ObjectValue", folder)
ref.Value = child
local copy = folder:Clone()
assert(copy.ObjectValue.Value == copy.Child and copy.Child ~= child)
script.Parent.Selected:connect(function(mouse) assert(mouse.Move) print("selected") end)
script.Parent.Deselected:connect(function() print("deselected") end)
print("initialized")
while true do task.wait() end
`);
const stages=[], batches=[];
const vm=require('../../site/js/lua-core.js').create(fengari, batch=>batches.push(...batch), {
  progress: msg=>stages.push(msg)
});
const initError=vm.dispatch({t:'init',tree:[
  {c:'StarterPack',n:'StarterPack',p:-1},{c:'HopperBin',n:'Legacy',p:0},
  {c:'LocalScript',n:'Use',p:1},{c:'ModuleScript',n:'Later',p:1}
],scripts:[{name:'Use',node:2,source:legacy},{name:'Later',node:3,source:'error("lazy")'}],
players:[{id:'me',name:'Tester',isMe:true,x:0,y:0,z:0}],parts:[]});
assert.equal(initError,undefined);
assert.equal(stages.at(-1),'Starting scripts…');
assert.deepEqual(batches.filter(o=>o.op==='error'),[]);
assert(batches.some(o=>o.text==='initialized'));
vm.dispatch({t:'equip',id:batches.find(o=>o.op==='gear').tools[0].id});
vm.dispatch({t:'equip',id:0});
for(const text of ['selected','deselected']) assert(batches.some(o=>o.text===text),text);
const surface=item('SurfaceGui','Sign','',item('Script','Child','<ProtectedString name="Source">print(1)</ProtectedString>'));
const sign=EggRbx.convert(new TextEncoder().encode('<roblox version="4">'+item('Workspace','Workspace','',pad+surface)+'</roblox>'),'Sign.rbxlx').data;
assert.equal(sign.tree[sign.tree[sign.scripts[0].node].p].c,'SurfaceGui');
console.log('Startup, Luau annotations, clone references and legacy gear passed');
