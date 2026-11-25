# Teaching notes

## Learner preferences
- Learns by doing: code-along plus small exercises. Each lesson should advance the **redirect-portal** app one small step.
- Runtime: Bun 1.4.5 (upgraded from 1.0.0 on 2026-11-22 with the learner's OK: `@effect/sql-sqlite-bun` calls `Statement.safeIntegers`, which Bun 1.0 lacks). Lessons 0001–0004 re-verified green on 1.4.5.

## Workspace conventions
- App: `redirect-portal/`. Each lesson's exercises go in `src/NNNN/` with a `*.test.ts`. Reference solutions go in `solutions/NNNN/`.
- Feedback loop: `bun run check NNNN` runs that lesson's bun tests, then `tsc` on that lesson folder only. Type-level assertions (`Equals<>`) in the test files grade the error and success types.
- Always verify lesson code against the installed `effect` (`node_modules/effect/dist/*.d.ts`) and run the solution through `check` before shipping a lesson. The v4 API differs from v3, so parametric memory is unreliable.
- Quizzes: `assets/quiz.js` (JSON in a script tag). Equal word count per option, and vary the correct position.

- Formatting: Prettier (`bun run format`, config `.prettierrc.json`: no semicolons, width 80). The learner finds one-line pipes hard to read, so keep lesson code formatted the same way, with one pipe step per line once it gets long.

## Planned arc (adjust to evidence)
1. 0001 Effect type, `gen`, tagged errors, `catchTag` (resolve redirects) ✓ done 2026-11-19
2. 0002 Schema: `RedirectRule` as a Schema, `Type` vs `Encoded`, decoding defaults, `decodeUnknownEffect`, `SchemaError` → domain error via `mapError`, `Effect.partition` ✓ done 2026-11-19
3. 0003 Services and Layers: `RedirectRepo` (`Context.Service`), `layerMemory` (Ref + Map), `submitRule` via `Effect.fn` with `RuleConflict` (first non-never `R`), learner-written stub test with `Layer.succeed` ✓ done 2026-11-20
4. 0004 HttpApi: `api.ts` contract (Schema.TaggedError + `httpApiStatus`), list/lookup/submit endpoints, handlers mapping domain → API errors, `InvalidRule` → `Effect.die`, `provideService` gotcha, `toWebHandler` + `Bun.serve`, tests via raw Requests + `HttpApiTest` ✓ done 2026-11-21. Delete endpoint deferred to 0005, when the repo interface changes anyway
5. 0005 SQL: `@effect/sql-sqlite-bun@4.1.4`, migration via `SqliteMigrator.fromRecord`, `layerSql` with `SqlSchema.findOneOption`/`findAll` + `INSERT OR REPLACE`, `orDie` (interface unchanged), `layerSqlite(filename)` wiring, lesson-4 `ApiRoutes` run unchanged on SQLite ✓ done 2026-11-22. Delete endpoint deferred again: the interface didn't need to change for SQL, so it gets its own small step (interface change → `layerMemory`, 0003 stub test and `layerSql` all need `remove`)
6. 0006 Delete: `remove` on the interface (learner edits 0003/0004/0005 in place, compiler-led), `UnknownRule` + `removeRule` (reuses `ForeignRule`), `HttpApiEndpoint.delete`, tests run both layers. `bun run check:all` added. `solutions/0006` = full copies of the changed files ✓ done 2026-11-23
7. 0007 Sync: `RuleSource { service, fetch }` (plain values, not a service yet), `fetchOnce` (`timeout` + `catchTag("TimeoutError")` → `SourceUnavailable`), `fetchWithRetry` (`retry({ schedule: exponential("100 millis"), times: 3 })`, timeout per attempt = order is policy), `syncService` (`Effect.partition` over `submitRule`), `syncAll` (`partition` with `concurrency: 4`). Tests on `TestClock`. Section 2 names the "what does each pipe step receive" gap, and exercise 1 asks for per-step type comments. `sync-demo.ts` runs on portal.db (8.7 s, legacy hangs). ✓ done 2026-11-23
8. 0008 Atomic writes: `atomically<A, E, R>` on the repo interface (memory: `Semaphore.withPermit(lock)`; SQL: `withTransaction` + `catchTag("SqlError", Effect.die)`, not `orDie`), wrap `submitRule`/`removeRule`, then `applyRules` + `syncInOrder` ("concurrent I/O, sequential decisions"). Starts red: `withSlowRepo` test layer (`yieldNow` around find/save/remove) reproduces both races on both layers. Written 2026-11-24. Branded `ServiceName` still pending (see the 0006 swapped-fields record)
9. Config (sources, concurrency), logging, observability, scheduled sync (`Effect.repeat`/`Schedule.spaced`); then the pitch write-up

## Verified v4 gotchas (from building lessons)
- `Schema.withDecodingDefault` already makes the encoded field optional. Piping `Schema.optional` before it leaves `Type` optional too, even though its own doc example does that.
- Filters are `Schema.isStartingWith`, `isMinLength`, `isPattern`…, applied with `.check(...)`. `ParseError` is now `SchemaError` (`Schema.isSchemaError`).
- The installed package ships `node_modules/effect/CLAUDE.md` plus runnable examples in `ai-docs/src/`. Those match the installed version, so prefer them over web docs. They also state the idioms: `Effect.fn` over `() => Effect.gen`, statics like `static readonly layer` on the service class, and `Schema.TaggedError` for errors (lessons use `Data.TaggedError` so far).
- `Service.of(x)` is an identity at runtime. `runPromise` on `R ≠ never` gives "Type 'X' is not assignable to type 'never'".
- HTTP on Bun 1.0 needs no platform package: `HttpRouter.toWebHandler(layer.pipe(Layer.provide(HttpServer.layerServices)))` + `Bun.serve({ fetch })` works (verified with curl, request logging included). `HttpApiTest.groups` needs `Effect.scoped` + `HttpServer.layerServices` via `provideMerge`.
- A handler effect with an unsatisfied `R` becomes `Request<"Requires", X>` (per-request). Symptom: `toWebHandler(...).handler` demands a 2nd `context` arg, and `HttpApiTest` gives "not assignable to never". Fix: `Effect.provideService(X, x)` with the service captured in the group's outer generator.
- `ReturnType<typeof HttpRouter.toWebHandler>` erases the generics (it makes `handler` need 2 args). Use `ReturnType<typeof makeApp>` instead.
- In `catchTags`, returning a `Schema.TaggedError` instance directly works (it's a yieldable effect), with no `Effect.fail` needed.
- Payload decode failures give a 400 with an empty body.
- `Context.Service` classes have no `.asEffect()`. Yield the class itself in a generator. Service shape type: `Parameters<typeof X.of>[0]`.
- `SqliteMigrator.layer` + `SqliteClient.layer` as two `Layer.provide`s on `layerSql` share one client (`:memory:` works, migrations visible). Running the migrator twice on one file is a no-op (table `effect_sql_migrations`).
- The `SqlSchema.findAll` Request `Schema.Void` is called as `findAll(undefined)`.
- `HttpApiEndpoint.delete` works (exported as `del as delete`). `Map.delete` returns boolean, so copy, delete, return the copy in `Ref.update`.
- Lessons that edit earlier files: verify by backing up `src`, applying the reference, running `check:all`, then restoring and diffing.
- `TestClock.layer()` from `effect/testing` works with plain `bun:test` + `Effect.runPromise`: `forkChild`, `TestClock.adjust(d)`, then `fiber.pollUnsafe()` (undefined = still running). `Effect.timeout` / `Schedule` / `Effect.sleep` / `Clock.currentTimeMillis` all follow it.
- `Effect.retry({ schedule, times })` combines both (times caps retries; 4 attempts for `times: 3`). `Schedule.exponential("100 millis")` waits 100, 200, 400. `Effect.timeout` fails with `Cause.TimeoutError` (`_tag "TimeoutError"`), catchable with `catchTag`; returning a `Data.TaggedError` instance from `catchTag` works.
- `Effect.partition(items, f, { concurrency: n })` returns `[successes, failures]`, in input order.
- Mutation-test new lesson tests before shipping. 0007's tests reject: timeout outside retry, sequential, unbounded, `spaced` instead of `exponential`, `times: 4`.
- A generic service method `atomically<A, E, R>(e): Effect<A, E, R>` can be implemented as `sql.withTransaction(e).pipe(Effect.catchTag("SqlError", Effect.die))` with no cast (`Exclude<E | SqlError, SqlError>` is assignable to `E`). `Effect.orDie` there also type-checks (never ⊆ E) but kills the caller's typed errors: only a runtime test catches it.
- `@effect/sql-sqlite-bun` runs every statement through one connection behind `Semaphore.make(1)`, so concurrent `withTransaction`s serialize. Statements inside the block (even through a repo captured at layer build) join the fiber's transaction, with no deadlock.
- Race tests: a decorating layer (`Layer.effect(RedirectRepo, …)` that needs a `RedirectRepo`, plus `Layer.provide(inner)`) with `Effect.yieldNow` after `find` and before `save`/`remove` reproduces find-then-act races deterministically. Yielding only after `find` was not enough: the lock-around-find-only mutation, and the removeRule race on unfixed code, both slipped through.
- Nested `atomically` with the memory semaphore(1) would deadlock (SQL uses savepoints). Lesson 0008 lists it as an "ask your teacher" question.
