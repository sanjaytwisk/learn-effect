/**
 * Lesson 0009 — reference solution (exercise 4)
 *
 *   bun src/0009/sync-demo.ts                                   (no config)
 *   SYNC_PRIORITY=marketing,shop bun src/0009/sync-demo.ts
 *   SYNC_PRIORITY=shop,marketing bun src/0009/sync-demo.ts
 *   SYNC_PRIORITY=shop SYNC_CONCURRENCY=0 bun src/0009/sync-demo.ts
 *
 * Predict each run before you start it: does it start at all? Who owns
 * /summer-sale? In which order are the reports printed?
 *
 * The database is ":memory:" on purpose, so every run starts empty. (The
 * portal.db from 0007 already has an owner for /summer-sale.)
 */
import { Effect, Layer } from "effect"
import { RedirectRepo } from "../0008/repo"
import { layerSqlite } from "../0008/sql"
import { type RuleSource, SourceUnavailable } from "../0007/sync"
import { SyncSettings } from "./settings"
import { syncConfigured } from "./sync"

const rule = (service: string, source: string, destination: string) => ({
  source,
  destination,
  service,
})

let shopCalls = 0

const sources: ReadonlyArray<RuleSource> = [
  {
    service: "partners",
    fetch: Effect.succeed([rule("partners", "/summer-sale", "/partners")]),
  },
  {
    service: "marketing",
    fetch: Effect.succeed([rule("marketing", "/summer-sale", "/sale")]),
  },
  {
    service: "shop",
    fetch: Effect.suspend(() =>
      ++shopCalls < 3
        ? Effect.fail(new SourceUnavailable({ service: "shop", reason: "503" }))
        : Effect.succeed([rule("shop", "/summer-sale", "/shop/sale")]),
    ),
  },
]

const program = Effect.gen(function* () {
  const settings = yield* SyncSettings
  yield* Effect.log(
    `settings: priority [${settings.priority.join(", ")}], concurrency ${settings.concurrency}`,
  )
  const { reports } = yield* syncConfigured(sources)
  for (const report of reports) {
    yield* Effect.log(
      `${report.service}: saved ${report.saved.length}, rejected [${report.rejected.map((e) => e._tag).join(", ")}]`,
    )
  }
  const repo = yield* RedirectRepo
  const owner = yield* repo.find("/summer-sale")
  yield* Effect.log(
    `/summer-sale is owned by ${owner.pipe((o) =>
      o._tag === "Some" ? o.value.service : "nobody",
    )}`,
  )
})

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// Two independent layers side by side: mergeAll. Neither needs the other.
// Its error type is SqlError | MigrationError | ConfigError: anything that
// can go wrong at startup, and nothing that can go wrong later.
const AppLayer = Layer.mergeAll(layerSqlite(":memory:"), SyncSettings.layer)

Effect.runPromise(program.pipe(Effect.provide(AppLayer)))
