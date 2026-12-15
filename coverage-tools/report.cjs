const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
process.chdir(require('node:path').resolve(__dirname,'..'));
const {createInstrumenter}=require('istanbul-lib-instrument');
const {createFileCoverage}=require('istanbul-lib-coverage');
const ts=require('typescript');
const html=fs.readFileSync('index.html','utf8');
assert.match(html,/<script[^>]+src="game.js"/);
const game=fs.readFileSync('game.ts','utf8');
const i=createInstrumenter({esModules:false,parserPlugins:['typescript']});
const code=ts.transpileModule(i.instrumentSync(game,'game.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const handlers=new Map, store=new Map, els=new Map;
class Element {
    constructor(ds={}) { this.dataset=ds; this.innerHTML=''; this.textContent=''; this.open=false; this.hiddenClasses=new Set();
        this.classList={toggle:(k,v)=>v?this.hiddenClasses.add(k):this.hiddenClasses.delete(k)}; }
    closest(s) {
        const k={'[data-action]':'action','[data-tile-index]':'tileIndex','dialog':'isDialog'}[s];
        assert.ok(k,'unexpected closest '+s);
        return this.dataset[k]===undefined?null:this;
    }
    showModal(){ assert.equal(this.open,false); this.open=true; }
    close(){ this.open=false; }
}
const doc={
    querySelector(id) {
        assert.match(id,/^#[\w-]+$/); const n=id.slice(1);
        const match=new RegExp('<(\\w+)[^>]*\\bid="'+n+'"').exec(html);
        assert.ok(match,'not in authored HTML '+id);
        if(!els.has(n)) els.set(n,new (match[1]==='dialog'?Dialog:Element));
        return els.get(n);
    },
    addEventListener(n,fn){assert.ok(!handlers.has(n));handlers.set(n,fn);}
};
class Dialog extends Element {}
const deferred=[];
const c=vm.createContext({setTimeout:fn=>deferred.push(fn),document:doc,Element,HTMLElement:Element,HTMLDialogElement:Dialog,
 localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});
vm.runInContext('Math.random=()=>0.25',c);
vm.runInContext(code,c,{timeout:3000}); handlers.get('DOMContentLoaded')();
const e=n=>els.get(n), log=(re)=>assert.match(e('log-list').innerHTML,re);
const click=d=>handlers.get('click')({target:new Element(d)});
const act=(action,extra={})=>click({action,...extra});
const key=(code,ds={})=>{let yes=false;handlers.get('keydown')({target:new Element(ds),code,preventDefault:()=>yes=true});return yes;};
const close=n=>e(n).close();
assert.match(e('map-title').textContent,/Town/);
handlers.get('click')({target:null}); click({});
act('journal'); assert.match(e('journal-content').innerHTML,/Windglass Lens/); close('journal-dialog');
act('new-game'); assert.match(e('class-choices').innerHTML,/Wayfarer/);
act('choose-class',{classId:'none'}); assert.equal(e('new-game-dialog').open,true);
act('choose-class',{classId:'wayfarer'}); assert.match(e('subtitle').textContent,/Wayfarer/);
act('rest'); assert.match(e('turn-label').textContent,/DAY 2/);
act('buy-supply'); log(/Bought Field Supply/);
act('sell-spare'); log(/Sold .* for 4 gold/);
act('return-town'); log(/Already in Greyglass Town/);
act('load'); assert.equal((e('save-slots').innerHTML.match(/disabled/g)||[]).length,3); close('save-dialog');
act('save'); act('save-slot',{slot:'1',intent:'save'}); log(/Saved to Save Slot 1/);
const [slot1]=store.keys(); const saved=JSON.parse(store.get(slot1)); assert.equal(saved.day,2);
store.set(slot1.slice(0,-1)+'2','not json');
store.set(slot1.slice(0,-1)+'3',JSON.stringify({data:123}));
act('load'); assert.equal((e('save-slots').innerHTML.match(/disabled/g)||[]).length,2); close('save-dialog');
act('enter-keep'); assert.match(e('map-title').textContent,/Floor 1/);
assert.match(e('dungeon-view').innerHTML,/data-tile-index/);
assert.equal(key('F5'),false); assert.equal(key('ArrowRight',{isDialog:true}),false);
for(const k of ['ArrowRight','ArrowDown','KeyA','KeyW','KeyS','KeyD']) assert.equal(key(k),true);
act('use-supply');
click({tileIndex:'0'});
act('return-town'); assert.match(e('map-title').textContent,/Town/);
act('new-game'); act('choose-class',{classId:'arcanist'}); assert.doesNotMatch(e('subtitle').textContent,/Wayfarer/);
act('load'); act('save-slot',{slot:'1',intent:'load'}); log(/Loaded Save Slot 1/);
assert.match(e('subtitle').textContent,/Wayfarer/); assert.match(e('turn-label').textContent,/DAY 2/);
const legacy={...saved,hero:saved.adventurer}; delete legacy.adventurer; legacy.day=4;
store.set(slot1.slice(0,-1)+'2',JSON.stringify(legacy));
act('load'); act('save-slot',{slot:'2',intent:'load'});
assert.match(e('turn-label').textContent,/DAY 4/); log(/Loaded Save Slot 2/);
// Save-state fixtures go through the public save-slot load action; they reuse generated terrain.
function take(slot='1'){act('save');act('save-slot',{slot,intent:'save'});return JSON.parse(store.get(slot1.slice(0,-1)+slot));}
function loadState(value,slot='3'){
  store.set(slot1.slice(0,-1)+slot,JSON.stringify(value));
  if(e('save-dialog').open) close('save-dialog');
  act('load');act('save-slot',{slot,intent:'load'});
  assert.equal(e('save-dialog').open,false);
}
function tile(x,y){ click({tileIndex:String(y*28+x)}); }
function cast(name){
  const inline=new RegExp('onclick="castSelfSpell\\(\\x27'+name+'\\x27\\)"').exec(e('spell-list').innerHTML);
  assert.ok(inline,'missing authored inline action '+name);
  vm.runInContext(inline[0].slice(9,-1),c,{timeout:1000});
}
act('enter-keep');
const floor=take(), fresh=()=>structuredClone(floor);
assert.equal(floor.floor,1);
const modified=fresh();
modified.dungeon.monsters=[];
const stops=Object.fromEntries(modified.dungeon.tiles
  .filter(t=>['door','trap','treasure','stairs'].includes(t.terrain)).map(t=>[t.terrain,t]));
function neighbor(game,t) {
  const tile=game.dungeon.tiles.find(x=>x.terrain==='floor'&&Math.abs(x.x-t.x)+Math.abs(x.y-t.y)===1);
  assert.ok(tile,'no floor adjacent to '+t.terrain);
  game.dungeon.player={x:tile.x,y:tile.y}; game.dungeon.tiles[t.y*28+t.x].visible=true;
}
function moveTo(game,t){assert.equal(key(t.x>game.dungeon.player.x?'ArrowRight':t.x<game.dungeon.player.x?'ArrowLeft':t.y>game.dungeon.player.y?'ArrowDown':'ArrowUp'),true);}
for(const k of ['door','trap','treasure','stairs']){
  const g=structuredClone(modified), t=stops[k]; neighbor(g,t); loadState(g); moveTo(g,t);
  const after=take();
  if(k==='door') { assert.deepEqual(after.dungeon.player,g.dungeon.player); log(/opened a swollen oak door/); }
  if(k==='trap') { assert.ok(after.adventurer.hp<g.adventurer.hp); log(/trap springs/); }
  if(k==='treasure') { assert.equal(after.adventurer.pack.length,g.adventurer.pack.length+1); log(/cache is empty/); }
  if(k==='stairs') { assert.equal(after.floor,2); log(/Descended to The Keep floor 2/); }
}
const fight=fresh();
const guard=fight.dungeon.monsters[0]; guard.x=5; guard.y=4; guard.hp=1;
fight.dungeon.monsters=[guard]; fight.adventurer.attack=12;
loadState(fight); tile(5,4); log(/collapses into bright grit/); assert.equal(take().dungeon.monsters.length,0);
const miss=structuredClone(fight); miss.adventurer.attack=1;
loadState(miss); assert.equal(key('ArrowRight'),true); log(/missed .*/); assert.equal(take().dungeon.monsters[0].hp,1);
const ranged=fresh(); const target=ranged.dungeon.monsters[0]; target.x=6; target.y=4; target.hp=1;
ranged.dungeon.monsters=[target]; ranged.adventurer.mana=ranged.adventurer.maxMana;
loadState(ranged); act('select-spell',{spellId:'spark'}); tile(6,4); log(/Spark burns/);
const burnt=take(); assert.equal(burnt.dungeon.monsters.length,0); assert.ok(burnt.adventurer.mana<ranged.adventurer.mana);
loadState(ranged); act('select-spell',{spellId:'glassbind'}); tile(6,4); log(/bound in glass/);
assert.ok(take().dungeon.monsters[0].rooted>0);
loadState(modified); act('select-spell',{spellId:'spark'}); tile(6,4); log(/Spark needs/);
act('select-spell',{spellId:'glassbind'}); tile(6,4); log(/Glassbind needs/);
for(const [spell,msg] of [['mend',/Mend restores/],['ward',/Ward raises/],['reveal',/Reveal sketches/],['blink',/Blink snaps/]]){
  const g=structuredClone(modified); g.adventurer.hp=12; g.adventurer.mana=g.adventurer.maxMana;
  g.dungeon.player={x:5,y:4}; loadState(g); cast(spell); log(msg);
  const after=take(); assert.ok(after.adventurer.mana<g.adventurer.mana);
  if(spell==='mend') assert.ok(after.adventurer.hp>g.adventurer.hp);
  if(spell==='ward') assert.ok(after.wardTurns>0);
  if(spell==='blink') assert.deepEqual(after.dungeon.player,{x:4,y:4});
}

// A completed charter is persistent; re-entering cannot start another run.
const lastFloor=fresh();
lastFloor.floor=4;
lastFloor.dungeon.monsters=[];
const lens=lastFloor.dungeon.tiles.find(t=>t.terrain==='floor' && t.x===5 && t.y===4);
assert.ok(lens);
lens.terrain='lens';
lastFloor.dungeon.player={x:4,y:4};
loadState(lastFloor); assert.equal(key('ArrowRight'),true);
log(/Recovered the Windglass Lens/); assert.ok(take().hasLens);
act('return-town'); log(/Victory/); assert.equal(take().won,true);
act('enter-keep'); log(/Windglass Lens is safe/); assert.match(e('map-title').textContent,/Town/);
const penniless={...saved,adventurer:{...saved.adventurer,gold:0,pack:[]}};
loadState(penniless); act('buy-supply'); log(/Not enough gold/); act('sell-spare'); log(/No spare Pack/);
act('use-supply'); log(/No Field Supply/);
const full={...saved,adventurer:{...saved.adventurer,gold:99,packLimit:1,pack:['Field Supply']}};
loadState(full); act('buy-supply'); log(/Pack is full/);
const emptyMana=fresh(); emptyMana.adventurer.mana=0;
loadState(emptyMana); cast('mend'); log(/Not enough mana for Mend/);
act('select-spell',{spellId:'spark'}); tile(6,4); log(/Not enough mana for Spark/);
act('select-spell',{spellId:'spark'}); act('select-spell',{spellId:'spark'}); log(/Lowered spell hand/);
const wounded=fresh(); wounded.adventurer.hp=1; wounded.adventurer.mana=2;
wounded.dungeon.player={x:4,y:4};
const hexer={...wounded.dungeon.monsters[0],name:'Test Hexer',x:6,y:4,behavior:'Hexer',attack:12};
wounded.dungeon.monsters=[hexer];
loadState(wounded); assert.ok(key('ArrowRight'));
log(/Adventurer falls/); assert.equal(deferred.length,1); deferred.shift()(); assert.equal(e('save-dialog').open,true);
close('save-dialog');
assert.equal(take().adventurer.hp,0);

// Exercise the route into the authored final floor as well as the completed charter.
const approach=fresh();
approach.floor=3;
approach.dungeon.monsters=[];
neighbor(approach,stops.stairs);
loadState(approach); moveTo(approach,stops.stairs);
const finalDungeon=take();
assert.equal(finalDungeon.floor,4);
assert.equal(finalDungeon.dungeon.tiles.filter(t=>t.terrain==='lens').length,1);
act('return-town'); act('enter-keep');
assert.deepEqual(take().dungeon.player,finalDungeon.dungeon.player);
assert.equal(take().floor,4);

const traveler=structuredClone(modified);
traveler.dungeon.player={x:4,y:4};
loadState(traveler);
act('select-spell',{spellId:'unknown'});
assert.equal(take().activeSpell,null);
tile(6,4); log(/Inspected Tile 6,4: floor stone/);
tile(5,4); assert.deepEqual(take().dungeon.player,{x:5,y:4});
const wallGame=structuredClone(traveler);
const impassable=wallGame.dungeon.tiles.find(t=>t.terrain==='wall'&&wallGame.dungeon.tiles.some(f=>f.terrain==='floor'&&Math.abs(f.x-t.x)+Math.abs(f.y-t.y)===1));
neighbor(wallGame,impassable); loadState(wallGame);
tile(impassable.x,impassable.y); log(/stone blocks the way/);
assert.deepEqual(take().dungeon.player,wallGame.dungeon.player);
act('return-town'); tile(4,4); assert.match(e('map-title').textContent,/Town/);

const packing=structuredClone(modified);
packing.adventurer.pack=['Field Supply'];packing.adventurer.packLimit=1;
neighbor(packing,stops.treasure);loadState(packing);moveTo(packing,stops.treasure);
log(/but the Pack is full/);assert.deepEqual(take().adventurer.pack,['Field Supply']);
assert.equal(take().dungeon.tiles[stops.treasure.y*28+stops.treasure.x].terrain,'floor');

const guarded=fresh();
guarded.dungeon.player={x:4,y:4};guarded.wardTurns=3;
guarded.adventurer.defense=1;
const brute={...guarded.dungeon.monsters[0],name:'Strong guard',behavior:'Guard',x:6,y:4,hp:8,maxHp:8,attack:12};
const weakHexer={...guarded.dungeon.monsters[1],name:'Weak Hexer',behavior:'Hexer',x:7,y:4,attack:1};
guarded.dungeon.monsters=[brute,weakHexer];
loadState(guarded); assert.equal(key('ArrowRight'),true);
log(/Strong guard hits/);log(/Weak Hexer's hex scatters/);
assert.ok(take().adventurer.hp<guarded.adventurer.hp);
assert.equal(take().adventurer.mana,guarded.adventurer.mana);

const durable=structuredClone(ranged);
durable.dungeon.monsters[0].hp=20; durable.dungeon.monsters[0].maxHp=20;
loadState(durable); act('select-spell',{spellId:'spark'}); tile(6,4);
const survived=take(); assert.equal(survived.dungeon.monsters.length,1);
assert.ok(survived.dungeon.monsters[0].hp>0 && survived.dungeon.monsters[0].hp<20);

store.delete(slot1.slice(0,-1)+'3');
act('load'); act('save-slot',{slot:'3',intent:'load'});
assert.equal(e('save-dialog').open,true,'A stale load action should leave the chooser open.');
close('save-dialog');

const hardened=structuredClone(fight);
hardened.dungeon.monsters[0].hp=32;hardened.dungeon.monsters[0].maxHp=32;
loadState(hardened); tile(5,4);
log(/answers the noise/);
assert.ok(take().dungeon.monsters[0].hp>0 && take().dungeon.monsters[0].hp<32);

loadState(finalDungeon);
act('enter-keep'); // A repeated click must preserve the current generated final floor.
assert.equal(take().dungeon.tiles.filter(t=>t.terrain==='lens').length,1);
const oldStair=structuredClone(finalDungeon);
oldStair.dungeon.monsters=[];
const obsolete=oldStair.dungeon.tiles[4*28+5];
obsolete.terrain='stairs';obsolete.visible=true;
oldStair.dungeon.player={x:4,y:4};
loadState(oldStair); tile(5,4); assert.equal(take().floor,4);

const legacyTerrain=structuredClone(modified);
legacyTerrain.dungeon.player={x:4,y:4};
const importedTerrain=legacyTerrain.dungeon.tiles[4*28+6];
Object.assign(importedTerrain,{terrain:'old rug',visible:true});
loadState(legacyTerrain); tile(6,4);
log(/Inspected Tile 6,4: old rug/);
assert.match(e('dungeon-view').innerHTML,/aria-label="Inspected Tile 6,4: old rug\.">\?/);
for(const activeSpell of ['lost-spell','mend']){
  const olderSave=structuredClone(modified);
  olderSave.dungeon.player={x:4,y:4};
  olderSave.activeSpell=activeSpell;
  loadState(olderSave); tile(6,4);
  assert.equal(take().adventurer.mana,olderSave.adventurer.mana);
  assert.equal(take().turn,olderSave.turn);
}

const startupHandlers=new Map();
const invalidStartup=vm.createContext({document:{
    querySelector(selector){ return selector==='#new-game-dialog' ? new Element() : doc.querySelector(selector); },
    addEventListener(name,listener){ startupHandlers.set(name,listener); },
  },Element,HTMLElement:Element,HTMLDialogElement:Dialog,
  localStorage:{getItem:()=>null,setItem:()=>assert.fail('startup should not write saves')},
});
vm.runInContext(code,invalidStartup,{timeout:3000});
assert.throws(startupHandlers.get('DOMContentLoaded'),/Unexpected element at #new-game-dialog/);

const raw=c.__coverage__['game.ts'];
for(const k of ['statementMap','fnMap','branchMap']) assert.equal(JSON.stringify(raw[k]),JSON.stringify(i.lastFileCoverage()[k]));
const startupRaw=invalidStartup.__coverage__['game.ts'];
for(const k of ['statementMap','fnMap','branchMap']) assert.equal(JSON.stringify(startupRaw[k]),JSON.stringify(raw[k]));
const combined=createFileCoverage(raw);
combined.merge(startupRaw);
const all=combined.toSummary().toJSON();
assert.equal(process.version,"v24.20.0");
console.log(JSON.stringify({checkout:require("node:child_process").execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),scope:["game.ts"],type:"real entry, VM DOM/storage doubles, no browser fidelity",lines:all.lines,branches:all.branches},null,2));
