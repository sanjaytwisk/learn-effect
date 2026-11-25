# Lesson 0004 completed; tripped on `Schema.TaggedError`'s self type parameter

Finished 0004 green (2026-11-21). Handlers matched the reference closely, including `provideService` with the repo captured at build time and `InvalidRule: Effect.die`. `lookup` used `({ query: { source } }) => Effect.gen(...)` rather than `Effect.fn`, which is fine.

The one blocker: `Schema.TaggedError<RuleConflict>()` and `<ForeignRule>()` for `SourceTaken` / `NotYourRule`. They passed the *domain* error as the generic, reading it as "the error this maps from" rather than the class's own self type. Tests passed (the generic is type-only), but the endpoint's error union became `ForeignRule | RuleConflict`, so `handleAll` rejected the correct `catchTags`. Fixed it after the explanation and dropped the then-unused domain imports.

**Implication**: the `Class<Self>()(...)` self-type pattern (also `Context.Service<Self>()`, `Data.TaggedError`) isn't obvious to them. Name it explicitly the next time a new class-factory appears. Also: tests passing while types fail is exactly what `check` is for. Point that out when it happens again.
