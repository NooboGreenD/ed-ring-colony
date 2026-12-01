import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshEmpire,
  restoreEmpire,
  applyEmpire,
  advanceDueEmpire,
  SHIFT_MS,
  ADMINISTRATION_SHIFTS,
  administratorStatus,
  technologyCost,
  GALAXY,
  sectorCost,
} from '../../src/lib/colonialGalaxy.ts';
import {
  BUILDINGS,
  newGame,
  play,
  actionError,
  powerBalance,
  productionReport,
  restoreGame,
  nextEvent,
} from '../../src/lib/colonialGame.ts';
import { parseGalaxyCommand } from '../../src/lib/colonialGalaxyProtocol.ts';
const user = 'pilot';
function empire() {
  const p = freshEmpire();
  p.tech.administration = 1;
  p.colony.stock = { credits: 10000, ore: 1000, alloy: 1000, parts: 1000, supplies: 1000, data: 1000 };
  p.colony.sites[0] = 'dataCenter';
  p.colony.sites[1] = 'solar';
  p.colony.sites[2] = 'farm';
  p.colony.levels[1] = 2;
  return p;
}
function rows() {
  return GALAXY.map((s) => ({
    id: s.id,
    owner: s.id === 0 ? user : null,
    development: 1,
    garrison: s.id === 0 ? 1 : 0,
    shieldUntil: 0,
    version: 1,
  }));
}
function advance(p, sectors = rows(), shifts = 1) {
  return advanceDueEmpire(p, 1000000, 1000000 + (shifts - 1) * SHIFT_MS, { user, sectors });
}

test('administration research has a one-time balanced cost, restores old saves, and rejects forged intent', () => {
  const p = freshEmpire();
  delete p.tech.administration;
  assert.equal(restoreEmpire(p).tech.administration, 0);
  assert.deepEqual(technologyCost('administration', 0), { data: 60, credits: 240 });
  p.tech.administration = 0;
  p.colony.stock.data = 60;
  const next = applyEmpire(
    p,
    { op: 'research', tech: 'administration' },
    { user, sectors: rows(), now: 1 },
  ).profile;
  assert.equal(next.tech.administration, 1);
  assert.equal(next.colony.stock.data, 0);
  assert.equal(next.colony.stock.credits, p.colony.stock.credits - 240);
  assert.throws(
    () => applyEmpire(next, { op: 'research', tech: 'administration' }, { user, sectors: rows(), now: 1 }),
    /Максимальный/,
  );
  assert.equal(p.tech.administration, 0);
  for (const progress of [-1, 7, 1.5, '6'])
    assert.equal(restoreEmpire({ ...next, administrationProgress: progress }), null);
  assert.equal(
    parseGalaxyCommand({ version: 1, worldVersion: 1, op: 'research', tech: 'administration' }).command.tech,
    'administration',
  );
  for (const injection of [
    { op: 'administration', progress: 6 },
    { op: 'research', tech: 'administration', progress: 6 },
    { op: 'action', action: { type: 'build', site: 0, building: 'dataCenter', level: 5 } },
  ])
    assert.throws(() => parseGalaxyCommand({ version: 1, worldVersion: 1, ...injection }));
});

test('data center is research-gated, unique including construction, has one level and ordinary paid construction', () => {
  let p = freshEmpire();
  p.colony.stock.alloy = 100;
  const command = { op: 'action', action: { type: 'build', site: 0, building: 'dataCenter' } };
  assert.throws(() => applyEmpire(p, command, { user, sectors: rows(), now: 1 }), /исследуйте/);
  p.tech.administration = 1;
  p = applyEmpire(p, command, { user, sectors: rows(), now: 1 }).profile;
  assert.equal(p.colony.stock.credits, 200);
  assert.equal(p.colony.stock.alloy, 40);
  assert.equal(p.colony.stock.parts, 15);
  assert.equal(p.colony.construction[0].eta, 3);
  assert.match(actionError(p.colony, { type: 'build', site: 1, building: 'dataCenter' }), /один/);
  for (let i = 0; i < 3; i++) p.colony = play(p.colony, { type: 'advance' }).state;
  assert.equal(p.colony.sites[0], 'dataCenter');
  assert.ok(restoreGame(JSON.stringify(p.colony)));
  assert.match(actionError(p.colony, { type: 'upgrade', site: 0 }), /один уровень/);
  assert.match(actionError(newGame(), { type: 'build', site: 0, building: 'dataCenter' }), /постоянной/);
  const invalid = structuredClone(p.colony);
  invalid.sites[1] = 'dataCenter';
  assert.equal(restoreGame(JSON.stringify(invalid)), null);
});

test('upkeep is exactly one supply and ten power plus four credits, not multiplied by empire size', () => {
  const p = empire(),
    off = structuredClone(p);
  off.colony.enabled[0] = false;
  const onReport = productionReport(p.colony),
    offReport = productionReport(off.colony);
  assert.equal(powerBalance(off.colony) - powerBalance(p.colony), 10);
  assert.equal(onReport.expense.supplies - offReport.expense.supplies, 1);
  assert.equal(onReport.expense.credits - offReport.expense.credits, 4);
  assert.equal(BUILDINGS.dataCenter.power, -10);
});

