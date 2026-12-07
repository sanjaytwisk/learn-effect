import { Effect, Context, Layer, Ref, Semaphore, Option } from "effect"

import { type RedirectRule } from "./rule"

export class RedirectRepo extends Context.Service<
  RedirectRepo,
  {
    find: (source: string) => Effect.Effect<Option.Option<RedirectRule>>
    save: (rule: RedirectRule) => Effect.Effect<void>
    all: Effect.Effect<ReadonlyArray<RedirectRule>>
    remove: (source: string) => Effect.Effect<void>
    atomically: <A, E, R>(
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E, R>
  }
>()("redirect-portal/RedirectRepo") {
  static readonly layerMemory = Layer.effect(
    RedirectRepo,
    Effect.gen(function* () {
      const store = yield* Ref.make(new Map<string, RedirectRule>())
      const lock = yield* Semaphore.make(1)
      return RedirectRepo.of({
        all: Ref.get(store).pipe(Effect.map((s) => Array.from(s.values()))),
        find: (source) =>
          Ref.get(store).pipe(
            Effect.map((rules) => rules.get(source)),
            Effect.map(Option.fromNullishOr),
          ),
        save: (rule) =>
          Ref.update(store, (s) => new Map(s).set(rule.source, rule)),
        remove: (source) =>
          Ref.update(store, (s) => {
            const nextStore = new Map(s)
            nextStore.delete(source)
            return nextStore
          }),
        atomically: Semaphore.withPermit(lock),
      })
    }),
  )
}
