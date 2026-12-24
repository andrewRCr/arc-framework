import { describe, expect, it, vi } from "vitest";

import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import {
  createReviewRequirement,
  createReviewTarget,
} from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { createLocalReviewAdmission } from "../../../../../src/scripts/review-gate/core/local-operation.js";
import {
  createLocalReviewSourcePayload,
  publishLocalReviewPreparation,
} from "../../../../../src/scripts/review-gate/core/local-prepare.js";
import {
  IncrementalReviewScopeSchema,
  type IncrementalReviewScope,
} from "../../../../../src/scripts/review-gate/core/incremental-review-scope.js";
import {
  CompleteEvaluatorDisclosureSchema,
  DISCLOSED_GIVEN_KINDS,
} from "../../../../../src/scripts/review-gate/core/evaluator-disclosure.js";
import type { FixedFindingPointer } from "../../../../../src/scripts/review-gate/core/fixed-finding-pointers.js";
import { createLocalReviewSource } from "../../../../../src/scripts/review-gate/core/local-review-source.js";
import { projectLocalReviewGuidance } from
  "../../../../../src/scripts/review-gate/policy/local-review-guidance.js";
import { answeredStatements } from "../../../../fixtures/evaluator-disclosure.js";
import { assertSchemaAccepts } from "../../../../helpers/schema-assertion.js";

const digest = (value: string) => canonicalDigest({ value });
const objectId = (character: string): string => character.repeat(40);

type CorrectionScopeInput = Omit<IncrementalReviewScope, "headSha">;

function fixture(correction?: CorrectionScopeInput) {
  const target = createReviewTarget({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    kind: "change-set",
    repositoryId: "repo-1",
    baseRef: "main",
    diffBaseSha: objectId("a"),
    diffBaseTree: objectId("b"),
    headSha: objectId("c"),
    headTree: objectId("d"),
  });
  const requirement = createReviewRequirement({
    target,
    projection: {
      obligation: "recommended",
      reasons: ["routine-code"],
      rubricVersion: "standard-review/v1",
      rubricDigest: digest("rubric"),
      retrigger: "full-final",
      count: 1,
    },
    acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
    initialAdmission: "checkpoint",
  });
  if (requirement === null) throw new Error("expected local requirement");
  const correctionScope = correction === undefined
    ? undefined
    : IncrementalReviewScopeSchema.parse({ ...correction, headSha: target.headSha });
  const source = createLocalReviewSource({
    schemaVersion: 1,
    semanticsVersion: "git-object-range/v1",
    repositoryId: target.repositoryId,
    targetId: target.targetId,
    objectFormat: "sha1",
    diffBaseSha: target.diffBaseSha,
    diffBaseTree: target.diffBaseTree,
    headSha: target.headSha,
    headTree: target.headTree,
    reachabilityRef: "refs/arc/review/local/pin",
    materializationRef: "/tmp/review-root",
    ...(correctionScope === undefined ? {} : {
      correctionScope,
      predecessorReachabilityRef: "refs/arc/review/local/predecessor-pin",
      basisReachabilityRef: "refs/arc/review/local/basis-pin",
    }),
  });
  const admission = createLocalReviewAdmission({
    target,
    requirement,
    authority: {
      vehicle: { kind: "work-unit" as const, identity: "review-surface-binding" },
      authorIdentity: "author-1",
      evaluatorIdentity: "evaluator-1",
      attestationRuntimeKind: "arc-cli",
      runtimeIdentity: "arc-cli/0.1.0",
      attestationMechanism: "local-attestation",
    },
    laneSourceId: "delegated-agent",
    scopeMode: "chunked",
    lineage: { kind: "candidate" as const, candidateId: "sha256:7777777777777777777777777777777777777777777777777777777777777777" },
    logicalPass: 1,
    retryGeneration: 0,
    coverageAdmission: correctionScope === undefined
      ? { requestedCoverage: "complete" }
      : { requestedCoverage: "incremental", correctionScope },
    policyBindingDigest: digest("binding"),
    requestMechanism: "local-attestation",
  });
  return { target, source, admission };
}

