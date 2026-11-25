# Lesson 0001 completed; asks "what's the idiomatic way?"

Finished all four exercises of 0001 green (2026-11-19). They wrote `resolveFinal` recursively, threading `chain` through a public default parameter (so the parameter leaks into the API), where the reference solution used a loop. `toResponse` used `pipe(map, catchTag)` correctly, with `map` placed before `catchTag`.

Before that, they asked how to handle "map the success, recover one error, keep the other" inside a generator. Shown `Effect.result` + branching first, they then asked for "the most elegant and readable" way. So they care about idiom, not just about passing. Explained the channel model (map/catchTag each touch one slot), and that order of operators matters.

**Implication**: name the idiomatic option explicitly in lessons and flag when a working answer isn't idiomatic. They're ready for a faster pace.
