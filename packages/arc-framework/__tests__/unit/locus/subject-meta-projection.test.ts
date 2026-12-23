/** Checkout-directed subject projection and lifecycle context. */

import { posix } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  projectCandidateApplicabilityDecision,
  projectDurableCandidateTarget,
} from "../../helpers/candidate.js";
import type { LoadSetProjectionInput } from "../../../src/lib/load-set/projection.js";
import {
  projectCheckoutSubjectMeta,
  type SubjectMetaIO,
} from "../../../src/lib/locus/subject-meta.js";
import {
  createStandardReviewReservation,
  IntegrationBoundaryLocusSchema,
  projectCandidateReviewBoundary,
  projectPublicationBoundary,
} from "../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import {
  createCandidateAttestation,
  createCandidateSubjectSnapshot,
  reduceCandidateDurableBaseline,
  serializeCandidateManagedRecord,
} from "../../../src/lib/work-unit/candidate-attestation.js";
import type { CandidateTargetProjector } from
  "../../../src/lib/work-unit/candidate-effective-target.js";
import { createReviewTarget } from "../../../src/scripts/review-gate/core/gate-contract-v2.js";

import { FrontlineReviewWorkError } from "../../../src/lib/store/kinds/review/stored-frontline.js";
import { fixturePath } from "../../helpers/fixture-path.js";

const resolverInputs = vi.hoisted(() => [] as LoadSetProjectionInput[]);

vi.mock("../../../src/lib/load-set/projection.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/lib/load-set/projection.js")>();
  return {
    ...actual,
    resolveLoadSetManifest(input: LoadSetProjectionInput) {
      resolverInputs.push(input);
      return actual.resolveLoadSetManifest(input);
    },
  };
});

function subjectIO(files: ReadonlyMap<string, string>): SubjectMetaIO {
  return {
    readFile: async (path) => {
      const content = files.get(fixturePath(path));
      if (content === undefined) throw Object.assign(new Error("missing"), { code: "ENOENT" });
      return content;
    },
    pathExists: async (path) => files.has(fixturePath(path)),
    realpath: async (path) => posix.normalize(path),
    lstat: async () => ({ isSymbolicLink: () => false }),
    projectDeliveryCorrection: async () => ({ status: "none" }),
    projectCandidateTarget: projectDurableCandidateTarget,
    readPendingCandidateReviewFixAuthority: async () => ({ status: "none" }),
  };
}

function candidateRecord(slug: string): { candidateId: string; subjectDigest: string; content: string } {
  const subject = createCandidateSubjectSnapshot([]);
  const attestation = createCandidateAttestation({
    workUnit: slug,
    subject,
    baseRevision: "a".repeat(40),
    attestedBy: "andrew",
    attestedAt: "2026-08-19T00:00:00.000Z",
    verificationEvidenceRef: `tasks-${slug}.md#verification`,
  });
  return {
    candidateId: attestation.candidateId,
    subjectDigest: subject.subjectDigest,
    content: serializeCandidateManagedRecord({
      schemaVersion: 1,
      semanticsVersion: "candidate-attestation/v1",
      attestation,
      subject,
      transitions: [],
      lineageAttestations: [],
    }),
  };
}

const RE_ROOT_SUBJECT = createCandidateSubjectSnapshot([{
  path: "packages/arc-framework/src/example.ts",
  mode: "100644",
  digest: `sha256:${"d".repeat(64)}`,
  treatment: "reviewable",
}]);

const projectCandidateReRootTarget: CandidateTargetProjector = async ({ record }) => {
  const baseline = reduceCandidateDurableBaseline(record);
  return {
    schemaVersion: 1,
    mode: "candidate-effective-target",
    state: "changed",
    nextAction: "establish-new-root",
    candidateId: baseline.candidateId,
    durableBaselineTarget: baseline.target,
    currentTarget: { revision: "b".repeat(40), subject: RE_ROOT_SUBJECT },
    projectionDigest: `sha256:${"e".repeat(64)}`,
    residualDigest: `sha256:${"f".repeat(64)}`,
    selectedBy: "andrew",
  };
};

