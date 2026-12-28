/**
 * public type surface for the release-wrapper validation library.
 *
 * pins the refusal taxonomy, authorization-decision shape, and shared
 * refusal-formatter signature consumed by the release commit/push handlers.
 * audit-entry contracts are owned by `schema.ts`.
 *
 * type declarations only; no runtime. compiler-validated.
 *
 * @module
 */

import type {
  CommitInterlock,
  PushInterlock,
} from "../config/resolved-settings.js";
import type { PushabilityCondition } from "../git/index.js";
import type { RefusalCode } from "./schema.js";

// --- refusal taxonomy ---

/** stable string identifier for each refusal code. pairs 1-to-1 with `RefusalCode`. */
export type RefusalIdentifier =
  | "ambiguous-active-wu"
  | "interlock-not-authorized"
  | "destructive-flag"
  | "branch-protection-violation"
  | "pushability-precheck-failed"
  | "arg-grammar-fallthrough"
  | "commit-message-preflight-failed"
  | "close-precheck-failed";

/**
 * mapping from `RefusalCode` to `RefusalIdentifier`. single source of
 * truth for the code-to-identifier pairing — consumers reference this
 * rather than hardcoding pairs at each call site.
 */
export const REFUSAL_IDENTIFIERS: Readonly<Record<RefusalCode, RefusalIdentifier>> = {
  10: "ambiguous-active-wu",
  11: "interlock-not-authorized",
  12: "destructive-flag",
  13: "branch-protection-violation",
  14: "pushability-precheck-failed",
  15: "arg-grammar-fallthrough",
  16: "commit-message-preflight-failed",
  17: "close-precheck-failed",
};

// --- authorization decision ---

/**
 * why `arc release commit` refused an amend it otherwise accepts: `HEAD` is
 * already on these remote-tracking refs, or they could not be read
 */
export type PushedHeadReading =
  | { kind: "pushed"; refs: readonly string[] }
  | { kind: "unreadable"; detail: string };

/**
 * per-code discriminated payload returned by interlock-validation logic.
 * `authorize` forks to the wrapped git invocation; `refuse` forks to
 * refusal formatting and an audit-log entry.
 *
 * code 11 carries the offending interlock setting (key + resolved value) so
 * `formatRefusal()` can compose specific remediation text without re-deriving
 * from caller context. the setting is keyed by the per-developer git-config
 * key, paired with the value-typed resolved value.
 *
 * code 13 names the protected base in `branch`, and in `pushedFrom` the other
 * branch that Git's push settings would send there.
 */
export type AuthorizationDecision =
  | { kind: "authorize" }
  | { kind: "refuse"; code: 10; identifier: "ambiguous-active-wu"; hint?: string }
  | {
      kind: "refuse";
      code: 11;
      identifier: "interlock-not-authorized";
      setting:
        | { key: "arc.commitInterlock"; value: CommitInterlock }
        | { key: "arc.pushInterlock"; value: PushInterlock };
    }
  | { kind: "refuse"; code: 12; identifier: "destructive-flag"; flag: string; head?: PushedHeadReading }
  | { kind: "refuse"; code: 13; identifier: "branch-protection-violation"; branch: string; pushedFrom?: string }
  | {
      kind: "refuse";
      code: 14;
      identifier: "pushability-precheck-failed";
      conditions: PushabilityCondition[];
    }
  | {
      kind: "refuse";
      code: 15;
      identifier: "arg-grammar-fallthrough";
      detail?: {
        reason: "positional-ref-mismatch";
        attempted: { remote: string; branch: string };
        expected: { remote: string; branch: string };
      };
    }
  | {
      kind: "refuse";
      code: 16;
      identifier: "commit-message-preflight-failed";
      reason: "validation" | "input";
    }
  | { kind: "refuse"; code: 17; identifier: "close-precheck-failed"; check: string; reason: string; remedy: string };

// --- refusal-message helper signature ---

/**
 * compose a refusal message from an authorization decision: identifier
 * line, what-happened sentence, remediation hint. single source of truth
 * for refusal-message format across the commit and push handlers and the
 * sync audit-log retrofit.
 *
 * implementation lives in `interlock-validation.ts`; the type alias is
 * pinned here so handlers import the same callable shape.
 */
export type FormatRefusal = (decision: AuthorizationDecision) => string;
