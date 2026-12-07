import { describe, expect, test } from "bun:test"
import { Config, ConfigProvider, Effect, Exit, Layer } from "effect"
import { SyncSettings } from "./settings"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Exercise 1: built from config, so it can fail with a ConfigError, and it
// needs nothing else.
assertType<
  Equals<
    typeof SyncSettings.layer,
    Layer.Layer<SyncSettings, Config.ConfigError>
  >
>()

// ── Test helper ──
// Builds SyncSettings.layer against a fake environment instead of the real
// process.env. ConfigProvider is where Config reads from; swapping it is just
// another layer.
const load = (env: Record<string, string>) =>
  Effect.runPromiseExit(
    Effect.gen(function* () {
      const { priority, concurrency } = yield* SyncSettings
      return { priority, concurrency }
    }).pipe(
      Effect.provide(
        SyncSettings.layer.pipe(
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
        ),
      ),
    ),
  )

const loaded = async (env: Record<string, string>) => {
  const exit = await load(env)
  if (!Exit.isSuccess(exit)) throw new Error(`expected success, got ${exit}`)
  return exit.value
}

const failsWithConfigError = async (env: Record<string, string>) => {
  const exit = await load(env)
  if (Exit.isSuccess(exit))
    throw new Error(`expected a ConfigError, got ${JSON.stringify(exit.value)}`)
  expect(String(exit.cause)).toContain("ConfigError")
}

// ── Runtime checks ──
describe("Exercise 1: SyncSettings.layer", () => {
  test("reads the priority list, in order", async () => {
    const settings = await loaded({ SYNC_PRIORITY: "marketing,shop,legacy" })
    expect(settings.priority).toEqual(["marketing", "shop", "legacy"])
  })
  test("concurrency defaults to 4", async () => {
    const settings = await loaded({ SYNC_PRIORITY: "marketing" })
    expect(settings.concurrency).toBe(4)
  })
  test("reads SYNC_CONCURRENCY when it's set", async () => {
    const settings = await loaded({
      SYNC_PRIORITY: "marketing",
      SYNC_CONCURRENCY: "2",
    })
    expect(settings.concurrency).toBe(2)
  })
  test('trims names: "marketing, shop" is a normal way to write it', async () => {
    const settings = await loaded({ SYNC_PRIORITY: " marketing , shop" })
    expect(settings.priority).toEqual(["marketing", "shop"])
  })
})

describe("Exercise 1: …and refuses to start on bad config", () => {
  test("SYNC_PRIORITY is required", async () => {
    await failsWithConfigError({})
  })
  test("no empty service names", async () => {
    await failsWithConfigError({ SYNC_PRIORITY: "marketing,,shop" })
  })
  test.each(["0", "-1", "2.5", "four"])(
    "SYNC_CONCURRENCY=%p is rejected",
    async (value) => {
      await failsWithConfigError({
        SYNC_PRIORITY: "marketing",
        SYNC_CONCURRENCY: value,
      })
    },
  )
})