function ownerAcceptedPublishBoundary(input: {
  slug: string;
  candidateId: string;
  subjectDigest: string;
}) {
  return IntegrationBoundaryLocusSchema.parse({
    schemaVersion: 1,
    mode: "pre-publication-review",
    workUnit: input.slug,
    candidateId: input.candidateId,
    candidateSubjectDigest: input.subjectDigest,
    locus: "candidate-publish-ready",
    nextAction: {
      kind: "publish-candidate",
      command: `arc publish ${input.slug} --json`,
      interactionText: "Publish the current Candidate.",
    },
    policy: null,
    reservation: null,
    terminus: {
      schemaVersion: 1,
      semanticsVersion: "review-terminus/v1",
      kind: "owner-accepted",
      lane: "standard",
      acceptedBy: "andrew",
      completedPasses: 5,
    },
  });
}

function fixture() {
  const cwd = "/repo-wt";
  const metaPath = `${cwd}/.arc/active/meta-demo.md`;
  const taskListPath = `${cwd}/.arc/active/tasks-demo.md`;
  const cohortDocPath = `${cwd}/.arc/backlog/planned/release/core/cohort-core.md`;
  const files = new Map([
    [metaPath, [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      "- **Current Workflow:** [none]",
      "- **Next Action:** Continue",
      "",
      "---",
      "",
    ].join("\n")],
    [taskListPath, "## **Phase 1:** Demo\n\n### `[ ]` **1.1 Do it**\n"],
    [cohortDocPath, "# Cohort\n"],
  ]);
  return {
    files,
    options: {
      cwd,
      subjectKey: "demo",
      identity: "andrew",
      metaRoot: { kind: "maintainer" as const },
      candidates: [{
        kind: "read" as const,
        name: "meta-demo.md",
        path: metaPath,
        text: files.get(metaPath) ?? "",
      }],
      io: subjectIO(files),
    },
  };
}

