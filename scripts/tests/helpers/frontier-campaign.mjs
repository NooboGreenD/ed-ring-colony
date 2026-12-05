import {
  newCampaign,
  command,
  advance,
  layerOf,
  orbitClear,
  owned,
} from "../../../src/lib/frontier-command/engine.ts";
/** A campaign witness using only the same public commands as the UI. No extra resources or edited combat stats. */
export function campaignWitness(beforeVictory = false) {
  let state = { ...newCampaign(), paused: false };
  const act = (a, required = true) => {
    const r = command(state, a);
    if (!r.ok && required) throw Error(r.message);
    state = r.state;
  };
  const wait = (seconds) => {
    let ticks = Math.ceil(seconds / 0.25);
    while (ticks > 0) {
      state = advance(state, Math.min(ticks, 40));
      ticks -= 40;
    }
  };
  act({ type: "view", view: "surface" });
  act({ type: "build", kind: "mine", point: { x: 264, y: 408 } });
  act({ type: "train", kind: "frigate" });
  act({ type: "train", kind: "frigate" });
  wait(80);
  for (const id of ["belt", "forge", "veil", "citadel"]) {
    act({ type: "jump", to: id });
    wait(8);
    for (let i = 0; i < 100 && !orbitClear(state, id); i++) {
      if (state.pulse === 0) act({ type: "pulse" }, false);
      wait(4);
    }
    if (!orbitClear(state, id)) throw Error("Witness orbital defeat: " + id);
    act({ type: "deploy" });
    for (let i = 0; i < 120 && !owned(state, id); i++) {
      const enemies = [
        ...state.units.filter(
          (u) =>
            u.system === id && u.side === "enemy" && layerOf(u) === "surface",
        ),
        ...state.buildings.filter(
          (b) => b.system === id && b.side === "enemy" && b.kind === "turret",
        ),
      ];
      if (id === "citadel" && beforeVictory && !enemies.length)
        return { ...state, paused: true };
      if (enemies.length && state.support === 0)
        act(
          { type: "support", point: { x: enemies[0].x, y: enemies[0].y } },
          false,
        );
      const units = state.units.filter(
        (u) =>
          u.system === id && u.side === "player" && layerOf(u) === "surface",
      );
      if (!units.length) act({ type: "deploy" }, false);
      act(
        {
          type: "order",
          ids: units.map((u) => u.id),
          mode: "attack",
          point: { x: 790, y: 120 },
        },
        false,
      );
      wait(4);
    }
    if (!owned(state, id)) throw Error("Witness surface defeat: " + id);
    if (id !== "citadel") {
      act({ type: "repair" }, false);
      act({ type: "build", kind: "uplink", point: { x: 168, y: 408 } });
      wait(40);
      for (let i = 0; i < 3; i++)
        act({ type: "train", kind: "frigate" }, false);
      wait(100);
      for (const skill of [
        "tactics",
        "engineering",
        "tactics",
        "engineering",
        "logistics",
      ])
        act({ type: "skill", skill }, false);
    }
  }
  return state;
}
