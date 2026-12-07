/**
 * Lesson 0011 — Exercise 4: the whole portal back end as one layer.
 * src/0011/main.ts runs it. This file only describes it, so the tests can
 * import AppLayer without starting anything.
 */
import { Effect, Layer } from "effect"
import { layerSqlite } from "../0005/sql"
import { type RuleSource, SourceUnavailable } from "../0007/sync"
import { SyncSettings } from "../0009/settings"
import { LoggingLayer } from "../0010/logging"
import { syncJob } from "./schedule"

const rule = (service: string, source: string, destination: string) => ({
  source,
  destination,
  service,
})

// ✅ Given: the same three services as the 0010 demo. marketing answers,
// shop is down on its first two calls (so only in the first run), and legacy
// never answers.
let shopCalls = 0

export const sources: ReadonlyArray<RuleSource> = [
  {
    service: "legacy",
    fetch: Effect.never,
  },
  {
    service: "shop",
    fetch: Effect.suspend(() =>
      ++shopCalls < 3
        ? Effect.fail(new SourceUnavailable({ service: "shop", reason: "503" }))
        : Effect.succeed([
            rule("shop", "/cart-old", "/cart"),
            rule("shop", "/summer-sale", "/shop/sale"),
          ]),
    ),
  },
  {
    service: "marketing",
    fetch: Effect.succeed([
      rule("marketing", "/old-blog", "/blog"),
      rule("marketing", "/summer-sale", "/sale"),
    ]),
  },
]

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// One layer for the whole back end: the sync job, plus everything it needs
// (SyncSettings, a RedirectRepo on SQLite in portal.db), plus LoggingLayer.
// The type test wants Layer<never, ConfigError | …, never>: nothing left to
// provide, so main.ts can launch it.
export const AppLayer = syncJob(sources).pipe(
  Layer.provide(Layer.mergeAll(layerSqlite("portal.db"), SyncSettings.layer)),
  Layer.provide(LoggingLayer),
)
