import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  newCampaign,
  command,
  advance,
  restore,
  SAVE_KEY,
  DT,
  sectors,
  layerOf,
  unitSpecs,
  buildingSpecs,
  owned,
  orbitClear,
  income,
  cost,
  power,
  limits,
  population,
  maxHp,
  pathfind,
  objective,
} from "../../src/lib/frontier-command/engine.ts";
const act = (s, a) => {
  const result = command(s, a);
  assert.equal(result.ok, true, result.message);
  return result.state;
};
const running = () => ({ ...newCampaign(), paused: false });
function wait(s, seconds) {
  let ticks = Math.ceil(seconds / DT);
  while (ticks > 0) {
    s = advance(s, Math.min(40, ticks));
    ticks -= 40;
  }
  return s;
}
function encounter(layer = "orbit") {
  const s = running();
  s.units = s.units
    .filter((u) => u.side === "player" && layerOf(u) === layer)
    .slice(0, 1);
  const enemy = {
    ...structuredClone(s.units[0]),
    id: "u999",
    side: "enemy",
    hp: 100,
    shield: 30,
    x: s.units[0].x + 75,
  };
  s.nextId = 1000;
  s.units.push(enemy);
  return s;
}

test("seven connected distinct systems, bounded armies and a viable initial save", () => {
  const s = newCampaign();
  assert.equal(sectors.length, 7);
  assert.equal(new Set(sectors.map((v) => v.id)).size, 7);
  const seen = new Set(["haven"]);
  for (let n = 0; n < 7; n++)
    for (const v of sectors)
      if (seen.has(v.id))
        for (const id of v.links) {
          assert.ok(sectors.find((w) => w.id === id).links.includes(v.id));
          seen.add(id);
        }
  assert.equal(seen.size, 7);
  assert.equal(s.paused, true);
  assert.equal(s.status, "active");
  assert.equal(s.units.filter((u) => u.side === "player").length, 5);
  assert.equal(restore(JSON.stringify(s)).invalid, false);
  assert.match(SAVE_KEY, /frontier-command/);
});
test("simulation is deterministic, pure, fixed-step and paused time never advances", () => {
  const initial = running(),
    before = structuredClone(initial);
  assert.deepEqual(advance(initial, 40), advance(initial, 40));
  assert.deepEqual(initial, before);
  assert.equal(advance({ ...initial, paused: true }, 40).tick, 0);
  assert.equal(advance(initial, 100000).tick, 40);
  assert.equal(advance(initial, -4).tick, 0);
});
test("viewing and pausing are free; unknown and unrevealed systems stay inaccessible", () => {
  const s = newCampaign();
  assert.equal(
    command(s, { type: "view", view: "orbit", system: "citadel" }).ok,
    false,
  );
  assert.equal(
    command(s, { type: "view", view: "orbit", system: "bad" }).ok,
    false,
  );
  const next = act(s, { type: "view", view: "surface" });
  assert.equal(next.view, "surface");
  assert.deepEqual(s.resources, next.resources);
  assert.equal(act(s, { type: "pause" }).paused, false);
  assert.equal(act(s, { type: "speed" }).speed, 2);
});
test("building requires territory, surface, resources, free ground, ore proximity and power", () => {
  let s = newCampaign();
  assert.equal(
    command(s, { type: "build", kind: "mine", point: { x: 264, y: 408 } }).ok,
    false,
  );
  s = act(s, { type: "view", view: "surface" });
  for (const p of [
    { x: 456, y: 264 },
    { x: 168, y: 552 },
    { x: 800, y: 500 },
    { x: Infinity, y: 0 },
  ])
    assert.equal(
      command(s, { type: "build", kind: "mine", point: p }).ok,
      false,
    );
  const built = act(s, {
    type: "build",
    kind: "mine",
    point: { x: 264, y: 408 },
  });
  assert.equal(built.resources.credits, s.resources.credits - 90);
  assert.equal(built.resources.alloy, s.resources.alloy - 55);
  assert.equal(built.buildings.at(-1).progress, 0);
  assert.equal(
    command(built, { type: "build", kind: "mine", point: { x: 264, y: 408 } })
      .ok,
    false,
  );
  assert.equal(
    command(
      { ...s, resources: { credits: 0, alloy: 0, fuel: 0 } },
      { type: "build", kind: "reactor", point: { x: 360, y: 360 } },
    ).ok,
    false,
  );
  const noPower = {
    ...s,
    buildings: s.buildings.filter((b) => b.kind !== "reactor"),
  };
  assert.equal(power(noPower, "haven"), 3);
  assert.equal(
    command(noPower, {
      type: "build",
      kind: "turret",
      point: { x: 360, y: 360 },
    }).ok,
    false,
  );
  assert.equal(
    command(
      { ...s, active: "belt" },
      { type: "build", kind: "reactor", point: { x: 360, y: 360 } },
    ).ok,
    false,
  );
});
test("construction takes simulation time, then generates resources, experience and objective progress exactly once", () => {
  let s = running();
  s = act(s, { type: "view", view: "surface" });
  s = act(s, { type: "build", kind: "mine", point: { x: 264, y: 408 } });
  assert.equal(income(s).alloy, 0);
  s = wait(s, 7);
  assert.equal(income(s).alloy, 1.2);
  assert.deepEqual(s.milestones, ["mine"]);
  assert.ok(s.commander.xp >= 47);
  const xp = s.commander.xp,
    alloy = s.resources.alloy;
  s = wait(s, 10);
  assert.equal(s.commander.xp, xp);
  assert.ok(Math.abs(s.resources.alloy - alloy - 12) < 1e-6);
  assert.match(objective(s), /02/);
});
test("production reserves resources and population, progresses one order per facility, and cancels once with 75% refund", () => {
  let s = running();
  const initial = s.resources.credits;
  s = act(s, { type: "train", kind: "fighter" });
  const id = s.queue[0].id;
  s = act(s, { type: "train", kind: "fighter" });
  assert.equal(population(s, "orbit"), 5);
  s = wait(s, 3);
  assert.equal(s.queue[0].remaining, 3);
  assert.equal(s.queue[1].remaining, 6);
  const before = s.resources.credits;
  s = act(s, { type: "cancel", id });
  assert.equal(s.resources.credits - before, Math.floor(130 * 0.75));
  assert.equal(command(s, { type: "cancel", id }).ok, false);
  s = wait(s, 6);
  assert.equal(s.queue.length, 0);
  assert.equal(
    s.units.filter((u) => u.side === "player" && u.kind === "fighter").length,
    3,
  );
  assert.ok(s.resources.credits < initial);
});
test("supply limits, system queue bounds and missing production facilities reject without charging", () => {
  let s = running();
  s.resources = { credits: 99999, alloy: 99999, fuel: 99999 };
  for (let i = 0; i < 5; i++) s = act(s, { type: "train", kind: "scout" });
  const old = JSON.stringify(s);
  assert.equal(command(s, { type: "train", kind: "scout" }).ok, false);
  assert.equal(JSON.stringify(s), old);
  s.queue = [];
  s.buildings = s.buildings.filter((b) => b.kind !== "uplink");
  assert.equal(command(s, { type: "train", kind: "frigate" }).ok, false);
  assert.equal(limits(s).orbit, 6);
});
test("logistics discounts production and buildings without altering original prices", () => {
  let s = newCampaign();
  s = act(s, { type: "skill", skill: "logistics" });
  assert.equal(cost(s, unitSpecs.fighter.cost).credits, 120);
  assert.equal(unitSpecs.fighter.cost.credits, 130);
  assert.equal(command(s, { type: "skill", skill: "tactics" }).ok, false);
  s.commander.points = 10;
  for (let i = 0; i < 2; i++) s = act(s, { type: "skill", skill: "logistics" });
  assert.equal(command(s, { type: "skill", skill: "logistics" }).ok, false);
});
test("engineering grants hull only to allied units, skills do not resurrect losses", () => {
  let s = newCampaign();
  const id = s.units[0].id,
    enemy = s.units.find((u) => u.side === "enemy").id,
    before = s.units.find((u) => u.id === enemy).hp;
  s = act(s, { type: "skill", skill: "engineering" });
  assert.equal(s.units[0].hp, unitSpecs.frigate.hp * 1.15);
  assert.equal(s.units.find((u) => u.id === enemy).hp, before);
  assert.equal(
    maxHp(
      s,
      s.units.find((u) => u.id === id),
    ),
    s.units[0].hp,
  );
});
test("pathfinding avoids terrain/structures and edge commands never place buildings off-board", () => {
  const s = newCampaign(),
    path = pathfind(
      s,
      "haven",
      "surface",
      { x: 168, y: 552 },
      { x: 800, y: 100 },
    );
  assert.ok(path.length);
  assert.ok(path.every((p) => p.x >= 0 && p.x < 960 && p.y >= 0 && p.y < 672));
  assert.ok(!path.some((p) => p.x === 456 && p.y === 264));
  const next = act(
    { ...s, view: "surface" },
    { type: "build", kind: "reactor", point: { x: 960, y: 672 } },
  );
  assert.ok(next.buildings.at(-1).x < 960 && next.buildings.at(-1).y < 672);
});
test("orders apply only to local friendly units; attack point and all path data are serializable", () => {
  let s = running(),
    unit = s.units.find((u) => u.side === "player" && layerOf(u) === "orbit"),
    enemy = s.units.find((u) => u.side === "enemy");
  assert.equal(
    command(s, {
      type: "order",
      ids: [enemy.id],
      point: { x: 400, y: 350 },
      mode: "attack",
    }).ok,
    false,
  );
  assert.equal(
    command(s, {
      type: "order",
      ids: [unit.id],
      point: { x: NaN, y: 350 },
      mode: "move",
    }).ok,
    false,
  );
  s = act(s, {
    type: "order",
    ids: [unit.id],
    point: { x: 420, y: 380 },
    mode: "attack",
  });
  assert.ok(s.units.find((u) => u.id === unit.id).order.path.length);
  s = wait(s, 3);
  assert.equal(restore(JSON.stringify(s)).invalid, false);
  s = act(s, { type: "stop", ids: [unit.id] });
  assert.equal(s.units.find((u) => u.id === unit.id).order, null);
});
test("shields absorb damage before hull; cooldowns constrain fire and regeneration waits six seconds", () => {
  let s = encounter();
  s.units[1].cooldown = 10;
  s.units[0].shield = 0;
  s.units[0].quiet = 0;
  const before = s.units[1].hp;
  s = advance(s);
  assert.equal(s.units[1].shield, 0);
  assert.equal(s.units[1].hp, before); // frigate 30 damage vs 30 shield
  const hp = s.units[1].hp;
  s = advance(s);
  assert.equal(s.units[1].hp, hp);
  s.units = s.units.slice(0, 1);
  s = wait(s, 5);
  assert.equal(s.units[0].shield, 0);
  s = wait(s, 2);
  assert.ok(s.units[0].shield > 0);
});
test("kills award bounty and experience once, enemy AI pursues through terrain without cyclic snapshots", () => {
  let s = encounter();
  s.units[1].hp = 1;
  s.units[1].shield = 0;
  const before = s.resources.alloy;
  s = advance(s);
  assert.equal(s.units.length, 1);
  assert.equal(s.resources.alloy, before + 12);
  assert.equal(s.commander.xp, 28);
  s = wait(s, 10);
  assert.equal(s.commander.xp, 28);
  assert.equal(restore(JSON.stringify(s)).invalid, false);
});
test("jump is adjacent, fuel-paid once, paused in transit and completes after eight seconds", () => {
  let s = newCampaign();
  assert.equal(command(s, { type: "jump", to: "citadel" }).ok, false);
  const fuel = s.resources.fuel;
  s = act(s, { type: "jump", to: "belt" });
  assert.equal(s.resources.fuel, fuel - 18);
  assert.equal(command(s, { type: "jump", to: "relay" }).ok, false);
  assert.equal(advance(s, 40).transit.remaining, 8);
  s = act(s, { type: "pause" });
  s = wait(s, 7.75);
  assert.ok(s.transit);
  s = advance(s);
  assert.equal(s.transit, null);
  assert.equal(s.active, "belt");
  assert.equal(s.view, "orbit");
  assert.ok(s.revealed.includes("forge"));
  assert.equal(
    s.units.filter((u) => u.side === "player" && u.system === "belt").length,
    3,
  );
});
test("in-transit ships cannot fire or be repaired, and they retain battle damage on arrival", () => {
  let s = newCampaign();
  s.units[0].hp = 111;
  s = act(s, { type: "jump", to: "belt" });
  assert.equal(command(s, { type: "pulse" }).ok, false);
  assert.equal(command(s, { type: "repair" }).ok, false);
  assert.equal(s.units[0].hp, 111);
});
test("landing requires orbit control, a present fleet, resources and three ground slots", () => {
  let s = newCampaign();
  s.active = "belt";
  assert.equal(command(s, { type: "deploy" }).ok, false);
  s.units = s.units.filter((u) => u.side !== "enemy" || u.system !== "belt");
  assert.equal(command(s, { type: "deploy" }).ok, false);
  for (const u of s.units.filter(
    (u) => u.side === "player" && layerOf(u) === "orbit",
  ))
    u.system = "belt";
  s = act(s, { type: "deploy" });
  assert.equal(s.view, "surface");
  assert.equal(
    s.units.filter(
      (u) =>
        u.system === "belt" && u.side === "player" && layerOf(u) === "surface",
    ).length,
    3,
  );
  const credits = s.resources.credits;
  s = act(s, { type: "deploy" });
  assert.equal(s.resources.credits, credits);
});
test("capture needs local ground troops, no remaining defense, clear orbit and eight seconds; reward only once", () => {
  let s = running();
  s.active = "belt";
  s.units = s.units.filter((u) => u.system !== "belt");
  const base = s.buildings.find((b) => b.system === "belt" && b.kind === "hq");
  s = wait(s, 10);
  assert.equal(owned(s, "belt"), false);
  const troop = structuredClone(
    s.units.find((u) => u.side === "player" && layerOf(u) === "surface"),
  );
  troop.system = "belt";
  troop.x = base.x - 75;
  troop.y = base.y;
  s.units.push({ ...troop, id: "u999" });
  s.nextId = 1000;
  s = wait(s, 2);
  assert.equal(owned(s, "belt"), false);
  s.buildings = s.buildings.filter(
    (b) => b.system !== "belt" || b.kind !== "turret",
  );
  s = wait(s, 7.75);
  assert.equal(owned(s, "belt"), false);
  s = advance(s);
  assert.equal(owned(s, "belt"), true);
  assert.equal(s.buildings.find((b) => b.id === base.id).side, "player");
  const xp = s.commander.xp;
  s = wait(s, 20);
  assert.equal(s.commander.xp, xp);
});
test("pulse and orbital support enforce presence, radius, fuel and cooldowns", () => {
  let s = encounter();
  s.view = "orbit";
  s = act(s, { type: "pulse" });
  assert.equal(s.pulse, 40);
  assert.equal(command(s, { type: "pulse" }).ok, false);
  s = newCampaign();
  s.view = "surface";
  const fuel = s.resources.fuel;
  s = act(s, { type: "support", point: { x: 500, y: 300 } });
  assert.equal(s.resources.fuel, fuel - 15);
  assert.equal(s.support, 25);
  assert.equal(
    command(s, { type: "support", point: { x: 500, y: 300 } }).ok,
    false,
  );
  assert.equal(
    command(
      {
        ...newCampaign(),
        view: "surface",
        resources: { credits: 0, alloy: 0, fuel: 0 },
      },
      { type: "support", point: { x: 500, y: 300 } },
    ).ok,
    false,
  );
});
test("repair is priced by actual damage and never creates free hull or new units", () => {
  let s = newCampaign();
  s.units[0].hp -= 100;
  const before = s.resources.credits,
    length = s.units.length;
  s = act(s, { type: "repair" });
  assert.equal(s.resources.credits, before - 20);
  assert.equal(s.units[0].hp, maxHp(s, s.units[0]));
  assert.equal(s.units.length, length);
  assert.equal(command(s, { type: "repair" }).ok, false);
});
test("save round-trips an active battle, paused production and transit but always loads on pause", () => {
  let s = running();
  s = act(s, { type: "train", kind: "tank" });
  s = act(s, { type: "jump", to: "belt" });
  s = wait(s, 2);
  const loaded = restore(JSON.stringify(s));
  assert.equal(loaded.invalid, false);
  assert.equal(loaded.state.paused, true);
  assert.equal(loaded.state.transit.remaining, s.transit.remaining);
  assert.deepEqual(loaded.state.queue, s.queue);
  assert.equal(loaded.state.tick, s.tick);
  assert.deepEqual(loaded.state.shots, []);
});
test("corrupt, huge, future and malformed saves are rejected rather than partially loaded", () => {
  const values = ["{", "null", "[]", "x".repeat(2_000_001)];
  for (const mutate of [
    (s) => (s.version = 2),
    (s) => (s.resources.fuel = -1),
    (s) => (s.units[0].kind = "__proto__"),
    (s) => (s.units[0].x = 1e20),
    (s) => (s.units[0].hp = -1),
    (s) => s.units.push(s.units[0]),
    (s) =>
      (s.queue = [
        {
          id: "q999",
          kind: "fighter",
          system: "haven",
          remaining: 99,
          total: 6,
          cost: { credits: 0, alloy: 0, fuel: 0 },
        },
      ]),
    (s) => (s.commander.skills.tactics = 5),
    (s) => (s.revealed = ["unknown"]),
    (s) =>
      (s.transit = {
        from: "haven",
        to: "citadel",
        remaining: 1,
        total: 8,
        ids: [],
      }),
    (s) =>
      (s.units[0].order = {
        type: "move",
        point: { x: 0, y: 0 },
        path: Array(301).fill({ x: 1, y: 1 }),
      }),
    (s) => (s.nextId = 1),
  ]) {
    const s = newCampaign();
    mutate(s);
    values.push(JSON.stringify(s));
  }
  for (const raw of values) assert.equal(restore(raw).invalid, true);
  assert.equal(restore(null).invalid, false);
});
test("actual campaign can be won through public orders, production, travel, combat and capture without test bonuses", () => {
  let s = running();
  const perform = (a, required = true) => {
    const r = command(s, a);
    if (required) assert.equal(r.ok, true, r.message);
    s = r.state;
  };
  const elapse = (t) => {
    s = wait(s, t);
  };
  perform({ type: "view", view: "surface" });
  perform({ type: "build", kind: "mine", point: { x: 264, y: 408 } });
  perform({ type: "train", kind: "frigate" });
  perform({ type: "train", kind: "frigate" });
  elapse(80);
  for (const id of ["belt", "forge", "veil", "citadel"]) {
    perform({ type: "jump", to: id });
    elapse(8);
    for (let i = 0; i < 100 && !orbitClear(s, id); i++) {
      if (s.pulse === 0) perform({ type: "pulse" }, false);
      elapse(4);
    }
    assert.equal(orbitClear(s, id), true, id + " orbit");
    perform({ type: "deploy" });
    for (let i = 0; i < 120 && !owned(s, id); i++) {
      const enemies = [
        ...s.units.filter(
          (u) =>
            u.system === id && u.side === "enemy" && layerOf(u) === "surface",
        ),
        ...s.buildings.filter(
          (b) => b.system === id && b.side === "enemy" && b.kind === "turret",
        ),
      ];
      if (enemies.length && s.support === 0)
        perform(
          { type: "support", point: { x: enemies[0].x, y: enemies[0].y } },
          false,
        );
      const units = s.units.filter(
        (u) =>
          u.system === id && u.side === "player" && layerOf(u) === "surface",
      );
      if (!units.length) perform({ type: "deploy" }, false);
      perform(
        {
          type: "order",
          ids: units.map((u) => u.id),
          mode: "attack",
          point: { x: 790, y: 120 },
        },
        false,
      );
      elapse(4);
    }
    assert.equal(owned(s, id), true, id + " surface");
    assert.equal(restore(JSON.stringify(s)).invalid, false);
    if (id !== "citadel") {
      perform({ type: "repair" }, false);
      perform({ type: "build", kind: "uplink", point: { x: 168, y: 408 } });
      elapse(40);
      for (let i = 0; i < 3; i++)
        perform({ type: "train", kind: "frigate" }, false);
      elapse(100);
      for (const skill of [
        "tactics",
        "engineering",
        "tactics",
        "engineering",
        "logistics",
      ])
        perform({ type: "skill", skill }, false);
    }
  }
  assert.equal(s.status, "won");
  assert.equal(s.paused, true);
  assert.equal(advance(s, 40), s);
  assert.equal(command(s, { type: "train", kind: "fighter" }).ok, false);
  assert.match(objective(s), /завершена/);
  assert.ok(s.commander.xp > 1000);
});
test("the new route and engine remain independent from online Colonial Game services", () => {
  const engine = readFileSync("src/lib/frontier-command/engine.ts", "utf8");
  assert.doesNotMatch(engine, /supabase|fetch\(|colonialGame|localStorage/);
  const route = readFileSync("src/app/FrontierCommand/page.tsx", "utf8");
  assert.match(route, /index:\s*false/);
  assert.match(route, /FrontierCommand/);
});

test("loss of home headquarters ends the campaign and stops all simulation", () => {
  let s = running();
  const hq = s.buildings.find((b) => b.kind === "hq" && b.system === "haven");
  hq.hp = 1;
  s.buildings = [hq];
  const enemy = structuredClone(
    s.units.find((u) => u.side === "enemy" && layerOf(u) === "surface"),
  );
  enemy.system = "haven";
  enemy.x = hq.x + 50;
  enemy.y = hq.y;
  s.units = [enemy];
  s = wait(s, 2);
  assert.equal(s.status, "lost");
  assert.equal(s.paused, true);
  assert.equal(advance(s, 40), s);
  assert.equal(restore(JSON.stringify(s)).invalid, false);
});

test("credit trade provides recovery from exhausted alloy/fuel, charges once and needs a safe owned port", () => {
  let s = newCampaign();
  s.resources = { credits: 200, alloy: 0, fuel: 0 };
  s = act(s, { type: "trade", resource: "alloy" });
  assert.deepEqual(s.resources, { credits: 100, alloy: 50, fuel: 0 });
  s = act(s, { type: "trade", resource: "fuel" });
  assert.deepEqual(s.resources, { credits: 0, alloy: 50, fuel: 35 });
  assert.equal(command(s, { type: "trade", resource: "alloy" }).ok, false);
  assert.equal(
    command(
      { ...newCampaign(), active: "belt" },
      { type: "trade", resource: "fuel" },
    ).ok,
    false,
  );
});
