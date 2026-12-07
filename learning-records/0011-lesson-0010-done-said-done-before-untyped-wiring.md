# Lesson 0010 completed; twice said "done" before the parts no type checks

Finished all four exercises of 0010 (2026-12-07). `check:all` is green on all ten lessons, and the four demo runs behave as intended.

Exercises 1 and 2 were right apart from one typo (`serviced` for `services` in the "sync done" annotations). The "applied" annotation first sat on the log line rather than on the per-service effect (2026-12-05); after the explanation it now wraps the whole `applyRules(…)` effect.

Exercise 3: correct and the same structure as the reference (`Layer.unwrap`, `mergeAll` of `Logger.layer` + `MinimumLogLevel`). They hand-wrote the eight level names with `Schema.Literals` instead of `Config.LogLevel`, even though the exercise text named it. Same behavior.

Twice, they asked to move on (or said "Done") while work was missing: first with Exercises 3 and 4 not started, then with Exercise 4's `LoggingLayer` not wired into `AppLayer`. The exercise comment warned that the types can't tell, and that's exactly the part that slipped.

**Implication**: green types make the learner feel finished. When a lesson step can't be graded by `tsc` or tests (wiring that provides no service), make it gradeable, or make the "how you'll know" explicit as a run with a visible check (0011 ex. 4: "if the lines aren't JSON, LoggingLayer isn't reaching the job"). Before building the next lesson, always run `check NNNN` on the previous one; "next lesson" doesn't imply the previous one is done.