describe("checkout subject projection", () => {
  it("projects a stable execution workflow and cohort context", async () => {
    resolverInputs.length = 0;
    const { options } = fixture();

    const result = await projectCheckoutSubjectMeta(options);

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "execution",
      workflow: "process-task-loop",
      stage: null,
      taskCursor: { status: "found", cursor: { section: { id: "1.1" }, leaf: { id: "1.1" } } },
      cohortDocPath: ".arc/backlog/planned/release/core/cohort-core.md",
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ path: expect.stringContaining("extensions/") }),
    ]));
  });

  it("projects the exact durable publication boundary on integration resume", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId, subjectDigest } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const reservation = createStandardReviewReservation({
      candidateId,
      sourceId: "codex-pr",
      repository: "arc-framework/example",
      headSha: "b".repeat(40),
      obligation: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"c".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
    });
    const storedBoundary = IntegrationBoundaryLocusSchema.parse({
      schemaVersion: 1,
      mode: "integration-boundary",
      workUnit: "demo",
      candidateId,
      candidateSubjectDigest: subjectDigest,
      locus: "candidate-publish-ready",
      nextAction: {
        kind: "publish-candidate",
        command: "arc publish demo --json",
        interactionText: "Submit the current Candidate for publication.",
      },
      policy: null,
      reservation,
    });
    const recoveredBoundary = projectPublicationBoundary({
      workUnit: "demo",
      branch: "feat/demo",
      candidateId,
      candidateSubjectDigest: subjectDigest,
      reservation,
      changeRequest: null,
    }, 1);
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(storedBoundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result.kind).toBe("resolved");
    if (result.kind === "resolved") expect(result.integrationBoundary).toEqual(recoveredBoundary);
  });

  it("keeps an Integrating re-root recoverable while pre-publication review is pending", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId, subjectDigest } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId,
      candidateSubjectDigest: subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "integrate-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: boundary,
    });
  });

  it("projects open corrective work without leaving the integration session", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId: candidate.candidateId,
      candidateSubjectDigest: candidate.subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "process-task-loop",
      taskCursor: { status: "found", cursor: { section: { id: "1.1" }, leaf: { id: "1.1" } } },
      integrationBoundary: boundary,
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).toEqual(expect.arrayContaining([
      {
        path: ".arc/active/tasks-demo.md",
        readMode: { kind: "partial-strategic" },
      },
      {
        path: ".arc/system/workflows/arc/process-task-loop.md",
        readMode: { kind: "full" },
      },
    ]));
    expect(result.kind === "resolved" ? result.loadSet.entries : []).not.toContainEqual(
      {
        path: ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
        readMode: { kind: "full" },
      },
    );
  });

  it("projects integration verification while Candidate applicability awaits authority", async () => {
    resolverInputs.length = 0;
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId, subjectDigest } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId,
      candidateSubjectDigest: subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: { ...options.io, projectCandidateTarget: projectCandidateApplicabilityDecision },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "verify-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: boundary,
    });
    expect(resolverInputs.at(-1)).toMatchObject({
      sessionType: "integration",
      workUnitStage: "verification-closeout",
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    });
  });

  it("keeps pending delivery correction verification in the integration continuation", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId: candidate.candidateId,
      candidateSubjectDigest: candidate.subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: {
        ...options.io,
        projectDeliveryCorrection: async () => ({ status: "scoped-verification-required" as const }),
      },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "integrate-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: boundary,
    });
    expect(resolverInputs.at(-1)).toMatchObject({
      sessionType: "integration",
      workUnitStage: "delivery-correction",
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
      readMode: { kind: "full" },
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).not.toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    });
  });

  it("keeps Candidate continuation renewal in the integration workflow", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId: candidate.candidateId,
      candidateSubjectDigest: candidate.subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: {
        ...options.io,
        projectDeliveryCorrection: async () => ({ status: "candidate-renewal-required" as const }),
      },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "integrate-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: boundary,
    });
  });

  it("refuses integration projection when delivery correction evidence is incoherent", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId: candidate.candidateId,
      candidateSubjectDigest: candidate.subjectDigest,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(boundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: {
        ...options.io,
        projectDeliveryCorrection: async () => ({
          status: "refused" as const,
          message: "Delivery correction evidence is incoherent.",
        }),
      },
    });

    expect(result).toEqual({
      kind: "unresolved",
      code: "subject-unresolved",
      message: "Delivery correction evidence is incoherent.",
      metaPath: ".arc/active/meta-demo.md",
    });
  });

  it("does not recover pending applicability through a boundary bound to another subject", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const mismatched = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId,
      candidateSubjectDigest: `sha256:${"9".repeat(64)}`,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(mismatched),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: { ...options.io, projectCandidateTarget: projectCandidateApplicabilityDecision },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: null,
      workflow: null,
      integrationBoundary: null,
    });
  });

  it("recovers changed-Candidate verification without reviving a mismatched boundary", async () => {
    resolverInputs.length = 0;
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Integrating` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `integrate-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const changedSubjectBoundary = projectCandidateReviewBoundary({
      workUnit: "demo",
      candidateId: candidate.candidateId,
      candidateSubjectDigest: `sha256:${"9".repeat(64)}`,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(
      `${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`,
      JSON.stringify(changedSubjectBoundary),
    );

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: {
        ...options.io,
        projectCandidateTarget: projectCandidateApplicabilityDecision,
        projectDeliveryCorrection: async () => ({ status: "verification-required" as const }),
      },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "integration",
      workflow: "verify-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: null,
    });
    expect(resolverInputs.at(-1)).toMatchObject({
      sessionType: "integration",
      workUnitStage: "verification-closeout",
    });
  });

  it("keeps Active prepublication strict while Candidate applicability awaits authority", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    await expect(projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: { ...options.io, projectCandidateTarget: projectCandidateApplicabilityDecision },
    })).resolves.toMatchObject({
      kind: "unresolved",
      code: "subject-unresolved",
      message: "Candidate target requires request-authority.",
    });
  });

  it("returns the exact re-root recovery remedy for a deliberately changed Candidate", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: { ...options.io, projectCandidateTarget: projectCandidateReRootTarget },
    });

    expect(result).toEqual({
      kind: "unresolved",
      code: "candidate-re-root-required",
      message: `Candidate target requires deliberate replacement-root attestation. Resume the design unit outside `
        + `recovery, complete full verification for the current target, then run \`arc attest demo --new-root `
        + `--expected-candidate ${candidate.candidateId} --expected-subject `
        + `${RE_ROOT_SUBJECT.subjectDigest} --json\`; rerun recovery afterward.`,
      metaPath: ".arc/active/meta-demo.md",
    });
  });

  it("reports the frontline remedy when Candidate fix authority cannot be read", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    const error = new FrontlineReviewWorkError("unit");
    await expect(projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read", name: "meta-demo.md", path: `${options.cwd}/.arc/active/meta-demo.md`, text: meta,
      }],
      io: {
        ...options.io,
        projectCandidateTarget: projectCandidateApplicabilityDecision,
        readPendingCandidateReviewFixAuthority: async () => { throw error; },
      },
    })).resolves.toMatchObject({ kind: "unresolved", code: "subject-unresolved", message: error.remedy.text });
  });

  it("recovers Active prepublication at the pending Candidate fix before re-root", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    await expect(projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: {
        ...options.io,
        projectCandidateTarget: projectCandidateApplicabilityDecision,
        readPendingCandidateReviewFixAuthority: async () => ({
          status: "selected" as const,
          candidateId: candidate.candidateId,
          operationId: "operation-1",
          reviewedHead: "a".repeat(40),
          reviewedTarget: createReviewTarget({
            schemaVersion: 2,
            semanticsVersion: "review-gate/v2",
            kind: "delivery-member",
            repositoryId: "arc-framework/example",
            baseRef: "main",
            diffBaseSha: "b".repeat(40),
            diffBaseTree: "c".repeat(40),
            headSha: "a".repeat(40),
            headTree: "d".repeat(40),
          }),
        }),
      },
    })).resolves.toMatchObject({
      kind: "resolved",
      sessionType: "prepublication",
      workflow: "prepare-work-unit",
      integrationBoundary: {
        candidateId: candidate.candidateId,
        candidateSubjectDigest: candidate.subjectDigest,
        locus: "candidate-fix-pending",
        policy: null,
        nextAction: { command: "arc review pre-publication demo" },
      },
    });
  });

  it("projects a Candidate-bearing Active subject as prepublication", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "prepublication",
      workflow: "prepare-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: { candidateId, locus: "candidate-review-pending" },
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md",
      readMode: { kind: "full" },
    });
  });

  it("does not require Candidate currentness while an Active subject is back in task execution", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const projector = vi.fn(async () => {
      throw new Error("execution recovery must not project Candidate authority");
    });
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `process-task-loop`",
      "- **Next Action:** Continue reopened work",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
      io: { ...options.io, projectCandidateTarget: projector },
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "execution",
      workflow: "process-task-loop",
      taskCursor: { status: "found", cursor: { section: { id: "1.1" }, leaf: { id: "1.1" } } },
      integrationBoundary: null,
    });
    expect(projector).not.toHaveBeenCalled();
  });

  it("projects a closed Active task list as execution verification closeout", async () => {
    resolverInputs.length = 0;
    const { options, files } = fixture();
    files.set(
      `${options.cwd}/.arc/active/tasks-demo.md`,
      "## **Phase 1:** Verification\n\n### `[x]` **1.1 Complete verification**\n",
    );

    const result = await projectCheckoutSubjectMeta(options);

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "execution",
      workflow: "verify-work-unit",
      taskCursor: { status: "no-open-task" },
      integrationBoundary: null,
    });
    expect(resolverInputs.at(-1)).toMatchObject({
      sessionType: "execution",
      workUnitStage: "verification-closeout",
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).toContainEqual({
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    });
    expect(result.kind === "resolved" ? result.loadSet.entries : []).not.toContainEqual({
      path: ".arc/active/tasks-demo.md",
      readMode: { kind: "partial-strategic" },
    });
  });

  it("preserves the exact durable Active prepublication boundary on recovery", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId, subjectDigest } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const boundary = ownerAcceptedPublishBoundary({ slug: "demo", candidateId, subjectDigest });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`, JSON.stringify(boundary));

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sessionType: "prepublication",
      workflow: "prepare-work-unit",
      integrationBoundary: boundary,
    });
  });

  it("does not recover an Active prepublication boundary for a stale Candidate subject", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const { candidateId, subjectDigest } = candidate;
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    const stale = ownerAcceptedPublishBoundary({
      slug: "demo",
      candidateId,
      subjectDigest: `sha256:${"9".repeat(64)}`,
    });
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/active/tasks-demo.md`, "## **Phase 1:** Demo\n\n### `[x]` **1.1 Done**\n");
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.boundary.json`, JSON.stringify(stale));

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "resolved",
      integrationBoundary: {
        candidateId,
        candidateSubjectDigest: subjectDigest,
        terminus: null,
        locus: "candidate-review-pending",
        nextAction: { kind: "run-self-review" },
      },
    });
  });

  it("reports an unreadable Candidate record under this build's schema at the record path", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, "not-json");

    const result = await projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "unresolved",
      code: "subject-unresolved",
      message: "Candidate record could not be read under this build's schema: "
        + ".arc/system/.internal/candidates/demo.json",
    });
    if (result.kind !== "unresolved") throw new Error("expected an unresolved Candidate record");
    expect(result.message).not.toContain("does not match");
  });

  it("classifies a foreign Candidate record unreadable by this build as schema skew", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`${candidate.candidateId}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, "not-json");

    const result = await projectCheckoutSubjectMeta({
      ...options,
      foreignCheckout: true,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    });

    expect(result).toMatchObject({
      kind: "unresolved",
      code: "candidate-record-schema-skew",
      message: expect.stringContaining("checkout-local ARC CLI"),
    });
    if (result.kind !== "unresolved") throw new Error("expected foreign Candidate schema skew");
    expect(result.message).toContain(".arc/system/.internal/candidates/demo.json");
    expect(result.message).toContain(options.cwd);
    expect(result.message).not.toContain("before cleanup");
  });

  it("reports a genuine Candidate id mismatch distinctly", async () => {
    const { options, files } = fixture();
    const candidate = candidateRecord("demo");
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      "| `Active` | `andrew` | `feat/demo` | — | — |",
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      `- **Candidate:** \`sha256:${"f".repeat(64)}\``,
      "- **Current Workflow:** `prepare-work-unit`",
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);
    files.set(`${options.cwd}/.arc/system/.internal/candidates/demo.json`, candidate.content);

    await expect(projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    })).resolves.toMatchObject({
      kind: "unresolved",
      code: "subject-unresolved",
      message: "Candidate metadata does not match the managed Candidate record.",
    });
  });

  it.each([
    ["Active", "prepare-work-unit"],
    ["Integrating", "integrate-work-unit"],
  ])("degrades malformed Candidate metadata in %s instead of throwing", async (state, workflow) => {
    const { options, files } = fixture();
    const meta = [
      "# Metadata: demo",
      "",
      "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
      "| --------- | --------- | ---------- | --------- | ------------ |",
      `| \`${state}\` | \`andrew\` | \`feat/demo\` | — | — |`,
      "",
      "- **Cohort:** `release/core`",
      "- **Task List:** `tasks-demo.md`",
      "- **Candidate:** `not-a-candidate`",
      `- **Current Workflow:** \`${workflow}\``,
      "- **Next Action:** stale narrative",
      "",
      "---",
      "",
    ].join("\n");
    files.set(`${options.cwd}/.arc/active/meta-demo.md`, meta);

    await expect(projectCheckoutSubjectMeta({
      ...options,
      candidates: [{
        kind: "read",
        name: "meta-demo.md",
        path: `${options.cwd}/.arc/active/meta-demo.md`,
        text: meta,
      }],
    })).resolves.toMatchObject({
      kind: "unresolved",
      code: "subject-unresolved",
      metaPath: ".arc/active/meta-demo.md",
    });
  });

});

it("honors an in-repo task pointer naming another file", async () => {
  const { options, files } = fixture();
  const selected = options.candidates[0];
  if (selected === undefined) throw new Error("Expected one subject");
  selected.text = selected.text.replace("`tasks-demo.md`", "`tasks-alternative.md`");
  files.set("/repo-wt/.arc/active/tasks-alternative.md", "## **Phase 1:** Alternate\n\n### `[ ]` **1.9 Follow the pointer**\n");
  const result = await projectCheckoutSubjectMeta(options);
  expect(result).toMatchObject({ kind: "resolved", taskListPath: ".arc/active/tasks-alternative.md", taskCursor: { status: "found", cursor: { leaf: { id: "1.9" } } } });
});
