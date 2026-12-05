import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  circuits,
  startRun,
  analyze,
  rotateMask,
  step,
  replay,
  recordWin,
  restore,
  newCampaign,
  unlocked,
  MAX_ACTIONS,
  SAVE_KEY,
} from "../../src/lib/emergency-circuit/engine.ts";
import { generateCircuit } from "../../src/lib/emergency-circuit/campaign.ts";
import { solution } from "./helpers/emergency-solutions.mjs";
const fingerprint = (v) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const pins = JSON.parse(
  readFileSync(
    "scripts/tests/fixtures/emergency-circuit-fingerprints.json",
    "utf8",
  ),
);

test("104 persistent layouts and original four missions have frozen compatibility fingerprints", () => {
  assert.equal(circuits.length, 104);
  assert.equal(new Set(circuits.map((c) => c.id)).size, 104);
  assert.equal(fingerprint(circuits.slice(0, 4)), pins.originals);
  assert.equal(fingerprint(circuits.slice(4)), pins.expansion);
  assert.equal(SAVE_KEY, "ed-ring:emergency-circuit:v1");
});
for (const [i, c] of circuits.slice(4).entries())
  test(`${c.number} ${c.name}: seeded, unsolved, unique legal layout and replayable solution`, () => {
    assert.deepEqual(generateCircuit(i), c);
    assert.equal(analyze(c, startRun(c)).complete, false);
    assert.equal(new Set(c.modules.map((m) => m.id)).size, c.modules.length);
    assert.ok(
      c.modules.every(
        (m) =>
          m.id === m.y * c.size + m.x &&
          m.mask > 0 &&
          m.mask < 16 &&
          m.x >= 0 &&
          m.x < c.size &&
          m.y >= 0 &&
          m.y < c.size,
      ),
    );
    assert.equal(c.modules.filter((m) => m.kind === "source").length, 1);
    assert.ok(c.modules.some((m) => m.kind === "diode"));
    assert.ok(c.modules.some((m) => m.kind === "breaker"));
    assert.ok(c.modules.some((m) => m.kind === "fault"));
    if (i >= 10) assert.ok(c.modules.some((m) => m.kind === "relay"));
    if (i >= 30) assert.ok(c.modules.some((m) => m.kind === "link"));
    for (const m of c.modules.filter((m) => m.kind === "link")) {
      assert.equal(c.modules.find((n) => n.id === m.peer)?.peer, m.id);
      assert.equal(c.modules.find((n) => n.id === m.peer)?.label, m.label);
    }
    const actions = solution(c);
    assert.ok(actions.length <= MAX_ACTIONS);
    assert.ok(actions.length <= c.par);
    const { run, valid } = replay(c, actions);
    assert.equal(valid, true);
    assert.equal(run.status, "restored");
    assert.equal(run.trips, 0);
    const a = analyze(c, run);
    assert.equal(a.complete, true);
    assert.deepEqual(a.blocked, []);
    assert.equal(a.demand, c.capacity);
    assert.equal(a.leaks.length, 0);
  });
