/**
 * interlock-state validation + authorization decision for the release-wrapper
 * commands (`arc release commit` / `arc release push`).
 *
 * **Defensive validation, not policy enforcement.** The release wrapper is
 * the agent's path to bypass the harness prompt; the user-facing model is
 * "agent uses wrapper to bypass prompt, or uses raw git which the harness
 * prompts on." Code 11 (`interlock-not-authorized`) fires only when the
 * agent invokes the wrapper outside the configured scope — a defensive
 * backstop against agent confusion. in normal use, the agent's contract
 * handles tool selection; code 11 should not fire.
 *
 * **Authorization rule.** Each wrapper command has a fixed scope; the
 * wrapper authorizes when configured permission overlaps the scope.
 *
 * - `arc release commit` scope: any commit the agent fires (task-work ∪
 *   ceremony). authorized when `commit_interlock` is `on-task-approval`
 *   (covers task-work) or `on-workflow` (covers all). refused on `manual`
 *   (zero scope).
 * - `arc release push` scope: ceremony push only (sync uses its own internal
 *   helper). authorized when `push_interlock` is `on-workflow`. refused on
 *   `manual` (zero scope) or `on-sync` (sync ⊄ ceremony).
 *
 * **Branch-protection check.** Independent of interlock; under
 * `branch.protection: full`, both commit and push refuse on direct ops
 * against the configured `branch.base`. under `partial` (the default), no
 * refusal regardless of branch.
 *
 * **Composition.** Caller resolves settings once via `resolveAllSettings`
 * and passes the result in; this module is pure logic with no I/O. the
 * shared `formatRefusal()` composer produces a three-line refusal message
 * (identifier line + what-happened + remediation) consumed across the
 * commit / push handlers and the sync audit-log retrofit.
 *
 * @module
 */

import type { ResolvedSettingsResult } from "../config/resolved-settings.js";
import type { ConfigSettings } from "../config/schema.js";
import type { AuthorizationDecision, FormatRefusal } from "./types.js";

/** release-wrapper operation kind */
export type ReleaseOperation = "commit" | "push";

export interface AuthorizeReleaseOptions {
  operation: ReleaseOperation;
  /** resolved settings produced by `resolveAllSettings` — single I/O round-trip */
  settings: ResolvedSettingsResult;
  /** current git branch name. read by the caller (cheap; one git invocation). */
  currentBranch: string;
  /** remote branch a push would update, when Git's push settings can send the current branch elsewhere */
  pushDestination?: string;
}

/**
 * apply branch-protection and interlock checks against the resolved
 * configuration. returns an `authorize` decision when both gates pass; a
 * `refuse` decision keyed by code (13 for branch-protection, 11 for
 * interlock) otherwise. branch-protection short-circuits before the
 * interlock check.
 */
export function authorizeRelease(opts: AuthorizeReleaseOptions): AuthorizationDecision {
  const branchProtectionDecision = checkBranchProtection(opts);
  if (branchProtectionDecision !== null) return branchProtectionDecision;

  return checkInterlock(opts);
}

/**
 * branch-protection predicate: `true` when `branch.protection` is `full` and
 * the given branch is the configured `branch.base`. the shared rule behind both
 * the release-wrapper branch-protection gate ({@link checkBranchProtection}) and
 * the cold-start protected-branch guard — direct work on the protected base is
 * refused under `full`; `partial` (the default) protects nothing.
 *
 * @param settings - resolved config settings carrying `branch.protection` / `branch.base`
 * @param branch - the branch to test against the protected base
 * @returns `true` when the branch is the protected base under full protection
 */
export function isProtectedBranch(settings: ConfigSettings, branch: string): boolean {
  return settings["branch.protection"] === "full" && branch === settings["branch.base"];
}

/**
 * branch-protection gate. returns the code 13 refusal when
 * `branch.protection: full` and the operation involves the configured base:
 * the current branch, or for a push also the branch it would update. null
 * otherwise. exported so the push cascade can sequence branch
 * protection (13) → pushability (14) → interlock (11) without re-deriving
 * the check inline. return type narrows to the code 13 arm so callers
 * forward the result without re-narrowing the discriminator.
 */
export function checkBranchProtection(
  opts: AuthorizeReleaseOptions,
): Extract<AuthorizationDecision, { code: 13 }> | null {
  const branch = [opts.currentBranch, opts.pushDestination]
    .find((name) => name !== undefined && isProtectedBranch(opts.settings.settings, name));
  if (branch === undefined) return null;
  return {
    kind: "refuse",
    code: 13,
    identifier: "branch-protection-violation",
    branch,
    ...(branch === opts.currentBranch ? {} : { pushedFrom: opts.currentBranch }),
  };
}

/**
 * interlock gate. returns an `authorize` decision when the configured
 * interlock value covers the wrapper's scope; otherwise a code 11 refusal
 * carrying the offending setting key + value. exported so the push cascade
 * can defer this check until after pushability (14).
 */
