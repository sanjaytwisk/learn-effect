/**
 * Lesson 0010 — Logging: seeing what the sync did
 * Open ../../../lessons/0010-logging.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0010
 * Then try it for real:    bun src/0010/sync-demo.ts
 */
import { Effect, Schedule } from "effect"
import type { RedirectRepo } from "../0003/repo"
import { fetchOnce, type RuleSource, type SyncSummary } from "../0007/sync"
import { applyRules } from "../0008/sync"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// fetchWithRetry from 0007 (same timeout, same retry policy), but now it says
// what it's doing:
//   Debug  "fetching"        before every attempt
//   Warn   "attempt failed"  after every failed attempt, annotated { reason }
//   Error  "giving up"       once, when the last retry has failed, { reason }
// No service name in the messages: Exercise 2 adds that as an annotation.
// The type doesn't change: Effect<ReadonlyArray<unknown>, SourceUnavailable>.
export const fetchLogged = Effect.fn("fetchLogged")(
  function* (source: RuleSource) {
    yield* Effect.logDebug("fetching")
    return yield* fetchOnce(source)
  },
  Effect.tapError((error) =>
    Effect.logWarning("attempt failed").pipe(
      Effect.annotateLogs("reason", error.reason),
    ),
  ),
  Effect.retry({
    schedule: Schedule.exponential("100 millis"),
    times: 3,
  }),
  Effect.tapError((error) =>
    Effect.logError("giving up").pipe(
      Effect.annotateLogs("reason", error.reason),
    ),
  ),
)

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// 0008's syncInOrder (fetch concurrently, then apply one service at a time,
// in order), with logs:
//   - fetch with fetchLogged instead of fetchWithRetry
//   - after applying a service's rules: Info "applied", { saved, rejected }
//     (the two counts)
//   - at the very end: Info "sync done", { services, unavailable } (counts)
//   - every line about one service carries { service }, in both phases
//   - every line, including "sync done", is inside the log span "sync"
// Effect.fn("syncObserved"), annotated Effect.fn.Return<SyncSummary, never, RedirectRepo>.
export const syncObserved = Effect.fn("syncObserved")(function* (
  sources: ReadonlyArray<RuleSource>,
  concurrency: number = 4,
): Effect.fn.Return<SyncSummary, never, RedirectRepo> {
  const [results, unavailable] = yield* Effect.partition(
    sources,
    (source) =>
      fetchLogged(source).pipe(
        Effect.map((result) => ({
          service: source.service,
          result,
        })),
        Effect.annotateLogs("service", source.service),
      ),
    { concurrency },
  )

  const reports = yield* Effect.all(
    results.map(({ service, result }) =>
      applyRules(service, result).pipe(
        Effect.tap(({ saved, rejected }) =>
          Effect.logInfo("applied").pipe(
            Effect.annotateLogs({
              saved: saved.length,
              rejected: rejected.length,
            }),
          ),
        ),
        Effect.annotateLogs("service", service),
      ),
    ),
  )

  yield* Effect.logInfo("sync done").pipe(
    Effect.annotateLogs({
      services: reports.length,
      unavailable: unavailable.length,
    }),
  )

  return {
    reports,
    unavailable,
  }
}, Effect.withLogSpan("sync"))
