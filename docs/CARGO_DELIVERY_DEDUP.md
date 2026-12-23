# Cargo deliveries: Helper / website overlap

## Reproduced defect

A synthetic journal with two `ColonisationContribution` events (40t and 10t),
each followed by a `Cargo` snapshot, plus an independent 5t iron decrease,
should produce three deliveries totalling **55t**. The Helper parser instead
produced five deliveries totalling **105t**: the same titanium contributions
were counted again as `cargo_delta` events.

These extra events have different source hashes from the direct contributions.
Server idempotency cannot identify them as the same physical delivery merely
by comparing `(user_id, source_hash)`.

Two additional conditions were reproduced:

- Helper's Cargo suppression flags were local to one `parse_events` call.
  Direct events and their inventory snapshots can span journal files or
  watcher ticks, so CargoDepot / market/reset guards could be lost too.
- Inventory can name a commodity `titanium` while a direct event uses
  `$titanium_name;`. Both parsers need the same commodity identity for
  companion-snapshot suppression. CargoDepot's localised display label must
  not be used as that identity.

This reproduces a concrete defect, not a diagnosis of every historical duplicate
on a player's account. No player journals or production database were inspected.

## Repair and invariants

- Helper now marks positive direct contributions as already accounted for.
- Suppression guards persist in the existing continuing parser state, survive
  construction progress snapshots, and are consumed by the next Cargo snapshot.
  On a system change the old cargo baseline and guards are discarded.
- Both parsers normalise commodity names **only for companion-Cargo suppression**.
  Historical raw source-hash inputs and the `journal-v2` hash format are unchanged.
- Unrelated commodities in the same Cargo snapshot are still processed.
  Suppression is not a permanent commodity blacklist.
- Construction progress snapshots do not become player deliveries. Existing
  station context is retained when replacing a Helper construction snapshot.
- Independent equal-tonnage deliveries at different times, or deliveries owned
  by different users, are not merged.

The existing per-commodity suppression policy deliberately prefers a direct
contribution/depot event to its next Cargo delta. It does not attempt to infer
multiple physical operations involving that same commodity inside one aggregate
inventory snapshot. No amount-only historical deduplication is introduced.

## Rollout / historical data

Both the website and the packaged Helper need the corrected parser. A website
update alone cannot repair deliveries emitted by an older running Helper.
This patch does not publish a Helper binary or deploy the website.

`PARSER_VERSION` is intentionally unchanged: do not invalidate processed-file
state or automatically replay old journals just to activate this fix.
Nothing here deletes deliveries, recalculates project totals, or resets progress.
Already stored spurious Cargo records remain until a separately reviewed cleanup
can establish their identity from actual journal events. Reuploading journals
does not remove those rows.

Server persistence still relies on a unique `(user_id, source_hash)` index for
atomic cross-upload idempotency. The integration regression uses that schema.
Production index/column availability has **not** been verified. The existing
manual maintenance script is:

`supabase/maintenance/create_delivery_source_hash_unique_index_concurrently.sql`

Follow its migration prerequisite and preflight instructions before any planned
index rollout; do not run it blindly against historical duplicates. The existing
legacy SELECT/INSERT fallback without a unique index remains vulnerable to
concurrent first imports, and rows without a source hash cannot be reliably
matched this way. This patch does not change those compatibility paths.

## Regression coverage

Shared synthetic fixtures in `scripts/tests/fixtures/delivery-dedup/` contain
expected source hashes, amounts and timestamps checked independently by both
Python and TypeScript tests. Tests cover whole-file parsing, every split boundary,
per-line watcher reads, token/plain commodity names, localised CargoDepot events,
unrelated losses, consumed guards, and continuing state after system changes.

The SQL-backed PGlite test exercises the real import function in both orders
(website → Helper and Helper → website), retries, separate owners and a later
legitimate equal-tonnage delivery. All data are synthetic and local.

```sh
node --test scripts/tests/delivery-cross-source.test.mjs \
  scripts/tests/journal-telemetry.test.mjs \
  scripts/tests/delivery-import.test.mjs \
  scripts/tests/logs-upload-route.test.mjs \
  scripts/tests/import-retry.test.mjs

PYTHONPATH=uploader:uploader/tests .venv/bin/python -m unittest \
  test_delivery_dedup \
  test_journal_transport_scope.ConstructionFlagTests \
  test_journal_transport_scope.SourceHelpersTests \
  test_journal_restart
```

The broader GUI-backed Python suite additionally needs Qt and its system shared
libraries; it cannot be treated as passing when those dependencies are missing.