test('one upgrade every six working shifts, paid normally, lowest-development own colony first; input state immutable', () => {
  const p = empire(),
    sectors = rows();
  sectors[0].development = 2;
  sectors[4].owner = user;
  sectors[4].garrison = 1;
  sectors[5].owner = 'rival';
  sectors[5].garrison = 1;
  const before = structuredClone({ p, sectors });
  assert.equal(advance(p, sectors, 5).sectors.length, 0);
  const normal = advance({ ...p, tech: { ...p.tech, administration: 0 } }, sectors, 6),
    result = advance(p, sectors, 6);
  assert.equal(result.sectors.length, 1);
  assert.equal(result.sectors[0].id, 4);
  assert.equal(result.sectors[0].development, 2);
  assert.equal(result.sectors[0].version, 2);
  const cost = sectorCost({ op: 'sector', mode: 'develop', sector: 4, strength: 1 }, sectors[4]);
  for (const k of Object.keys(cost))
    assert.equal(normal.profile.colony.stock[k] - result.profile.colony.stock[k], cost[k]);
  assert.equal(result.profile.administrationProgress, 0);
  assert.deepEqual({ p, sectors }, before);
  assert.ok(restoreEmpire(result.profile));
  const single = advance(p, rows(), 12);
  assert.equal(single.sectors[0].development, 3);
  assert.equal(single.sectors[0].version, 3);
});

test('offline batches equal sequential shifts, preserve production timing and do not spend player orders or expedition cooldown', () => {
  const p = empire(),
    sectors = rows();
  let current = p,
    world = structuredClone(sectors);
  for (let i = 0; i < 12; i++) {
    const next = advanceDueEmpire(current, 1000000 + i * SHIFT_MS, 1000000 + i * SHIFT_MS, {
      user,
      sectors: world,
    });
    current = next.profile;
    for (const s of next.sectors) world[s.id] = s;
  }
  const bulk = advance(p, sectors, 12);
  assert.deepEqual(bulk.profile, current);
  assert.equal(bulk.sectors[0].development, 3);
  assert.equal(bulk.profile.colony.actions, 4);
  assert.equal(bulk.profile.expeditionReadyAt, 0);
  assert.equal(bulk.profile.lastAdvanceAt, 1000000 + 11 * SHIFT_MS);
  const noAdmin = advance({ ...p, tech: { ...p.tech, administration: 0 } }, sectors, 6);
  const admin = advance(p, sectors, 6);
  assert.equal(
    admin.profile.colony.stock.ore,
    noAdmin.profile.colony.stock.ore,
    'sixth shift uses old infrastructure; yield increases next shift',
  );
});

test('blackout, missing supplies, disabled/demolished/newly built center and low integrity pause work; ready work waits for materials', () => {
  for (const mutate of [
    (p) => {
      p.tech.administration = 0;
    },
    (p) => {
      p.colony.sites[0] = null;
    },
    (p) => {
      p.colony.enabled[0] = false;
    },
    (p) => {
      p.colony.sites[1] = null;
    },
    (p) => {
      p.colony.sites[2] = null;
      p.colony.stock.supplies = 6;
    },
    (p) => {
      p.colony.integrity = 0;
    },
  ]) {
    const p = empire();
    p.administrationProgress = 5;
    mutate(p);
    assert.equal(
      administratorStatus(
        p,
        rows().filter((s) => s.owner === user),
      ).running,
      false,
    );
    const result = advance(p);
    assert.equal(result.sectors.length, 0);
    assert.equal(result.profile.administrationProgress, 5);
  }
  const p = empire();
  p.colony.stock.parts = 0;
  p.administrationProgress = 5;
  const wait = advance(p);
  assert.equal(wait.sectors.length, 0);
  assert.equal(wait.profile.administrationProgress, 6);
  wait.profile.colony.stock.parts = 8;
  const ready = advance(wait.profile);
  assert.equal(ready.sectors[0].development, 2);
  assert.equal(ready.profile.colony.stock.parts, 0);
  const built = empire();
  built.colony.sites[0] = null;
  built.colony.construction = [{ site: 0, building: 'dataCenter', eta: 1 }];
  built.administrationProgress = 5;
  assert.equal(advance(built).sectors.length, 0);
  const maxed = rows();
  maxed[0].development = 3;
  assert.equal(advance(p, maxed).profile.administrationProgress, 0);
});

