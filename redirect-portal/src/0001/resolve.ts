/**
 * Lesson 0001 — Your first Effect: resolving a redirect
 * Open ../../../lessons/0001-first-effect-resolving-redirects.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0001
 * (type-checks the project, then runs this lesson's tests)
 */
import { Data, Effect, pipe } from "effect"

// A redirect rule, as one of your services would submit it to the portal.
// (Plain TS for now — we'll swap this for an Effect Schema in a later lesson.)
export interface RedirectRule {
  readonly source: string // e.g. "/old-blog"
  readonly destination: string // e.g. "/blog"
  readonly statusCode: 301 | 302 | 307 | 308
  readonly service: string // which service owns this rule, e.g. "marketing-site"
}

// ✅ Given: a typed error for "no rule matches this path".
export class RuleNotFound extends Data.TaggedError("RuleNotFound")<{
  readonly path: string
}> {}

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// Define a second typed error, `RedirectLoop`, tagged "RedirectLoop",
// carrying `chain: ReadonlyArray<string>` (the paths visited, in order).
// TODO
export class RedirectLoop extends Data.TaggedError("RedirectLoop")<{
  readonly chain: ReadonlyArray<string>
}> {}

// ─── Exercise 2 ────────────────────────────────────────────────────────────
// Find the rule whose `source` equals `path`.
// Succeed with the rule, or fail with RuleNotFound. No throwing!
export const findRule = (
  rules: ReadonlyArray<RedirectRule>,
  path: string,
): Effect.Effect<RedirectRule, RuleNotFound> => {
  const rule = rules.find((rule) => rule.source === path)
  if (!rule) {
    return Effect.fail(new RuleNotFound({ path }))
  }

  return Effect.succeed(rule)
}

// ─── Exercise 3 ────────────────────────────────────────────────────────────
// Follow a redirect chain to its final destination, using Effect.gen.
//   /old -> /new -> /newest   resolves to "/newest"
// - The first hop uses findRule (so an unknown path fails with RuleNotFound).
// - Keep following while some rule's `source` equals the current destination.
// - If you'd visit a path you've already visited, fail with RedirectLoop,
//   e.g. /a -> /b -> /a fails with chain ["/a", "/b", "/a"].
// Write the return type annotation yourself:  Effect.Effect<?, ?>
export const resolveFinal = (
  rules: ReadonlyArray<RedirectRule>,
  path: string,
  chain: string[] = [path],
): Effect.Effect<string, RuleNotFound | RedirectLoop> => {
  return Effect.gen(function* () {
    const rule = yield* findRule(rules, path)
    if (chain.includes(rule.destination)) {
      return yield* new RedirectLoop({ chain: [...chain, rule.destination] })
    }

    if (rules.find((r) => r.source === rule.destination)) {
      return yield* resolveFinal(rules, rule.destination, [
        ...chain,
        rule.destination,
      ])
    }

    return rule.destination
  })
}

// ─── Exercise 4 ────────────────────────────────────────────────────────────
// Turn a resolution into a (fake) HTTP response line:
//   success          -> "302 -> /newest"
//   RuleNotFound     -> "404 /the/path"   (recover with Effect.catchTag)
//   RedirectLoop     -> leave it in the error channel! (it's a data bug, not a 404)
// The tests check that the resulting type is exactly Effect<string, RedirectLoop>.
export const toResponse = (
  rules: ReadonlyArray<RedirectRule>,
  path: string,
) => {
  return pipe(
    resolveFinal(rules, path),
    Effect.map((path) => `302 -> ${path}`),
    Effect.catchTag("RuleNotFound", (error) =>
      Effect.succeed(`404 ${error.path}`),
    ),
  )
}
