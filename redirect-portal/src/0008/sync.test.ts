import { describe, expect, test } from "bun:test"
import { Clock, Duration, Effect, Exit, Fiber, Layer } from "effect"
import { TestClock } from "effect/testing"
import type { RedirectRule } from "../0002/rule"
import { RedirectRepo } from "../0003/repo"
import {
  type RuleSource,
  type ServiceReport,
  SourceUnavailable,
  type SyncSummary,
} from "../0007/sync"
import { applyRules, syncInOrder } from "./sync"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

assertType<
  Equals<
    ReturnType<typeof applyRules>,
    Effect.Effect<ServiceReport, never, RedirectRepo>
  >
>()
assertType<
  Equals<
    ReturnType<typeof syncInOrder>,
    Effect.Effect<SyncSummary, never, RedirectRepo>
  >
>()

// ── Test helpers (the same ones as 0007) ──
type Step = "hang" | "down" | ReadonlyArray<unknown>
const scripted = (service: string, ...steps: ReadonlyArray<Step>) => {
  let calls = 0
  const source: RuleSource = {
    service,
    fetch: Effect.suspend(() => {
      const step = steps[Math.min(calls, steps.length - 1)]!
      calls++
      if (step === "hang") return Effect.never
      if (step === "down")
        return Effect.fail(new SourceUnavailable({ service, reason: "503" }))
      return Effect.succeed(step)
    }),
  }
  return source
}

// Runs `effect` on a fake clock, moves time forward by `elapsed`, and returns
// its value plus what ended up in the repo.
const after = async <A, E>(
  elapsed: Duration.Input,
  effect: Effect.Effect<A, E, RedirectRepo>,
): Promise<{ value: A; stored: ReadonlyArray<RedirectRule> }> => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(effect)
      yield* TestClock.adjust(elapsed)
      const exit = fiber.pollUnsafe()
      if (exit === undefined) {
        yield* Fiber.interrupt(fiber)
        return "still running" as const
      }
      const repo = yield* RedirectRepo
      return { exit, stored: yield* repo.all }
    }).pipe(
      Effect.provide(Layer.merge(RedirectRepo.layerMemory, TestClock.layer())),
    ),
  )
  if (result === "still running") throw new Error("expected it to be done")
  if (!Exit.isSuccess(result.exit))
    throw new Error(`expected success, got ${result.exit}`)
  return { value: result.exit.value, stored: result.stored }
}

const rule = (service: string, source: string) => ({
  source,
  destination: `/${service}${source}`,
  statusCode: 301,
  service,
})

// ── Runtime checks ──
describe("Exercise 3: applyRules", () => {
  test("saves the good rules and reports the rest, in input order", async () => {
    const { value, stored } = await after(
      0,
      applyRules("marketing", [
        rule("marketing", "/old-blog"),
        rule("shop", "/not-mine"),
        "garbage",
        rule("marketing", "/about-us"),
      ]),
    )
    expect(value.service).toBe("marketing")
    expect(value.saved.map((r) => r.source)).toEqual(["/old-blog", "/about-us"])
    expect(value.rejected.map((e) => e._tag)).toEqual([
      "ForeignRule",
      "InvalidRule",
    ])
    expect(stored).toHaveLength(2)
  })
})

describe("Exercise 4: syncInOrder", () => {
  // marketing is slow (two 503s first); shop answers straight away.
  // Both want /summer-sale.
  const marketing = () =>
    scripted("marketing", "down", "down", [rule("marketing", "/summer-sale")])
  const shop = () => scripted("shop", [rule("shop", "/summer-sale")])

  test("the list order decides, not who answered first", async () => {
    const { value, stored } = await after(
      "10 seconds",
      syncInOrder([marketing(), shop()]),
    )
    expect(stored.map((r) => r.service)).toEqual(["marketing"])
    expect(value.reports.map((r) => r.service)).toEqual(["marketing", "shop"])
    expect(value.reports[1]!.rejected.map((e) => e._tag)).toEqual([
      "RuleConflict",
    ])
  })
  test("…so reversing the list reverses the winner", async () => {
    const { stored } = await after(
      "10 seconds",
      syncInOrder([shop(), marketing()]),
    )
    expect(stored.map((r) => r.service)).toEqual(["shop"])
  })
  test("an unavailable service is reported and skipped", async () => {
    const { value, stored } = await after(
      "30 seconds",
      syncInOrder([scripted("legacy", "hang"), shop()]),
    )
    expect(value.unavailable.map((e) => e.service)).toEqual(["legacy"])
    expect(value.reports.map((r) => r.service)).toEqual(["shop"])
    expect(stored).toHaveLength(1)
  })
  test("still fetches concurrently, at most 4 at a time", async () => {
    const started: Array<number> = []
    const slow = (service: string): RuleSource => ({
      service,
      fetch: Clock.currentTimeMillis.pipe(
        Effect.tap((now) => Effect.sync(() => started.push(now))),
        Effect.andThen(Effect.sleep("1 second")),
        Effect.as([]),
      ),
    })
    const { value } = await after(
      "2 seconds",
      syncInOrder(["a", "b", "c", "d", "e", "f"].map(slow)),
    )
    expect(value.reports).toHaveLength(6)
    expect(started).toEqual([0, 0, 0, 0, 1000, 1000])
  })
})
