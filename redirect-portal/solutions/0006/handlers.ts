import { Effect, Layer, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { RedirectRepo, removeRule, submitRule } from "./repo"
import { NotYourRule, PortalApi, RuleNotFound, SourceTaken } from "./api"

// ─── Exercise 3 ────────────────────────────────────────────────────────────
export const RulesHandlers = HttpApiBuilder.group(
  PortalApi,
  "rules",
  Effect.fn(function* (handlers) {
    const repo = yield* RedirectRepo

    return handlers.handleAll({
      list: () => repo.all,

      lookup: Effect.fn(function* ({ query }) {
        const found = yield* repo.find(query.source)
        if (Option.isNone(found)) {
          return yield* new RuleNotFound({ source: query.source })
        }
        return found.value
      }),

      submit: ({ params, payload }) =>
        submitRule(params.service, payload).pipe(
          // submitRule needs a RedirectRepo. Hand it the one this group got at
          // build time; otherwise it becomes a per-request requirement.
          Effect.provideService(RedirectRepo, repo),
          // Domain errors → API errors. The payload was already decoded against
          // RedirectRule at the HTTP boundary, so InvalidRule can't happen here:
          // if it ever does, that's a bug (a defect → 500), not a client error.
          Effect.catchTags({
            RuleConflict: (e) =>
              new SourceTaken({ source: e.source, owner: e.owner }),
            ForeignRule: (e) =>
              new NotYourRule({ service: e.service, claimedBy: e.claimedBy }),
            InvalidRule: Effect.die,
          }),
        ),

      remove: ({ params, query }) =>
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

// ✅ Given: the whole API as one layer. It still needs a RedirectRepo.
export const ApiRoutes = HttpApiBuilder.layer(PortalApi, {
  openapiPath: "/openapi.json",
}).pipe(Layer.provide(RulesHandlers))
