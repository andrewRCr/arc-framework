/** every review and landing result arm names its continuation, a terminal end, or a refusal's remedy */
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
import { ReviewResolvePrintedEnvelopeSchema } from "../../../../../src/scripts/review-gate/review-resolve-continuations.js";
import { ReviewContinuationSchema, type ReviewContinuation }
  from "../../../../../src/scripts/review-gate/core/review-continuation.js";
import { LocalCancelCommandEnvelopeSchema, withCancelledHoldContinuation } from "../../../../../src/scripts/review-gate/core/review-local-continuations.js";
import { stopAcceptance } from "../../../../../src/scripts/review-gate/core/review-stop-continuation.js";
import { responseApproval, separationReply } from "../../../../../src/scripts/review-gate/review-respond-continuations.js";

function registeredEnvelopes(): Map<string, z.ZodType> {
  const envelopes = new Map<string, z.ZodType>();
  const registry = { register: (schema: z.ZodType, meta: { id: string }) => { envelopes.set(meta.id, schema); } };
  registerReviewCommandEnvelopeSchemas(registry as unknown as KernelRegistry);
  return envelopes;
}

/** what each command prints, beyond the registered review envelopes */
const PRINTED_RESULTS: Record<string, z.ZodType> = {
  "arc review launch": ReviewLaunchPrintedEnvelopeSchema,
  "arc review pre-publication (a design unit's own branch)": SingletonPrePublicationResultSchema,
  "arc review change-request resolve": ChangeRequestResolvePrintedResultSchema,
  "arc review change-request open": ChangeRequestOpenResultSchema,
  "arc review checks await": ChecksAwaitPrintedResultSchema,
  "arc integrate checkpoint": IntegrationCheckpointPrintedResultSchema,
  "arc integrate merge": IntegrationMergeResultSchema,
  "arc errand merge": ErrandMergeResultSchema,
  "arc base merge": BaseMergePrintedResultSchema,
};

/** registered envelopes that are not a head-bound vehicle's review or landing step, each with its reason */
const OFF_PATH: Record<string, string> = {
  "review-report-envelope": "renders a findings report for display; the response command carries the response",
  "review-pre-publication-envelope": "the Candidate path's publication boundary, which no head-bound vehicle takes",
  "review-chunking-resolve-envelope": "a sizing read a caller takes before its own review step; the launch sizes its own target",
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
  "arc review change-request resolve merged-stale-head / reconcile-head": "the newer head is the vehicle's own reconcile",
  "arc integrate checkpoint candidate-publication-required / resume-pre-publication": "the Candidate path",
  "arc integrate checkpoint candidate-publication-required / refresh-shipped-delivery": "the Candidate path",
  "arc integrate checkpoint blocked / run-convergence-verification": "the Candidate path",
  "arc base merge skipped-clean / continue-reconcile": "the reconcile step that invoked the base merge is the caller's",
};

/** arms that carry their continuation below the top level */
const NAMED_IN_PAYLOAD: Record<string, string> = {
  "arc integrate merge awaiting-checks / retry": "payload.retry",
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
 * closure's read, launch, request or stop, and a recorded fix whose next look stands beside the stop offered for it
 */
const KEEPS_RETURN = [
  "review-resolve-envelope closure-open / finish-review",
  "review-respond-envelope singleton-advanced / continue-review", "review-respond-envelope singleton-current / continue-review",
  "review-respond-envelope errand-advanced / continue-review", "review-respond-envelope errand-current / continue-review",
  "arc review pre-publication (a design unit's own branch) closure-open / finish-review",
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
  it("covers every registered review envelope", () => {
    const rows = inventory();
    const uncovered = [...registeredEnvelopes().keys()]
      .filter(id => !(id in OFF_PATH) && !rows.some(row => row.key.startsWith(`${id} `)));
    expect(uncovered).toEqual([]);
  });

  it("finds no arm with an ordinary next action that names no command", () => {
    const unnamed = inventory().filter(row => row.class === "uncontinued" && !(row.key in KEPT) && !(row.key in NAMED_IN_PAYLOAD));
    expect(unnamed.map(row => row.key)).toEqual([]);
  });

  it("keeps only arms that still name no command", () => {
    const uncontinued = new Set(inventory().filter(row => row.class === "uncontinued").map(row => row.key));
    expect(Object.keys({ ...KEPT, ...NAMED_IN_PAYLOAD }).filter(key => !uncontinued.has(key))).toEqual([]);
  });

  it("types each Owner decision as a pause its command answers by the ask's reference", () => {
    const continued = new Set(inventory().filter(row => row.class === "continued").map(row => row.key));
    for (const [key, compose] of Object.entries(OWNER_PAUSES)) {
      expect(continued.has(key), key).toBe(true);
      const { reference, ...continuation } = compose();
      expect(continuation, key).toMatchObject({ awaits: "owner-decision", supply: expect.arrayContaining([expect.anything()]) });
      expect(reference, key).toMatchObject({ value: expect.any(String), lifetime: expect.any(String) });
      expect(ReviewContinuationSchema.safeParse(continuation).success, key).toBe(false);
    }
  });

  it("keeps the return beside each continuation that runs another step first", () => {
    const results = new Map<string, z.ZodType>([...Object.entries(PRINTED_RESULTS), ...registeredEnvelopes()]);
    const returning = [...results].filter(([command]) => /^(?:review-|arc review pre-publication)/u.test(command))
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

it("asks for the cancelled launch ID when it could not be read", () => {
  const result = LocalCancelCommandEnvelopeSchema.parse(withCancelledHoldContinuation({
    schemaVersion: 1, mode: "review-local-cancel", diagnostics: [],
    state: "cancelled", nextAction: "rerun-review", payload: { operationId: "local-dispatch", persistedVersion: 1 },
  }, {}));
  expect(result).toMatchObject({ continuation: { argv: ["arc", "review", "local", "prepare", "-"], stdin: { schemaVersion: 1 },
    supply: expect.arrayContaining([expect.objectContaining({ path: ["retryOfLaunchId"] })]) } });
});
