# Lesson 0003 completed; reached for `Option.filter` unprompted

Finished all four exercises of 0003 green (2026-11-20). `submitRule` used `Option.filter(existing, (r) => r.service !== service)` and then `Option.isSome`, a combinator the lesson never showed. The reference solution used an inline `&&` narrowing instead. The stub test matched the reference almost line for line. `layerMemory` used two chained `Effect.map`s in `find`, which could be one.

Small slips: an unused `import { RuleNotFound } from "../../solutions/0001/resolve"`, so they're importing from the *solutions* folder, plus dropped `readonly`s on the `RuleConflict` fields (Data.TaggedError makes them readonly anyway, so the type test passed).

**Implication**: they explore the Option/Effect APIs on their own and favour combinators. Keep naming the idiomatic choice, but now in terms of readability: both versions are fine here. Mention the solutions-folder import so it doesn't turn into a dependency.
