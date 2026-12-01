import test from 'node:test';
import assert from 'node:assert/strict';
import {freshEmpire,applyEmpire,advanceDueEmpire,restoreEmpire,SHIFT_MS} from '../../src/lib/colonialGalaxy.ts';
import {GALAXY,GALAXY_NEIGHBORS} from '../../src/lib/colonialGalaxyMap.ts';
import {freshFleet} from '../../src/lib/colonialFleet.ts';
import {freshOperations,operationRoute,validOperations,emptyManifest,manifestCount,settleOperations} from '../../src/lib/colonialFlotillas.ts';
import {startCombat,advanceCombat} from '../../src/lib/colonialFleetCombat.ts';
import {createLiveDuel,advanceLiveDuel,LIVE_ROUND_MS} from '../../src/lib/colonialLiveDuel.ts';
import {warehouseCapacity,STORAGE_MULTIPLIERS,EXPANSION_WAVE} from '../../src/lib/colonialCapacity.ts';
import {parseGalaxyCommand} from '../../src/lib/colonialGalaxyProtocol.ts';
import {PIRATE_GROUPS} from '../../src/lib/colonialExploration.ts';
const now=1_000_000,user='alice';
const rows=()=>GALAXY.map(s=>({id:s.id,owner:null,garrison:0,development:1,shieldUntil:0,version:1}));
function funded(){const p=freshEmpire();for(const k in p.colony.stock)p.colony.stock[k]=50000;p.fleet=freshFleet();return p;}
const ship=(n)=>({...emptyManifest(),frigate:n});
function flotilla(p,location=4,ships=ship(30)){p.operations=freshOperations();p.operations.nextId=2;p.operations.flotillas.push({id:1,name:'Ударная',location,ships,commander:null,formation:'balanced'});return p;}
test('warehouse research has all exact six factors, clamps per researched cap and strictly restores high inventories',()=>{
 for(let rank=0;rank<=6;rank++){const p=funded();p.tech.warehouse=rank;const cap=100000*STORAGE_MULTIPLIERS[rank];assert.equal(warehouseCapacity(p),cap);p.colony.stock.credits=cap;assert.ok(restoreEmpire(p));const next=applyEmpire(p,{op:'visibility',visible:true},{user,sectors:rows(),now}).profile;assert.equal(next.colony.stock.credits,cap);p.colony.stock.credits++;assert.equal(restoreEmpire(p),null);}
});
test('strict flotilla protocol accepts intents but never client route, ETA, damage, ships or outcome in a move/attack',()=>{
 for(const op of ['flotillaMove','flotillaBattle']){const c={op,id:1,sector:4};assert.deepEqual(parseGalaxyCommand({version:1,worldVersion:1,...c}).command,c);for(const extra of [{route:[0,4]},{arrivesAt:now},{won:true},{ships:ship(100)}])assert.throws(()=>parseGalaxyCommand({version:1,worldVersion:1,...c,...extra}));}
 assert.throws(()=>parseGalaxyCommand({version:1,worldVersion:1,op:'flotillaCreate',name:'',sector:4,ships:ship(1),commander:null,formation:'balanced'}));
});
test('multiple flotillas transfer unique reserve ships, prevent overspending, travel graph edges and return only at base',()=>{
 let p=funded();const r=rows();r[4].owner=user;p.fleet.ships.frigate=10;p.fleet.location=4;const ctx={user,sectors:r,now};const create={op:'flotillaCreate',name:'Альфа',sector:4,ships:ship(6),formation:'balanced',commander:null};
 p=applyEmpire(p,create,ctx).profile;assert.equal(p.fleet.ships.frigate,4);assert.equal(p.operations.flotillas[0].ships.frigate,6);assert.throws(()=>applyEmpire(p,create,ctx),/Недостаточно/);
 p=applyEmpire(p,{...create,name:'Бета',ships:ship(4)},ctx).profile;assert.equal(p.operations.flotillas.length,2);assert.equal(p.fleet.ships.frigate,0);
 p=applyEmpire(p,{op:'flotillaMove',id:1,sector:100},ctx).profile;const voyage=p.operations.flotillas[0].voyage;assert.ok(voyage.route.length>2);voyage.route.forEach((n,i)=>{if(i)assert.ok(GALAXY_NEIGHBORS[n].includes(voyage.route[i-1]));});assert.equal(settleOperations(p,voyage.arrivesAt-1),false);assert.equal(settleOperations(p,voyage.arrivesAt),true);assert.equal(p.operations.flotillas[0].location,100);assert.throws(()=>applyEmpire(p,{op:'flotillaDisband',id:1},{...ctx,now:voyage.arrivesAt}),/базу/);assert.ok(restoreEmpire(p));
});
test('combat requires arrival, leaves future outcome absent, penalizes unsupported raids and advances exactly one simultaneous round',()=>{
 const p=flotilla(funded()),r=rows(),target=100;r[4].owner=user;r[target].owner='bob';r[target].garrison=5;const d=funded();d.fleet.ships.frigate=20;d.fleet.location=target;
 assert.throws(()=>startCombat(p,d,r,user,1,target,now,'battle'),/прилетите/);p.operations.flotillas[0].location=target;
 const start=startCombat(p,d,r,user,1,target,now,'battle');assert.equal(start.state.penalty,.35);assert.equal(start.state.duel.result,null);assert.equal(start.state.duel.record.frames.length,0);assert.equal(start.profile.operations.history.length,0);assert.ok(restoreEmpire(start.profile));assert.deepEqual(p.operations.flotillas[0].ships,ship(30));
 assert.throws(()=>advanceCombat(start.profile,start.defender,start.state,r,user,now),/наступил/);
 const next=advanceCombat(start.profile,start.defender,start.state,r,user,now+LIVE_ROUND_MS);assert.equal(next.state.duel.record.frames.length,1);assert.ok(restoreEmpire(next.profile));assert.ok(restoreEmpire(next.defender));assert.equal(start.state.duel.record.frames.length,0);
});
test('live duel can end victory, defeat or draw; history is bounded and saved loss is not replayed',()=>{
 const f=freshFleet(),e=freshFleet();f.ships.titan=10;e.ships.frigate=1;const tech={weapons:0,armor:0};
 let duel=createLiveDuel(f,e,tech,tech,0);duel=advanceLiveDuel(duel);assert.equal(duel.result,'victory');assert.deepEqual(advanceLiveDuel(duel),duel);
 assert.equal(advanceLiveDuel(createLiveDuel(e,f,tech,tech,0)).result,'defeat');
 const zero=freshFleet();assert.equal(advanceLiveDuel(createLiveDuel(zero,zero,tech,tech,0)).result,'draw');
 const r=rows(),p=flotilla(funded(),100,{...emptyManifest(),titan:10});r[100].owner='bob';const d=funded();d.fleet.ships.frigate=1;d.fleet.location=100;const start=startCombat(p,d,r,user,1,100,now,'win');const end=advanceCombat(start.profile,start.defender,start.state,r,user,now+LIVE_ROUND_MS);assert.equal(end.profile.operations.history[0].result,'victory');assert.equal(end.defender.operations.history[0].result,'defeat');assert.equal(end.sector.owner,user);assert.equal(end.profile.operations.active.length,0);assert.equal(end.profile.operations.flotillas[0].battle,undefined);assert.ok(restoreEmpire(end.profile));
});
test('pirates require arrival and server victory opens the system without silently claiming it',()=>{
 const r=rows(),target=PIRATE_GROUPS[0].systems[0],p=flotilla(funded(),target,{...emptyManifest(),titan:100});const start=startCombat(p,undefined,r,user,1,target,now,'pirate'),end=advanceCombat(start.profile,undefined,start.state,r,user,now+LIVE_ROUND_MS);assert.equal(end.state.duel.result,'victory');assert.equal(end.sector.owner,null);assert.equal(end.sector.version,2);assert.equal(end.profile.exploration.victories,1);
});
test('expansion boom five ranks found exact simultaneous 2/4/8/10/15 from the existing frontier every six working shifts',()=>{
 for(let rank=1;rank<=5;rank++){const p=funded(),r=rows();p.tech.expansion=1;p.xp=10000;p.skills={expansionBoom:rank};p.expansionBoomProgress=5;p.expansionProgress=0;
 // Multiple established pockets give the wave enough safe distinct frontier candidates.
 for(let id=4;id<3000;id+=50)r[id].owner=user;
 const next=advanceDueEmpire(p,now,now,{user,sectors:r});assert.equal(next.sectors.filter(s=>r[s.id].owner===null).length,EXPANSION_WAVE[rank]);assert.equal(next.profile.expansionBoomProgress,0);assert.ok(restoreEmpire(next.profile));
 const again=advanceDueEmpire(next.profile,now+SHIFT_MS,now+SHIFT_MS,{user,sectors:r.map(s=>next.sectors.find(x=>x.id===s.id)??s)});assert.equal(again.sectors.length,0);assert.equal(again.profile.expansionBoomProgress,1);
 p.expansionPaused=true;const paused=advanceDueEmpire(p,now,now,{user,sectors:r});assert.equal(paused.sectors.length,0);assert.equal(paused.profile.expansionBoomProgress,5);
 }
});

