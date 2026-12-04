import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POLITICAL_BRANCHES,
  POLITICAL_NODES,
} from '../../src/lib/colonialPoliticsCatalog.ts';
import { MEGA_TYPES } from '../../src/lib/colonialStateMegasCatalog.ts';
import { megaUnlock } from '../../src/lib/colonialStateMegas.ts';
import {
  REFORM_GLYPHS,
  reformMegaTypes,
  reformVisualState,
} from '../../src/lib/colonialReformVisuals.ts';

test('all twelve reform branches have distinct graphic glyphs', () => {
  assert.deepEqual(
    Object.keys(REFORM_GLYPHS).sort(),
    POLITICAL_BRANCHES.map((b) => b.id).sort(),
  );
  assert.equal(new Set(Object.values(REFORM_GLYPHS)).size, 12);
  assert.ok(Object.values(REFORM_GLYPHS).every((path) => path.startsWith('M')));
});
test('graphic node state distinguishes accepted, predecessor-ready and locked without changing progress', () => {
  const root = POLITICAL_NODES[0];
  const child = POLITICAL_NODES.find((n) => n.parents.includes(root.id));
  const learned = [];
  assert.equal(reformVisualState(root, learned), 'available');
  assert.equal(reformVisualState(child, learned), 'locked');
  learned.push(root.id);
  assert.equal(reformVisualState(root, learned), 'learned');
  assert.equal(reformVisualState(child, learned), 'available');
  assert.deepEqual(learned, [root.id]);
});
test('mega accents cover every contributing branch node, never invent fixed unlock nodes', () => {
  assert.deepEqual(reformMegaTypes('logistics'), ['warehouse', 'tradeHub']);
  assert.deepEqual(reformMegaTypes('treasury'), ['bank', 'exchange']);
  assert.deepEqual(reformMegaTypes('culture'), ['tourism']);
  assert.deepEqual(reformMegaTypes('industry'), ['foundry']);
  assert.deepEqual(reformMegaTypes('science'), ['research']);
  assert.deepEqual(reformMegaTypes('security'), ['admiralty']);
  assert.deepEqual(reformMegaTypes('unknown'), []);
  for (const node of POLITICAL_NODES) {
    for (const type of reformMegaTypes(node.branch))
      assert.equal(MEGA_TYPES[type].branch, node.branch);
  }
  assert.equal(POLITICAL_NODES.filter((n) => reformMegaTypes(n.branch).length).length, 210);
});
test('displayed mega requirements are the real two-count unlock thresholds for all eight types', () => {
  for (const [type, meta] of Object.entries(MEGA_TYPES)) {
    const branch = POLITICAL_NODES.filter((n) => n.branch === meta.branch).map((n) => n.id);
    const other = POLITICAL_NODES.filter((n) => n.branch !== meta.branch).map((n) => n.id);
    const profile = {
      politics: {
        learned: [
          ...branch.slice(0, meta.reforms),
          ...other.slice(0, meta.total - meta.reforms),
        ],
      },
    };
    const progress = megaUnlock(profile, type);
    assert.equal(progress.branch, meta.reforms);
    assert.equal(progress.total, meta.total);
    assert.equal(progress.ready, true);
    profile.politics.learned.pop();
    assert.equal(megaUnlock(profile, type).ready, false);
    profile.politics.learned.push(other[other.length - 1]);
    profile.politics.learned.shift();
    profile.politics.learned.push(other[other.length - 2]);
    assert.equal(megaUnlock(profile, type).ready, false);
  }
});
