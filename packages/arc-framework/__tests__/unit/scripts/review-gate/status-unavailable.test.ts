/** Failure attribution when review status cannot complete its observation. */

import { parseArgs } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleReviewStatus, ReviewStatusCliInputSchema } from "../../../../src/handlers/review.js";
import { runWithResultOutput } from "../../../../src/lib/result-output-scope.js";
import {
  resolveReviewStatus,
  ReviewStatusCommandResultSchema,
  type ReviewStatusObservation,
  type ReviewStatusPort,
} from "../../../../src/scripts/review-gate/status.js";

afterEach(() => { vi.restoreAllMocks(); });

const target = { repository: "owner/repo", headRef: "feat/example", headSha: "a".repeat(40) };

function port(overrides: Partial<ReviewStatusObservation>): ReviewStatusPort {
  return { observe: async () => ({
    actualHeadSha: target.headSha,
    requiredChecks: "unavailable",
    hostReview: { state: "unavailable", detail: "Host review was not read." },
    routedObligation: { state: "blocked", detail: "Observation failed." },
    currentBaseOid: null,
    baseContained: false,
    baseMovement: null,
    ...overrides,
  }) };
}

describe("unavailable review-status observations", () => {
  it.each([
    { kind: "Git metadata permissions", detail: "git fetch: nonzero-exit (exit 255): error: cannot open "
      + "'/repo/.git/worktrees/feature/FETCH_HEAD': Read-only file system" },
    { kind: "Git transport", detail: "fatal: unable to access 'origin': Could not resolve host: origin" },
    { kind: "change-request selection", detail: "The exact target has no reusable open change request (none)." },
  ])("reports the actual $kind failure without a base revision", async ({ detail }) => {
    await expect(resolveReviewStatus({ target }, port({
      routedObligation: { state: "blocked", detail },
    }))).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "status-unavailable",
      detail,
      currentBaseOid: null,
      requiredChecks: "unavailable",
      hostReview: { state: "unavailable" },
      remedy: { argv: ["arc", "review", "status", "--target", JSON.stringify(target)] },
    });
  });

  it("still blocks a settled review when no base revision or specific failure is available", async () => {
    await expect(resolveReviewStatus({ target }, port({
      requiredChecks: "green",
      hostReview: { state: "clear" },
      routedObligation: { state: "settled", detail: "The routed review obligation is settled." },
    }))).resolves.toMatchObject({
      state: "blocked", nextAction: "stop", reason: "status-unavailable",
      detail: "The current base revision is unavailable.", currentBaseOid: null,
    });
  });
});

it("retries unreadable branch rules with the original status choices", async () => {
  const checkTarget = { repository: target.repository, pullRequest: 42, headSha: target.headSha };
  const additionalPass = { target: checkTarget, lane: "standard", precedingProducerId: "previous-result", completedPasses: 1, nextPass: 2 };
  const ceiling = { target: checkTarget, lane: "standard", exhaustedPassCount: 1, nextPass: 2 };
  let requiredStatusCheck: "unknown" | "named" = "unknown";
  const run = async (argv: string[]) => {
    expect(argv.slice(0, 3)).toEqual(["arc", "review", "status"]);
    const { values } = parseArgs({ args: argv.slice(3), options: {
      target: { type: "string" }, "additional-pass": { type: "string" }, "ceiling-override": { type: "string" },
      coverage: { type: "string" }, source: { type: "string" }, "local-code-reader-unavailable": { type: "boolean" },
    } });
    const options = ReviewStatusCliInputSchema.parse({ target: values.target, additionalPass: values["additional-pass"],
      ceilingOverride: values["ceiling-override"], coverage: values.coverage, source: values.source,
      localCodeReaderUnavailable: values["local-code-reader-unavailable"] });
    let output = "";
    await handleReviewStatus(options, undefined, {
      resolveRoot: () => process.cwd(),
      resolve: (_, request) => resolveReviewStatus(request, port({
        requiredChecks: "pending", requiredStatusCheck, hostReview: { state: "clear" },
        routedObligation: { state: "settled", detail: "The exact Errand standard-review lane is settled by verified convergence." },
        currentBaseOid: "b".repeat(40), baseContained: true,
      })),
      write: text => { output += text; },
    });
    return ReviewStatusCommandResultSchema.parse(JSON.parse(output));
  };
  const argv = ["arc", "review", "status", "--target", JSON.stringify(target), "--additional-pass", JSON.stringify(additionalPass),
    "--ceiling-override", JSON.stringify(ceiling), "--coverage", "complete", "--source", "codex-pr", "--local-code-reader-unavailable"];
  const blocked = await run(argv);
  expect(blocked).toMatchObject({ state: "blocked", nextAction: "stop", reason: "status-unavailable",
    detail: "The target branch's rules could not be read." });
  if (blocked.state !== "blocked" || !("argv" in blocked.remedy)) throw new Error("Expected a status retry");
  const decode = (args: string[]) => args.map(arg => arg.startsWith("{") ? JSON.parse(arg) as unknown : arg);
  expect(decode(blocked.remedy.argv)).toEqual(decode(argv));
  expect(blocked.remedy.text).toContain("--additional-pass");
  requiredStatusCheck = "named";
  expect(await run(blocked.remedy.argv)).toMatchObject({ state: "settled", target, requiredChecks: "pending" });
});

it.each([
  { requiredChecks: "failed", says: "Checks on this head: failed.\n" },
  { requiredChecks: "pending", says: "Checks on this head: pending.\n" },
  { requiredChecks: "unreported", requiredChecksDetail: "No run has reported.", says: "Checks on this head: unreported. No run has reported.\n" },
  { requiredChecks: "green", says: undefined },
  { requiredChecks: "not-required", says: undefined },
] as const)("says in text that checks are $requiredChecks beside a finished review, unless they are met", async ({ says, ...checks }) => {
  const printed = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await runWithResultOutput("reading", () => handleReviewStatus({ target: JSON.stringify(target) }, undefined, {
    resolveRoot: () => process.cwd(),
    resolve: (_, request) => resolveReviewStatus(request, port({ ...checks, requiredStatusCheck: "named", hostReview: { state: "clear" },
      routedObligation: { state: "settled", detail: "The exact Errand standard-review lane is settled by verified convergence." },
      currentBaseOid: "b".repeat(40), baseContained: true })),
  }));
  const text = printed.mock.calls.map(([chunk]) => String(chunk)).join("");
  expect(text).toMatch(/^settled\nThe exact Errand standard-review lane is settled by verified convergence\.\n/u);
  if (says === undefined) expect(text).not.toContain("Checks on this head");
  else expect(text).toContain(says);
});
