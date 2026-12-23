# Atlas: private visited systems

## User interface

Open `/atlas?tab=visited` or the twelfth Atlas tab, **Мои системы / My systems**. It has a separate map-layer checkbox, system-name search, a count of matching/loaded systems, manual refresh, last known visit timestamps (UTC), links to system pages and camera focus. The previous eleven tabs and Alt+1…9 / Alt+0 shortcuts keep their ordering.

All matching loaded systems are rendered as a single turquoise point cloud, selected through the existing spatial map picker. The sidebar renders 100 rows at a time with a “show 100 more” button, but this does **not** limit map points or search. Data is read through keyset-paginated 1000-row requests until the last page, without silently stopping at the PostgREST row limit. If a later request fails, the UI explicitly marks the result incomplete. There is no timer/HUD polling, and an unopened layer performs no visits requests.

## Privacy

- `GET /api/atlas/visited` authenticates the session (Supabase cookie or verified bearer JWT) using `authFromRequest`.
- The server supplies the owner from the verified identity. The endpoint has **no** user/commander selector and rejects unknown query parameters, including `user_id`. The only optional query parameter is the `after` pagination cursor.
- Every database query explicitly filters `user_id`, runs under the user's RLS context (not service role), and selects only system identity, coordinates and last-visit time.
- PostgreSQL grants authenticated clients only SELECT, with `auth.uid() = user_id` RLS. Anonymous reads, client writes and direct client execution of the write RPC are denied. Only trusted service-role ingestion may call the RPC.
- Every response, including errors, has `Cache-Control: private, no-store, max-age=0` and varies on Cookie/Authorization. The browser uses `cache: no-store`; the hook has no localStorage/IndexedDB/global catalogue cache.
- Logout/account switching clears the point list, selection and focus request. Requests from the previous owner are cancelled/invalidated; even a late response cannot restore that owner's data. Token refresh does not re-download the whole catalogue.
- No public EDDN event, public BGS dump or another pilot's observation is attributed to the current pilot. No public travel-sharing endpoint was added.

## Recording and existing history

The new `pilot_visited_systems` table holds **one row per owner and normalized system name**, not an ever-growing row per jump. Valid `FSDJump`, `Location` and `CarrierJump` observations from the existing authenticated `/api/factions/sync` path update it, independently of whether the system has factions. Browser Journal upload, Colonial Helper and the Frontier CAPI journal path use the same shared server recording logic. Names, finite known coordinates and timestamps are validated; targets, scans, missing coordinates and malformed/future timestamps are not treated as visits. Batches are bounded at 500 rows. SQL timestamp comparison makes replay and concurrent imports idempotent and prevents older history from overwriting a newer visit.

Uninhabited systems now travel through the existing observation projection as well, in both TypeScript and the Python Helper. They are **not** converted into faction snapshots. No cargo, delivery, engineering or gameplay progression logic is changed.

This does **not** retrieve the complete Frontier `/visitedstars` archive, nor does it reconstruct unknown past visits from public maps. The existing CAPI integration provides only the journals it actually fetches. For older history, upload historical Journal files on `/account` using the normal import (a full reset is not required). Previous imports did not retain a complete personal visits catalogue, so historical uploads must be repeated to populate it. Already installed Helper versions also need the updated client code to forward uninhabited systems. The Helper's pre-existing bounded offline observation outbox remains bounded at 5000 pending unique systems; for a larger historical/offline backlog use the site's multi-file Journal upload rather than treating that queue as a complete archive.

Private visits are cumulative across ordinary journal re-imports; this change does not automatically clear previously collected visits as part of another section's reset. Account deletion removes them through the auth-user cascade. This feature neither resets progress nor replays gameplay actions.

## Deployment prerequisite

Apply `supabase/migrations/20261219090000_pilot_visited_systems.sql` through the normal migration workflow **before** rolling out new web/Helper ingestion code. No production migration or database write was executed while implementing this feature.

Without the migration, the private GET fails closed with a generic 503 and the UI shows an error, not an empty successful history. The private write path logs a generic warning without breaking existing faction/PowerPlay ingestion and returns a separate `visits.error`. Updated Helper clients keep the batch queued on that error; the browser importer marks the chunk failed and CAPI shows a warning. Older clients do not understand that new status, so apply the migration first and re-import any observations acknowledged by an older client before the migration. There is no speculative data backfill in the migration.

## Checks

- Real PostgreSQL (PGlite) migration test: two distinct owners, RLS, anonymous denial, direct write/RPC denial, timestamp monotonicity and idempotency.
- Endpoint tests: session requirement, own-owner filter, unknown-parameter rejection, sanitized errors, non-cacheability and pagination beyond 1000 rows.
- Hook tests: lazy loading, complete pagination, account switch/logout, late-response suppression, token refresh, 401 clearing.
- Journal projection and ingestion tests, including uninhabited systems and exclusion of EDDN from personal history; shared Python/TS projection fixtures.
- Browser scenarios: desktop >1000 catalogue, full search, point click, focus, visibility and expired session; guest and mobile 320px; existing detention/Copperhead scenarios.

An additional existing `factions-ui.test.mjs` integration assertion expects the contiguous admin-tab sequence `'powerplay', 'factions', 'community-goals', 'backup'`, while the base branch already has `'colonial-battle'` before `'backup'`. That unrelated assertion fails; it has not been weakened or changed in this feature.
