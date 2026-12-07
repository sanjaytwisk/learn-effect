/**
 * Lesson 0010 — Exercise 4: read the logs of a real run.
 *
 *   SYNC_PRIORITY=marketing,shop bun src/0010/sync-demo.ts
 *   SYNC_PRIORITY=marketing,shop LOG_LEVEL=Debug bun src/0010/sync-demo.ts
 *   SYNC_PRIORITY=marketing,shop LOG_FORMAT=json bun src/0010/sync-demo.ts | grep legacy
 *   SYNC_PRIORITY=marketing,shop LOG_LEVEL=debug bun src/0010/sync-demo.ts
 *
 * The same three services as the 0007 demo: marketing answers, shop is down
 * twice, legacy never answers. Before each run, predict which lines you'll
 * see, and at what level. The last one has a typo on purpose.
 */
import { Effect, Layer } from "effect"
import { layerSqlite } from "../0005/sql"
import { type RuleSource, SourceUnavailable } from "../0007/sync"
import { byPriority, SyncSettings } from "../0009/settings"
import { LoggingLayer } from "./logging"
import { syncObserved } from "./sync"

const rule = (service: string, source: string, destination: string) => ({
  source,
  destination,
  service,
})

let shopCalls = 0

const sources: ReadonlyArray<RuleSource> = [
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

// No logging in here: the sync reports on itself now.
const program = Effect.gen(function* () {
  const settings = yield* SyncSettings
  yield* syncObserved(
    byPriority(sources, settings.priority),
    settings.concurrency,
  )
})

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// Add your LoggingLayer, so LOG_LEVEL and LOG_FORMAT take effect. The types
// can't tell you it's missing: logging needs no service, so the program
// runs either way, with Effect's default logger. Run it once before you
// change anything, to see the difference.
const AppLayer = Layer.mergeAll(
  layerSqlite(":memory:"),
  SyncSettings.layer,
  LoggingLayer,
)

Effect.runPromise(program.pipe(Effect.provide(AppLayer)))
