import { Context, Data, Effect, Layer, Option, Ref } from "effect"
import {
  ForeignRule,
  ingestRule,
  InvalidRule,
  type RedirectRule,
} from "../0002/rule"

// ─── Exercise 1 + 2 ────────────────────────────────────────────────────────
export class RedirectRepo extends Context.Service<
  RedirectRepo,
  {
    find(source: string): Effect.Effect<Option.Option<RedirectRule>>
    save(rule: RedirectRule): Effect.Effect<void>
    readonly all: Effect.Effect<ReadonlyArray<RedirectRule>>
  }
>()("redirect-portal/RedirectRepo") {
  static readonly layerMemory = Layer.effect(
    RedirectRepo,
    Effect.gen(function* () {
      // Created when the layer is built, so every build gets its own empty store.
      const store = yield* Ref.make(new Map<string, RedirectRule>())

      return RedirectRepo.of({
        find: (source) =>
          Ref.get(store).pipe(
            Effect.map((rules) => Option.fromNullishOr(rules.get(source))),
          ),
        // Copy, don't mutate: a Ref holds an immutable snapshot.
        save: (rule) =>
          Ref.update(store, (rules) => new Map(rules).set(rule.source, rule)),
        all: Ref.get(store).pipe(Effect.map((rules) => [...rules.values()])),
      })
    }),
  )
}

// ─── Exercise 3 ────────────────────────────────────────────────────────────
export class RuleConflict extends Data.TaggedError("RuleConflict")<{
  readonly source: string
  readonly owner: string // the service that already has a rule for `source`
  readonly challenger: string // the service that tried to take it over
}> {}

export const submitRule = Effect.fn("submitRule")(function* (
  service: string,
  input: unknown,
): Effect.fn.Return<
  RedirectRule,
  InvalidRule | ForeignRule | RuleConflict,
  RedirectRepo
> {
  const rule = yield* ingestRule(service, input)
  const repo = yield* RedirectRepo

  const existing = yield* repo.find(rule.source)
  if (Option.isSome(existing) && existing.value.service !== service) {
    return yield* new RuleConflict({
      source: rule.source,
      owner: existing.value.service,
      challenger: service,
    })
  }

  yield* repo.save(rule)
  return rule
})
