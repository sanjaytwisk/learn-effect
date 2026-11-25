import { describe, expect, test } from "bun:test"
import { Clock, Duration, Effect, Exit, Fiber, Layer } from "effect"
import { TestClock } from "effect/testing"
import type { ForeignRule, InvalidRule, RedirectRule } from "../0002/rule"
import { RedirectRepo, type RuleConflict } from "../0003/repo"
import {
  fetchOnce,
  fetchWithRetry,
  type RuleSource,
  SourceUnavailable,
  type ServiceReport,
  type SyncSummary,
  syncAll,
  syncService,
} from "./sync"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

type Fetched = Effect.Effect<ReadonlyArray<unknown>, SourceUnavailable>
// Exercise 1: the TimeoutError is gone, translated into the domain error.
assertType<Equals<ReturnType<typeof fetchOnce>, Fetched>>()
// Exercise 2: retrying doesn't change the type at all.
assertType<Equals<ReturnType<typeof fetchWithRetry>, Fetched>>()
// Exercise 3
type Synced = ReturnType<typeof syncService>
assertType<Equals<Effect.Success<Synced>, ServiceReport>>()
assertType<Equals<Effect.Error<Synced>, SourceUnavailable>>()
assertType<Equals<Effect.Services<Synced>, RedirectRepo>>()
assertType<
  Equals<
    ServiceReport["rejected"][number],
    InvalidRule | ForeignRule | RuleConflict
  >
>()
// Exercise 4: one bad service never fails the whole sync.
assertType<
  Equals<
    ReturnType<typeof syncAll>,
    Effect.Effect<SyncSummary, never, RedirectRepo>
  >
>()

// ── Test helpers ──
// A fake service. Each call to `fetch` plays the next step of the script;
// the last step repeats forever.
//   "hang"  never answers
//   "down"  fails right away with SourceUnavailable (think: HTTP 503)
//   [...]   answers with these raw rules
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
  return { source, calls: () => calls }
}

