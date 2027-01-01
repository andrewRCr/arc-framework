/** every review and landing result arm names its continuation, a terminal end, or a refusal's remedy */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { armNextActions, commandResultArms, TERMINAL_NEXT_ACTIONS } from "../../../../../src/scripts/review-gate/core/review-continuation.js";
import { registerReviewCommandEnvelopeSchemas } from "../../../../../src/scripts/review-gate/core/review-command-envelope-registry.js";
import type { KernelRegistry } from "../../../../../src/lib/kernel/index.js";
import { ReviewLaunchPrintedEnvelopeSchema } from "../../../../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ChangeRequestOpenResultSchema } from "../../../../../src/scripts/review-gate/change-request-open.js";
import { ChangeRequestResolvePrintedResultSchema, ChecksAwaitPrintedResultSchema }
  from "../../../../../src/scripts/review-gate/change-request-continuations.js";
import { IntegrationCheckpointPrintedResultSchema } from "../../../../../src/scripts/integration/checkpoint-continuation.js";
import { IntegrationMergeResultSchema } from "../../../../../src/scripts/integration/merge.js";
import { ErrandMergeResultSchema } from "../../../../../src/scripts/integration/errand-merge.js";
import { BaseMergePrintedResultSchema } from "../../../../../src/scripts/base/merge-continuation.js";
import { SingletonPrePublicationResultSchema } from "../../../../../src/scripts/review-gate/policy/singleton-pre-publication-result.js";
import { StandardReviewPolicyCommandRequestSchema } from "../../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { projectReviewTerms } from "../../../../../src/scripts/review-gate/review-resolve-envelope.js";
import { continueAfterResolve, ReviewResolvePrintedEnvelopeSchema } from "../../../../../src/scripts/review-gate/review-resolve-continuations.js";
import { ReviewContinuationSchema, type ReviewContinuation }
  from "../../../../../src/scripts/review-gate/core/review-continuation.js";
import { LocalCancelCommandEnvelopeSchema, withCancelledHoldContinuation } from "../../../../../src/scripts/review-gate/core/review-local-continuations.js";
import { stopAcceptance } from "../../../../../src/scripts/review-gate/core/review-stop-continuation.js";
import { responseApproval, separationReply } from "../../../../../src/scripts/review-gate/review-respond-continuations.js";
import { ReviewStatusCommandResultSchema } from "../../../../../src/scripts/review-gate/status.js";
import { MergeMethodResolveResultSchema } from "../../../../../src/scripts/review-gate/merge-method.js";
import { MergeLockReleaseEnvelopeSchema } from "../../../../../src/scripts/review-gate/merge-lock-command-envelope.js";
import { scanCommanderSource } from "../../../../../src/lib/command-input/source-scanner.js";

function registeredEnvelopes(): Map<string, z.ZodType> {
  const envelopes = new Map<string, z.ZodType>();
  const registry = { register: (schema: z.ZodType, meta: { id: string }) => { envelopes.set(meta.id, schema); } };
  registerReviewCommandEnvelopeSchemas(registry as unknown as KernelRegistry);
  return envelopes;
}

/** what each command prints, beyond the registered review envelopes */
const PRINTED_RESULTS: Record<string, z.ZodType> = {
  "arc review launch": ReviewLaunchPrintedEnvelopeSchema,
  "arc review pre-publication": SingletonPrePublicationResultSchema,
  "arc review status": ReviewStatusCommandResultSchema,
  "arc review merge-method resolve": MergeMethodResolveResultSchema,
  "arc review change-request resolve": ChangeRequestResolvePrintedResultSchema,
  "arc review change-request open": ChangeRequestOpenResultSchema,
  "arc review checks await": ChecksAwaitPrintedResultSchema,
  "arc integrate checkpoint": IntegrationCheckpointPrintedResultSchema,
  "arc integrate merge": IntegrationMergeResultSchema,
  "arc errand merge": ErrandMergeResultSchema,
  "arc base merge": BaseMergePrintedResultSchema,
  "arc merge lock release": MergeLockReleaseEnvelopeSchema,
};

/** registered envelopes outside this inventory or inventoried under their command */
const OFF_PATH: Record<string, string> = {
  "review-report-envelope": "renders a findings report for display; the response command carries the response",
  "review-pre-publication-envelope": "the singleton result is inventoried under its command; the Candidate path has its own workflow",
  "review-chunking-resolve-envelope": "gives the caller sizing and the binding for a launch",
};