describe("local prepare publication ordering", () => {
  it("publishes the immutable descriptor and operation before creating the pin", async () => {
    const records = fixture();
    const order: string[] = [];
    const appendSource = vi.fn(async () => {
      order.push("source");
      return { sourceRef: "sources/source.json" };
    });
    const publishOperation = vi.fn(async () => {
      order.push("operation");
      return { version: 1 };
    });
    const materialize = vi.fn(async () => {
      order.push("materialization");
      return { reviewRoot: records.source.materializationRef };
    });

    await expect(publishLocalReviewPreparation(records.admission, records.source, {
      sourceStore: { readSource: vi.fn(), appendSource },
      operationStore: { readOperation: vi.fn(), publishOperation },
      materialize,
      now: () => "2026-07-23T17:00:00Z",
      cleanupTtlMs: 60_000,
      guidance: projectLocalReviewGuidance(),
    })).resolves.toMatchObject({
      persistedVersion: 1,
      sourceRef: "sources/source.json",
      reviewRoot: records.source.materializationRef,
      state: { scopeMode: "chunked" },
    });
    expect(order).toEqual(["source", "operation", "materialization"]);
  });

  it("leaves a recoverable published operation when materialization fails", async () => {
    const records = fixture();
    const publishOperation = vi.fn(async () => ({ version: 1 }));
    await expect(publishLocalReviewPreparation(records.admission, records.source, {
      sourceStore: {
        readSource: vi.fn(),
        appendSource: vi.fn(async () => ({ sourceRef: "sources/source.json" })),
      },
      operationStore: { readOperation: vi.fn(), publishOperation },
      materialize: async () => {
        throw new Error("pin creation interrupted");
      },
      now: () => "2026-07-23T17:00:00Z",
      cleanupTtlMs: 60_000,
      guidance: projectLocalReviewGuidance(),
    })).rejects.toThrow(/pin creation interrupted/u);
    expect(publishOperation).toHaveBeenCalledOnce();
  });

  it("delivers immutable source coordinates without a caller-worktree path", () => {
    const records = fixture();
    const payload = createLocalReviewSourcePayload(records.admission, {
      persistedVersion: 1,
      state: { coverageAdmission: records.admission.coverageAdmission } as never,
      sourceRef: "sources/source.json",
      sourceDigest: records.source.sourceDigest,
      reviewRoot: records.source.materializationRef,
    });

    expect(payload).toEqual({
      reviewRoot: records.source.materializationRef,
      diffBaseSha: records.target.diffBaseSha,
      headSha: records.target.headSha,
      sourceRef: "sources/source.json",
      sourceDigest: records.source.sourceDigest,
    });
    expect(payload).not.toHaveProperty("cwd");
    expect(payload).not.toHaveProperty("worktreePath");
  });
});

