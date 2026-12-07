/**
 * Lesson 0009 — reference solution (exercise 1)
 */
import { Config, Context, Effect, Layer, Schema } from "effect"
import type { RuleSource } from "../0007/sync"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
export class SyncSettings extends Context.Service<
  SyncSettings,
  {
    readonly priority: ReadonlyArray<string>
    readonly concurrency: number
  }
>()("redirect-portal/SyncSettings") {
  // Read once, when the layer is built: a bad value stops the app at startup.
  static readonly layer = Layer.effect(
    SyncSettings,
    Effect.gen(function* () {
      const priority = yield* Config.Array(
        Schema.Trim.check(Schema.isMinLength(1)),
        "SYNC_PRIORITY",
      )
      const concurrency = yield* Config.schema(
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        "SYNC_CONCURRENCY",
      ).pipe(Config.withDefault(4))
      return SyncSettings.of({ priority, concurrency })
    }),
  )
}

// ✅ Given
export const byPriority = (
  sources: ReadonlyArray<RuleSource>,
  priority: ReadonlyArray<string>,
): ReadonlyArray<RuleSource> => {
  const rank = (source: RuleSource) => {
    const index = priority.indexOf(source.service)
    return index === -1 ? priority.length : index
  }
  return [...sources].sort((a, b) => rank(a) - rank(b))
}