/** registered commands whose result this inventory does not read, each with its reason */
const OFF_PATH_COMMANDS: Record<string, string> = {
  "arc review changeset resolve": "gives the caller sizing and the binding for a launch",
  "arc publish": "answers with a status and no next action; a claimed publication carries the command that opens the pull request",
  "arc review terminus accept": "only a delivery member's route accepts that terminus",
};

/** arms whose next request no single command line carries, or that only another vehicle's own route reaches */
const KEPT: Record<string, string> = {
  "review-respond-envelope candidate-advanced / continue-review": "the Candidate path",
  "review-respond-envelope candidate-current / continue-review": "the Candidate path",
  "review-respond-envelope delivery-member-advanced / continue-review": "a stack member's route",
  "review-respond-envelope delivery-member-current / continue-review": "a stack member's route",
  "review-respond-envelope delivery-correction-required / continue-delivery-correction":
    "a stack member's route, whose correctionAction carries argv and input",
  "review-respond-envelope ready-to-settle / settle-hosted": "each hosted finding settles by its own request",
  "review-respond-envelope settled / continue-review": "the vehicle's own site command resolves the next look",
  "review-respond-envelope already-settled / continue-review": "the vehicle's own site command resolves the next look",
  "review-respond-envelope actor-mismatch / respond-again": "a settlement replay's invalidation, read by the merge verb",
  "review-respond-envelope missing-record / respond-again": "a settlement replay's invalidation, read by the merge verb",
  "review-resolve-envelope findings / respond": "the read's own result already named its response source",
  "review-hosted-request-envelope rate-limited|transient-unavailable / try-next-source":
    "only the caller holds the policy request the source fell through from",
  "review-hosted-await-envelope rate-limited|transient-unavailable / try-next-source":
    "only the caller holds the policy request the source fell through from",
  "arc review status settled / continue-reconcile": "returns to the calling reconcile step when it carries no continuation",
  "arc review status member-discharged / continue-reconcile": "stack-only; the caller resumes its selected member's landing step",
  "arc review status review-required / run-review": "the calling workflow supplies the review's route and input",
  "arc review status review-required / review-hosted-request": "the action is the hosted request's input",
  "arc review status review-required / decide-review-continuation": "the Errand waits for the Owner to select a pass or an accepted stop",
  "arc review status review-required / review-hosted-await": "the action is the hosted await's input",
  "arc review status review-required / review-local-prepare": "the stack member's action supplies the admission for local prepare",
  "arc review status review-required / review-singleton-local-prepare": "the singleton's action supplies the request for local prepare",
  "arc review status review-required / review-local-resume": "the action supplies the unfinished operation for local resume",
  "arc review status review-required / resolve-review-applicability": "the caller obtains the Owner's selection before submitting the offer",
  "arc review status review-required / respond-to-findings": "the caller uses the response plan to compose a findings question",
  "arc review status approval-required / obtain-ceiling-override": "the Owner must approve the consequence before it returns through status",
  "arc review status applicability-rerun / rerun-checkpoint": "the caller holds the checkpoint to rerun after applicability changes",
  "arc review status applicability-unsupported / upgrade": "the caller stops until the applicability protocol is supported",
  "arc review status checks-pending / rerun-checkpoint": "the caller waits for the required checks before resuming its checkpoint",
  "arc review status base-moved / rerun-checkpoint": "the checkpoint action supplies the unit, or a terminal explanation ends the target-only attempt",
  "arc review status coverage-required / select-coverage": "the stack member's caller first obtains the Owner's coverage choice",
  "arc review merge-method resolve validated / use-method": "the caller adds the validated method and fingerprint to the merge request",
  "arc review change-request resolve merged-stale-head / reconcile-head": "the newer head is the vehicle's own reconcile",
  "arc integrate checkpoint candidate-publication-required / resume-pre-publication": "the Candidate path",
  "arc integrate checkpoint candidate-publication-required / refresh-shipped-delivery": "the Candidate path",
  "arc integrate checkpoint blocked / run-convergence-verification": "the Candidate path",
  "arc merge lock release released / proceed": "releasing alone ends the Errand's workflow and authorizes no merge",
  "arc base merge skipped-clean / continue-reconcile": "the reconcile step that invoked the base merge is the caller's",
};

