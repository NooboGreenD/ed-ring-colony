/** Shared political-era baseline. Existing realms are never re-gated or reset. */
export const REALM_SYSTEMS_REQUIRED = 400;
export const REALM_BASE_CAPACITY = {
  republic: REALM_SYSTEMS_REQUIRED + 40,
  federation: REALM_SYSTEMS_REQUIRED + 120,
  directorate: REALM_SYSTEMS_REQUIRED + 80,
} as const;
