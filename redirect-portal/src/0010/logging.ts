/**
 * Lesson 0010 — Exercise 3: how the portal logs, from config
 */
import { Config, Effect, Layer, Logger, References, Schema } from "effect"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// A layer that sets up logging from two environment variables:
//   LOG_LEVEL   optional, default "Info". One of Effect's level names:
//               All, Fatal, Error, Warn, Info, Debug, Trace, None.
//               Lines below this level are dropped.
//   LOG_FORMAT  optional, default "pretty". "pretty" for people
//               (Logger.consolePretty()), "json" for machines (Logger.consoleJson).
// The type test wants Layer<never, Config.ConfigError, never>: it provides no
// service you'd yield, it changes how every log line is handled.
export const LoggingLayer = Layer.unwrap(
  Effect.gen(function* () {
    const logLevel = yield* Config.schema(
      Schema.Literals([
        "All",
        "Fatal",
        "Error",
        "Warn",
        "Info",
        "Debug",
        "Trace",
        "None",
      ]),
      "LOG_LEVEL",
    ).pipe(Config.withDefault("Info"))
    const logFormat = yield* Config.schema(
      Schema.Literals(["pretty", "json"]),
      "LOG_FORMAT",
    ).pipe(Config.withDefault("pretty"))
    const logger =
      logFormat === "json" ? Logger.consoleJson : Logger.consolePretty()
    return Layer.mergeAll(
      Logger.layer([logger]),
      Layer.succeed(References.MinimumLogLevel, logLevel),
    )
  }),
) // TODO
