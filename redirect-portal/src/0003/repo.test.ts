import { describe, expect, test } from "bun:test"
import { Effect, Layer, Option, Result } from "effect"
import type { ForeignRule, InvalidRule, RedirectRule } from "../0002/rule"
import * as M from "./repo"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Repo = M.RedirectRepo["Service"]
type Conflict = InstanceType<typeof M.RuleConflict>
assertType<
  Equals<
    Repo["find"],
    (source: string) => Effect.Effect<Option.Option<RedirectRule>>
  >
>()
assertType<Equals<Repo["save"], (rule: RedirectRule) => Effect.Effect<void>>>()
assertType<Equals<Repo["all"], Effect.Effect<ReadonlyArray<RedirectRule>>>>()
assertType<Equals<typeof M.RedirectRepo.key, "redirect-portal/RedirectRepo">>()
// The in-memory layer needs nothing and can't fail.
assertType<
  Equals<typeof M.RedirectRepo.layerMemory, Layer.Layer<M.RedirectRepo>>
>()
assertType<Equals<Conflict["_tag"], "RuleConflict">>()
assertType<
  Equals<
    Pick<Conflict, "source" | "owner" | "challenger">,
    {
      readonly source: string
      readonly owner: string
      readonly challenger: string
    }
  >
>()
// The third slot: submitRule can't run until someone provides a RedirectRepo.
assertType<
  Equals<
    ReturnType<typeof M.submitRule>,
    Effect.Effect<
      RedirectRule,
      InvalidRule | ForeignRule | Conflict,
      M.RedirectRepo
    >
  >
>()

// ── Runtime checks ──
const withMemory = <A, E>(eff: Effect.Effect<A, E, M.RedirectRepo>) =>
  Effect.runPromise(
    Effect.result(eff.pipe(Effect.provide(M.RedirectRepo.layerMemory))),
  )
const success = async <A, E>(eff: Effect.Effect<A, E, M.RedirectRepo>) => {
  const r = await withMemory(eff)
  if (Result.isFailure(r))
    throw new Error(
      `expected success, got failure: ${JSON.stringify(r.failure)}`,
    )
  return r.success
}

const blog: RedirectRule = {
  source: "/old-blog",
  destination: "/blog",
  statusCode: 301,
  service: "marketing",
}
const blogV2: RedirectRule = { ...blog, destination: "/news", statusCode: 302 }

describe("Exercise 2: RedirectRepo.layerMemory", () => {
  test("find on an empty repo is None", async () => {
    const found = await success(
      M.RedirectRepo.use((repo) => repo.find("/old-blog")),
    )
    expect(Option.isNone(found)).toBe(true)
  })
  test("save, then find and all see the rule", async () => {
    const [found, all] = await success(
      Effect.gen(function* () {
        const repo = yield* M.RedirectRepo
        yield* repo.save(blog)
        return [yield* repo.find("/old-blog"), yield* repo.all] as const
      }),
    )
    expect(found).toEqual(Option.some(blog))
    expect(all).toEqual([blog])
  })
  test("saving the same source again replaces the rule", async () => {
    const all = await success(
      Effect.gen(function* () {
        const repo = yield* M.RedirectRepo
        yield* repo.save(blog)
        yield* repo.save(blogV2)
        return yield* repo.all
      }),
    )
    expect(all).toEqual([blogV2])
  })
  test("each provide builds a fresh, empty store", async () => {
    await success(M.RedirectRepo.use((repo) => repo.save(blog)))
    const all = await success(M.RedirectRepo.use((repo) => repo.all))
    expect(all).toEqual([])
  })
})

describe("Exercise 3: submitRule", () => {
  const allRules = M.RedirectRepo.use((repo) => repo.all)

  test("stores a valid rule and returns it", async () => {
    const [rule, all] = await success(
      Effect.gen(function* () {
        const rule = yield* M.submitRule("marketing", {
          source: "/old-blog",
          destination: "/blog",
          service: "marketing",
        })
        return [rule, yield* allRules] as const
      }),
    )
    expect(rule).toEqual(blog)
    expect(all).toEqual([blog])
  })
  test("a service may update its own rule", async () => {
    const all = await success(
      Effect.gen(function* () {
        yield* M.submitRule("marketing", blog)
        yield* M.submitRule("marketing", blogV2)
        return yield* allRules
      }),
    )
    expect(all).toEqual([blogV2])
  })
  test("another service can't take over a source: RuleConflict, and the original stays", async () => {
    const [result, all] = await success(
      Effect.gen(function* () {
        yield* M.submitRule("marketing", blog)
        const result = yield* Effect.result(
          M.submitRule("shop", {
            ...blog,
            destination: "/sale",
            service: "shop",
          }),
        )
        return [result, yield* allRules] as const
      }),
    )
    if (Result.isSuccess(result))
      throw new Error("expected RuleConflict, got success")
    expect(result.failure).toBeInstanceOf(M.RuleConflict)
    expect(result.failure).toMatchObject({
      source: "/old-blog",
      owner: "marketing",
      challenger: "shop",
    })
    expect(all).toEqual([blog])
  })
  test("invalid input fails with InvalidRule and stores nothing", async () => {
    const [result, all] = await success(
      Effect.gen(function* () {
        const result = yield* Effect.result(
          M.submitRule("marketing", { source: "nope" }),
        )
        return [result, yield* allRules] as const
      }),
    )
    if (Result.isSuccess(result))
      throw new Error("expected InvalidRule, got success")
    expect(result.failure._tag).toBe("InvalidRule")
    expect(all).toEqual([])
  })
})