describe("local prepare incremental reviewer instructions", () => {
  const predecessorHeadSha = objectId("e");
  const basisHeadSha = objectId("f");

  async function preparedInstructions(requiredFindings: CorrectionScopeInput["requiredFindings"] | undefined,
    incrementalBasis?: "fix-check" | "delta-check",
    fixedFindingPointers?: readonly FixedFindingPointer[],
    coveredBasisHeadSha = basisHeadSha) {
    const records = fixture(requiredFindings === undefined ? undefined : {
      schemaVersion: 1,
      predecessorProducerId: "local-predecessor",
      predecessorHeadSha,
      basisHeadSha: coveredBasisHeadSha,
      requiredFindings,
    });
    const preparation = await publishLocalReviewPreparation(records.admission, records.source, {
      sourceStore: {
        readSource: vi.fn(),
        appendSource: vi.fn(async () => ({ sourceRef: "sources/source.json" })),
      },
      operationStore: { readOperation: vi.fn(), publishOperation: vi.fn(async () => ({ version: 1 })) },
      materialize: async () => ({ reviewRoot: records.source.materializationRef }),
      now: () => "2026-07-23T17:00:00Z",
      cleanupTtlMs: 60_000,
      guidance: projectLocalReviewGuidance(), incrementalBasis, fixedFindingPointers,
    });
    return {
      instructions: preparation.state.reviewerInstructions,
      diffBaseSha: records.target.diffBaseSha,
      headSha: records.target.headSha,
      reviewRoot: preparation.reviewRoot,
    };
  }

  it("keeps the configured rubric and asks complete reviewers for failure anchors", async () => {
    const { instructions } = await preparedInstructions(undefined);
    expect(instructions).toContain("Fails:");
    expect(instructions).toContain(projectLocalReviewGuidance().reviewerInstructions);
  });

  it("gives complete reviewers the locations of fixed findings, as written, without a closure claim", async () => {
    const asWritten = "src/a.ts:10 — the retry loop, *both* branches";
    const { instructions } = await preparedInstructions(undefined, undefined, [{ locus: asWritten }, { locus: "src/b.ts:20" }]);
    expect(instructions).toContain("Fails:");
    expect(instructions).toContain(`\n- ${asWritten}\n`);
    expect(instructions).toContain("\n- src/b.ts:20\n");
    expect(instructions).toContain("Previously reported and fixed");
    expect(instructions).toContain("the fix and the code around it stay in scope");
    expect(instructions).toContain("Search independently");
    expect(instructions).toContain("sweep for siblings of whatever was fixed at those locations");
    expect(instructions).not.toMatch(/listed defect classes/iu);
    expect(instructions).not.toMatch(/fix (?:is |was )?(?:verified|closed)|clean so far|converged/iu);
  });

  describe.each<[string, Parameters<typeof preparedInstructions>]>([
    ["a first pass", [undefined]],
    ["a complete successor", [undefined, undefined, [{ locus: "src/a.ts:10" }]]],
    ["an incremental correction", [[{ producerId: "local-predecessor", findingId: "finding-1", locus: "src/a.ts:10" }], "fix-check"]],
  ])("tell the evaluator of %s", (_form, args) => {
    it("to work in the returned review root", async () => {
      const { instructions, reviewRoot } = await preparedInstructions(...args);
      expect(instructions).toContain(`Work in the review root, \`${reviewRoot}\`. A separate session starts there.`);
    });

    it("what to disclose, under the names attest reads", async () => {
      const { instructions } = await preparedInstructions(...args);
      const names = [...Object.keys(answeredStatements()), "name", "origins", "note", "samePassRunId", "contributors",
        "found", "harness", "assigned", "caller", ...DISCLOSED_GIVEN_KINDS];
      expect(names.filter(name => !instructions.includes(`\`${name}\``))).toEqual([]);
      expect(instructions).toContain('`"cannot-say"`');
      const example = /```json\n(?<shape>.+?)\n```/su.exec(instructions)?.groups?.shape;
      assertSchemaAccepts(CompleteEvaluatorDisclosureSchema, JSON.parse(example ?? "null"));
    });

    it("how to disclose what its launching session handed it, by the rules attest applies", async () => {
      const { instructions } = await preparedInstructions(...args);
      expect(instructions).toContain("the earlier findings a fix check re-examines, are `assigned` and not also `caller`");
      expect(instructions).toContain("is `governing-documents` under `given`: list it in `sessionFiles` only where it "
        + "also reached you another way, and without `caller`");
      expect(instructions).toContain("Notes, session context and working memory are never governing documents");
      expect(instructions).toContain("commit messages and pull request description are part of the reviewed source");
      expect(instructions).toContain("The author's reasoning in your brief, or sent to you later, is given, even where a "
        + "commit message says the same");
      expect(instructions).toContain("An entry whose `origins` include `caller` has a one-line `note`");
      expect(instructions).toContain("and no other entry has one");
    });

    it("to name its run, and to refer each finding to its report by that run", async () => {
      const { instructions } = await preparedInstructions(...args);
      expect(instructions).toContain("Report a `reviewRunId` unique to this run: a letter or digit, then at most 127 "
        + "letters, digits and `._:/-`.");
      expect(instructions).toContain("`evidenceUrlOrId` is the `reviewRunId` of the run whose report explains it");
    });

    it("how to continue after a compaction", async () => {
      const { instructions } = await preparedInstructions(...args);
      expect(instructions).toContain("Continue this review from these instructions. Every ARC command is refused in the review root");
      expect(instructions).toContain("clear it with the command the recovery text printed, and continue whether or not that succeeds");
    });
  });

  it.each([false, true])("names all fix-check axes and the sibling sweep with earlier findings=%s", async carried => {
    const { instructions } = await preparedInstructions(carried
      ? [{ producerId: "local-predecessor", findingId: "finding-1", locus: "src/a.ts:10" }] : []);
    expect(instructions).toContain("Fails:");
    expect(instructions).toMatch(/\bclosure\b/iu);
    expect(instructions).toMatch(/behavioral grounding/iu);
    expect(instructions).toMatch(/propagation and completeness/iu);
    expect(instructions).toMatch(/new failure/iu);
    expect(instructions).toMatch(/sibling sweep/iu);
  });

  it("gives a delta check the range, carried findings, and three axes without repair closure", async () => {
    const { instructions, headSha } = await preparedInstructions([
      { producerId: "local-predecessor", findingId: "finding-1", locus: "src/a.ts:10" },
    ], "delta-check");
    expect(instructions).not.toMatch(/\bclosure\b/iu);
    expect(instructions).toMatch(/behavioral grounding/iu);
    expect(instructions).toMatch(/propagation and completeness/iu);
    expect(instructions).toMatch(/new failure/iu);
    expect(instructions).toMatch(/sibling sweep/iu);
    expect(instructions).toContain(`${predecessorHeadSha}..${headSha}: review that range completely`);
    expect(instructions).toContain("apply the coverage and clean rules to it");
    expect(instructions).toContain("local-predecessor / finding-1 at src/a.ts:10");
    expect(instructions).toMatch(/original loci, including loci outside the changed lines/u);
  });

  it("names the complete covered span on the first fix check after a complete review", async () => {
    const { instructions, diffBaseSha } = await preparedInstructions([
      { producerId: "local-predecessor", findingId: "finding-1", locus: "src/a.ts:10" },
    ], "fix-check", undefined, predecessorHeadSha);

    expect(instructions).toContain(`The changes from ${diffBaseSha} to ${predecessorHeadSha} were covered`);
    expect(instructions).not.toContain(`from ${predecessorHeadSha} to ${predecessorHeadSha}`);
    expect(instructions).not.toContain("Earlier incremental passes covered");
  });

  it("names the full covered span and its incremental portion on a chained fix check", async () => {
    const { instructions, diffBaseSha } = await preparedInstructions([
      { producerId: "local-predecessor", findingId: "finding-1", locus: "src/a.ts:10" },
    ], "fix-check");

    expect(instructions).toContain(`The changes from ${diffBaseSha} to ${predecessorHeadSha} were covered`);
    expect(instructions).toContain(
      `Earlier incremental passes covered the changes from ${basisHeadSha} to ${predecessorHeadSha}.`,
    );
  });

  it("defines the pass's requested change set as the predecessor-to-head range", async () => {
    const { instructions, headSha } = await preparedInstructions([]);

    expect(instructions).toContain(`The requested change set for this pass is ${predecessorHeadSha}..${headSha}`);
    expect(instructions).toContain(`from ${basisHeadSha} to ${predecessorHeadSha}`);
    expect(instructions).toMatch(/do not re-review them/u);
    expect(instructions).not.toContain(`${basisHeadSha}..`);
    expect(instructions).toContain("No earlier material finding requires re-examination.");
    expect(instructions).not.toMatch(/elsewhere in the complete change set/u);
  });

  it("keeps every carried material finding in scope at its original locus", async () => {
    const { instructions } = await preparedInstructions([
      { producerId: "local-complete", findingId: "finding-1", locus: "src/a.ts:10" },
      { producerId: "local-predecessor", findingId: "finding-2", locus: "src/b.ts:20" },
    ]);

    expect(instructions).toContain("local-complete / finding-1 at src/a.ts:10");
    expect(instructions).toContain("local-predecessor / finding-2 at src/b.ts:20");
    expect(instructions).toMatch(/original loci, including loci outside the changed lines/u);
  });

  it("asks the pass to look for each carried finding's defect elsewhere in the complete change set", async () => {
    const { instructions } = await preparedInstructions([
      { producerId: "local-complete", findingId: "finding-1", locus: "src/a.ts:10" },
    ]);

    expect(instructions).toMatch(
      /whether the defect each describes recurs elsewhere in the complete change set, beyond this pass's range/u,
    );
  });
});
