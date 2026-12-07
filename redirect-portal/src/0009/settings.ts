/**
 * Lesson 0009 — Config: the sync's knobs move out of the code
 * Open ../../../lessons/0009-config.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0009
 * This lesson edits ../0008/sync.ts, so finish with:   bun run check:all
 */
import { Config, Context, Effect, Layer, Schema } from "effect"
import type { RuleSource } from "../0007/sync"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// SyncSettings: what the sync needs to know, as a service. Its shape:
//   priority     ReadonlyArray<string>   service names, highest priority first
//   concurrency  number                  how many services to fetch at once
// Key: "redirect-portal/SyncSettings".
//
// Then add `static readonly layer`, built from two environment variables:
//   SYNC_PRIORITY     required. Comma-separated: "marketing, shop".
//                     Trim each name, and reject empty ones ("a,,b").
//   SYNC_CONCURRENCY  optional, default 4. A whole number, at least 1.
// The type test wants Layer<SyncSettings, Config.ConfigError, never>.
export class SyncSettings extends Context.Service<
  SyncSettings,
  {
    priority: ReadonlyArray<string>
    concurrency: number
  }
>()("redirect-portal/SyncSettings") {
  static readonly layer = Layer.effect(
    SyncSettings,
    Effect.gen(function* () {
      const priority = yield* Config.Array(
        Schema.Trim.check(Schema.isMinLength(1)),
        "SYNC_PRIORITY",
      )

      const concurrency = yield* Config.schema(
        Schema.Int.check(Schema.isGreaterThan(0)),
        "SYNC_CONCURRENCY",
      ).pipe(Config.withDefault(4))

      return SyncSettings.of({
        priority,
        concurrency,
      })
    }),
  )
}

// ✅ Given: put `sources` in priority order. Listed services come first, in
// the order of `priority`. Services that aren't listed keep their original
// order and go last. The input array isn't changed.
export const byPriority = (
  sources: ReadonlyArray<RuleSource>,
  priority: ReadonlyArray<string>,
): ReadonlyArray<RuleSource> => {
  const rank = (source: RuleSource) => {
    const index = priority.indexOf(source.service)
    return index === -1 ? priority.length : index
  }
  // Array.prototype.sort is stable, and [...] copies first.
  return [...sources].sort((a, b) => rank(a) - rank(b))
}
