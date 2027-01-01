/** the two answers that only a merge given ahead gets: it has to be asked for, or something it depends on could not be read */
import { z } from "zod";
import type { LoggedWord, UnreadLogCause, WordFailure } from "../../lib/merge-word/standing-word.js";
import type { ConditionAnswer, GivenAheadConditions } from "./given-ahead-conditions.js";

/** the eight conditions on the change and its host, and the one on the approval itself */
interface MergeConditions extends GivenAheadConditions {
  readonly word: ConditionAnswer<LoggedWord["id"], WordFailure | "read-source",
    UnreadLogCause["cause"] | "pull-refused" | "pull-failed" | "state-reported" | "pull-mismatch" | "pull-notice" | "log-unread" | "log-changed" | "log-unwritten">;
}
type ConditionName = keyof MergeConditions;
type ReasonOf<Answer, State> = Answer extends { readonly state: State; readonly reason: infer Reason extends string } ? Reason : never;
/** every reason a condition has for one state. one that is renamed or added no longer compiles where they are listed. */
type Reasons<Name extends ConditionName, State> = Readonly<Record<ReasonOf<MergeConditions[Name], State>, true>>;

const sentence = z.string().trim().min(1);

function oneOf<Reason extends string>(reasons: Readonly<Record<Reason, true>>) {
  return z.enum(Object.keys(reasons) as [Reason, ...Reason[]]);
}

function failed<Name extends ConditionName>(condition: Name, reasons: Reasons<Name, "failed">) {
  return z.strictObject({ condition: z.literal(condition), reason: oneOf(reasons), detail: sentence });
}

function unread<Name extends ConditionName>(condition: Name, reasons: Reasons<Name, "unread">) {
  return z.strictObject({ condition: z.literal(condition), reason: oneOf(reasons), detail: sentence, repair: sentence });
}

const unmeasurable = { "no-single-merge-base": true, "range-unreadable": true } as const;
const withoutTerms = { "step-off": true, "settings-unread": true } as const;

const failedConditions = {
  word: failed("word", { "no-word": true, "other-clone": true, "unlisted-ending": true, "other-head": true, "other-branch": true, "other-base": true,
    "read-source": true }),
  settings: failed("settings", { "base-branch-changed": true, "step-off": true, "terms-changed": true }),
  method: failed("method", { "method-not-allowed": true, "method-changed": true, "policy-changed": true }),
  paths: failed("paths", { "path-excluded": true, ...unmeasurable }),
  size: failed("size", { "too-many-lines": true, "size-unknown": true, ...unmeasurable }),
  review: failed("review", { "review-off": true, "no-closure": true, "accepted-stop": true, "no-complete-pass": true }),
  checks: failed("checks", { "none-required": true, "check-failed": true, "none-succeeded": true }),
  hostReview: failed("hostReview", { "approval-required": true, "changes-requested": true }),
  overlap: failed("overlap", { overlap: true, "overlap-incomplete": true, "overlap-unavailable": true }),
} satisfies Record<ConditionName, z.ZodObject>;

const unreadConditions = {
  word: unread("word", { unreadable: true, "open-conflict": true, "unknown-entry": true, "malformed-entry": true, "missing-ending": true,
    "pull-refused": true, "pull-failed": true, "state-reported": true, "pull-mismatch": true, "pull-notice": true, "log-unread": true,
    "log-changed": true, "log-unwritten": true }),
  settings: unread("settings", { "settings-unread": true }),
  method: unread("method", { "policy-unread": true }),
  paths: unread("paths", withoutTerms),
  size: unread("size", withoutTerms),
  review: unread("review", { "review-open": true }),
  checks: unread("checks", { "checks-pending": true, "checks-unreported": true, "checks-unavailable": true, "checks-of-another-target": true,
    "checks-disagree": true, "rules-unread": true }),
  hostReview: unread("hostReview", { "host-review-unread": true }),
  overlap: unread("overlap", { "fetch-failed": true, "change-unread": true }),
} satisfies Record<ConditionName, z.ZodObject>;

const FailedConditionSchema = z.union(Object.values(failedConditions));
const UnreadConditionSchema = z.union(Object.values(unreadConditions));
/** one condition that failed, with why */
export type FailedCondition = z.infer<typeof FailedConditionSchema>;
/** one condition that could not be read, with why and what to repair */
export type UnreadCondition = z.infer<typeof UnreadConditionSchema>;

/** part what the conditions answered into those that failed and those that could not be read, in their own order */
export function sortConditions(conditions: Partial<GivenAheadConditions>): { failed: FailedCondition[]; unread: UnreadCondition[] } {
  const answers = Object.entries(conditions).map(([condition, { state, ...said }]: [string, ConditionAnswer<unknown, string, string>]) => ({ state, said: { condition, ...said } }));
  const inState = (wanted: string): object[] => answers.filter(({ state }) => state === wanted).map(({ said }) => said);
  return { failed: z.array(FailedConditionSchema).parse(inState("failed")), unread: z.array(UnreadConditionSchema).parse(inState("unread")) };
}

/** what the answer that the merge has to be asked for adds to any other stop */
export const approvalNeededShape = {
  state: z.literal("approval-needed"), nextAction: z.literal("request-approval"), conditions: z.array(FailedConditionSchema).min(1),
};
/** what the answer that something could not be read adds to any other stop */
export const conditionsUnreadShape = {
  state: z.literal("conditions-unread"), nextAction: z.literal("retry"), conditions: z.array(UnreadConditionSchema).min(1),
};

/** give a line for each condition that one of these answers names, and none for any other answer */
export function describeConditions(conditions: unknown): string[] {
  const named = z.array(z.union([FailedConditionSchema, UnreadConditionSchema])).safeParse(conditions).data ?? [];
  return named.map(each => `${each.condition} (${each.reason}): ${each.detail}${"repair" in each ? ` Repair: ${each.repair}` : ""}`);
}
