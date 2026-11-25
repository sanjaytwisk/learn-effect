/**
 * Lesson 0004 — the server side of the contract in ./api.ts
 */
import { Effect, Layer, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { removeRule, RedirectRepo, submitRule } from "../0003/repo"
import { NotYourRule, PortalApi, RuleNotFound, SourceTaken } from "./api"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Implement the "rules" group. The outer Effect.fn runs once, when the layer is
// built: grab your services there. `handleAll` must cover every endpoint, and
// each handler may only fail with the errors its endpoint declares.
//   list    ✅ given
//   lookup  repo.find; None → RuleNotFound
//   submit  lesson 0003's submitRule; translate its domain errors into API errors:
//             RuleConflict → SourceTaken, ForeignRule → NotYourRule,
//             InvalidRule  → ? (think: can it still happen? see the lesson)
export const RulesHandlers = HttpApiBuilder.group(
  PortalApi,
  "rules",
  Effect.fn(function* (handlers) {
    const repo = yield* RedirectRepo

    return handlers.handleAll({
      list: () => repo.all,
      lookup: ({ query: { source } }) =>
        Effect.gen(function* () {
          const rule = yield* repo.find(source)

          if (Option.isNone(rule)) {
            return yield* new RuleNotFound({ source })
          }

          return rule.value
        }),
      submit: ({ params, payload }) =>
        submitRule(params.service, payload).pipe(
          Effect.provideService(RedirectRepo, repo),
          Effect.catchTags({
            RuleConflict: (e) =>
              new SourceTaken({ source: e.source, owner: e.owner }),
            ForeignRule: (e) =>
              new NotYourRule({ service: e.service, claimedBy: e.claimedBy }),
            InvalidRule: Effect.die,
          }),
        ),
      delete: ({ params, query }) =>
        removeRule(params.service, query.source).pipe(
          Effect.provideService(RedirectRepo, repo),
          Effect.catchTags({
            UnknownRule: (e) => new RuleNotFound({ source: e.source }),
            ForeignRule: (e) =>
              new NotYourRule({ service: e.service, claimedBy: e.claimedBy }),
          }),
        ),
    })
  }),
)

// ✅ Given: the whole API as one layer, plus a generated OpenAPI spec.
// It still needs a RedirectRepo; server.ts and the tests decide which one.
export const ApiRoutes = HttpApiBuilder.layer(PortalApi, {
  openapiPath: "/openapi.json",
}).pipe(Layer.provide(RulesHandlers))
