/**
 * Lesson 0008 — Exercises 3 and 4: a sync where the list order decides
 * Open ../../../lessons/0008-atomic-writes.html for the walkthrough.
 *
 * Exercises 1 and 2 happen in ../0003/repo.ts, ../0003/stub.test.ts and
 * ../0005/sql.ts. The tests for them are in ./atomic.test.ts.
 */
import { Effect } from "effect"
import { submitRule, type RedirectRepo } from "../0003/repo"
import {
  fetchWithRetry,
  type RuleSource,
  type ServiceReport,
  type SyncSummary,
} from "../0007/sync"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// The "decide" half of 0007's syncService, on its own: submit each raw rule
// for `service`, and report what was saved and what was rejected.
// Effect.fn("applyRules"), annotated Effect.fn.Return<ServiceReport, never, RedirectRepo>.
export const applyRules = (service: string, inputs: ReadonlyArray<unknown>) => {
  // TODO
}

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// Sync every service so that the outcome never depends on timing:
//   1. fetch them all with fetchWithRetry, at most 4 at a time
//   2. then apply each service's rules with applyRules, ONE service at a
//      time, in the order of `sources`. Earlier in the list = higher priority.
// Unavailable services go in `unavailable`, as in 0007.
// Effect.fn("syncInOrder"), annotated Effect.fn.Return<SyncSummary, never, RedirectRepo>.
export const syncInOrder = (sources: ReadonlyArray<RuleSource>) => {
  // TODO
}
