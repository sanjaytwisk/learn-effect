/**
 * Lesson 0003 — Services and layers: a place to keep rules
 * Open ../../../lessons/0003-services-and-layers.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0003
 */
import { Context, Data, Effect, Layer, Option, Ref, Semaphore } from "effect"
import {
  ForeignRule,
  ingestRule,
  InvalidRule,
  type RedirectRule,
} from "../0002/rule"
import { RuleNotFound } from "../../solutions/0001/resolve"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// Declare the RedirectRepo service with Context.Service. Key: "redirect-portal/RedirectRepo".
// Its interface (what callers can do, not how it's stored):
//   find(source)  → Effect of Option<RedirectRule>   (absence is normal for a repo, not an error)
//   save(rule)    → Effect<void>                     (same source again replaces the rule)
//   all           → Effect of ReadonlyArray<RedirectRule>   (a property, not a method)
// None of these can fail. That's honest for an in-memory store; the SQL lesson will revisit it.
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

// ─── Exercise 2 (in the same class body) ───────────────────────────────────
// Add `static readonly layerMemory`: a Layer that builds an in-memory repo.
// Keep the rules in a Ref<Map<source, RedirectRule>>, created when the layer is built.

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Conflict detection: each source belongs to whoever registered it first.
// Define RuleConflict, tagged "RuleConflict", carrying `source`, `owner` (who has it)
// and `challenger` (who tried to take it).

export class RuleConflict extends Data.TaggedError("RuleConflict")<{
  source: string
  owner: string
  challenger: string
}> {}

// Then write submitRule(service, input) with Effect.fn("submitRule"):
// - ingest the input with lesson 0002's ingestRule
// - if the repo already has a rule for that source from ANOTHER service, fail with RuleConflict
// - otherwise save it (a service may update its own rule) and return the rule
// Annotate the generator's return type with Effect.fn.Return<A, E, R>. All three slots this time.
export const submitRule = Effect.fn("submitRule")(function* (
  service: string,
  input: unknown,
): Effect.fn.Return<
  RedirectRule,
  RuleConflict | ForeignRule | InvalidRule,
  RedirectRepo
> {
  const ingestedRule = yield* ingestRule(service, input)
  const redirectRepo = yield* RedirectRepo

  return yield* redirectRepo.atomically(
    Effect.gen(function* () {
      const ruleExists = yield* redirectRepo.find(ingestedRule.source)

      const conflictingRule = Option.filter(
        ruleExists,
        (rule) => rule.service !== service,
      )

      if (Option.isSome(conflictingRule)) {
        return yield* new RuleConflict({
          source: conflictingRule.value.source,
          owner: conflictingRule.value.service,
          challenger: service,
        })
      }

      yield* redirectRepo.save(ingestedRule)

      return ingestedRule
    }),
  )
})

export class UnknownRule extends Data.TaggedError("UnknownRule")<{
  source: string
}> {}

export const removeRule = Effect.fn("removeRule")(function* (
  service: string,
  source: string,
) {
  const redirectRepo = yield* RedirectRepo

  return yield* redirectRepo.atomically(
    Effect.gen(function* () {
      const rule = yield* redirectRepo.find(source)

      if (Option.isNone(rule)) {
        return yield* new UnknownRule({ source })
      }

      if (rule.value.service !== service) {
        return yield* new ForeignRule({
          service: service,
          claimedBy: rule.value.service,
        })
      }

      yield* redirectRepo.remove(source)

      return rule.value
    }),
  )
})
