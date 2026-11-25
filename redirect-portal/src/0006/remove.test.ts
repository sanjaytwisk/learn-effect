/**
 * Lesson 0006 — Deleting rules: changing an interface
 * Open ../../../lessons/0006-delete-changing-an-interface.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0006
 * And, because this lesson edits earlier lessons' files:   bun run check:all
 *
 * There's no exercise file in this folder. You edit ../0003, ../0004 and ../0005.
 */
import { describe, expect, test } from "bun:test"
import { Effect, Layer, Option, Result } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import type { ForeignRule, RedirectRule } from "../0002/rule"
import { RedirectRepo, removeRule, UnknownRule } from "../0003/repo"
import { ApiRoutes } from "../0004/handlers"
import { layerSqlite } from "../0005/sql"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Repo = Parameters<typeof RedirectRepo.of>[0]
// Exercise 1: remove(source) can't fail, like save.
assertType<Equals<Repo["remove"], (source: string) => Effect.Effect<void>>>()

// Exercise 2: removeRule's three channels.
type Removed = ReturnType<typeof removeRule>
assertType<Equals<Effect.Success<Removed>, RedirectRule>>()
assertType<Equals<Effect.Error<Removed>, UnknownRule | ForeignRule>>()
assertType<Equals<Effect.Services<Removed>, RedirectRepo>>()
assertType<Equals<InstanceType<typeof UnknownRule>["_tag"], "UnknownRule">>()

// ── Runtime checks ──
const blog: RedirectRule = {
  source: "/old-blog",
  destination: "/blog",
  statusCode: 301,
  service: "marketing",
}

// Every behaviour below must hold for BOTH implementations. That's what
// "same interface" means.
const implementations = {
  layerMemory: () => RedirectRepo.layerMemory,
  layerSqlite: () => layerSqlite(":memory:"),
}

for (const [name, makeLayer] of Object.entries(implementations)) {
  const run = <A, E>(effect: Effect.Effect<A, E, RedirectRepo>) =>
    Effect.runPromise(effect.pipe(Effect.provide(makeLayer())))

  describe(`Exercise 1: repo.remove (${name})`, () => {
    test("removes the rule for a source", async () => {
      const found = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save(blog)
          yield* repo.remove("/old-blog")
          return yield* repo.find("/old-blog")
        }),
      )
      expect(Option.isNone(found)).toBe(true)
    })
    test("removing an unknown source is a no-op, not a failure", async () => {
      const all = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save(blog)
          yield* repo.remove("/nope")
          return yield* repo.all
        }),
      )
      expect(all).toEqual([blog])
    })
  })

  describe(`Exercise 2: removeRule (${name})`, () => {
    test("the owner removes its rule and gets it back", async () => {
      const [removed, after] = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save(blog)
          const removed = yield* removeRule("marketing", "/old-blog")
          return [removed, yield* repo.all] as const
        }),
      )
      expect(removed).toEqual(blog)
      expect(after).toEqual([])
    })
    test("an unknown source fails with UnknownRule", async () => {
      const result = await run(Effect.result(removeRule("marketing", "/nope")))
      if (Result.isSuccess(result)) throw new Error("expected UnknownRule")
      expect(result.failure).toBeInstanceOf(UnknownRule)
      expect(result.failure).toMatchObject({ source: "/nope" })
    })
    test("another service can't remove it: ForeignRule, and the rule stays", async () => {
      const [result, after] = await run(
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save(blog)
          const result = yield* Effect.result(removeRule("shop", "/old-blog"))
          return [result, yield* repo.all] as const
        }),
      )
      if (Result.isSuccess(result)) throw new Error("expected ForeignRule")
      expect(result.failure).toMatchObject({
        _tag: "ForeignRule",
        service: "shop",
        claimedBy: "marketing",
      })
      expect(after).toEqual([blog])
    })
  })
}

describe("Exercise 3: DELETE /services/:service/rules?source=…", () => {
  const makeApp = () =>
    HttpRouter.toWebHandler(
      ApiRoutes.pipe(
        Layer.provide(layerSqlite(":memory:")),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    )
  const withApp = async (
    f: (
      call: (method: string, path: string, body?: unknown) => Promise<Response>,
    ) => Promise<void>,
  ) => {
    const app = makeApp()
    try {
      await f((method, path, body) =>
        app.handler(
          new Request(`http://portal${path}`, {
            method,
            headers: { "content-type": "application/json" },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        ),
      )
    } finally {
      await app.dispose()
    }
  }

  test("the owner deletes: 200 with the removed rule, then lookup is 404", () =>
    withApp(async (call) => {
      await call("POST", "/services/marketing/rules", blog)
      const res = await call(
        "DELETE",
        "/services/marketing/rules?source=/old-blog",
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual(blog)
      const lookup = await call("GET", "/rules/lookup?source=/old-blog")
      expect(lookup.status).toBe(404)
    }))
  test("another service deletes: 403 NotYourRule", () =>
    withApp(async (call) => {
      await call("POST", "/services/marketing/rules", blog)
      const res = await call("DELETE", "/services/shop/rules?source=/old-blog")
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({
        _tag: "NotYourRule",
        service: "shop",
        claimedBy: "marketing",
      })
    }))
  test("an unknown source: 404 RuleNotFound", () =>
    withApp(async (call) => {
      const res = await call("DELETE", "/services/marketing/rules?source=/nope")
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({
        _tag: "RuleNotFound",
        source: "/nope",
      })
    }))
})
