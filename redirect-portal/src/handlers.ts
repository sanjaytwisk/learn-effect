import { Effect, Layer, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { RedirectRepo } from "./RedirectRepo"
import { NotYourRule, PortalApi, RuleNotFound, SourceTaken } from "./api"
import { storeRule } from "./store-rule"
import { removeRule } from "./remove-rule"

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
        storeRule(params.service, payload).pipe(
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

export const ApiRoutes = HttpApiBuilder.layer(PortalApi, {
  openapiPath: "/openapi.json",
}).pipe(Layer.provide(RulesHandlers))
