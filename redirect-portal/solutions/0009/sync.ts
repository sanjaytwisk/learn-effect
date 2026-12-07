/**
 * Lesson 0009 — reference solution (exercise 3)
 */
import { Effect } from "effect"
import type { RedirectRepo } from "../0008/repo"
import type { RuleSource, SyncSummary } from "../0007/sync"
import { syncInOrder } from "./sync-0008"
import { byPriority, SyncSettings } from "./settings"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// The settings are a service like any other: yield it, use it. No Config
// here, so no ConfigError: that was dealt with when the layer was built.
export const syncConfigured = Effect.fn("syncConfigured")(function* (
  sources: ReadonlyArray<RuleSource>,
): Effect.fn.Return<SyncSummary, never, RedirectRepo | SyncSettings> {
  const { priority, concurrency } = yield* SyncSettings
  return yield* syncInOrder(byPriority(sources, priority), concurrency)
})
