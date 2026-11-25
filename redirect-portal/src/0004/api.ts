/**
 * Lesson 0004 — HttpApi: the portal speaks HTTP
 * Open ../../../lessons/0004-httpapi-rules-over-http.html for the walkthrough.
 *
 * Run the feedback loop:   bun run check 0004
 * Then try it for real:    bun src/0004/server.ts
 *
 * This file is the API *contract*: schemas only, no server code. A client
 * (another service, a CLI, a test) can import it without pulling in handlers.
 */
import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Path, RedirectRule } from "../0002/rule"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
// Errors that cross the wire need a Schema, so they're Schema.TaggedError here,
// not Data.TaggedError. The third argument maps the error to an HTTP status.
// ✅ Given:
export class RuleNotFound extends Schema.TaggedError<RuleNotFound>()(
  "RuleNotFound",
  { source: Schema.String },
  { httpApiStatus: 404 },
) {}

// SourceTaken    (409) carrying `source` and `owner`
//       (another service already owns this source; lesson 0003's RuleConflict)
export class SourceTaken extends Schema.TaggedError<SourceTaken>()(
  "SourceTaken",
  { source: Schema.NonEmptyString, owner: Schema.String },
  { httpApiStatus: 409 },
) {}
// NotYourRule    (403) carrying `service` and `claimedBy`
//       (the rule names a different service; lesson 0002's ForeignRule)
export class NotYourRule extends Schema.TaggedError<NotYourRule>()(
  "NotYourRule",
  { service: Schema.String, claimedBy: Schema.String },
  { httpApiStatus: 403 },
) {}
// ─── Exercise 2 ────────────────────────────────────────────────────────────
// The "rules" group. ✅ `list` is given. Add:
//   lookup  GET  /rules/lookup?source=…     query `source` is a Path
//                → RedirectRule, or RuleNotFound
//   submit  POST /services/:service/rules   path param `service` is a NonEmptyString,
//                body is a RedirectRule
//                → the stored RedirectRule, or SourceTaken | NotYourRule
export class RulesApi extends HttpApiGroup.make("rules").add(
  HttpApiEndpoint.get("list", "/rules", {
    success: Schema.Array(RedirectRule),
  }),
  HttpApiEndpoint.get("lookup", "/rules/lookup", {
    query: { source: Path },
    success: RedirectRule,
    error: RuleNotFound,
  }),
  HttpApiEndpoint.post("submit", "/services/:service/rules", {
    params: { service: Schema.NonEmptyString },
    payload: RedirectRule,
    success: RedirectRule,
    error: [SourceTaken, NotYourRule],
  }),
  HttpApiEndpoint.delete("delete", "/services/:service/rules", {
    params: { service: Schema.NonEmptyString },
    query: { source: Path },
    success: RedirectRule,
    error: [NotYourRule, RuleNotFound],
  }),
) {}

// ✅ Given: the whole API. Groups compose into one HttpApi.
export class PortalApi extends HttpApi.make("redirect-portal").add(RulesApi) {}
