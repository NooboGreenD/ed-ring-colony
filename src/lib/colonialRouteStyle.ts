/** Visual-only emphasis; ownership, route visibility and travel rules are unchanged. */
export const COLONY_LINK_BRIGHTNESS = 1.045;
export const STANDARD_ROUTE_OPACITY = { svg: 0.5, scene: 0.08 } as const;
export const COLONY_LINK_OPACITY = {
  svg: STANDARD_ROUTE_OPACITY.svg * COLONY_LINK_BRIGHTNESS,
  scene: STANDARD_ROUTE_OPACITY.scene * COLONY_LINK_BRIGHTNESS,
} as const;
