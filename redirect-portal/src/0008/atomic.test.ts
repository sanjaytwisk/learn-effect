/**
 * Lesson 0008 — Atomic writes: closing the find-then-save gap
 * Open ../../../lessons/0008-atomic-writes.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0008
 * This lesson edits ../0003 and ../0005 again, so finish with:   bun run check:all
 *
 * The race tests below FAIL on your current code. That's the starting point.
 */
import { describe, expect, test } from "bun:test"
import { Data, Effect, Layer, Result } from "effect"
import type { ForeignRule, InvalidRule, RedirectRule } from "../0002/rule"
import {
  RedirectRepo,
  removeRule,
  type RuleConflict,
  submitRule,
  type UnknownRule,
} from "../0003/repo"
import { layerSqlite } from "../0005/sql"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Repo = Parameters<typeof RedirectRepo.of>[0]
// Exercise 1: whatever goes in comes out, with the same A, E and R.
assertType<
  Equals<
    Repo["atomically"],
    <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  >
>()
// Exercise 2: making them atomic changes no types at all.
type Submitted = ReturnType<typeof submitRule>
assertType<Equals<Effect.Success<Submitted>, RedirectRule>>()
assertType<
  Equals<Effect.Error<Submitted>, InvalidRule | ForeignRule | RuleConflict>
>()
assertType<Equals<Effect.Services<Submitted>, RedirectRepo>>()
type Removed = ReturnType<typeof removeRule>
assertType<Equals<Effect.Error<Removed>, UnknownRule | ForeignRule>>()

// ── Test helpers ──
// Wraps any RedirectRepo layer in one that pauses after `find` and before
// `save` and `remove`, so the other fiber gets to run in between. Real
// databases and networks pause like this all the time, just less reliably,
// so the bug hides until production.
const withSlowRepo = <E>(layer: Layer.Layer<RedirectRepo, E>) =>
  Layer.effect(
    RedirectRepo,
    Effect.gen(function* () {
      const repo = yield* RedirectRepo
      return RedirectRepo.of({
        ...repo,
        find: (source) => repo.find(source).pipe(Effect.tap(Effect.yieldNow)),
        save: (rule) => Effect.yieldNow.pipe(Effect.andThen(repo.save(rule))),
        remove: (source) =>
          Effect.yieldNow.pipe(Effect.andThen(repo.remove(source))),
      })
    }),
  ).pipe(Layer.provide(layer))

class Boom extends Data.TaggedError("Boom")<{}> {}

const rule = (service: string, source = "/summer-sale"): RedirectRule => ({
  source,
  destination: `/${service}/sale`,
  statusCode: 301,
  service,
})

const implementations = {
  layerMemory: () => RedirectRepo.layerMemory,
  layerSqlite: () => layerSqlite(":memory:"),
}

for (const [name, makeLayer] of Object.entries(implementations)) {
  const run = <A, E>(effect: Effect.Effect<A, E, RedirectRepo>) =>
    Effect.runPromise(effect.pipe(Effect.provide(withSlowRepo(makeLayer()))))

  describe(`Exercise 1: repo.atomically (${name})`, () => {
    test("passes the success value through", async () => {
      const value = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          return yield* repo.atomically(Effect.succeed(42))
        }),
      )
      expect(value).toBe(42)
    })
    test("passes typed errors through, as errors (not defects)", async () => {
      const result = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          return yield* Effect.result(repo.atomically(new Boom()))
        }),
      )
      if (Result.isSuccess(result)) throw new Error("expected Boom")
      expect(result.failure).toBeInstanceOf(Boom)
    })
    test("two blocks never interleave", async () => {
      const log: Array<string> = []
      const block = (name: string) =>
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.atomically(
            Effect.gen(function* () {
              log.push(`${name} start`)
              yield* Effect.yieldNow
              yield* Effect.yieldNow
              log.push(`${name} end`)
            }),
          )
        })
      await run(
        Effect.all([block("a"), block("b")], { concurrency: "unbounded" }),
      )
      expect(log).toEqual(["a start", "a end", "b start", "b end"])
    })
  })

  describe(`Exercise 2: the race (${name})`, () => {
    test("two services claim one source at once: exactly one wins", async () => {
      const [results, stored] = await run(
        Effect.gen(function* () {
          const results = yield* Effect.all(
            [
              Effect.result(submitRule("marketing", rule("marketing"))),
              Effect.result(submitRule("shop", rule("shop"))),
            ],
            { concurrency: "unbounded" },
          )
          const repo = yield* RedirectRepo
          return [results, yield* repo.all] as const
        }),
      )
      const wins = results.filter(Result.isSuccess)
      const losses = results.filter(Result.isFailure)
      expect(wins).toHaveLength(1)
      expect(losses.map((l) => l.failure._tag)).toEqual(["RuleConflict"])
      // And the stored rule belongs to the winner, not the last writer.
      expect(stored).toEqual([wins[0]!.success])
    })
    test("removeRule is atomic too: it returns the rule it actually removed", async () => {
      // marketing updates its rule and deletes it at the same moment.
      // Either order is fine:
      //   update, then delete  → returns /v2, nothing stored
      //   delete, then update  → returns the original, /v2 stored
      // Not fine: returns the original but silently erases /v2.
      const [removed, stored] = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save(rule("marketing"))
          const updated = { ...rule("marketing"), destination: "/v2" }
          const [, removed] = yield* Effect.all(
            [
              submitRule("marketing", updated),
              removeRule("marketing", "/summer-sale"),
            ],
            { concurrency: "unbounded" },
          )
          return [removed, yield* repo.all] as const
        }),
      )
      const outcome = `returned ${removed.destination}, stored [${stored.map((r) => r.destination)}]`
      expect([
        "returned /v2, stored []",
        "returned /marketing/sale, stored [/v2]",
      ]).toContain(outcome)
    })
  })
}

describe("Exercise 1: layerSqlite rolls back a failed block", () => {
  test("a save followed by a failure leaves nothing behind", async () => {
    const stored = await Effect.runPromise(
      Effect.gen(function* () {
        const repo = yield* RedirectRepo
        yield* Effect.result(
          repo.atomically(
            Effect.gen(function* () {
              yield* repo.save(rule("marketing"))
              return yield* new Boom()
            }),
          ),
        )
        return yield* repo.all
      }).pipe(Effect.provide(layerSqlite(":memory:"))),
    )
    expect(stored).toEqual([])
  })
})