test('destroyed flotillas release their slot remotely without returning or conjuring ships',()=>{
 const p=flotilla(funded(),100,emptyManifest()),r=rows();r[4].owner=user;p.fleet.location=4;const next=applyEmpire(p,{op:'flotillaDisband',id:1},{user,sectors:r,now}).profile;assert.equal(next.operations.flotillas.length,0);assert.equal(manifestCount(next.fleet.ships),0);
});

test('co-located defenders join one live battlefield above 1000 ships without becoming unattackable; each loss has one owner',()=>{
 const p=flotilla(funded(),100,{...emptyManifest(),titan:10}),d=flotilla(funded(),100,ship(700)),r=rows();r[100].owner='bob';d.operations.nextId=3;d.operations.flotillas.push({...structuredClone(d.operations.flotillas[0]),id:2,name:'Вторая'});d.fleet.ships.frigate=700;d.fleet.location=100;
 const start=startCombat(p,d,r,user,1,100,now,'combined');assert.equal(start.state.duel.record.initial.defender.frigate,2100);assert.ok(restoreEmpire(start.profile));assert.ok(restoreEmpire(start.defender));
 const next=advanceCombat(start.profile,start.defender,start.state,r,user,now+LIVE_ROUND_MS);const remaining=next.defender.fleet.ships.frigate+next.defender.operations.flotillas.reduce((n,f)=>n+f.ships.frigate,0);assert.equal(remaining,next.state.duel.record.frames[0].defender.frigate);assert.ok(restoreEmpire(next.defender));
});
