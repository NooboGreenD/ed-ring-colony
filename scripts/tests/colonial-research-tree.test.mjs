import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bundleFile } from './helpers/bundle.mjs';
import {
  freshEmpire,
  applyEmpire,
  TECH,
  technologyCost,
  restoreEmpire,
} from '../../src/lib/colonialGalaxy.ts';
import { freshProfile, prepareCommand } from '../../src/lib/colonialGameProgression.ts';
import { researchDependencies } from '../../src/lib/colonialResearchRules.ts';
import { DYSON_REQUIRED } from '../../src/lib/colonialMegastructures.ts';
import {
  RESEARCH_ORDER,
  RESEARCH_PATHS,
  researchRequirements,
  researchEffect,
} from '../../src/lib/colonialResearchTree.ts';
import { developmentMap, DEVELOPMENT_BRANCHES } from '../../src/lib/colonialDevelopmentTree.ts';

test('research graph covers all 27 real technologies and 107 separated sequential rank nodes', () => {
  assert.deepEqual([...RESEARCH_ORDER].sort(), Object.keys(TECH).sort());
  const plan = developmentMap(
    RESEARCH_ORDER.map((id) => ({
      id,
      branch: RESEARCH_PATHS[id].branch,
      max: TECH[id].max,
      rank: 0,
      keystone: id.endsWith('Nexus'),
      prerequisites: researchDependencies(id, 1).map((d) => ({ id: d.tech, rank: d.rank })),
    })),
  );
  const layout = plan.nodes;
  let total = 0;
  const points = [];
  for (const id of RESEARCH_ORDER) {
    const path = RESEARCH_PATHS[id];
    assert.ok(DEVELOPMENT_BRANCHES[path.branch]);
    const ranks = layout[id].ranks;
    total += ranks.length;
    assert.deepEqual(
      ranks.map((r) => r.rank),
      Array.from({ length: TECH[id].max }, (_, i) => i + 1),
    );
    assert.equal(ranks.filter((r) => r.state === 'next').length, 1);
    for (const p of ranks) {
      assert.ok(p.x > 20 && p.x < plan.width - 20 && p.y > 20 && p.y < plan.height - 20);
      for (const q of points) assert.ok(Math.hypot(q.x - p.x, q.y - p.y) >= 23.9);
      points.push(p);
    }
    const finished = developmentMap([{ id, branch: path.branch, max: TECH[id].max, rank: TECH[id].max }])
      .nodes[id].ranks;
    assert.ok(finished.every((r) => r.state === 'learned'));
  }
  assert.equal(total, 107);
});

test('UI availability and prices agree with authoritative research commands; graph adds no invented gates', () => {
  for (const funded of [false, true])
    for (const established of [false, true])
      for (const id of RESEARCH_ORDER) {
        const p = freshEmpire();
        if (funded) {
          p.colony.stock.credits = 100000;
          p.colony.stock.data = 100000;
        }
        if (established) {
          p.expansionUnlocked = true;
          DYSON_REQUIRED.forEach((b, i) => {
            p.colony.sites[i] = b;
            p.colony.levels[i] = 5;
          });
        }
        for (const rank of [0, Math.max(0, TECH[id].max - 1), TECH[id].max]) {
          p.tech[id] = rank;
          const before = structuredClone(p),
            s = researchRequirements(p, 0, id);
          assert.deepEqual(s.cost, technologyCost(id, rank));
          let result;
          try {
            result = applyEmpire(
              p,
              { op: 'research', tech: id },
              { user: 'pilot', sectors: [], now: 100000, training: true },
            );
          } catch {}
          assert.equal(!!result, s.available, `${id}/${rank}, funded=${funded}, established=${established}`);
          assert.deepEqual(p, before);
          if (result) {
            assert.equal(result.profile.tech[id], rank + 1);
            assert.equal(result.profile.colony.stock.data, p.colony.stock.data - s.cost.data);
          }
        }
      }
});

test('eight-territory milestone, legacy unlocks, learned branches and class breakpoints stay accurate', () => {
  const p = freshEmpire();
  p.colony.stock.data = 10000;
  p.colony.stock.credits = 10000;
  assert.equal(researchRequirements(p, 7, 'expansion').available, false);
  assert.equal(researchRequirements(p, 8, 'expansion').available, true);
  p.expansionUnlocked = true;
  assert.equal(researchRequirements(p, 0, 'expansion').available, true);
  p.tech.armor = 10;
  assert.equal(researchRequirements(p, 0, 'armor').maxed, true);
  assert.ok(restoreEmpire(p));
  for (const [rank, word] of [
    [0, 'не открыты'],
    [1, 'фрегаты'],
    [3, 'крейсеры'],
    [5, 'носители'],
    [8, 'мегакорабли'],
  ])
    assert.ok(researchEffect('shipyard', rank).includes(word));
  assert.equal(researchEffect('weapons', 10), '+80% ударной мощи кораблей');
  assert.equal(researchEffect('economy', 4), '+20 кредитов за смену');
  assert.equal(researchEffect('logistics', 3), '+3 снабжения с каждого форпоста за смену');
});

