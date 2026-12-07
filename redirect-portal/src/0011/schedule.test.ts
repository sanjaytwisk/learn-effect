import { describe, expect, test } from "bun:test"
import {
  Config,
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  References,
  Scope,
} from "effect"
import { TestClock } from "effect/testing"
import { RedirectRepo } from "../0003/repo"
import { type RuleSource, SourceUnavailable } from "../0007/sync"
import { SyncSettings } from "../0009/settings"
import { syncEvery, syncJob, syncSafely } from "./schedule"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Exercise 1: a defect is handled, so the success is void and E stays never.
assertType<
  Equals<
    ReturnType<typeof syncSafely>,
    Effect.Effect<void, never, RedirectRepo>
  >
>()
// Exercise 2: Effect.repeat succeeds with the schedule's output. For
// Schedule.spaced that's a count, which you'll never see, since it never stops.
assertType<
  Equals<
    ReturnType<typeof syncEvery>,
    Effect.Effect<number, never, RedirectRepo>
  >
>()
// Exercise 3: no service, can fail on config, needs a repo and the settings.
assertType<
  Equals<
    ReturnType<typeof syncJob>,
    Layer.Layer<never, Config.ConfigError, RedirectRepo | SyncSettings>
  >
>()

// ── Test helpers ──
// The capturing logger from lesson 0010: every line lands in an array.
interface Line {
  readonly level: string
  readonly message: string
  readonly annotations: Record<string, unknown>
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
        })
      }),
    ]),
    Layer.succeed(References.MinimumLogLevel, "All"),
  )

// Runs `body` on a fake clock with an in-memory repo (or `repo`), and returns
// every log line. The body moves the clock itself, with TestClock.adjust.
const logsOf = async (
  body: (
    lines: ReadonlyArray<Line>,
  ) => Effect.Effect<void, unknown, RedirectRepo | Scope.Scope>,
  repo: Layer.Layer<RedirectRepo> = RedirectRepo.layerMemory,
): Promise<ReadonlyArray<Line>> => {
  const lines: Array<Line> = []
  await Effect.runPromise(
    Effect.scoped(body(lines)).pipe(
      Effect.provide(Layer.mergeAll(repo, TestClock.layer(), capturing(lines))),
    ),
  )
  return lines
}

const count = (lines: ReadonlyArray<Line>, message: string) =>
  lines.filter((line) => line.message === message).length

// How many times a service was asked for its rules ("fetching", from 0010).
const fetches = (lines: ReadonlyArray<Line>, service: string) =>
  lines.filter(
    (line) =>
      line.message === "fetching" && line.annotations.service === service,
  ).length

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

// A quick service, and a run that takes 8.7 s: legacy never answers, so it
// times out 4 times (4 × 2 s) with 100 + 200 + 400 ms of backoff in between.
const quick = () => [scripted("marketing", [rule("marketing", "/old-blog")])]
const slow = () => [...quick(), scripted("legacy", "hang")]

// A repo whose save dies (a bug, or a SQL error after orDie) the first
// `times` times it's called, then works.
const dyingRepo = (times: number) =>
  Layer.effect(
    RedirectRepo,
    Effect.gen(function* () {
      const repo = yield* RedirectRepo
      let left = times
      return RedirectRepo.of({
        ...repo,
        save: (rule) =>
          left-- > 0 ? Effect.die(new Error("disk full")) : repo.save(rule),
      })
    }),
  ).pipe(Layer.provide(RedirectRepo.layerMemory))

// ── Runtime checks ──
describe("Exercise 1: syncSafely", () => {
  test("a normal run: the same lines as syncObserved", async () => {
    const lines = await logsOf(() =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(syncSafely(quick()))
        yield* TestClock.adjust("1 second")
        expect(yield* Fiber.join(fiber)).toBeUndefined()
      }),
    )
    expect(count(lines, "applied")).toBe(1)
    expect(count(lines, "sync done")).toBe(1)
    expect(count(lines, "sync crashed")).toBe(0)
  })
  test("a defect becomes one Error line, and the run succeeds", async () => {
    const lines = await logsOf(
      () =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(
            Effect.exit(syncSafely(quick())),
          )
          yield* TestClock.adjust("1 second")
          const exit = yield* Fiber.join(fiber)
          expect(Exit.isSuccess(exit)).toBe(true)
        }),
      dyingRepo(1),
    )
    const crashed = lines.filter((line) => line.message === "sync crashed")
    expect(crashed.map((line) => line.level)).toEqual(["Error"])
    expect(String(crashed[0]!.annotations.defect)).toContain("disk full")
    expect(count(lines, "sync done")).toBe(0)
  })
  test("interruption is not a crash: it still interrupts", async () => {
    const lines = await logsOf(() =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(syncSafely(slow()))
        yield* TestClock.adjust("1 second")
        const exit = yield* Fiber.interrupt(fiber).pipe(
          Effect.andThen(Fiber.await(fiber)),
        )
        expect(Exit.hasInterrupts(exit)).toBe(true)
      }),
    )
    expect(count(lines, "sync crashed")).toBe(0)
  })
})

