import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, status } from '../../src/lib/colonialGame.ts';
import {
  freshProfile,
  prepareCommand,
  skillPoints,
  levelForXp,
  scoreRun,
  upgradeProfile,
  GAME_RULES,
} from '../../src/lib/colonialGameProgression.ts';
import { parseAccountCommand } from '../../src/lib/colonialGameProtocol.ts';
import { completedColony, strategy } from './helpers/colonialStrategy.mjs';
const id = '11111111-2222-4333-8444-555555555555';
const source = { id, seed: 732 };
const command = (p, action) => prepareCommand(p, { op: 'action', runId: id, action }, source);
test('v2 campaign bonuses apply once at start, ranked ignores all perks', () => {
  const p = freshProfile();
  p.xp = 1800;
  p.upgrades = { logistics: 3, reserves: 3, engineering: 3 };
  const before = structuredClone(p);
  const campaign = prepareCommand(p, { op: 'start', mode: 'campaign' }, source);
  assert.equal(campaign.run.state.stock.credits, 305);
  assert.equal(campaign.run.state.stock.supplies, 89);
  assert.equal(campaign.run.state.stock.alloy, 99);
  assert.deepEqual(prepareCommand(p, { op: 'start', mode: 'ranked' }, source).run.state, newGame(731));
  assert.deepEqual(p, before);
  assert.equal(GAME_RULES, 2);
});
test('earned upgrades are capped, consume one skill each and cannot change active missions', () => {
  let p = freshProfile();
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source));
  p.xp = 600;
  for (let i = 0; i < 3; i++) p = prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source);
  assert.equal(skillPoints(p), 0);
  p.xp = 1000;
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'logistics' }, source), /Максимальный/);
  p = prepareCommand(p, { op: 'start', mode: 'campaign' }, source);
  assert.throws(() => prepareCommand(p, { op: 'upgrade', perk: 'reserves' }, source), /между/);
  p = prepareCommand(p, { op: 'abandon' }, source);
  assert.equal(p.xp, 1000);
  assert.equal(p.completed, 0);
  assert.equal(levelForXp(6000), 31);
});
test('only commissioning awards victory, XP and ranked points; final command retries cannot farm rewards', () => {
  let p = prepareCommand(freshProfile(), { op: 'start', mode: 'ranked' }, source);
  const next = strategy();
  let steps = 0;
  while (status(p.run.state) === 'playing' && steps++ < 180) {
    const a = next(p.run.state);
    if (a.type === 'commission') {
      assert.equal(p.xp, 0);
      assert.equal(p.bestScore, 0);
      assert.equal(p.wins, 0);
    }
    p = command(p, a);
  }
  assert.equal(status(p.run.state), 'won');
  assert.equal(p.wins, 1);
  assert.equal(p.completed, 1);
  assert.equal(p.xp, 200 + (37 - p.run.state.cycle) * 5);
  assert.equal(p.bestScore, scoreRun(p.run.state));
  assert.ok(p.badges.includes('ranked'));
  assert.ok(p.badges.includes('independent'));
  assert.ok(p.badges.includes('builder'));
  assert.throws(() => command(p, { type: 'commission' }), /завершена/);
  assert.throws(() => command(p, { type: 'advance' }), /завершена/);
});
test('commission on last allowed shift is rewarded; defeat and abandonment never award XP', () => {
  let p = prepareCommand(freshProfile(), { op: 'start', mode: 'campaign' }, source);
  p.run.state = completedColony();
  p.run.state.outcome = 'playing';
  p.run.state.cycle = 36;
  const winner = command(p, { type: 'commission' });
  assert.equal(winner.xp, 205);
  assert.equal(winner.bestScore, 0);
  const loser = command(p, { type: 'advance' });
  assert.equal(loser.completed, 1);
  assert.equal(loser.xp, 0);
  assert.equal(loser.lastResult.won, false);
  assert.equal(loser.lastResult.cycle, 36);
  const abandoned = prepareCommand(p, { op: 'abandon' }, source);
  assert.equal(abandoned.completed, 0);
  assert.equal(abandoned.run, null);
});
test('v1 transition preserves career, skills, achievements and privacy but retires old run/score without rewards', () => {
  const p = freshProfile();
  p.rules = 1;
  p.xp = 800;
  p.wins = 3;
  p.completed = 5;
  p.badges = ['builder', 'swift'];
  p.upgrades.logistics = 2;
  p.bestScore = 2200;
  p.visible = true;
  p.run = { id: 'old-run', rules: 1, state: { schema: 1 }, mode: 'ranked' };
  const before = structuredClone(p);
  const next = upgradeProfile(p);
  assert.deepEqual(p, before);
  assert.equal(next.rules, 2);
  assert.equal(next.xp, 800);
  assert.equal(next.wins, 3);
  assert.equal(next.completed, 5);
  assert.equal(next.upgrades.logistics, 2);
  assert.deepEqual(next.badges, p.badges);
  assert.equal(next.visible, true);
  assert.equal(next.run, null);
  assert.equal(next.bestScore, 0);
  assert.equal(next.legacy.bestScore, 2200);
  assert.equal(next.legacy.retiredRunId, 'old-run');
  assert.deepEqual(upgradeProfile(next), next);
  assert.throws(() => upgradeProfile({ ...p, rules: 99 }));
});
test('strict protocol allows v2 intentions and rejects state/seed/rewards and malformed commands', () => {
  const envelope = (action) => ({ version: 1, op: 'action', runId: id, action });
  for (const action of [
    { type: 'commission' },
    { type: 'build', site: 11, building: 'relay' },
    { type: 'build', site: 5, building: 'refinery' },
    { type: 'upgrade', site: 11 },
    { type: 'toggle', site: 2 },
    { type: 'demolish', site: 3 },
    { type: 'trade', cargo: 'ore', direction: 'sell' },
    { type: 'contract', contract: 2 },
  ])
    assert.deepEqual(parseAccountCommand(envelope(action)).command.action, action);
  for (const raw of [
    null,
    [],
    {},
    { version: -1, op: 'abandon' },
    { version: 1, op: 'upgrade', perk: '__proto__' },
    envelope({ type: 'build', site: 12, building: 'solar' }),
    envelope({ type: 'build', site: 1, building: 'constructor' }),
    envelope({ type: 'contract', contract: 3 }),
    envelope({ type: 'trade', cargo: 'data', direction: 'sell' }),
    envelope({ type: 'toggle', site: -1 }),
    envelope({ type: 'trade', cargo: 'ore', direction: 'steal' }),
    envelope({ type: 'commission', score: 9999 }),
  ])
    assert.throws(() => parseAccountCommand(raw));
  for (const key of ['user_id', 'state', 'xp', 'score', 'seed', 'badges'])
    assert.throws(() => parseAccountCommand({ ...envelope({ type: 'advance' }), [key]: 9999 }));
});

test('achievement conditions follow completed construction and delivered freight, not orders', () => {
  let p = prepareCommand(freshProfile(), { op: 'start', mode: 'ranked' }, source);
  p = command(p, { type: 'build', site: 0, building: 'solar' });
  assert.ok(!p.badges.includes('builder'));
  p = command(p, { type: 'trade', cargo: 'ore', direction: 'buy' });
  assert.ok(!p.badges.includes('convoy'));
  p = command(p, { type: 'advance' });
  assert.ok(p.badges.includes('builder'));
  assert.ok(!p.badges.includes('convoy'));
  p = command(p, { type: 'advance' });
  assert.ok(p.badges.includes('convoy'));
  assert.equal(p.run.metrics.deliveries, 1);
});
