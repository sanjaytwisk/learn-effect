import { Data, Effect, Option } from "effect"
import { ForeignRule } from "./rule"
import { RedirectRepo } from "./RedirectRepo"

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
