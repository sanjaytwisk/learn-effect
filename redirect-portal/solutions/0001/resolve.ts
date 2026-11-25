import { Data, Effect } from "effect"

export interface RedirectRule {
  readonly source: string
  readonly destination: string
  readonly statusCode: 301 | 302 | 307 | 308
  readonly service: string
}

export class RuleNotFound extends Data.TaggedError("RuleNotFound")<{
  readonly path: string
}> {}

export class RedirectLoop extends Data.TaggedError("RedirectLoop")<{
  readonly chain: ReadonlyArray<string>
}> {}

export const findRule = (
  rules: ReadonlyArray<RedirectRule>,
  path: string,
): Effect.Effect<RedirectRule, RuleNotFound> => {
  const rule = rules.find((r) => r.source === path)
  return rule ? Effect.succeed(rule) : Effect.fail(new RuleNotFound({ path }))
}

export const resolveFinal = (
  rules: ReadonlyArray<RedirectRule>,
  path: string,
): Effect.Effect<string, RuleNotFound | RedirectLoop> =>
  Effect.gen(function* () {
    let rule = yield* findRule(rules, path)
    const chain = [path]
    while (true) {
      if (chain.includes(rule.destination)) {
        return yield* new RedirectLoop({ chain: [...chain, rule.destination] })
      }
      chain.push(rule.destination)
      const next = rules.find((r) => r.source === rule.destination)
      if (!next) return rule.destination
      rule = next
    }
  })

export const toResponse = (rules: ReadonlyArray<RedirectRule>, path: string) =>
  resolveFinal(rules, path).pipe(
    Effect.map((destination) => `302 -> ${destination}`),
    Effect.catchTag("RuleNotFound", (e) => Effect.succeed(`404 ${e.path}`)),
  )
