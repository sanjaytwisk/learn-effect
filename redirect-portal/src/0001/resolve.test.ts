import { describe, expect, test } from "bun:test"
import { Effect, Result } from "effect"
import * as M from "./resolve"
import type { RedirectRule } from "./resolve"

// ── Type-level checks (verified by `tsc`, i.e. `bun run typecheck`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}
type Loop = InstanceType<typeof M.RedirectLoop>
assertType<Equals<Loop["_tag"], "RedirectLoop">>()
assertType<Equals<Loop["chain"], ReadonlyArray<string>>>()
assertType<
  Equals<
    ReturnType<typeof M.resolveFinal>,
    Effect.Effect<string, M.RuleNotFound | Loop>
  >
>()
assertType<
  Equals<ReturnType<typeof M.toResponse>, Effect.Effect<string, Loop>>
>()

// ── Runtime checks ──
const rule = (source: string, destination: string): RedirectRule => ({
  source,
  destination,
  statusCode: 301,
  service: "test",
})
const rules = [
  rule("/old", "/new"),
  rule("/new", "/newest"),
  rule("/a", "/b"),
  rule("/b", "/a"),
]

const run = <A, E>(eff: Effect.Effect<A, E>) =>
  Effect.runPromise(Effect.result(eff))
const failure = async <A, E>(eff: Effect.Effect<A, E>) => {
  const r = await run(eff)
  if (Result.isSuccess(r))
    throw new Error(
      `expected a failure, got success: ${JSON.stringify(r.success)}`,
    )
  return r.failure
}

describe("Exercise 1: RedirectLoop", () => {
  test("is a tagged error carrying the chain", () => {
    const e = new M.RedirectLoop({ chain: ["/a", "/b", "/a"] })
    expect(e._tag).toBe("RedirectLoop")
    expect(e.chain).toEqual(["/a", "/b", "/a"])
  })
})

describe("Exercise 2: findRule", () => {
  test("succeeds with the matching rule", async () => {
    expect(await Effect.runPromise(M.findRule(rules, "/old"))).toEqual(
      rule("/old", "/new"),
    )
  })
  test("fails with RuleNotFound (as a value, not a throw)", async () => {
    const e = await failure(M.findRule(rules, "/nope"))
    expect(e).toBeInstanceOf(M.RuleNotFound)
    expect(e.path).toBe("/nope")
  })
})

describe("Exercise 3: resolveFinal", () => {
  test("follows a chain to the end", async () => {
    expect(await Effect.runPromise(M.resolveFinal(rules, "/old"))).toBe(
      "/newest",
    )
  })
  test("unknown path fails with RuleNotFound", async () => {
    expect(await failure(M.resolveFinal(rules, "/nope"))).toBeInstanceOf(
      M.RuleNotFound,
    )
  })
  test("loop fails with RedirectLoop and the full chain", async () => {
    const e = await failure(M.resolveFinal(rules, "/a"))
    expect(e).toBeInstanceOf(M.RedirectLoop)
    expect((e as Loop).chain).toEqual(["/a", "/b", "/a"])
  })
})

describe("Exercise 4: toResponse", () => {
  test("success becomes a 302 line", async () => {
    expect(await Effect.runPromise(M.toResponse(rules, "/old"))).toBe(
      "302 -> /newest",
    )
  })
  test("RuleNotFound is recovered into a 404 line", async () => {
    expect(await Effect.runPromise(M.toResponse(rules, "/nope"))).toBe(
      "404 /nope",
    )
  })
  test("RedirectLoop is NOT swallowed", async () => {
    expect(await failure(M.toResponse(rules, "/a"))).toBeInstanceOf(
      M.RedirectLoop,
    )
  })
})
