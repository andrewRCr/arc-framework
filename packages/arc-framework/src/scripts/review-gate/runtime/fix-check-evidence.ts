/** automatically selected check evidence for a performed fix */
import { z } from "zod";
import { isGitObjectId } from "../../../lib/git/object-id.js";
import { CHECK_REQUEST_SCHEMA_VERSION } from "../../../lib/checks/usage.js";
import { CI_ONLY_UNSELECTED_REASON } from "../../../lib/checks/selection.js";

const CheckReportSchema = z.object({
  schemaVersion: z.literal(CHECK_REQUEST_SCHEMA_VERSION),
  request: z.object({ form: z.string(), dryRun: z.boolean(), scoped: z.boolean() }),
  result: z.object({
    tree: z.string().refine(isGitObjectId),
    base: z.string().refine(isGitObjectId).optional(),
    status: z.enum(["completed", "none declared"]),
    checks: z.array(z.object({
      id: z.string().min(1),
      kind: z.enum(["enforcement", "feedback"]),
      outcome: z.enum(["passed", "reused", "not selected", "skipped", "would run", "failed", "no evidence", "couldn't run"]),
      reason: z.string().optional(),
      divergent: z.array(z.string()).optional(),
      mergedIn: z.array(z.string()).optional(),
      rewritten: z.array(z.string()).optional(),
    })),
  }),
});
type CheckRow = z.infer<typeof CheckReportSchema>["result"]["checks"][number];
const DID_NOT_APPLY = new Set(["inputs unchanged", "no files to check", CI_ONLY_UNSELECTED_REASON]);

function checkDidNotApply(check: CheckRow): boolean {
  return check.outcome === "not selected" && ((check.reason === "every changed file was merged in unchanged"
    && (check.mergedIn?.length ?? 0) > 0) || (check.reason !== undefined && DID_NOT_APPLY.has(check.reason)));
}

function failedCheck(check: CheckRow): boolean {
  return (check.divergent?.length ?? 0) > 0
    || (check.outcome !== "passed" && check.outcome !== "reused" && !checkDidNotApply(check));
}

/** bind a passing check report to the performed target's commit tree */
export function readFixCheckEvidence(input: unknown, tree: string, approvedHead: string): { reference: string } | { condition: string } {
  if (input === undefined) return { condition: "The verified fix has no check result." };
  const parsed = CheckReportSchema.safeParse(input);
  if (!parsed.success) return { condition: "The verified fix carries an incomplete or unsuccessful check result." };
  const { request, result } = parsed.data;
  if ((request.form !== "new-head" && request.form !== "increment") || request.scoped || request.dryRun) {
    return { condition: `The check result came from ${request.form}${request.scoped ? " with a selected scope" : ""}${request.dryRun ? " in dry-run mode" : ""}.` };
  }
  if (result.tree !== tree) return { condition: `The check result names tree ${result.tree}, but the fix head has tree ${tree}.` };
  if (request.form === "new-head" && result.base !== approvedHead) {
    return { condition: `The new-head check started at ${result.base ?? "an unknown base"}, but the approval names ${approvedHead}.` };
  }
  const held = result.checks.filter(failedCheck);
  if (held.length > 0) {
    return { condition: `The check result did not pass (${held.map(({ id, outcome, divergent }) =>
      `${id}: ${(divergent?.length ?? 0) > 0 ? "checked different worktree inputs" : outcome}`).join(", ")}).` };
  }
  const condition = checkSelectionFailure(result, request.form);
  if (condition !== undefined) return { condition };
  return { reference: `arc-check:${request.form}:${tree}` };
}

function checkSelectionFailure(result: z.infer<typeof CheckReportSchema>["result"], form: string): string | undefined {
  if (result.status === "none declared") {
    if (result.checks.length > 0) return "The check result lists checks while reporting none declared.";
    if (form !== "new-head") return "The check request selected no checks.";
  } else if (result.checks.length === 0 || (form === "increment" && result.checks.every(checkDidNotApply))) {
    return "The check request selected no checks.";
  }
  if (form === "increment" && !result.checks.some(check => check.outcome === "passed" && (check.rewritten?.length ?? 0) > 0)) {
    return "The increment check result records no fixer that produced the committed tree.";
  }
  return undefined;
}