test("all 100 new topologies are distinct, and size/mean workload increase across sectors", () => {
  assert.equal(
    new Set(
      circuits.slice(4).map((c) =>
        fingerprint(
          c.modules.map(({ id, mask, kind, input, peer }) => ({
            id,
            mask,
            kind,
            input,
            peer,
          })),
        ),
      ),
    ).size,
    100,
  );
  const first = circuits.slice(4, 14),
    last = circuits.slice(94, 104);
  assert.equal(first[0].size, 6);
  assert.equal(last[0].size, 10);
  assert.ok(
    last.reduce((s, c) => s + c.modules.length, 0) >
      first.reduce((s, c) => s + c.modules.length, 0) * 1.5,
  );
  assert.ok(
    last.reduce((s, c) => s + solution(c).length, 0) >
      first.reduce((s, c) => s + solution(c).length, 0) * 1.5,
  );
  assert.throws(() => generateCircuit(-1));
  assert.throws(() => generateCircuit(100));
});
const node = (id, x, y, mask, kind, extras = {}) => ({
  id,
  x,
  y,
  mask,
  kind,
  label: kind,
  demand: 0,
  initialRotation: 0,
  ...extras,
});
const line = (middle) => ({
  ...circuits[0],
  id: "test",
  size: 3,
  capacity: 2,
  modules: [
    node(3, 0, 1, 2, "source"),
    middle,
    node(5, 2, 1, 8, "load", { demand: 2 }),
  ],
});
test("straight diode blocks reverse polarity despite identical contacts, is reversible and cannot backfeed", () => {
  const c = line(node(4, 1, 1, 10, "diode", { input: 3 })),
    run = startRun(c);
  assert.equal(analyze(c, run).complete, true);
  const reversed = { ...run, rotations: { ...run.rotations, 4: 2 } };
  assert.equal(rotateMask(10, 2), 10);
  assert.deepEqual(analyze(c, reversed).blocked, [4]);
  assert.equal(analyze(c, reversed).complete, false);
  assert.equal(
    step(c, run, { type: "rotate", id: 4, direction: 1 }).accepted,
    true,
  );
  const turned = step(
    c,
    step(c, reversed, { type: "rotate", id: 4, direction: 1 }).run,
    { type: "rotate", id: 4, direction: 1 },
  ).run;
  assert.equal(analyze(c, turned).complete, true);
});
test("elbow diode conducts only from its designated input, not from its output", () => {
  const c = {
    ...line(node(4, 1, 1, 9, "diode", { input: 3 })),
    modules: [
      node(3, 0, 1, 2, "source"),
      node(4, 1, 1, 9, "diode", { input: 3 }),
      node(1, 1, 0, 4, "load", { demand: 2 }),
    ],
  };
  assert.equal(analyze(c, startRun(c)).complete, true);
  c.modules[1].input = 0;
  assert.equal(analyze(c, startRun(c)).complete, false);
});
test("relay is off by default, seals contacts, toggles without rotating and survives replay/undo", () => {
  const c = line(node(4, 1, 1, 10, "relay")),
    initial = startRun(c);
  assert.equal(analyze(c, initial).complete, false);
  assert.equal(analyze(c, initial).leaks.length, 0);
  const on = step(c, initial, { type: "toggle", id: 4 });
  assert.equal(on.accepted, true);
  assert.equal(analyze(c, on.run).complete, true);
  assert.deepEqual(on.run.rotations, initial.rotations);
  assert.equal(
    analyze(c, step(c, on.run, { type: "toggle", id: 4 }).run).complete,
    false,
  );
  assert.equal(
    replay(c, [{ type: "toggle", id: 4 }, { type: "test" }]).run.status,
    "restored",
  );
  assert.deepEqual(replay(c, []).run, initial);
  assert.equal(step(c, initial, { type: "toggle", id: 5 }).accepted, false);
});
test("energy links cross empty space, require mutual pairing and still check physical ports", () => {
  const c = {
    ...circuits[0],
    size: 5,
    capacity: 2,
    modules: [
      node(0, 0, 0, 2, "source"),
      node(1, 1, 0, 8, "link", { peer: 23 }),
      node(23, 3, 4, 2, "link", { peer: 1 }),
      node(24, 4, 4, 8, "load", { demand: 2 }),
    ],
  };
  const run = startRun(c);
  assert.equal(analyze(c, run).complete, true);
  assert.equal(
    analyze(c, { ...run, rotations: { ...run.rotations, 23: 1 } }).safe,
    false,
  );
  c.modules[2].peer = 0;
  assert.equal(analyze(c, startRun(c)).complete, false);
});
test("old campaign upgrades without reset, all 104 sequential wins round-trip and replay unlocks only next level", () => {
  let campaign = newCampaign();
  for (const c of circuits) {
    campaign = recordWin({
      ...campaign,
      circuitId: c.id,
      actions: solution(c),
    });
    assert.ok(campaign.completions[c.id]);
  }
  const restored = restore(JSON.stringify(campaign));
  assert.equal(restored.invalid, false);
  assert.deepEqual(restored.campaign, campaign);
  assert.equal(Object.keys(campaign.completions).length, 104);
  assert.equal(unlocked(campaign, 104), false);
  assert.equal(unlocked(campaign, -1), false);
  const old = {
    ...newCampaign(),
    circuitId: circuits[3].id,
    completions: Object.fromEntries(
      circuits.slice(0, 4).map((c) => [c.id, solution(c)]),
    ),
  };
  const upgraded = restore(JSON.stringify(old));
  assert.equal(upgraded.invalid, false);
  assert.deepEqual(upgraded.campaign, old);
  assert.equal(unlocked(old, 4), true);
  assert.equal(unlocked(old, 5), false);
  const partial = {
    ...old,
    circuitId: circuits[4].id,
    actions: solution(circuits[4]).slice(0, 7),
  };
  assert.deepEqual(restore(JSON.stringify(partial)).campaign, partial);
});
test("forged expansion unlocks and illegal relay actions do not pass save validation", () => {
  assert.equal(
    restore(JSON.stringify({ ...newCampaign(), circuitId: circuits[4].id }))
      .invalid,
    true,
  );
  assert.equal(
    restore(
      JSON.stringify({
        ...newCampaign(),
        actions: [{ type: "toggle", id: 1 }],
      }),
    ).invalid,
    true,
  );
});
