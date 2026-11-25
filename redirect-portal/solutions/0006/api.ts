import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Path, RedirectRule } from "../0002/rule"

// ─── Exercise 1 ────────────────────────────────────────────────────────────
export class RuleNotFound extends Schema.TaggedError<RuleNotFound>()(
  "RuleNotFound",
  { source: Schema.String },
  { httpApiStatus: 404 },
) {}

export class SourceTaken extends Schema.TaggedError<SourceTaken>()(
  "SourceTaken",
  { source: Schema.String, owner: Schema.String },
  { httpApiStatus: 409 },
) {}

export class NotYourRule extends Schema.TaggedError<NotYourRule>()(
  "NotYourRule",
  { service: Schema.String, claimedBy: Schema.String },
  { httpApiStatus: 403 },
) {}

// ─── Exercise 2 ────────────────────────────────────────────────────────────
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
  // Lesson 0006. The removed rule comes back, so the caller sees what it deleted.
  HttpApiEndpoint.delete("remove", "/services/:service/rules", {
    params: { service: Schema.NonEmptyString },
    query: { source: Path },
    success: RedirectRule,
    error: [RuleNotFound, NotYourRule],
  }),
) {}

export class PortalApi extends HttpApi.make("redirect-portal").add(RulesApi) {}