/** arms that carry their continuation below the top level */
const NAMED_IN_PAYLOAD: Record<string, string> = {
  "arc integrate merge awaiting-checks / retry": "payload.retry",
  "arc review status review-required / continue-pre-publication": "action.command",
};

const ask = { reference: `sha256:${"a".repeat(64)}`, revision: `sha256:${"b".repeat(64)}` };
const source = { kind: "local", attemptRef: "arc-review-source:v1:read" };

/** the arms that wait on an Owner's decision, each composed from its smallest request */
const OWNER_PAUSES: Record<string, () => ReviewContinuation> = {
  "review-stop-envelope offered / obtain-owner-acceptance": () => stopAcceptance("arc-review-stop-offer:v1:offered"),
  "review-respond-envelope awaiting-approval / obtain-approval": () => responseApproval({ schemaVersion: 1, source }, ask, false),
  "review-respond-envelope separation-failure / accept-or-rerun": () =>
    separationReply({ schemaVersion: 1, pendingLocalAttestation: { schemaVersion: 1 } }, ask),
};

/**
 * the arms whose continuation can be a step other than their own re-run, which they then keep as the return: an open
 * closure's read, launch, request or stop, and a recorded fix whose next look stands beside the stop offered for it. a
 * cancelled held pass keeps the review a fresh approval allows there instead, beside its one retry
 */
const KEEPS_RETURN = [
  "review-resolve-envelope closure-open / finish-review", "review-resolve-envelope merge-not-ready / await",
  "review-respond-envelope singleton-advanced / continue-review", "review-respond-envelope singleton-current / continue-review",
  "review-respond-envelope errand-advanced / continue-review", "review-respond-envelope errand-current / continue-review",
  "arc review pre-publication closure-open / finish-review", "review-local-cancel-envelope cancelled / rerun-review",
];

/** a member that names what runs next: required, and able to carry an argv */
function names(arm: z.ZodObject, member: string): boolean {
  const schema: unknown = arm.shape[member];
  return schema instanceof z.ZodType && !schema.safeParse(undefined).success;
}

type ArmClass = "terminal" | "continued" | "remedied" | "refusal-remedied" | "refusal" | "uncontinued";

function classify(arm: z.ZodObject): ArmClass {
  if ("error" in arm.shape) return names(arm, "remedy") ? "refusal-remedied" : "refusal";
  if (names(arm, "continuation")) return "continued";
  // an arm that names its next action only as an object has no action name to classify
  const actions = armNextActions(arm) ?? ["unnamed"];
  if (actions.every(action => TERMINAL_NEXT_ACTIONS.has(action))) return names(arm, "remedy") ? "refusal-remedied" : "terminal";
  return names(arm, "remedy") ? "remedied" : "uncontinued";
}

function literalOf(arm: z.ZodObject, member: string): string {
  const schema: unknown = arm.shape[member];
  if (schema instanceof z.ZodLiteral) return [...schema.values].map(String).join("|");
  if (schema instanceof z.ZodEnum) return schema.options.map(String).join("|");
  return "-";
}

function armKey(command: string, arm: z.ZodObject): string {
  const code = arm.shape.error instanceof z.ZodObject ? literalOf(arm.shape.error, "code") : undefined;
  return code === undefined
    ? `${command} ${literalOf(arm, "state")} / ${literalOf(arm, "nextAction")}`
    : `${command} ${literalOf(arm, "mode")} refused ${code}`;
}

function inventory(): { key: string; class: ArmClass }[] {
  const results = new Map<string, z.ZodType>(Object.entries(PRINTED_RESULTS));
  for (const [id, schema] of registeredEnvelopes()) if (!(id in OFF_PATH)) results.set(id, schema);
  return [...results].flatMap(([command, schema]) => commandResultArms(schema)
    .map(arm => ({ key: armKey(command, arm), class: classify(arm) })));
}

