/**
 * Lesson 0007 — Sync: pulling rules from flaky services
 * Open ../../../lessons/0007-sync-flaky-services.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0007
 * Then try it for real:    bun src/0007/sync-demo.ts
 */
import { Data, Effect, Schedule } from "effect"
import type { ForeignRule, InvalidRule, RedirectRule } from "../0002/rule"
import { RedirectRepo, submitRule, type RuleConflict } from "../0003/repo"

// ✅ Given: a service we pull rules from, and the one way it can fail.
// `fetch` answers with raw, undecoded rules: what's in them is the service's
// problem, and submitRule already knows how to judge them.
export class SourceUnavailable extends Data.TaggedError("SourceUnavailable")<{
  readonly service: string
  readonly reason: string
}> {}

export interface RuleSource {
  readonly service: string
  readonly fetch: Effect.Effect<ReadonlyArray<unknown>, SourceUnavailable>
}

// ✅ Given: what a sync reports, per service and overall.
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
// One attempt at fetching, with a deadline: if `source.fetch` hasn't answered
// within 2 seconds, fail with SourceUnavailable for that service, with a reason
// that says it timed out. Callers must never see a TimeoutError.
// Write it as a pipe, and put a comment above each step with the type that
// step produces, like:   // Effect<ReadonlyArray<unknown>, ?>
export const fetchOnce = (source: RuleSource) => {
  // Effect.Effect<readonly unknown[], SourceUnavailable, never>
  return source.fetch.pipe(
    // Effect.Effect<readonly unknown[, SourceUnavailable | TimeoutError, never>
    Effect.timeout("2 seconds"),
    // Effect.Effect<readonly unknown[, SourceUnavailable, never>
    Effect.catchTag(
      "TimeoutError",
      (e) =>
        new SourceUnavailable({
          service: source.service,
          reason: e.message,
        }),
    ),
  )
}

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// Retry fetchOnce when it fails: up to 3 retries (4 attempts in total),
// waiting 100 ms, then 200 ms, then 400 ms between them.
// Each attempt gets its own 2 seconds. Which way round does that make the pipe?
export const fetchWithRetry = (source: RuleSource) => {
  return fetchOnce(source).pipe(
    Effect.retry({
      schedule: Schedule.exponential("100 millis"),
      times: 3,
    }),
  )
}

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Sync one service, with Effect.fn("syncService") and an Effect.fn.Return<A, E, R>
// annotation (all three slots):
// - fetch its rules with fetchWithRetry. If that fails, the whole service fails.
// - submit each raw rule with lesson 0003's submitRule. One bad rule mustn't
//   stop the rest: the good ones land in `saved`, the errors in `rejected`.
//   (You've solved this exact shape before, in lesson 0002.)
export const syncService = Effect.fn("syncService")(function* (
  source: RuleSource,
): Effect.fn.Return<ServiceReport, SourceUnavailable, RedirectRepo> {
  const items = yield* fetchWithRetry(source)

  const [saved, rejected] = yield* Effect.partition(items, (item) =>
    submitRule(source.service, item),
  )

  return {
    service: source.service,
    saved,
    rejected,
  }
})

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// Sync every service, at most 4 at a time. A service that's unavailable goes in
// `unavailable`; it never fails the whole sync, so the error channel is never.
// Annotate the return type: Effect.Effect<SyncSummary, never, RedirectRepo>
export const syncAll = (
  sources: ReadonlyArray<RuleSource>,
): Effect.Effect<SyncSummary, never, RedirectRepo> =>
  Effect.partition(sources, syncService, { concurrency: 4 }).pipe(
    Effect.map(([reports, unavailable]) => ({
      reports,
      unavailable,
    })),
  )
