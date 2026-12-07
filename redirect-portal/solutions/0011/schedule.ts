/**
 * Lesson 0011 — A sync that runs on its own
 * Open ../../../lessons/0011-scheduled-sync.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0011
 * Then try it for real:    bun src/0011/main.ts   (see app.ts)
 */
import { Config, Duration, Effect, Layer, Schedule } from "effect"
import type { RedirectRepo } from "../0003/repo"
import type { RuleSource } from "../0007/sync"
import { byPriority, SyncSettings } from "../0009/settings"
import { syncObserved } from "../0010/sync"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// One run of the sync that can't take the job down with it.
// syncObserved's E is already never, but a defect (a bug, or a database
// error turned into one by orDie in layerSql) still ends it. Turn a defect
// into an Error "sync crashed" line, annotated { defect } (as a string),
// and succeed with void. Interruption must still interrupt.
// Effect.fn("syncSafely"), annotated Effect.fn.Return<void, never, RedirectRepo>.
export const syncSafely = Effect.fn("syncSafely")(function* (
  sources: ReadonlyArray<RuleSource>,
  concurrency: number = 4,
): Effect.fn.Return<void, never, RedirectRepo> {
  yield* syncObserved(sources, concurrency).pipe(
    Effect.asVoid,
    Effect.catchDefect((defect) =>
      Effect.logError("sync crashed").pipe(
        Effect.annotateLogs("defect", String(defect)),
      ),
    ),
  )
})

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// Run syncSafely right away, then again `interval` after each run FINISHES,
// forever. A slow run pushes the next one back; runs never overlap.
// The type test wants Effect<number, never, RedirectRepo>.
export const syncEvery = (
  sources: ReadonlyArray<RuleSource>,
  options: { readonly concurrency: number; readonly interval: Duration.Input },
) =>
  syncSafely(sources, options.concurrency).pipe(
    Effect.repeat(Schedule.spaced(options.interval)),
  )

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// The sync job as a layer: building it starts syncEvery in the background,
// and closing its scope stops it.
//   - priority and concurrency come from SyncSettings (0009)
//   - SYNC_INTERVAL: optional, default 5 minutes ("30 seconds", "1 hour")
//   - Info "sync job started", annotated { every } (Duration.format)
//   - Info "sync job stopped" when it's interrupted
// The type test wants Layer<never, Config.ConfigError, RedirectRepo | SyncSettings>.
export const syncJob = (sources: ReadonlyArray<RuleSource>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const settings = yield* SyncSettings
      const interval = yield* Config.Duration("SYNC_INTERVAL").pipe(
        Config.withDefault(Duration.minutes(5)),
      )

      yield* Effect.logInfo("sync job started").pipe(
        Effect.annotateLogs("every", Duration.format(interval)),
      )

      yield* syncEvery(byPriority(sources, settings.priority), {
        concurrency: settings.concurrency,
        interval,
      }).pipe(
        Effect.onInterrupt(() => Effect.logInfo("sync job stopped")),
        Effect.forkScoped,
      )
    }),
  )
