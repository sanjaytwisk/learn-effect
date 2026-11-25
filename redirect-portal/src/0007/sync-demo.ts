/**
 * Lesson 0007 — ✅ Given: run your sync for real, against portal.db.
 *
 *   bun src/0007/sync-demo.ts
 *
 * Three fake services, on the real clock this time:
 *   marketing  answers right away
 *   shop       is down twice (503), then answers
 *   legacy     never answers. Watch how long your sync waits before giving up.
 * Before you run it: predict how many seconds it takes, and why.
 */
import { Effect } from "effect"
import { layerSqlite } from "../0005/sql"
import { type RuleSource, SourceUnavailable, syncAll } from "./sync"

const rule = (service: string, source: string, destination: string) => ({
  source,
  destination,
  service,
})

// Logs every attempt, so you can see the retries and their timing.
const attempt = (service: string, effect: RuleSource["fetch"]) =>
  Effect.log(`${service}: fetching`).pipe(Effect.andThen(effect))

let shopCalls = 0

const sources: ReadonlyArray<RuleSource> = [
  {
    service: "marketing",
    fetch: attempt(
      "marketing",
      Effect.succeed([
        rule("marketing", "/old-blog", "/blog"),
        rule("marketing", "/summer-sale", "/sale"),
      ]),
    ),
  },
  {
    service: "shop",
    fetch: attempt(
      "shop",
      Effect.suspend(() =>
        ++shopCalls < 3
          ? Effect.fail(
              new SourceUnavailable({ service: "shop", reason: "503" }),
            )
          : Effect.succeed([
              rule("shop", "/cart-old", "/cart"),
              rule("shop", "/summer-sale", "/shop/sale"), // marketing has it
            ]),
      ),
    ),
  },
  { service: "legacy", fetch: attempt("legacy", Effect.never) },
]

const program = Effect.gen(function* () {
  const started = Date.now()
  const { reports, unavailable } = yield* syncAll(sources)
  for (const report of reports) {
    yield* Effect.log(
      `${report.service}: saved ${report.saved.length}, rejected [${report.rejected.map((e) => e._tag).join(", ")}]`,
    )
  }
  for (const error of unavailable) {
    yield* Effect.log(`${error.service}: unavailable (${error.reason})`)
  }
  yield* Effect.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s`)
})

Effect.runPromise(program.pipe(Effect.provide(layerSqlite("portal.db"))))
