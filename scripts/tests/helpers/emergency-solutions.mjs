import {
  rotatable,
  rotateMask,
} from "../../../src/lib/emergency-circuit/engine.ts";
/** Construct a public-action witness, never serialize derived Run state. */
export function solution(c) {
  const actions = [];
  for (const m of c.modules)
    if (rotatable(m)) {
      let r = m.initialRotation;
      while (m.kind === "diode" ? r !== 0 : rotateMask(m.mask, r) !== m.mask) {
        actions.push({ type: "rotate", id: m.id, direction: 1 });
        r = (r + 1) % 4;
      }
    }
  for (const m of c.modules)
    if (m.kind === "breaker") actions.push({ type: "isolate", id: m.id });
    else if (m.kind === "relay") actions.push({ type: "toggle", id: m.id });
  actions.push({ type: "test" });
  return actions;
}
