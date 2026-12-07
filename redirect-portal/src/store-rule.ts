import { Data, Effect, Option } from "effect"
import { RedirectRepo } from "./RedirectRepo"
import { ingestRule } from "./rule"

export class RuleConflict extends Data.TaggedError("RuleConflict")<{
  source: string
  owner: string
  challenger: string
}> {}

export const storeRule = Effect.fn("submitRule")(function* (
  service: string,
  input: unknown,
) {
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
