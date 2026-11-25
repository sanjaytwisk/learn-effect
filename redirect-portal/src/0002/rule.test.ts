import { describe, expect, test } from "bun:test"
import { Effect, Result, Schema } from "effect"
import * as M from "./rule"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Rule = typeof M.RedirectRule.Type
type Encoded = typeof M.RedirectRule.Encoded
// What the rest of the app sees after decoding: statusCode is always there.
assertType<
  Equals<
    Rule,
    {
      readonly source: string
      readonly destination: string
      readonly statusCode: 301 | 302 | 307 | 308
      readonly service: string
    }
  >
>()
// What services may send: statusCode may be left out.
assertType<
  Equals<{} extends Pick<Encoded, "statusCode"> ? true : false, true>
>()
assertType<Equals<M.RedirectRule, Rule>>()

type Invalid = InstanceType<typeof M.InvalidRule>
type Foreign = InstanceType<typeof M.ForeignRule>
assertType<Equals<Invalid["_tag"], "InvalidRule">>()
assertType<Equals<Foreign["_tag"], "ForeignRule">>()
assertType<
  Equals<
    ReturnType<
      ReturnType<typeof Schema.decodeUnknownEffect<typeof M.RedirectRule>>
    >,
    ReturnType<typeof M.decodeRule>
  >
>()
assertType<
  Equals<
    ReturnType<typeof M.ingestRule>,
    Effect.Effect<Rule, Invalid | Foreign>
  >
>()
assertType<
  Equals<
    ReturnType<typeof M.ingestBatch>,
    Effect.Effect<[Array<Rule>, Array<Invalid | Foreign>]>
  >
>()

// ── Runtime checks ──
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

const good = {
  source: "/old-blog",
  destination: "/blog",
  statusCode: 302,
  service: "marketing",
} as const

describe("Exercise 1: the RedirectRule schema", () => {
  const decode = Schema.decodeUnknownSync(M.RedirectRule)
  test("accepts a valid rule", () => {
    expect(decode(good)).toEqual(good)
  })
  test("defaults a missing statusCode to 301", () => {
    const { statusCode: _, ...noStatus } = good
    expect(decode(noStatus).statusCode).toBe(301)
  })
  test("rejects a source that doesn't start with /", () => {
    expect(() => decode({ ...good, source: "old-blog" })).toThrow()
  })
  test("rejects an empty destination", () => {
    expect(() => decode({ ...good, destination: "" })).toThrow()
  })
  test("rejects a status code that isn't a redirect", () => {
    expect(() => decode({ ...good, statusCode: 404 })).toThrow()
  })
  test("rejects an empty service", () => {
    expect(() => decode({ ...good, service: "" })).toThrow()
  })
})

describe("Exercise 2: decodeRule", () => {
  test("succeeds with the decoded rule", async () => {
    expect(await Effect.runPromise(M.decodeRule(good))).toEqual(good)
  })
  test("fails with a SchemaError (as a value, not a throw)", async () => {
    const e = await failure(M.decodeRule({ ...good, statusCode: 200 }))
    expect(Schema.isSchemaError(e)).toBe(true)
  })
})

describe("Exercise 3: ingestRule", () => {
  test("accepts a rule the service owns", async () => {
    expect(await Effect.runPromise(M.ingestRule("marketing", good))).toEqual(
      good,
    )
  })
  test("garbage becomes InvalidRule, with the service and the schema's message", async () => {
    const e = await failure(
      M.ingestRule("marketing", { ...good, source: "nope" }),
    )
    expect(e).toBeInstanceOf(M.InvalidRule)
    expect((e as Invalid).service).toBe("marketing")
    expect((e as Invalid).reason).toContain("source")
  })
  test("a rule claimed by another service becomes ForeignRule", async () => {
    const e = await failure(M.ingestRule("blog", good))
    expect(e).toBeInstanceOf(M.ForeignRule)
    expect((e as Foreign).service).toBe("blog")
    expect((e as Foreign).claimedBy).toBe("marketing")
  })
})

describe("Exercise 4: ingestBatch", () => {
  test("keeps the good rules and collects every rejection", async () => {
    const inputs = [
      good,
      "garbage",
      { ...good, source: "/a" },
      { ...good, service: "blog" },
      null,
    ]
    const [accepted, rejected] = await Effect.runPromise(
      M.ingestBatch("marketing", inputs),
    )
    expect(accepted.map((r) => r.source)).toEqual(["/old-blog", "/a"])
    expect(rejected.map((e) => e._tag)).toEqual([
      "InvalidRule",
      "ForeignRule",
      "InvalidRule",
    ])
  })
  test("an empty batch is fine", async () => {
    expect(await Effect.runPromise(M.ingestBatch("marketing", []))).toEqual([
      [],
      [],
    ])
  })
})
