import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  circuits as allCircuits,
  rotateMask,
  rotatable,
  startRun,
  analyze,
  step,
  replay,
  restore,
  newCampaign,
  recordWin,
  unlocked,
  MAX_ACTIONS,
  SAVE_KEY,
  legalAction,
} from "../../src/lib/emergency-circuit/engine.ts";
const circuits = allCircuits.slice(0, 4);
const solutions = JSON.parse(
  readFileSync(
    "scripts/tests/fixtures/emergency-circuit-solutions.json",
    "utf8",
  ),
);
const solved = (c) => ({
  ...startRun(c),
  rotations: Object.fromEntries(c.modules.map((m) => [m.id, 0])),
  isolated: c.modules.filter((m) => m.kind === "breaker").map((m) => m.id),
});

test("four increasing, deterministic circuits start unsolved, fit the board and have sealed solutions", () => {
  assert.equal(circuits.length, 4);
  for (const c of circuits) {
    assert.equal(new Set(c.modules.map((m) => m.id)).size, c.modules.length);
    assert.equal(c.modules.filter((m) => m.kind === "source").length, 1);
    assert.ok(
      c.modules.every(
        (m) =>
          m.id === m.y * c.size + m.x &&
          m.x >= 0 &&
          m.x < c.size &&
          m.y >= 0 &&
          m.y < c.size &&
          m.mask > 0 &&
          m.mask < 16,
      ),
    );
    assert.ok(c.modules.filter((m) => m.kind === "load").length >= 2);
    assert.equal(analyze(c, startRun(c)).complete, false);
    const result = analyze(c, solved(c));
    assert.equal(result.complete, true);
    assert.equal(result.demand, c.capacity);
    assert.equal(result.leaks.length, 0);
  }
});
for (const c of circuits)
  test(`${c.id}: real action fixture restores all systems without tripping and within par`, () => {
    const a = solutions[c.id];
    const result = replay(c, a);
    assert.equal(result.valid, true);
    assert.equal(result.run.status, "restored");
    assert.equal(result.run.trips, 0);
    assert.equal(result.run.moves, a.length);
    assert.ok(a.length <= c.par);
    assert.equal(
      step(c, result.run, { type: "rotate", id: c.modules[0].id, direction: 1 })
        .accepted,
      false,
    );
    assert.deepEqual(replay(c, a).run, result.run);
  });