test('administrator speed is paid research with five ranks, bounded legacy restore and a one-shift floor', () => {
  let p = empire();
  p.colony.stock.data = 5000;
  const old = structuredClone(p);
  delete old.tech.administrationSpeed;
  delete old.tech.administrationBuilding;
  const restored = restoreEmpire(old);
  assert.equal(restored.tech.administrationSpeed, 0);
  assert.equal(restored.tech.administrationBuilding, 0);
  assert.equal(restored.colony.cycle, p.colony.cycle);
  for (let rank=0; rank<5; rank++) {
    const before=structuredClone(p), cost=technologyCost('administrationSpeed',rank);
    p=applyEmpire(p,{op:'research',tech:'administrationSpeed'},{user,sectors:rows(),now:1}).profile;
    assert.equal(p.tech.administrationSpeed,rank+1);
    assert.equal(administratorStatus(p,rows().filter(s=>s.owner===user)).rules.interval,5-rank);
    assert.equal(p.colony.stock.data,before.colony.stock.data-cost.data);
  }
  assert.throws(()=>applyEmpire(p,{op:'research',tech:'administrationSpeed'},{user,sectors:rows(),now:1}),/Максимальный/);
  assert.equal(restoreEmpire({...p,tech:{...p.tech,administrationSpeed:6}}),null);
  const locked=empire();locked.tech.administration=0;
  assert.throws(()=>applyEmpire(locked,{op:'research',tech:'administrationSpeed'},{user,sectors:rows(),now:1}),/Требуется/);
  const sectors=rows();sectors[1].owner=user;
  p.administrationProgress=6;
  const result=advance(p,sectors);
  assert.equal(result.sectors[0].development,2);
  assert.equal(result.sectors.length,1);
  assert.equal(result.profile.administrationProgress,0);
  assert.ok(restoreEmpire(result.profile));
});

test('construction research opts into owned district upgrades after infrastructure; one paid rank per cycle', () => {
  const p=empire(), sectors=rows();
  p.tech.administrationSpeed=5;p.tech.administrationBuilding=1;
  sectors[0].development=3;
  p.colony.levels[1]=3;p.colony.levels[2]=3;
  const before=structuredClone(p);
  const result=advance(p,sectors);
  const districts=result.profile.outposts[0];
  assert.equal(Object.values(districts).reduce((a,b)=>a+b,0),1);
  assert.equal(result.sectors.length,0);
  assert.equal(result.profile.colony.levels[0],1);
  assert.equal(result.profile.colony.stock.parts,before.colony.stock.parts-15);
  assert.ok(restoreEmpire(result.profile));
  const ended=advance(result.profile,sectors,12);
  assert.deepEqual(Object.values(ended.profile.outposts[0]).sort(),[1,1,1,1]);
  assert.equal(administratorStatus(ended.profile,[sectors[0]]).work,undefined);
  assert.equal(p.outposts,undefined);
  // Infrastructure takes precedence over district construction.
  sectors[0].development=1;
  const infrastructure=advance(p,sectors);
  assert.equal(infrastructure.sectors[0].development,2);
  assert.equal(infrastructure.profile.outposts,undefined);
});

test('automatic home upgrades use ordinary level costs, skip disabled/data center and never spend player actions', () => {
  const p=empire();p.tech.administrationSpeed=5;p.tech.administrationBuilding=3;
  // No outposts: a home colony is still eligible for building work.
  const sectors=rows();sectors[0].owner=null;
  p.colony.enabled[2]=false;
  const status=administratorStatus(p,[]);
  assert.equal(status.work.kind,'building');
  assert.equal(status.work.id,1);
  assert.equal(status.work.cost.alloy,(BUILDINGS.solar.cost.alloy ?? 0)*2);
  const result=advance(p,sectors);
  assert.equal(result.profile.colony.levels[1],3);
  assert.equal(result.profile.colony.levels[0],1);
  assert.equal(result.profile.colony.levels[2],1);
  assert.equal(result.profile.colony.actions,4);
  assert.ok(restoreEmpire(result.profile));
  assert.equal(p.colony.levels[1],2);
});

test('accelerated administration respects power pauses, missing materials, construction gates and catch-up chunking', () => {
  const p=empire(), sectors=rows();p.tech.administrationSpeed=5;p.tech.administrationBuilding=3;
  const paused=structuredClone(p);paused.colony.enabled[0]=false;
  assert.equal(advance(paused,sectors,2).sectors.length,0);
  const poor=structuredClone(p);poor.colony.stock.parts=0;
  const waiting=advance(poor,sectors,2);
  assert.equal(waiting.sectors.length,0);
  assert.equal(waiting.profile.administrationProgress,1);
  const all=advance(p,sectors,12);
  let serial=p, next=1000000, rowsNow=sectors;
  for (let i=0;i<12;i++) {
    const step=advanceDueEmpire(serial,next,next,{user,sectors:rowsNow});
    serial=step.profile;
    rowsNow=rowsNow.map(s=>step.sectors.find(v=>v.id===s.id) ?? s);next=step.nextShiftAt;
  }
  assert.deepEqual(serial,all.profile);
  assert.deepEqual(rowsNow,sectors.map(s=>all.sectors.find(v=>v.id===s.id) ?? s));
  assert.ok(restoreEmpire(serial));
  const locked=empire();
  assert.throws(()=>applyEmpire(locked,{op:'research',tech:'administrationBuilding'},{user,sectors,now:1}),/Требуется/);
});
