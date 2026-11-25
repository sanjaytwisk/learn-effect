/**
 * Lesson 0007 — reference solution
 */
import { Data, Effect, Schedule } from "effect"
import type { ForeignRule, InvalidRule, RedirectRule } from "../0002/rule"
import { submitRule, type RedirectRepo, type RuleConflict } from "../0006/repo"

// ✅ Given
export class SourceUnavailable extends Data.TaggedError("SourceUnavailable")<{
  readonly service: string
  readonly reason: string
}> {}

export interface RuleSource {
  readonly service: string
  readonly fetch: Effect.Effect<ReadonlyArray<unknown>, SourceUnavailable>
}

export interface ServiceReport {
  readonly service: string
  readonly saved: ReadonlyArray<RedirectRule>
  readonly rejected: ReadonlyArray<InvalidRule | ForeignRule | RuleConflict>
}

export interface SyncSummary {
  readonly reports: ReadonlyArray<ServiceReport>
  readonly unavailable: ReadonlyArray<SourceUnavailable>
}

// ─── Exercise 1 ────────────────────────────────────────────────────────────
export const fetchOnce = (source: RuleSource) =>
  source.fetch.pipe(
    // Effect<ReadonlyArray<unknown>, SourceUnavailable | TimeoutError>
    Effect.timeout("2 seconds"),
    // Effect<ReadonlyArray<unknown>, SourceUnavailable>
    Effect.catchTag(
      "TimeoutError",
      () =>
        new SourceUnavailable({
          service: source.service,
          reason: "timed out after 2 seconds",
        }),
    ),
  )

// ─── Exercise 2 ────────────────────────────────────────────────────────────
export const fetchWithRetry = (source: RuleSource) =>
  fetchOnce(source).pipe(
    // Same type in, same type out: retry changes *when*, not *what*.
    Effect.retry({
      schedule: Schedule.exponential("100 millis"),
      times: 3,
    }),
  )

// ─── Exercise 3 ────────────────────────────────────────────────────────────
export const syncService = Effect.fn("syncService")(function* (
  source: RuleSource,
): Effect.fn.Return<ServiceReport, SourceUnavailable, RedirectRepo> {
  const inputs = yield* fetchWithRetry(source)
  const [saved, rejected] = yield* Effect.partition(inputs, (input) =>
    submitRule(source.service, input),
  )
  return { service: source.service, saved, rejected }
})

// ─── Exercise 4 ────────────────────────────────────────────────────────────
export const syncAll = (
  sources: ReadonlyArray<RuleSource>,
): Effect.Effect<SyncSummary, never, RedirectRepo> =>
  Effect.partition(sources, syncService, { concurrency: 4 }).pipe(
    Effect.map(([reports, unavailable]) => ({ reports, unavailable })),
  )
