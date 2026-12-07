/**
 * Lesson 0011 — Exercise 4: run the portal back end until you press Ctrl-C.
 *
 *   SYNC_PRIORITY=marketing,shop SYNC_INTERVAL="15 seconds" bun src/0011/main.ts
 *
 * Wait for two runs, then press Ctrl-C. Try it once between runs, and once
 * in the middle of one (the first 9 seconds of a run, while legacy hangs).
 */
import { Layer, Runtime } from "effect"
import { AppLayer } from "./app"

// ✅ Given: a ten-line BunRuntime.runMain. @effect/platform-bun ships the
// real one; this is the same idea built on effect's own Runtime.makeRunMain.
// Ctrl-C interrupts the main fiber instead of killing the process, so every
// scope closes first: the sync job stops, then the database closes.
const runMain = Runtime.makeRunMain(({ fiber, teardown }) => {
  const onSignal = () => fiber.interruptUnsafe()
  process.once("SIGINT", onSignal)
  process.once("SIGTERM", onSignal)
  fiber.addObserver((exit) => {
    process.off("SIGINT", onSignal)
    process.off("SIGTERM", onSignal)
    teardown(exit, (code) => process.exit(code))
  })
})

// Layer.launch: build the layer, then wait forever, so the background job
// keeps running until the fiber is interrupted.
runMain(Layer.launch(AppLayer))
