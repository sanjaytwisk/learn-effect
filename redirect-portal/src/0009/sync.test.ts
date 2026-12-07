import { describe, expect, test } from "bun:test"
import { Clock, Duration, Effect, Exit, Fiber, Layer } from "effect"
import { TestClock } from "effect/testing"
import type { RedirectRule } from "../0002/rule"
import { RedirectRepo } from "../0003/repo"
import type { RuleSource, SyncSummary } from "../0007/sync"
import { syncInOrder } from "../0008/sync"
import { SyncSettings } from "./settings"
import { syncConfigured } from "./sync"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Exercise 3: it needs the settings, but it can't fail on them.
assertType<
  Equals<
    ReturnType<typeof syncConfigured>,
    Effect.Effect<SyncSummary, never, RedirectRepo | SyncSettings>
  >
>()

// ── Test helpers ──
// No environment variables anywhere in this file: the sync only sees the
// SyncSettings service, so a test hands it plain values with Layer.succeed.
const settings = (priority: ReadonlyArray<string>, concurrency = 4) =>
  Layer.succeed(SyncSettings, SyncSettings.of({ priority, concurrency }))

const after = async <A, E>(
  elapsed: Duration.Input,
  effect: Effect.Effect<A, E, RedirectRepo | SyncSettings>,
  settingsLayer: Layer.Layer<SyncSettings> = settings([]),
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
      Effect.provide(
        Layer.mergeAll(
          RedirectRepo.layerMemory,
          TestClock.layer(),
          settingsLayer,
        ),
      ),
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

const answers = (service: string, ...sources: ReadonlyArray<string>) =>
  ({
    service,
    fetch: Effect.succeed(sources.map((source) => rule(service, source))),
  }) satisfies RuleSource

// Takes a second to answer, and records when it started.
const slowly = (started: Array<number>) => (service: string) =>
  ({
    service,
    fetch: Clock.currentTimeMillis.pipe(
      Effect.tap((now) => Effect.sync(() => started.push(now))),
      Effect.andThen(Effect.sleep("1 second")),
      Effect.as([]),
    ),
  }) satisfies RuleSource

// ── Runtime checks ──
describe("Exercise 2: syncInOrder takes a concurrency", () => {
  test("fetches at most `concurrency` services at once", async () => {
    const started: Array<number> = []
    await after(
      "3 seconds",
      syncInOrder(["a", "b", "c", "d", "e", "f"].map(slowly(started)), 2),
    )
    expect(started).toEqual([0, 0, 1000, 1000, 2000, 2000])
  })
  test("…and still defaults to 4 without one", async () => {
    const started: Array<number> = []
    await after(
      "2 seconds",
      syncInOrder(["a", "b", "c", "d", "e"].map(slowly(started))),
    )
    expect(started).toEqual([0, 0, 0, 0, 1000])
  })
})

describe("Exercise 3: syncConfigured", () => {
  const marketing = answers("marketing", "/summer-sale", "/old-blog")
  const shop = answers("shop", "/summer-sale", "/cart-old")

  test("the configured priority decides, not the order of `sources`", async () => {
    const { value, stored } = await after(
      0,
      syncConfigured([marketing, shop]),
      settings(["shop", "marketing"]),
    )
    expect(value.reports.map((r) => r.service)).toEqual(["shop", "marketing"])
    const owner = stored.find((r) => r.source === "/summer-sale")
    expect(owner?.service).toBe("shop")
  })
  test("unlisted services still sync, after the listed ones", async () => {
    const { value } = await after(
      0,
      syncConfigured([marketing, answers("legacy", "/x"), shop]),
      settings(["shop"]),
    )
    expect(value.reports.map((r) => r.service)).toEqual([
      "shop",
      "marketing",
      "legacy",
    ])
  })
  test("fetches as many at once as the settings say", async () => {
    const started: Array<number> = []
    await after(
      "3 seconds",
      syncConfigured(["a", "b", "c"].map(slowly(started))),
      settings([], 1),
    )
    expect(started).toEqual([0, 1000, 2000])
  })
})
