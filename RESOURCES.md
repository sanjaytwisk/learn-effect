# Effect TS Resources

## Knowledge

- [Effect 4 docs](https://effect.website/docs/v4)
  Official docs for v4. Use for: every core concept. The v3 docs live under `/docs/v3/`, so check which one a link points to.
- [Expected Errors (v4 docs)](https://effect.website/docs/v4/error-management/expected-errors)
  Tagged errors, `catchTag`, `catchTags`, `Effect.result`. Use for: error-channel lessons.
- [Using Generators (v4 docs)](https://effect.website/docs/v4/getting-started/using-generators)
  `Effect.gen` / `yield*`. Use for: the default style of writing effects.
- [MIGRATION.md (v3 → v4)](https://github.com/Effect-TS/effect/blob/main/MIGRATION.md) and [migration/](https://github.com/Effect-TS/effect/tree/main/migration)
  Package consolidation, module paths, renames (`catchAll`→`catch`, `Context.Tag`→`Context.Service`). Use for: translating v3 blog posts and examples.
- [Effect 4.0 release post](https://effect.website/blog/releases/effect/40)
  What changed and why, plus the LTS policy. Use for: the "why now" part of the pitch.
- [InfoQ: Effect 4.0 ships](https://www.infoq.com/news/2026/11/effect-4-0-release/)
  Independent coverage with caveats about the benchmarks. Use for: a neutral framing in the pitch.
- [API reference (v4)](https://effect.website/docs/v4/api)
  Use for: exact signatures. Also, the installed `node_modules/effect/dist/*.d.ts` files are the ground truth.
- [Effect Playground](https://effect.website/play)
  Use for: quick experiments outside the project.
- [Effect workshops (YouTube playlist)](https://www.youtube.com/playlist?list=PLDf3uQLaK2B9vHzUNyvOSvoMv61LW7792)
  Use for: watching experienced users build things.
- [Effect language service](https://github.com/Effect-TS/language-service)
  TS plugin with Effect-aware diagnostics. Use for: editor setup (worth adding soon).

## Wisdom (Communities)

- [Effect Discord](https://discord.gg/effect-ts)
  Very active, and the core team answers there. Use for: "is this idiomatic?", design review of the portal, pitch objections.
- [Effect Days](https://effect.website/effect-days)
  The annual conference (2026: Livorno, Dec 9–11). Use for: talks about production adoption stories, which make good pitch material.

## Gaps

- Not needed for HTTP (0004 uses `toWebHandler` + `Bun.serve`). Still unverified, for SQL: whether a Bun platform package (`@effect/platform-bun`, `BunRuntime.runMain`) exists for v4.1. npm shows `@effect/platform-bun@4.1.4` and `@effect/sql-sqlite-bun@4.1.4`, but the docs for them are not yet found. Check before the HTTP and SQL lessons.
- Schema v4 docs pages: still not read. Lesson 0002 was built from `Schema.d.ts` doc comments, so add a docs link once one is verified.
- Production adoption case studies, for the pitch.
