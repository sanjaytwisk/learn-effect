import { Context, Data, Effect, Layer, Option, Ref, Semaphore } from "effect"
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
    // Lesson 0006. Like Map.delete: removing an absent source is a no-op.
    remove(source: string): Effect.Effect<void>
    readonly all: Effect.Effect<ReadonlyArray<RedirectRule>>
    // Lesson 0008. Runs `effect` as one unit: no other `atomically` block can
    // run in between its steps. Errors, result and requirements pass through.
    atomically<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
  }
>()("redirect-portal/RedirectRepo") {
  static readonly layerMemory = Layer.effect(
    RedirectRepo,
    Effect.gen(function* () {
      // Created when the layer is built, so every build gets its own empty store.
      const store = yield* Ref.make(new Map<string, RedirectRule>())
      // One permit: one atomically block at a time, the others queue.
      const lock = yield* Semaphore.make(1)

      return RedirectRepo.of({
        find: (source) =>
          Ref.get(store).pipe(
            Effect.map((rules) => Option.fromNullishOr(rules.get(source))),
          ),
        // Copy, don't mutate: a Ref holds an immutable snapshot.
        save: (rule) =>
          Ref.update(store, (rules) => new Map(rules).set(rule.source, rule)),
        remove: (source) =>
          Ref.update(store, (rules) => {
            const next = new Map(rules)
            next.delete(source)
            return next
          }),
        all: Ref.get(store).pipe(Effect.map((rules) => [...rules.values()])),
        // withPermit(lock) is already a function from Effect to Effect.
        atomically: Semaphore.withPermit(lock),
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
  // Decoding touches no shared state, so it stays outside the lock.
  const rule = yield* ingestRule(service, input)
  const repo = yield* RedirectRepo

  // Lesson 0008: check-then-save as one unit.
  return yield* repo.atomically(
    Effect.gen(function* () {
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
    }),
  )
})

// ─── Lesson 0006 ───────────────────────────────────────────────────────────
// The domain's "not found". Not the API's RuleNotFound: the handler translates.
export class UnknownRule extends Data.TaggedError("UnknownRule")<{
  readonly source: string
}> {}

export const removeRule = Effect.fn("removeRule")(function* (
  service: string,
  source: string,
): Effect.fn.Return<RedirectRule, UnknownRule | ForeignRule, RedirectRepo> {
  const repo = yield* RedirectRepo
  // Lesson 0008: same gap as submitRule, same fix.
  return yield* repo.atomically(
    Effect.gen(function* () {
      const existing = yield* repo.find(source)
      if (Option.isNone(existing)) {
        return yield* new UnknownRule({ source })
      }
      if (existing.value.service !== service) {
        return yield* new ForeignRule({
          service,
          claimedBy: existing.value.service,
        })
      }
      yield* repo.remove(source)
      return existing.value
    }),
  )
})
