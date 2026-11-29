export type OrbitAnchor = { id: number; x: number; y: number };
/** Keep all twelve labels selectable, including in the narrow mobile viewport. */
export function layoutOrbitLabels(anchors: OrbitAnchor[], width: number, height: number, selected: number) {
  const compact = width < 500,
    top = compact ? 82 : 42,
    bottom = height - 30;
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const result = new Map<number, { dx: number; dy: number; compact: boolean }>();
  const sorted = [...anchors].sort(
    (a, b) => Number(b.id === selected) - Number(a.id === selected) || a.id - b.id,
  );
  for (const anchor of sorted) {
    const w = compact && anchor.id !== selected ? 36 : 120,
      h = 26;
    const fits = (x: number, y: number) =>
      placed.every((p) => Math.abs(x - p.x) >= (w + p.w) / 2 + 3 || Math.abs(y - p.y) >= (h + p.h) / 2 + 3);
    const clamp = (x: number, y: number) => ({
      x: Math.max(w / 2 + 3, Math.min(width - w / 2 - 3, x)),
      y: Math.max(top + h / 2, Math.min(bottom - h / 2, y)),
    });
    let best: { x: number; y: number } | undefined;
    for (let r = 0; r <= 210 && !best; r += 14) {
      for (let a = 0; a < (r ? 12 : 1); a++) {
        const theta = (a * Math.PI) / 6,
          c = clamp(anchor.x + Math.cos(theta) * r, anchor.y + Math.sin(theta) * r);
        if (fits(c.x, c.y)) {
          best = c;
          break;
        }
      }
    }
    if (!best) {
      for (let y = top + h / 2; y <= bottom - h / 2 && !best; y += h + 4)
        for (let x = w / 2 + 3; x <= width - w / 2 - 3; x += w + 4)
          if (fits(x, y)) {
            best = { x, y };
            break;
          }
    }
    best ??= clamp(anchor.x, anchor.y);
    placed.push({ ...best, w, h });
    result.set(anchor.id, { dx: Math.round(best.x - anchor.x), dy: Math.round(best.y - anchor.y), compact });
  }
  return result;
}
