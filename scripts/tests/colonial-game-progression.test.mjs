import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, status } from '../../src/lib/colonialGame.ts';
import {
  freshProfile,
  prepareCommand,
  skillPoints,
  levelForXp,
  scoreRun,
  ACHIEVEMENTS,
} from '../../src/lib/colonialGameProgression.ts';
import { parseAccountCommand } from '../../src/lib/colonialGameProtocol.ts';
const id = '11111111-2222-4333-8444-555555555555';
const source = { id, seed: 8273 };
const command = (p, action) => prepareCommand(p, { op: 'action', runId: id, action }, source);

test('progression: campaign bonuses apply at start only; ranked starts ignore every perk', () => {
  const p = freshProfile();
  p.xp = 1800;
  p.upgrades = { logistics: 3, reserves: 3, engineering: 3 };
  const before = structuredClone(p);
  const campaign = prepareCommand(p, { op: 'start', mode: 'campaign' }, source);
  assert.deepEqual(campaign.run.state.stock, { credits: 165, alloy: 68, supplies: 56 });
  const ranked = prepareCommand(p, { op: 'start', mode: 'ranked' }, source);
  assert.deepEqual(ranked.run.state, newGame(731));
  assert.deepEqual(p, before);
  assert.equal(ranked.run.mode, 'ranked');
});

test('progression: upgrades spend earned points, are capped and cannot change an active mission', () => {
  let p = freshProfile();
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source));
  p.xp = 600;
  for (let i = 0; i < 3; i++) p = prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source);
  assert.equal(skillPoints(p), 0);
  assert.equal(p.upgrades.logistics, 3);
  p.xp = 1000;
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source), /Максимальный/);
  p = prepareCommand(p, { op: 'start', mode: 'campaign' }, source);
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'reserves' }, source), /между/);
  p = prepareCommand(p, { op: 'abandon' }, source);
  assert.equal(p.completed, 0);
  assert.equal(p.xp, 1000);
  assert.equal(prepareCommand(p, { op: 'upgrade', perk: 'reserves' }, source).upgrades.reserves, 1);
  assert.equal(levelForXp(-5), 1);
  assert.equal(levelForXp(6000), 31);
});

test('progression: achievements unlock on validated actions, once, not on rejected moves', () => {
  let p = prepareCommand(freshProfile(), { op: 'start', mode: 'ranked' }, source);
  p = command(p, { type: 'build', site: 0, building: 'solar' });
  assert.deepEqual(p.badges, ['builder']);
  assert.equal(p.xp, 0);
  const previous = structuredClone(p);
  assert.throws(() => command(p, { type: 'build', site: 0, building: 'solar' }));
  assert.deepEqual(p, previous);
  p = command(p, { type: 'convoy', cargo: 'supplies' });
  assert.deepEqual(p.badges, ['builder', 'convoy']);
  assert.equal(new Set(p.badges).size, p.badges.length);
});

function terminalFixture(mode = 'ranked') {
  const p = prepareCommand(freshProfile(), { op: 'start', mode }, source);
  p.run.state = {
    ...newGame(),
    cycle: 9,
    integrity: 100,
    sites: ['solar', 'relay', 'mine', 'relay', 'solar', null],
    stock: { credits: 100, alloy: 100, supplies: 40 },
  };
  p.run.metrics = { builds: 5, convoys: 0, repairs: 0 };
  return p;
}
test('progression: victory grants XP, level, badges and best ranked score atomically in one profile', () => {
  const p = terminalFixture();
  const n = command(p, { type: 'build', site: 5, building: 'relay' });
  assert.equal(status(n.run.state), 'won');
  assert.equal(n.wins, 1);
  assert.equal(n.completed, 1);
  assert.equal(n.xp, 220);
  assert.equal(levelForXp(n.xp), 2);
  assert.equal(skillPoints(n), 1);
  assert.equal(n.bestScore, scoreRun(n.run.state));
  for (const key of ['first_win', 'pristine', 'swift', 'independent', 'ranked'])
    assert.ok(n.badges.includes(key));
  assert.throws(() => command(n, { type: 'advance' }), /завершена/);
  assert.equal(p.xp, 0);
  const campaign = command(terminalFixture('campaign'), { type: 'build', site: 5, building: 'relay' });
  assert.equal(campaign.bestScore, 0);
  assert.ok(campaign.xp > 0);
  assert.ok(!campaign.badges.includes('ranked'));
});

test('progression: losses and abandoned runs do not farm XP, ranks or victory badges', () => {
  let p = prepareCommand(freshProfile(), { op: 'start', mode: 'ranked' }, source);
  p.run.state.cycle = 12;
  p = command(p, { type: 'advance' });
  assert.equal(p.lastResult.won, false);
  assert.equal(p.lastResult.xp, 0);
  assert.equal(p.xp, 0);
  assert.equal(p.bestScore, 0);
  assert.equal(p.completed, 1);
  assert.equal(p.wins, 0);
  p = prepareCommand(p, { op: 'abandon' }, source);
  assert.equal(p.run, null);
  assert.equal(p.completed, 1);
});

test('progression: privacy defaults off; every achievement has a description', () => {
  const p = freshProfile();
  assert.equal(p.visible, false);
  assert.equal(prepareCommand(p, { op: 'visibility', visible: true }, source).visible, true);
  for (const badge of Object.values(ACHIEVEMENTS)) assert.ok(badge.name && badge.description);
});

test('wire protocol only permits bounded intent, never user/seed/state/score/xp/awards', () => {
  const valid = { version: 1, op: 'action', runId: id, action: { type: 'advance' } };
  assert.equal(parseAccountCommand(valid).command.op, 'action');
  for (const patch of [
    { user_id: 'victim' },
    { seed: 1 },
    { state: newGame() },
    { xp: 9999 },
    { score: 99999 },
    { badges: ['ranked'] },
  ])
    assert.throws(() => parseAccountCommand({ ...valid, ...patch }));
  for (const raw of [
    null,
    [],
    {},
    { version: -1, op: 'abandon' },
    { version: 1.5, op: 'abandon' },
    { version: 1, op: 'start', mode: 'cheat' },
    { version: 1, op: 'visibility', visible: 'true' },
    { version: 1, op: 'upgrade', perk: '__proto__' },
    { ...valid, runId: 'other' },
    { ...valid, action: { type: 'build', site: 6, building: 'solar' } },
    { ...valid, action: { type: 'convoy', cargo: 'credits' } },
    { ...valid, action: { type: 'advance', xp: 10 } },
  ])
    assert.throws(() => parseAccountCommand(raw));
});
