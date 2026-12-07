import { describe, expect, test } from "bun:test"
import {
  Config,
  ConfigProvider,
  Effect,
  Exit,
  Layer,
  Logger,
  References,
} from "effect"
import { LoggingLayer } from "./logging"

// ── Type-level checks (verified by `tsc`) ──
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
const assertType = <_T extends true>() => {}

// Exercise 3: no service to yield, can fail on config, needs nothing.
assertType<
  Equals<typeof LoggingLayer, Layer.Layer<never, Config.ConfigError>>
>()

// ── Test helper ──
// Builds LoggingLayer against a fake environment, then reads back what it
// set up: the minimum level, and which loggers are installed.
const load = (env: Record<string, string>) =>
  Effect.runPromiseExit(
    Effect.gen(function* () {
      const level = yield* References.MinimumLogLevel
      const loggers = yield* Logger.CurrentLoggers
      return { level, loggers: [...loggers] }
    }).pipe(
      Effect.provide(
        LoggingLayer.pipe(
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

// ── Runtime checks ──
describe("Exercise 3: LoggingLayer", () => {
  test("defaults: Info and up, one pretty console logger", async () => {
    const { level, loggers } = await loaded({})
    expect(level).toBe("Info")
    expect(loggers).toHaveLength(1)
    expect(loggers).not.toContain(Logger.consoleJson)
    expect(loggers).not.toContain(Logger.defaultLogger)
  })
  test("LOG_LEVEL=Debug lets Debug lines through", async () => {
    const { level } = await loaded({ LOG_LEVEL: "Debug" })
    expect(level).toBe("Debug")
  })
  test("LOG_FORMAT=json swaps in the JSON logger, and only that", async () => {
    const { loggers } = await loaded({ LOG_FORMAT: "json" })
    expect(loggers).toEqual([Logger.consoleJson])
  })
  test.each([{ LOG_LEVEL: "loud" }, { LOG_FORMAT: "xml" }])(
    "refuses to start on %p",
    async (env) => {
      const exit = await load(env)
      expect(Exit.isSuccess(exit)).toBe(false)
      expect(String(Exit.isFailure(exit) && exit.cause)).toContain(
        "ConfigError",
      )
    },
  )
})