describe("Exercise 2: syncEvery", () => {
  // Runs syncEvery in the background, moves the clock through `steps` (each
  // one an amount of time to add), and records what had happened by then.
  const timeline = (
    sources: () => ReadonlyArray<RuleSource>,
    steps: ReadonlyArray<Duration.Input>,
    repo?: Layer.Layer<RedirectRepo>,
  ) => {
    const seen: Array<{ marketing: number; done: number; crashed: number }> = []
    return logsOf(
      (lines) =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(
            syncEvery(sources(), { concurrency: 4, interval: "1 minute" }),
          )
          for (const step of steps) {
            yield* TestClock.adjust(step)
            seen.push({
              marketing: fetches(lines, "marketing"),
              done: count(lines, "sync done"),
              crashed: count(lines, "sync crashed"),
            })
          }
          yield* Fiber.interrupt(fiber)
        }),
      repo,
    ).then(() => seen)
  }

  test("runs once right away, without waiting an interval first", async () => {
    const [first] = await timeline(quick, ["1 second"])
    expect(first).toMatchObject({ marketing: 1, done: 1 })
  })
  test("then once per interval", async () => {
    const seen = await timeline(quick, [
      "59 seconds",
      "2 seconds",
      "60 seconds",
    ])
    expect(seen.map((s) => s.done)).toEqual([1, 2, 3])
  })
  test("the interval starts when a run ENDS, so slow runs never pile up", async () => {
    // Every run takes 8.7 s. Runs start at 0, 68.7 and 137.4 s: each one a
    // full minute after the previous one ended. (A fixed rate would start
    // the third at 128.7 s, to catch up.)
    const seen = await timeline(slow, [
      "61 seconds", // 61 s
      "8 seconds", //  69 s
      "61 seconds", // 130 s
      "8 seconds", //  138 s
    ])
    expect(seen.map((s) => s.marketing)).toEqual([1, 2, 2, 3])
  })
  test("a crashed run doesn't stop the job", async () => {
    const seen = await timeline(quick, ["1 second", "60 seconds"], dyingRepo(1))
    expect(seen).toEqual([
      { marketing: 1, done: 0, crashed: 1 },
      { marketing: 2, done: 1, crashed: 1 },
    ])
  })
})

describe("Exercise 3: syncJob", () => {
  const env = (extra: Record<string, string> = {}) =>
    ConfigProvider.layer(
      ConfigProvider.fromEnv({ env: { SYNC_PRIORITY: "marketing", ...extra } }),
    )

  const job = (
    sources: ReadonlyArray<RuleSource>,
    extra?: Record<string, string>,
  ) =>
    syncJob(sources).pipe(
      Layer.provide(SyncSettings.layer),
      Layer.provide(env(extra)),
    )

  test("building it starts the job in the background, and returns", async () => {
    const lines = await logsOf(() =>
      Effect.gen(function* () {
        yield* Layer.build(job(quick(), { SYNC_INTERVAL: "30 seconds" }))
        yield* TestClock.adjust("1 second")
      }),
    )
    const started = lines.find((line) => line.message === "sync job started")
    expect(started).toMatchObject({ level: "Info" })
    expect(started!.annotations).toMatchObject({ every: "30s" })
    expect(count(lines, "sync done")).toBe(1)
  })
  test("SYNC_INTERVAL sets the interval…", async () => {
    const lines = await logsOf(() =>
      Effect.gen(function* () {
        yield* Layer.build(job(quick(), { SYNC_INTERVAL: "30 seconds" }))
        yield* TestClock.adjust("31 seconds")
      }),
    )
    expect(count(lines, "sync done")).toBe(2)
  })
  test("…and without it, the job runs every 5 minutes", async () => {
    const seen: Array<number> = []
    await logsOf((lines) =>
      Effect.gen(function* () {
        yield* Layer.build(job(quick()))
        yield* TestClock.adjust("4 minutes")
        seen.push(count(lines, "sync done"))
        yield* TestClock.adjust("61 seconds")
        seen.push(count(lines, "sync done"))
      }),
    )
    expect(seen).toEqual([1, 2])
  })
  test("SYNC_PRIORITY decides the order, as in 0009", async () => {
    const lines = await logsOf(() =>
      Effect.gen(function* () {
        yield* Layer.build(
          job([
            scripted("shop", [rule("shop", "/a")]),
            scripted("marketing", [rule("marketing", "/b")]),
          ]),
        )
        yield* TestClock.adjust("1 second")
      }),
    )
    const applied = lines.filter((line) => line.message === "applied")
    expect(applied.map((line) => line.annotations.service)).toEqual([
      "marketing",
      "shop",
    ])
  })
  test("closing its scope stops it, and says so", async () => {
    const seen: Array<number> = []
    const lines = await logsOf((lines) =>
      Effect.gen(function* () {
        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* Layer.build(job(quick(), { SYNC_INTERVAL: "1 minute" }))
            yield* TestClock.adjust("1 second")
          }),
        )
        seen.push(lines.length)
        yield* TestClock.adjust("1 hour")
        seen.push(lines.length)
      }),
    )
    expect(lines.at(-1)).toMatchObject({
      level: "Info",
      message: "sync job stopped",
    })
    expect(seen[1]).toBe(seen[0]!)
  })
  test("a bad SYNC_INTERVAL stops startup with a ConfigError", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.scoped(Layer.build(job(quick(), { SYNC_INTERVAL: "soon" }))).pipe(
        Effect.provide(
          Layer.mergeAll(RedirectRepo.layerMemory, TestClock.layer()),
        ),
      ),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(String(Exit.isFailure(exit) && exit.cause)).toContain("ConfigError")
  })
})