// Runs `effect` on a fake clock: starts it, moves time forward by `elapsed`,
// and reports how it ended, or "still running". No real waiting happens.
const after = <A, E>(
  elapsed: Duration.Input,
  effect: Effect.Effect<A, E, RedirectRepo>,
  setup: Effect.Effect<void, never, RedirectRepo> = Effect.void,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* setup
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

const done = async <A, E>(
  result: Awaited<ReturnType<typeof after<A, E>>>,
): Promise<{ exit: Exit.Exit<A, E>; stored: ReadonlyArray<RedirectRule> }> => {
  if (result === "still running") throw new Error("expected it to be done")
  return result
}
const succeeded = async <A, E>(result: ReturnType<typeof after<A, E>>) => {
  const { exit, stored } = await done(await result)
  if (!Exit.isSuccess(exit)) throw new Error(`expected success, got ${exit}`)
  return { value: exit.value, stored }
}
const failed = async <A, E>(result: ReturnType<typeof after<A, E>>) => {
  const { exit, stored } = await done(await result)
  if (Exit.isSuccess(exit)) throw new Error("expected a failure")
  const error = exit.cause.reasons.find((r) => r._tag === "Fail")
  if (!error) throw new Error(`expected a typed failure, got ${exit.cause}`)
  return { error: error.error, stored }
}

const rule = (service: string, source: string) => ({
  source,
  destination: "/somewhere",
  statusCode: 301,
  service,
})

// ── Runtime checks ──
describe("Exercise 1: fetchOnce", () => {
  test("a quick answer comes straight through", async () => {
    const shop = scripted("shop", [rule("shop", "/sale")])
    const { value } = await succeeded(after(0, fetchOnce(shop.source)))
    expect(value).toEqual([rule("shop", "/sale")])
  })
  test("a hanging service is still being waited for at 1.9 s", async () => {
    const shop = scripted("shop", "hang")
    expect(await after("1900 millis", fetchOnce(shop.source))).toBe(
      "still running",
    )
  })
  test("…and gives up at 2 s with SourceUnavailable, not TimeoutError", async () => {
    const shop = scripted("shop", "hang")
    const { error } = await failed(after("2 seconds", fetchOnce(shop.source)))
    expect(error).toBeInstanceOf(SourceUnavailable)
    expect(error).toMatchObject({ service: "shop" })
    expect((error as SourceUnavailable).reason).toContain("timed out")
  })
  test("a service that's down fails once, untouched (no retrying yet)", async () => {
    const shop = scripted("shop", "down")
    const { error } = await failed(after("10 seconds", fetchOnce(shop.source)))
    expect(error).toMatchObject({ service: "shop", reason: "503" })
    expect(shop.calls()).toBe(1)
  })
})

describe("Exercise 2: fetchWithRetry", () => {
  test("down, down, up: the third attempt wins", async () => {
    const shop = scripted("shop", "down", "down", [rule("shop", "/sale")])
    const { value } = await succeeded(
      after("10 seconds", fetchWithRetry(shop.source)),
    )
    expect(value).toEqual([rule("shop", "/sale")])
    expect(shop.calls()).toBe(3)
  })
  test("always down: 4 attempts in total, then the last error", async () => {
    const shop = scripted("shop", "down")
    const { error } = await failed(
      after("10 seconds", fetchWithRetry(shop.source)),
    )
    expect(error).toMatchObject({ _tag: "SourceUnavailable", reason: "503" })
    expect(shop.calls()).toBe(4)
  })
  test("backoff: waits 100 + 200 + 400 ms between attempts", async () => {
    const early = scripted("shop", "down")
    expect(await after("699 millis", fetchWithRetry(early.source))).toBe(
      "still running",
    )
    expect(early.calls()).toBe(3)
    const onTime = scripted("shop", "down")
    await failed(after("700 millis", fetchWithRetry(onTime.source)))
    expect(onTime.calls()).toBe(4)
  })
  test("the timeout is per attempt: a hang, then an answer, succeeds", async () => {
    const shop = scripted("shop", "hang", [rule("shop", "/sale")])
    const { value } = await succeeded(
      after("2100 millis", fetchWithRetry(shop.source)),
    )
    expect(value).toEqual([rule("shop", "/sale")])
    expect(shop.calls()).toBe(2)
  })
})

describe("Exercise 3: syncService", () => {
  test("saves the good rules and reports each rejected one", async () => {
    const marketing = scripted("marketing", [
      rule("marketing", "/old-blog"),
      rule("marketing", "/taken"), // shop registered it first
      rule("shop", "/not-mine"), // claims to be shop's rule
      { source: "no-slash" }, // garbage
      rule("marketing", "/about-us"),
    ])
    const { value, stored } = await succeeded(
      after(
        "10 seconds",
        syncService(marketing.source),
        Effect.gen(function* () {
          const repo = yield* RedirectRepo
          yield* repo.save({ ...rule("shop", "/taken"), statusCode: 301 })
        }),
      ),
    )
    expect(value.service).toBe("marketing")
    expect(value.saved.map((r) => r.source)).toEqual(["/old-blog", "/about-us"])
    expect(value.rejected.map((e) => e._tag)).toEqual([
      "RuleConflict",
      "ForeignRule",
      "InvalidRule",
    ])
    expect(stored.map((r) => r.source).sort()).toEqual([
      "/about-us",
      "/old-blog",
      "/taken",
    ])
  })
  test("an unreachable service fails with SourceUnavailable, after retrying", async () => {
    const shop = scripted("shop", "hang")
    const { error, stored } = await failed(
      after("30 seconds", syncService(shop.source)),
    )
    expect(error).toMatchObject({ _tag: "SourceUnavailable", service: "shop" })
    expect(shop.calls()).toBe(4)
    expect(stored).toEqual([])
  })
})

describe("Exercise 4: syncAll", () => {
  test("one service down doesn't stop the others", async () => {
    const marketing = scripted("marketing", [rule("marketing", "/old-blog")])
    const shop = scripted("shop", "down")
    const docs = scripted("docs", "down", [rule("docs", "/v1")])
    const { value, stored } = await succeeded(
      after(
        "30 seconds",
        syncAll([marketing.source, shop.source, docs.source]),
      ),
    )
    expect(value.reports.map((r) => r.service)).toEqual(["marketing", "docs"])
    expect(value.unavailable.map((e) => e.service)).toEqual(["shop"])
    expect(stored.map((r) => r.source).sort()).toEqual(["/old-blog", "/v1"])
  })
  test("runs services concurrently, at most 4 at a time", async () => {
    // Six services that each take 1 s to answer. Record when each one starts.
    const started: Array<number> = []
    const slow = (service: string): RuleSource => ({
      service,
      fetch: Clock.currentTimeMillis.pipe(
        Effect.tap((now) => Effect.sync(() => started.push(now))),
        Effect.andThen(Effect.sleep("1 second")),
        Effect.as([]),
      ),
    })
    const services = ["a", "b", "c", "d", "e", "f"].map(slow)
    const { value } = await succeeded(after("2 seconds", syncAll(services)))
    expect(value.reports).toHaveLength(6)
    expect(started).toEqual([0, 0, 0, 0, 1000, 1000])
  })
})
