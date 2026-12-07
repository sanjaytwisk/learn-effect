/**
 * Lesson 0009 — Exercise 3: a sync that reads its settings
 * Open ../../../lessons/0009-config.html for the walkthrough.
 *
 * Exercise 2 happens in ../0008/sync.ts.
 */
import { Effect } from "effect"
import type { RedirectRepo } from "../0003/repo"
import type { RuleSource, SyncSummary } from "../0007/sync"
import { syncInOrder } from "../0008/sync"
import { byPriority, SyncSettings } from "./settings"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Sync `sources` the way the settings say: in priority order (byPriority),
// fetching `concurrency` services at a time (Exercise 2's syncInOrder).
// Effect.fn("syncConfigured"),
// annotated Effect.fn.Return<SyncSummary, never, RedirectRepo | SyncSettings>.
// Note the error slot: never. Where does a bad SYNC_CONCURRENCY fail, then?
export const syncConfigured = Effect.fn("syncConfigured")(function* (
  sources: ReadonlyArray<RuleSource>,
): Effect.fn.Return<SyncSummary, never, RedirectRepo | SyncSettings> {
  const settings = yield* SyncSettings
  return yield* syncInOrder(
    byPriority(sources, settings.priority),
    settings.concurrency,
  )
})