export function checkInterlock(opts: AuthorizeReleaseOptions): AuthorizationDecision {
  if (opts.operation === "commit") {
    const value = opts.settings.resolved.commitInterlock.value;
    if (value === "on-task-approval" || value === "on-workflow") {
      return { kind: "authorize" };
    }
    return {
      kind: "refuse",
      code: 11,
      identifier: "interlock-not-authorized",
      setting: { key: "arc.commitInterlock", value },
    };
  }

  // operation === "push"
  const value = opts.settings.resolved.pushInterlock.value;
  if (value === "on-workflow") {
    return { kind: "authorize" };
  }
  return {
    kind: "refuse",
    code: 11,
    identifier: "interlock-not-authorized",
    setting: { key: "arc.pushInterlock", value },
  };
}

// --- refusal message composer ---

/**
 * three-line refusal message: identifier line, what-happened sentence,
 * remediation hint. single source of truth for refusal-message format
 * across the release handlers and the sync audit-log retrofit. code 11
 * remediation follows the prompt-vs-bypass framing — raw `git` first
 * (the harness-prompt path), config escalation second.
 */
export const formatRefusal: FormatRefusal = (decision) => {
  if (decision.kind === "authorize") {
    // authorize is not a refusal; preserved here for total-function shape.
    // callers that reach this branch likely have a logic error.
    return "";
  }

  const header = `Refused: ${decision.identifier} (code ${String(decision.code)})`;
  const [whatHappened, remediation] = composeBody(decision);
  return `${header}\n${whatHappened}\n${remediation}`;
};

function composeBody(
  decision: Exclude<AuthorizationDecision, { kind: "authorize" }>,
): [string, string] {
  switch (decision.code) {
    case 10: {
      const what = decision.hint ?? "Multiple active design units resolved in `.arc/active/`.";
      return [
        what,
        "Run session-init to disambiguate which design unit is active.",
      ];
    }
    case 11: {
      const op = decision.setting.key === "arc.commitInterlock" ? "commit" : "push";
      return [
        `\`${decision.setting.key}\` is set to \`${decision.setting.value}\`; this ${op} is outside the authorized scope.`,
        composeInterlockRemediation(decision.setting.key, op),
      ];
    }
    case 12:
      return composeDestructiveFlagBody(decision);
    case 13:
      if (decision.pushedFrom !== undefined) {
        const own = decision.pushedFrom;
        return [
          `Git is set to push \`${own}\` to \`${decision.branch}\`, which is the protected base under \`branch.protection: full\`.`,
          `Run \`git push -u origin refs/heads/${own}:refs/heads/${own}\` to push it under its own name, then open a pull request.`,
        ];
      }
      return [
        `Operation targets \`${decision.branch}\`, which is the protected base under \`branch.protection: full\`.`,
        "Run `git switch -c <name>` to move the work to a branch of its own, then open a pull request.",
      ];
    case 14: {
      const kinds = decision.conditions.map((c) => `\`${c.kind}\``).join(", ");
      return [
        `Push pre-check returned: ${kinds}.`,
        "Resolve the conditions above and retry, or use raw `git push`.",
      ];
    }
    case 15: {
      if (decision.detail?.reason === "positional-ref-mismatch") {
        const { attempted, expected } = decision.detail;
        return [
          `Positional push target \`${attempted.remote} ${attempted.branch}\` does not match the wrapper's target \`${expected.remote} ${expected.branch}\`.`,
          "Drop the positional pair (the wrapper supplies it), or use raw `git push` to target a different ref.",
        ];
      }
      return [
        "Invocation shape did not match release-wrapper grammar.",
        "Use raw `git` for this operation.",
      ];
    }
    case 17:
      return [`Task close precheck failed (${decision.check}): ${decision.reason}`, decision.remedy];
    case 16:
      return [
        `Commit-message preflight failed (${decision.reason}).`,
        "Correct the commit-message input and retry.",
      ];
  }
}

function composeDestructiveFlagBody(
  decision: Extract<AuthorizationDecision, { code: 12 }>,
): [string, string] {
  if (decision.head?.kind === "pushed") {
    const refs = decision.head.refs.map((ref) => `\`${ref}\``).join(", ");
    return [
      `\`${decision.flag}\` would rewrite \`HEAD\`, which is already on ${refs}.`,
      "Commit the change as a new commit; amend a pushed commit only on explicit request, through raw `git`.",
    ];
  }
  if (decision.head?.kind === "unreadable") {
    return [
      `\`${decision.flag}\` needs an unpushed \`HEAD\`, and its remote-tracking refs could not be read: `
        + decision.head.detail,
      "Resolve the Git error and retry, or commit the change as a new commit.",
    ];
  }
  return [
    `Argv contained \`${decision.flag}\`, which \`arc release\` refuses.`,
    "Use raw `git` for this operation.",
  ];
}

function composeInterlockRemediation(
  key: "arc.commitInterlock" | "arc.pushInterlock",
  op: ReleaseOperation,
): string {
  if (key === "arc.commitInterlock") {
    return `Use raw \`git ${op}\` instead. Or run \`git config --local ${key} on-task-approval\` (or \`on-workflow\`) to authorize.`;
  }
  return `Use raw \`git ${op}\` instead. Or run \`git config --local ${key} on-workflow\` to authorize.`;
}
