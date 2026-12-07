/**
 * Lesson 0009 — reference solution (exercise 2): a full copy of 0008/sync.ts
 */
import { Effect } from "effect"
import {
  fetchWithRetry,
  type RuleSource,
  type ServiceReport,
  type SyncSummary,
} from "../0007/sync"
import { submitRule, type RedirectRepo } from "../0008/repo"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// 0007's syncService minus the fetch: the "decide" half on its own.
export const applyRules = Effect.fn("applyRules")(function* (
  service: string,
  inputs: ReadonlyArray<unknown>,
): Effect.fn.Return<ServiceReport, never, RedirectRepo> {
  const [saved, rejected] = yield* Effect.partition(inputs, (input) =>
    submitRule(service, input),
  )
  return { service, saved, rejected }
})

// ─── Exercise 4 ────────────────────────────────────────────────────────────
export const syncInOrder = Effect.fn("syncInOrder")(function* (
  sources: ReadonlyArray<RuleSource>,
  concurrency: number = 4,
): Effect.fn.Return<SyncSummary, never, RedirectRepo> {
  // 1. Fetch concurrently. Nothing is decided yet, so timing can't matter.
  //    partition keeps input order, whoever answered first.
  const [fetched, unavailable] = yield* Effect.partition(
    sources,
    (source) =>
      fetchWithRetry(source).pipe(
        Effect.map((inputs) => ({ service: source.service, inputs })),
      ),
    { concurrency },
  )
  // 2. Decide one service at a time, in list order: the list is the priority.
  const reports = yield* Effect.forEach(fetched, ({ service, inputs }) =>
    applyRules(service, inputs),
  )
  return { reports, unavailable }
})
