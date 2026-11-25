import { expect, test } from "bun:test"
import { Effect, Layer, Option, Result } from "effect"
import type { RedirectRule } from "../0002/rule"
import { RedirectRepo, RuleConflict, submitRule } from "./repo"

// ─── Exercise 4 ────────────────────────────────────────────────────────────
test("a conflicting rule is never saved", async () => {
  const owned: RedirectRule = {
    source: "/old-blog",
    destination: "/blog",
    statusCode: 301,
    service: "marketing",
  }
  const saved: Array<RedirectRule> = []

  // A hand-written stub: `find` always reports that marketing owns the source,
  // and `save` just records what it was asked to save.
  const StubRepo = Layer.succeed(
    RedirectRepo,
    RedirectRepo.of({
      find: () => Effect.succeed(Option.some(owned)),
      save: (rule) =>
        Effect.sync(() => {
          saved.push(rule)
        }),
      all: Effect.succeed([owned]),
    }),
  )

  const result = await Effect.runPromise(
    submitRule("shop", { ...owned, service: "shop" }).pipe(
      Effect.result,
      Effect.provide(StubRepo),
    ),
  )

  if (Result.isSuccess(result))
    throw new Error("expected RuleConflict, got success")
  expect(result.failure).toBeInstanceOf(RuleConflict)
  expect(saved).toEqual([])
})