describe("the review continuation inventory", () => {
  it("accounts for each registered review and landing command", async () => {
    const sourceText = await readFile(new URL("../../../../../src/cli.ts", import.meta.url), "utf8");
    const { commands } = scanCommanderSource({ file: "cli.ts", sourceText });
    const registered = commands.filter(command => command.action !== null
      && /^(?:review |integrate |(?:publish|merge lock release|errand merge|base merge)(?: |$))/u.test(command.path))
      .map(command => `arc ${command.path}`);
    const envelopes = registeredEnvelopes();
    expect(registered.filter(command => !(command in PRINTED_RESULTS) && !(command in OFF_PATH_COMMANDS)
      && !envelopes.has(`${command.slice(4).replaceAll(" ", "-")}-envelope`))).toEqual([]);
    expect(Object.keys({ ...PRINTED_RESULTS, ...OFF_PATH_COMMANDS }).filter(command => !registered.includes(command))).toEqual([]);
  });

  it("covers every registered review envelope", () => {
    const rows = inventory();
    const uncovered = [...registeredEnvelopes().keys()]
      .filter(id => !(id in OFF_PATH) && !rows.some(row => row.key.startsWith(`${id} `)));
    expect(uncovered).toEqual([]);
  });

  it("finds no arm with an ordinary next action that names no command", () => {
    const unnamed = inventory().filter(row => row.class === "uncontinued" && !(row.key in KEPT) && !(row.key in NAMED_IN_PAYLOAD));
    expect([...new Set(unnamed.map(row => row.key))]).toEqual([]);
  });

  it("keeps only arms that still name no command", () => {
    const uncontinued = new Set(inventory().filter(row => row.class === "uncontinued").map(row => row.key));
    expect(Object.keys({ ...KEPT, ...NAMED_IN_PAYLOAD }).filter(key => !uncontinued.has(key))).toEqual([]);
  });

  it("keeps the ask's reference in a pause whose command answers it by reference", () => {
    const continued = new Set(inventory().filter(row => row.class === "continued").map(row => row.key));
    for (const [key, compose] of Object.entries(OWNER_PAUSES)) {
      expect(continued.has(key), key).toBe(true);
      const { reference, ...continuation } = compose();
      expect(continuation, key).toMatchObject({ awaits: "owner-decision", supply: expect.arrayContaining([expect.anything()]) });
      expect(reference, key).toMatchObject({ value: expect.any(String), lifetime: expect.any(String) });
      expect(ReviewContinuationSchema.safeParse({ ...continuation, reference: { ...reference, value: "different-ask" } }).success, key).toBe(false);
    }
  });

  it("pauses at the pass ceiling for the Owner to supply the exact grant", () => {
    const target = { repository: "owner/repo", headSha: "a".repeat(40), pullRequest: 42 };
    const consequence = { target, lane: "standard", exhaustedPassCount: 2, nextPass: 4 };
    const request = { schemaVersion: 1, target, lane: "standard", completedPasses: 2, attempts: [] };
    const result = continueAfterResolve(request, { schemaVersion: 1, mode: "review-resolve", diagnostics: [],
      state: "approval-required", nextAction: "obtain-ceiling-override",
      payload: { lane: "standard", scope: "whole-target", consumedPass: false, attemptedSources: [], consequence } });
    expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "resolve", "-"], stdin: request,
      awaits: "owner-decision", supply: [{ path: ["ceilingOverride"], detail: expect.stringMatching(/exhaustedPassCount.*2.*nextPass.*4/u) }] } });
    expect(result).not.toHaveProperty("continuation.stdin.ceilingOverride");
  });

  it("keeps the return beside each continuation that runs another step first", () => {
    const results = new Map<string, z.ZodType>([...Object.entries(PRINTED_RESULTS), ...registeredEnvelopes()]);
    const returning = [...results].filter(([command]) => !(command in OFF_PATH)
      && /^(?:review-|arc review pre-publication)/u.test(command))
      .flatMap(([command, schema]) => commandResultArms(schema).filter(arm => "retry" in arm.shape && names(arm, "continuation"))
        .map(arm => ({ key: armKey(command, arm), required: names(arm, "retry") })));
    expect(new Set(returning.map(row => row.key))).toEqual(new Set(KEEPS_RETURN));
    // where the continuation is itself the return, the arm names nothing beside it
    expect(returning.filter(row => row.required)).toEqual([]);
  });

  it("lets a lane with no reader left name its stop and return, and no other ended lane", () => {
    const ended = commandResultArms(ReviewResolvePrintedEnvelopeSchema)
      .filter(arm => classify(arm) === "terminal" && ("continuation" in arm.shape || "retry" in arm.shape));
    expect(ended.map(arm => armKey("arc review resolve", arm))).toEqual(["arc review resolve unavailable / stop"]);
    expect(ended.map(arm => ["continuation", "retry"].every(member => member in arm.shape))).toEqual([true]);
  });

  it("names a refused pre-publication's step, its return and its criteria findings' response", () => {
    const refusals = commandResultArms(registeredEnvelopes().get("review-command-error-envelope") ?? z.never());
    const open = refusals.find(arm => armKey("", arm) === " review-pre-publication refused review-closure-open");
    expect(Object.keys(open?.shape ?? {})).toEqual(expect.arrayContaining(["remedy", "retry", "findingsRemedy", "closure"]));
    expect(open?.shape.remedy).toBe(ReviewContinuationSchema);
  });

  it("tells the hand-composed Errand entry apart from the terms a resolve result reports", () => {
    const terms = projectReviewTerms(["delegated-agent"], { obligation: "required", count: 1, retrigger: "full-final" }, false);
    expect(StandardReviewPolicyCommandRequestSchema.safeParse(terms).success).toBe(false);
    expect(StandardReviewPolicyCommandRequestSchema.safeParse({ reviewTerms: terms }).success).toBe(false);
  });

  it("names the opening verb for a policy reservation and for each change-request resolution that needs one", () => {
    const continued = (command: string, schema: z.ZodType) => commandResultArms(schema)
      .filter(arm => names(arm, "continuation")).map(arm => armKey(command, arm));
    expect(continued("arc review resolve", ReviewResolvePrintedEnvelopeSchema)).toEqual(expect.arrayContaining([
      "arc review resolve awaiting-change-request / open-change-request", "arc review resolve act-ready / push"]));
    expect(continued("arc review pre-publication", SingletonPrePublicationResultSchema))
      .toContain("arc review pre-publication act-ready / push");
    expect(continued("arc review change-request resolve", ChangeRequestResolvePrintedResultSchema)).toEqual(expect.arrayContaining([
      "arc review change-request resolve none / create-change-request",
      "arc review change-request resolve closed-unmerged / reopen-change-request",
      "arc review change-request resolve open / reuse-change-request"]));
  });
});

