# Lesson 0002 completed; asked why `return yield*` for a tagged error

Finished all four exercises of 0002 green (2026-11-19). The answers matched the reference solution's idiom: `mapError` attached to the `yield*` step, `return yield* new ForeignRule(...)`, and a one-line `Effect.partition` for the batch. They wrote the explicit `Effect.Effect<…>` return type as asked.

They then asked *why* `yield*` is needed to fail with a tagged error. They used the pattern correctly but didn't yet have the model behind it. Explained: errors are yieldable effects, so `yield*` runs them and the runner short-circuits on failure. A bare `return` puts the error in the success channel. The `return` keyword itself is there for TS control flow, and `throw` becomes a defect.

**Implication**: they pattern-match quickly and then want the mechanism. Lesson 0003 ties `yield* ServiceKey` back to the same "yield = run this effect" model. Lesson 0003 also introduces `Effect.fn`, and flags that their `(…) => Effect.gen` style in 0002 works but isn't the v4 idiom.
