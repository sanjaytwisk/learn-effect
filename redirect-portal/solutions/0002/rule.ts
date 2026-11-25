import { Data, Effect, Schema } from "effect"

export const Path = Schema.String.check(Schema.isStartingWith("/"))

export const RedirectRule = Schema.Struct({
  source: Path,
  destination: Schema.NonEmptyString,
  statusCode: Schema.Literals([301, 302, 307, 308]).pipe(
    Schema.withDecodingDefault(Effect.succeed(301 as const)),
  ),
  service: Schema.NonEmptyString,
})
export type RedirectRule = typeof RedirectRule.Type

export const decodeRule = Schema.decodeUnknownEffect(RedirectRule)

export class InvalidRule extends Data.TaggedError("InvalidRule")<{
  readonly service: string
  readonly reason: string
}> {}

export class ForeignRule extends Data.TaggedError("ForeignRule")<{
  readonly service: string
  readonly claimedBy: string
}> {}

export const ingestRule = (
  service: string,
  input: unknown,
): Effect.Effect<RedirectRule, InvalidRule | ForeignRule> =>
  Effect.gen(function* () {
    const rule = yield* decodeRule(input).pipe(
      Effect.mapError((e) => new InvalidRule({ service, reason: e.message })),
    )
    if (rule.service !== service) {
      return yield* new ForeignRule({ service, claimedBy: rule.service })
    }
    return rule
  })

export const ingestBatch = (service: string, inputs: ReadonlyArray<unknown>) =>
  Effect.partition(inputs, (input) => ingestRule(service, input))
