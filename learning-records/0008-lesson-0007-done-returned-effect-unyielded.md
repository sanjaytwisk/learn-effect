# Lesson 0007 completed; returned an Effect from a generator without `yield*`

Finished all four exercises of 0007 green (2026-11-23), and `check:all` is green on all seven lessons. `fetchOnce`, `fetchWithRetry` and `syncAll` match the reference solution almost exactly, including the per-attempt order (timeout inside retry) and `partition` with `concurrency: 4` for the services. `fetchOnce` uses the TimeoutError's own `e.message` as the reason, which works.

Asked for help on `syncService`. The first draft did `return Effect.partition(...)` with no `yield*`, so it annotated the success slot as `Effect.Effect<[...]>` (an Effect inside an Effect). It also did `yield* RedirectRepo` plus `provideService(redirectRepo)` with one argument (copying the 0004 handler pattern where it wasn't needed), and added `concurrency: 4` inside a single service. Fixed all of it after one explanation. The fixed version is the clean three-liner.

The per-step type comments in exercise 1 were first misplaced (the type before the step, not after) and left `TimeoutError` out. Corrected after the note.

**Implication**: value vs Effect is now the recurring gap three lessons running (0005 pipe, 0006 pipe vs flow, 0007 generator return). It gets fixed quickly each time, but it isn't automatic yet. Smell to teach: "an `Effect` in your success type means a missing `yield*`". In 0008, start with a quick retrieval item on it. The habit of copying `provideService` from 0004 also needs a short note: requirements bubble up through generators, and you only provide at the edge.
