/**
 * Lesson 0002 — Schema: decoding untrusted rules
 * Open ../../../lessons/0002-schema-decoding-untrusted-rules.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0002
 */
import { Data, Effect, Schema } from "effect"

// ✅ Given: a path is a string that starts with "/".
// `.check(...)` adds a validation rule on top of a base schema.
export const Path = Schema.String.check(Schema.isStartingWith("/"))

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// Replace lesson 0001's `interface RedirectRule` with a Schema:
//   source       a Path
//   destination  a non-empty string (it may be a full URL, so not a Path)
//   statusCode   one of 301 | 302 | 307 | 308; if a service leaves it out, default to 301
//   service      a non-empty string
// Then derive the TypeScript type from it instead of writing it by hand.
// TODO
export const RedirectRule = Schema.Struct({
  source: Path,
  destination: Schema.NonEmptyString,
  statusCode: Schema.Literals([301, 302, 307, 308]).pipe(
    Schema.withDecodingDefault(Effect.succeed(301)),
  ),
  service: Schema.NonEmptyString,
})
export type RedirectRule = typeof RedirectRule.Type

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// Turn untrusted input into a RedirectRule:  (input: unknown) => Effect<RedirectRule, SchemaError>
// No throwing, so use the Effect-returning decoder.
// TODO
export const decodeRule = Schema.decodeUnknownEffect(RedirectRule)

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Domain errors for ingesting a rule that a service sent us.
// ✅ Given: InvalidRule. Define ForeignRule yourself: tagged "ForeignRule",
//    carrying `service` (who sent it) and `claimedBy` (the service named in the rule).
export class InvalidRule extends Data.TaggedError("InvalidRule")<{
  readonly service: string // the service that sent the bad input
  readonly reason: string // the SchemaError's message
}> {}

// TODO: ForeignRule
export class ForeignRule extends Data.TaggedError("ForeignRule")<{
  readonly service: string
  readonly claimedBy: string
}> {}

// Ingest one rule from `service`, using Effect.gen:
// - Decode it. A SchemaError must NOT leak out: turn it into InvalidRule.
//   (Callers shouldn't depend on Schema internals; they get a domain error.)
// - A service may only submit its own rules: if rule.service !== service, fail with ForeignRule.
// Write the return type annotation yourself:  Effect.Effect<?, ?>
export const ingestRule = (
  service: string,
  input: unknown,
): Effect.Effect<RedirectRule, InvalidRule | ForeignRule> =>
  Effect.gen(function* () {
    const decodedRule = yield* decodeRule(input).pipe(
      Effect.mapError(
        (error) =>
          new InvalidRule({
            service,
            reason: error.message,
          }),
      ),
    )

    if (decodedRule.service !== service) {
      return yield* new ForeignRule({
        service,
        claimedBy: decodedRule.service,
      })
    }

    return decodedRule
  })

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// A service sends a whole batch. One bad rule must not throw away the good ones:
// succeed with a tuple [accepted rules, rejections], and never fail.
// TODO
export const ingestBatch = (service: string, inputs: ReadonlyArray<unknown>) =>
  Effect.partition(inputs, (input) => ingestRule(service, input))