async function mount(entry, props) {
  const file = await bundleFile({ entry, external: ['react', 'react-dom', 'react-dom/client'] });
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://game.test/', pretendToBeVisual: true });
  const keys = ['window', 'document', 'HTMLElement', 'Node', 'IS_REACT_ACT_ENVIRONMENT'];
  const globals = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
  for (const key of keys) globalThis[key] = key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key];
  const React = await import('react'),
    { createRoot } = await import('react-dom/client');
  const Component = (await import(file)).default;
  const root = createRoot(dom.window.document.getElementById('root'));
  const render = async (next = props) =>
    React.act(async () => root.render(React.createElement(Component, next)));
  await render();
  return {
    dom,
    render,
    find: (s) => dom.window.document.querySelector(s),
    text: () => dom.window.document.body.textContent,
    click: async (el) => {
      assert.ok(el);
      assert.ok(!el.disabled);
      await React.act(async () => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    },
    async close() {
      await React.act(async () => root.unmount());
      dom.window.close();
      Object.assign(globalThis, globals);
    },
  };
}

test('research selection and future-node preview are read-only; only the explicit action sends a technology key', async () => {
  const p = freshEmpire();
  p.colony.stock.data = 1000;
  p.colony.stock.credits = 1000;
  const commands = [];
  const props = { profile: p, ownedCount: 0, busy: false, onResearch: (tech) => commands.push(tech) },
    before = structuredClone(p);
  const h = await mount('src/components/ColonialGame/ResearchTree.tsx', props);
  try {
    assert.equal(h.dom.window.document.querySelectorAll('[data-tree-rank]').length, 107);
    const icons = new Set(
      [...h.dom.window.document.querySelectorAll('[data-development-icon]')].map((e) =>
        e.getAttribute('data-development-icon'),
      ),
    );
    assert.equal(icons.size, 27);
    await h.click(h.find('[data-tree-rank="weapons-8"]'));
    assert.ok(h.text().includes('+64% ударной мощи'));
    assert.ok(h.text().includes('Сначала изучите предыдущие ранги'));
    assert.deepEqual(commands, []);
    assert.deepEqual(p, before);
    await h.click(h.find('article button'));
    assert.deepEqual(commands, ['weapons']);
    await h.render({ ...props, busy: true });
    assert.equal(h.find('article button').disabled, true);
    await h.render(props);
    await h.click(h.find('[data-development-select="dyson"]'));
    assert.equal(h.find('article button').disabled, true);
    await h.click(h.find('[data-development-select="administration"]'));
    assert.ok(h.text().includes('240'));
    assert.ok(h.text().includes('60'));
    assert.equal(h.find('article button').disabled, false);
    const gold = structuredClone(p);
    gold.tech.administration = 1;
    await h.render({ ...props, profile: gold });
    assert.equal(h.find('article button').disabled, true);
    assert.ok(h.text().includes('Максимальный уровень'));
  } finally {
    await h.close();
  }
});

test('campaign skills use semantic illustrations, consume only a selected skill point and remain blocked during an active run', async () => {
  let profile = freshProfile();
  profile.xp = 400;
  const calls = [];
  const props = { profile, busy: false, active: false, onUpgrade: (perk) => calls.push(perk) };
  const h = await mount('src/components/ColonialGame/SkillTree.tsx', props);
  try {
    assert.equal(h.dom.window.document.querySelectorAll('[data-tree-rank]').length, 9);
    await h.click(h.find('[data-development-select="engineering"]'));
    assert.ok(h.text().includes('+8 сплавов'));
    assert.ok(h.find('[data-development-icon="engineering"]'));
    assert.deepEqual(calls, []);
    await h.click(h.find('article button'));
    assert.deepEqual(calls, ['engineering']);
    profile = prepareCommand(profile, { op: 'upgrade', perk: calls[0] }, { id: 'test', seed: 731 });
    await h.render({ ...props, profile });
    assert.equal(profile.upgrades.engineering, 1);
    assert.equal(profile.upgrades.logistics, 0);
    await h.render({ ...props, profile, active: true });
    assert.equal(h.find('article button').disabled, true);
    assert.ok(h.text().includes('между экспедициями'));
    await h.render({ ...props, profile: { ...profile, xp: 200 } });
    assert.equal(h.find('article button').disabled, true);
    assert.ok(h.text().includes('Нужно очко навыков'));
  } finally {
    await h.close();
  }
});