const cancelledRead = { schemaVersion: 1 as const, mode: "review-local-cancel" as const, diagnostics: [],
  state: "cancelled" as const, nextAction: "rerun-review" as const, payload: { operationId: "local-dispatch", persistedVersion: 1 } };

it.each([[false, ["continuation", "retry"]], [true, ["continuation"]]] as const)(
  "offers a cancelled held pass's fresh approval beside its one retry, and alone once that is spent (%s)", (retried, members) => {
    const freshApproval = { scopeMode: "whole-target", additionalPassAuthorization: { headSha: "a".repeat(40),
      basis: { kind: "producer", producerId: "local-dispatch" }, completedPasses: 1, nextPass: 3 } };
    const result = LocalCancelCommandEnvelopeSchema.parse(withCancelledHoldContinuation(cancelledRead,
      { retryOfLaunchId: "launch", freshApproval, ...(retried ? { retried } : {}) }));
    expect(Object.keys(result).filter(member => member === "continuation" || member === "retry").sort()).toEqual(members);
    const { continuation, retry } = result as { continuation: object; retry?: object };
    const fresh = { awaits: "owner-decision", argv: ["arc", "review", "local", "prepare", "-"],
      stdin: { schemaVersion: 1, policyJudgment: freshApproval, coverageAdmission: { requestedCoverage: "complete" } } };
    if (retried) { expect(continuation).toMatchObject(fresh); return; }
    expect(continuation).toMatchObject({ stdin: { schemaVersion: 1, retryOfLaunchId: "launch" } });
    expect(continuation).not.toHaveProperty("awaits");
    expect(retry).toMatchObject({ ...fresh, choiceCondition: expect.stringContaining("another evaluator") });
  });

it("asks for the cancelled launch ID when it could not be read", () => {
  const result = LocalCancelCommandEnvelopeSchema.parse(withCancelledHoldContinuation(cancelledRead, {}));
  expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "local", "prepare", "-"], stdin: { schemaVersion: 1 },
    supply: expect.arrayContaining([expect.objectContaining({ path: ["retryOfLaunchId"] })]) } });
});
