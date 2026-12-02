import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleCapitalMarkers, CAPITAL_MARKER } from '../../src/lib/colonialCapitalMarkers.ts';
const realm = (slot=0,capital=0) => ({slot,capital,identity:{name:'Держава',color:'#8db8cc'}});
const sector = (id=0,extra={}) => ({id,relation:'own',color:0,name:'Пилот',garrison:1,shieldUntil:0,version:1,...extra});
test('no capital marker exists before founding, even on a fully developed owned system',()=>{
 assert.deepEqual(visibleCapitalMarkers([sector(0,{development:3,garrison:5})],new Set([0])),[]);
});
test('one capital marker is anchored to the actual capital, not a territory centroid or every holding',()=>{
 const s=[sector(0,{realm:realm()}),sector(1,{realm:realm()})];
 const before=structuredClone(s);
 assert.deepEqual(visibleCapitalMarkers(s,new Set([0,1])).map(s=>s.id),[0]);
 assert.deepEqual(s,before);
});
test('hidden capitals and private rival identities are never revealed',()=>{
 assert.deepEqual(visibleCapitalMarkers([sector(0,{realm:realm()})],new Set()),[]);
 assert.deepEqual(visibleCapitalMarkers([sector(0,{relation:'rival'})],new Set([0])),[]);
});
test('occupation, neutralization or a mismatched palette slot removes the old capital marker',()=>{
 for(const extra of [{relation:'neutral'},{color:1},{id:1}])
  assert.deepEqual(visibleCapitalMarkers([sector(0,{realm:realm(),...extra})],new Set([0,1])),[]);
});
test('visible sovereign rivals have their own capital, even when both states use the same colour',()=>{
 const s=[sector(0,{realm:realm()}),sector(1,{relation:'rival',color:1,realm:realm(1,1)})];
 assert.deepEqual(visibleCapitalMarkers(s,new Set([0,1])).map(s=>s.id),[0,1]);
});
test('out-of-map capital positions cannot produce a marker and the crown has a shared lifted offset',()=>{
 assert.deepEqual(visibleCapitalMarkers([sector(-1,{realm:realm(0,-1)})],new Set([-1])),[]);
 assert.ok(CAPITAL_MARKER.y < -CAPITAL_MARKER.size);
 assert.ok(CAPITAL_MARKER.x > CAPITAL_MARKER.size);
});
