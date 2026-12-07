import { describe, expect, test } from "bun:test"
import { Duration, Effect, Fiber, Layer, Logger, References } from "effect"
import { TestClock } from "effect/testing"
import { RedirectRepo } from "../0003/repo"
import {
  type RuleSource,
  SourceUnavailable,
  type SyncSummary,
} from "../0007/sync"
import { fetchLogged, syncObserved } from "./sync"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Logging is a side channel: adding it changes no types at all.
assertType<
  Equals<
    ReturnType<typeof fetchLogged>,
    Effect.Effect<ReadonlyArray<unknown>, SourceUnavailable>
  >
>()
assertType<
  Equals<
    ReturnType<typeof syncObserved>,
    Effect.Effect<SyncSummary, never, RedirectRepo>
  >
>()

// ── Test helpers ──
// A logger is just a value that receives every log line. This one keeps them
// in an array, so a test can read what was logged. Logger.layer swaps it in
// for the console logger, and MinimumLogLevel "All" lets Debug lines through.
interface Line {
  readonly level: string
  readonly message: string
  readonly annotations: Record<string, unknown>
  readonly spans: ReadonlyArray<string>
}

const capturing = (lines: Array<Line>) =>
  Layer.mergeAll(
    Logger.layer([
      Logger.make((options) => {
        const parts = Array.isArray(options.message)
          ? options.message
          : [options.message]
        lines.push({
          level: options.logLevel,
          message: parts.map(String).join(" "),
          annotations: {
            ...options.fiber.getRef(References.CurrentLogAnnotations),
          },
          spans: options.fiber
            .getRef(References.CurrentLogSpans)
            .map(([label]) => label),
        })
      }),
    ]),
    Layer.succeed(References.MinimumLogLevel, "All"),
  )

// Runs `effect` on a fake clock for `elapsed`, and returns every log line.
const logsOf = async <A, E>(
  effect: Effect.Effect<A, E, RedirectRepo>,
  elapsed: Duration.Input = "1 minute",
): Promise<ReadonlyArray<Line>> => {
  const lines: Array<Line> = []
  await Effect.runPromise(
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(Effect.exit(effect))
      yield* TestClock.adjust(elapsed)
      if (fiber.pollUnsafe() === undefined) {
        yield* Fiber.interrupt(fiber)
        throw new Error("expected it to be done")
      }
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          RedirectRepo.layerMemory,
          TestClock.layer(),
          capturing(lines),
        ),
      ),
    ),
  )
  return lines
}

// A fake service: each call plays the next step, the last one repeats.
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

const rule = (service: string, source: string) => ({
  source,
  destination: `/${service}${source}`,
  statusCode: 301,
  service,
})

const summary = (lines: ReadonlyArray<Line>) =>
  lines.map((line) => `${line.level} ${line.message}`)

// ── Runtime checks ──
describe("Exercise 1: fetchLogged", () => {
  test("a quick answer: one Debug line, nothing else", async () => {
    const lines = await logsOf(
      fetchLogged(scripted("shop", [rule("shop", "/a")])),
    )
    expect(summary(lines)).toEqual(["Debug fetching"])
  })
  test("down, down, up: a warning per failed attempt, no error", async () => {
    const lines = await logsOf(
      fetchLogged(scripted("shop", "down", "down", [rule("shop", "/a")])),
    )
    expect(summary(lines)).toEqual([
      "Debug fetching",
      "Warn attempt failed",
      "Debug fetching",
      "Warn attempt failed",
      "Debug fetching",
    ])
  })
  test("always down: 4 attempts, 4 warnings, then ONE error", async () => {
    const lines = await logsOf(fetchLogged(scripted("shop", "down")))
    expect(summary(lines)).toEqual([
      ...Array(4).fill(["Debug fetching", "Warn attempt failed"]).flat(),
      "Error giving up",
    ])
  })
  test("warnings and the error carry the reason as an annotation", async () => {
    const lines = await logsOf(fetchLogged(scripted("shop", "hang", "down")))
    const reasons = lines
      .filter((line) => line.level !== "Debug")
      .map((line) => String(line.annotations.reason))
    expect(reasons).toHaveLength(5)
    expect(reasons[0]).toContain("timed out")
    expect(reasons.slice(1)).toEqual(["503", "503", "503", "503"])
  })
  test("still the same retry policy: the third attempt wins", async () => {
    const shop = scripted("shop", "down", "down", [rule("shop", "/a")])
    const value = await Effect.runPromise(
      Effect.forkChild(fetchLogged(shop)).pipe(
        Effect.tap(() => TestClock.adjust("1 second")),
        Effect.flatMap(Fiber.join),
        Effect.provide(Layer.merge(TestClock.layer(), capturing([]))),
      ),
    )
    expect(value).toEqual([rule("shop", "/a")])
  })
})

describe("Exercise 2: syncObserved", () => {
  const sources = () => [
    scripted("marketing", [
      rule("marketing", "/old-blog"),
      rule("marketing", "/summer-sale"),
    ]),
    scripted("shop", "down", [
      rule("shop", "/summer-sale"), // marketing has it
      rule("shop", "/cart-old"),
      { source: "no-slash" }, // garbage
    ]),
    scripted("legacy", "hang"),
  ]

  test("logs each phase, then a summary", async () => {
    const lines = await logsOf(syncObserved(sources()))
    const info = lines.filter((line) => line.level === "Info")
    expect(info.map((line) => line.message)).toEqual([
      "applied",
      "applied",
      "sync done",
    ])
    expect(info[0]!.annotations).toMatchObject({
      service: "marketing",
      saved: 2,
      rejected: 0,
    })
    expect(info[1]!.annotations).toMatchObject({
      service: "shop",
      saved: 1,
      rejected: 2,
    })
    expect(info[2]!.annotations).toMatchObject({ services: 2, unavailable: 1 })
  })
  test("every line about one service says which service, in both phases", async () => {
    const lines = await logsOf(syncObserved(sources()))
    const about = (service: string) =>
      summary(lines.filter((line) => line.annotations.service === service))
    expect(about("legacy")).toEqual([
      ...Array(4).fill(["Debug fetching", "Warn attempt failed"]).flat(),
      "Error giving up",
    ])
    expect(about("shop")).toEqual([
      "Debug fetching",
      "Warn attempt failed",
      "Debug fetching",
      "Info applied",
    ])
    expect(about("marketing")).toEqual(["Debug fetching", "Info applied"])
  })
  test("…and the summary belongs to no service", async () => {
    const lines = await logsOf(syncObserved(sources()))
    const done = lines.find((line) => line.message === "sync done")
    expect(done?.annotations).not.toHaveProperty("service")
  })
  test('every line is inside the "sync" log span', async () => {
    const lines = await logsOf(syncObserved(sources()))
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line.spans).toContain("sync")
  })
  test("still syncs: concurrency and order are unchanged", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(syncObserved(sources(), 1))
        yield* TestClock.adjust("1 minute")
        const summary = yield* Fiber.join(fiber)
        const repo = yield* RedirectRepo
        return { summary, owner: yield* repo.find("/summer-sale") }
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            RedirectRepo.layerMemory,
            TestClock.layer(),
            capturing([]),
          ),
        ),
      ),
    )
    expect(result.summary.reports.map((r) => r.service)).toEqual([
      "marketing",
      "shop",
    ])
    expect(result.owner).toMatchObject({ value: { service: "marketing" } })
  })
})