test("all masks rotate reversibly and four clockwise steps restore exact state", () => {
  for (let m = 0; m < 16; m++)
    for (let r = -8; r <= 8; r++)
      assert.equal(rotateMask(rotateMask(m, r), -r), m);
  const c = circuits[0],
    m = c.modules.find(rotatable);
  let run = startRun(c);
  const before = structuredClone(run);
  for (let i = 0; i < 4; i++)
    run = step(c, run, { type: "rotate", id: m.id, direction: 1 }).run;
  assert.deepEqual(run.rotations, before.rotations);
  assert.equal(run.moves, 4);
  assert.deepEqual(startRun(c), before);
});
test("source, loads and fault modules cannot rotate; isolating a normal wire is rejected", () => {
  for (const c of circuits)
    for (const m of c.modules) {
      const run = startRun(c);
      if (!rotatable(m))
        assert.equal(
          step(c, run, { type: "rotate", id: m.id, direction: 1 }).accepted,
          false,
        );
      if (m.kind !== "breaker")
        assert.equal(
          step(c, run, { type: "isolate", id: m.id }).accepted,
          false,
        );
    }
});
test("testing an open circuit trips protection; reset keeps wiring and moves; undo replay is exact", () => {
  const c = circuits[0],
    run = startRun(c),
    tripped = step(c, run, { type: "test" }).run;
  assert.equal(tripped.status, "tripped");
  assert.equal(tripped.trips, 1);
  assert.equal(step(c, tripped, { type: "test" }).accepted, false);
  assert.equal(
    step(c, tripped, { type: "rotate", id: 1, direction: 1 }).accepted,
    false,
  );
  const reset = step(c, tripped, { type: "reset" }).run;
  assert.equal(reset.status, "editing");
  assert.deepEqual(reset.rotations, run.rotations);
  assert.equal(reset.trips, 1);
  assert.equal(reset.moves, 2);
  assert.deepEqual(replay(c, []).run, run);
  assert.equal(step(c, run, { type: "reset" }).accepted, false);
});
test("reciprocal contacts are required and board edges never wrap to another row", () => {
  const c = {
    ...circuits[0],
    size: 2,
    modules: [
      {
        id: 1,
        x: 1,
        y: 0,
        mask: 2,
        kind: "source",
        label: "source",
        demand: 0,
        initialRotation: 0,
      },
      {
        id: 2,
        x: 0,
        y: 1,
        mask: 8,
        kind: "load",
        label: "load",
        demand: 1,
        initialRotation: 0,
      },
    ],
  };
  const a = analyze(c, startRun(c));
  assert.deepEqual(a.powered, [1]);
  assert.deepEqual(a.leaks, [{ id: 1, direction: 1 }]);
  assert.deepEqual(a.missing, [2]);
});
test("energized fault trips even when every required load is connected; isolation resolves it", () => {
  const c = circuits[1],
    run = solved(c);
  run.isolated = [];
  assert.ok(analyze(c, run).faults.length);
  assert.equal(analyze(c, run).missing.length, 0);
  assert.match(step(c, run, { type: "test" }).run.message, /пробитую/);
  assert.equal(analyze(c, solved(c)).complete, true);
});
test("ballast causes overload, safe isolation restores exact capacity", () => {
  const c = circuits[2],
    run = solved(c);
  run.isolated = [];
  const a = analyze(c, run);
  assert.equal(a.demand, 12);
  assert.equal(a.capacity, 8);
  assert.equal(a.faults.length, 0);
  assert.equal(a.missing.length, 0);
  assert.match(step(c, run, { type: "test" }).run.message, /Перегрузка/);
  assert.equal(analyze(c, solved(c)).demand, 8);
});
test("final circuit independently needs both fault and ballast isolated", () => {
  const c = circuits[3],
    run = solved(c);
  for (const id of run.isolated) {
    const partial = { ...run, isolated: run.isolated.filter((x) => x !== id) };
    assert.equal(analyze(c, partial).complete, false);
  }
});
test("isolation is reversible, sealed facing contacts do not leak and downstream stays dark", () => {
  const c = circuits[1],
    r = solved(c),
    id = r.isolated[0];
  assert.equal(analyze(c, r).leaks.length, 0);
  assert.equal(analyze(c, r).faults.length, 0);
  const closed = step(c, r, { type: "isolate", id }).run;
  assert.deepEqual(closed.isolated, []);
  assert.ok(analyze(c, closed).faults.length);
  assert.deepEqual(step(c, closed, { type: "isolate", id }).run.isolated, [id]);
});
test("safe incomplete circuit does not trip and does not count as a victory", () => {
  const c = {
    ...circuits[0],
    size: 3,
    modules: [
      {
        id: 0,
        x: 0,
        y: 0,
        mask: 2,
        kind: "source",
        label: "source",
        demand: 0,
        initialRotation: 0,
      },
      {
        id: 1,
        x: 1,
        y: 0,
        mask: 8,
        kind: "load",
        label: "load",
        demand: 1,
        initialRotation: 0,
      },
      {
        id: 8,
        x: 2,
        y: 2,
        mask: 1,
        kind: "load",
        label: "other",
        demand: 1,
        initialRotation: 0,
      },
    ],
  };
  const result = step(c, startRun(c), { type: "test" }).run;
  assert.equal(result.status, "editing");
  assert.equal(result.trips, 0);
  assert.match(result.message, /без питания/);
});
test("campaign unlocks sequentially from verified replay and round-trips wins and current progress", () => {
  let campaign = newCampaign();
  assert.equal(unlocked(campaign, 1), false);
  for (let i = 0; i < circuits.length; i++) {
    campaign = recordWin({
      ...campaign,
      circuitId: circuits[i].id,
      actions: solutions[circuits[i].id],
    });
    assert.ok(campaign.completions[circuits[i].id]);
    assert.deepEqual(restore(JSON.stringify(campaign)), {
      campaign,
      invalid: false,
    });
  }
  assert.equal(Object.keys(campaign.completions).length, 4);
  assert.match(SAVE_KEY, /emergency-circuit:v1/);
});
test("best repair persists through replay, undo and later slower solutions", () => {
  const c = circuits[0],
    a = solutions[c.id],
    campaign = recordWin({ ...newCampaign(), actions: a });
  const m = c.modules.find(rotatable),
    extra = Array.from({ length: 4 }, () => ({
      type: "rotate",
      id: m.id,
      direction: 1,
    }));
  const slower = recordWin({ ...campaign, actions: [...extra, ...a] });
  assert.deepEqual(slower.completions[c.id], a);
  const undone = { ...campaign, actions: a.slice(0, -1) };
  assert.equal(replay(c, undone.actions).run.status, "editing");
  assert.ok(undone.completions[c.id]);
});
test("corrupt, forged, future and out-of-order saves are rejected without trusting derived state", () => {
  const base = newCampaign();
  for (const raw of [
    "{",
    "null",
    "[]",
    JSON.stringify({ ...base, version: 2 }),
    JSON.stringify({ ...base, circuitId: "evacuation" }),
    JSON.stringify({
      ...base,
      actions: [{ type: "rotate", id: 999, direction: 1 }],
    }),
    JSON.stringify({ ...base, actions: null }),
    JSON.stringify({ ...base, completions: { airlock: [] } }),
    JSON.stringify({
      ...base,
      completions: { quarantine: solutions.quarantine },
    }),
    JSON.stringify({ ...base, actions: [{ type: "reset" }] }),
  ])
    assert.equal(restore(raw).invalid, true, raw);
  assert.deepEqual(restore(null), { campaign: base, invalid: false });
  assert.equal(
    recordWin({ ...base, actions: [] }).completions.airlock,
    undefined,
  );
});
test("bounded action journal and malformed commands are rejected safely", () => {
  for (const a of [
    null,
    {},
    "test",
    { type: "rotate", id: 1, direction: 0 },
    { type: "isolate", id: 1.2 },
    { type: "cheat" },
  ])
    assert.equal(legalAction(a), false);
  assert.equal(
    replay(circuits[0], Array(MAX_ACTIONS + 1).fill({ type: "test" })).valid,
    false,
  );
  assert.equal(
    replay(circuits[0], [{ type: "test" }, { type: "test" }]).valid,
    false,
  );
});
