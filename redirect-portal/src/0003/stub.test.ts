import { expect, test } from "bun:test"
import { Effect, Layer, Option, Result } from "effect"
import type { RedirectRule } from "../0002/rule"
import { RedirectRepo, RuleConflict, submitRule } from "./repo"

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// This test is yours to write. Prove that submitRule NEVER calls `save` when there's
// a conflict, without using layerMemory. Instead:
//   1. Build a stub repo with Layer.succeed(RedirectRepo, RedirectRepo.of({ ... })):
//      `find` always says "marketing owns this source", and `save` records what it's given.
//   2. Run submitRule("shop", ...) with the stub provided.
//   3. Assert it failed with RuleConflict, and that nothing was recorded.
// Delete the `throw` when you're done.
test("a conflicting rule is never saved", async () => {
  const owned: RedirectRule = {
    source: "/old-blog",
    destination: "/blog",
    statusCode: 301,
    service: "marketing",
  }
  let saved: Array<RedirectRule> = []

  const stubRepo = Layer.succeed(
    RedirectRepo,
    RedirectRepo.of({
      all: Effect.succeed([owned]),
      find: () => Effect.succeed(Option.some(owned)),
      save: (rule) =>
        Effect.sync(() => {
          saved.push(rule)
        }),
      remove: (source) =>
        Effect.sync(() => {
          saved = saved.filter((rule) => rule.source !== source)
        }),
      atomically: (effect) => effect,
    }),
  )

  const result = await Effect.runPromise(
    submitRule("other", { ...owned, service: "other" }).pipe(
      Effect.result,
      Effect.provide(stubRepo),
    ),
  )

  if (Result.isSuccess(result))
    throw new Error("expected RuleConflict, got success")

  expect(result.failure).toBeInstanceOf(RuleConflict)
  expect(saved).toEqual([])
})
