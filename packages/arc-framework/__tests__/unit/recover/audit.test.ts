import { StateVersionSchema } from "../../../src/lib/store/identity.js";
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { resolveRecoveryStateBasis } from "../../../src/lib/recover/state-basis.js";
import type { Store } from "../../../src/lib/store/contract.js";
/** Recovery audit over checkout-local seed and derived-frame facts. */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { runRecoverStatus } from "../../../src/commands/status.js";
import {
  assertSessionRecoverProbeResult,
  SessionRecoverProbeResultSchema,
} from "../../../src/commands/status/schema.js";
import type { Probe } from "../../../src/commands/status/types.js";
import { emitCompactionSeed } from "../../../src/lib/compaction-seed/emitter.js";
import type { CompactionSeed } from "../../../src/lib/compaction-seed/schema.js";
import { resolveLoadSetManifest } from "../../../src/lib/load-set/projection.js";
import type { LoadSetManifest } from "../../../src/lib/load-set/types.js";
import type { DerivedCheckoutRow } from "../../../src/lib/locus/derived-roster.js";
import type { DerivedLocusFrame } from "../../../src/lib/locus/derived-reader.js";
import { DerivedLocusFrameSchema } from "../../../src/lib/locus/derived-schema.js";
import { SingletonPublicationBoundarySchema } from "../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { renderStampedFile } from "../../../src/lib/store/projection/stamp.js";
import { resolveTaskListCursor } from "../../../src/lib/task-list/cursor.js";
import {
  RecoveryAuditVerdictSchema,
  auditRecoveryState,
  type AuditRecoveryStateOptions,
  type RecoveryAuditProbeState,
} from "../../../src/lib/recover/audit.js";
import type { RecoveryLocusFrame } from "../../../src/lib/recover/locus-context.js";
import {
  createStandardReviewReservation,
  projectCorrectiveDeliveryStatusBoundary,
  projectCandidateReviewBoundary,
  projectPublicationBoundary,
} from "../../../src/scripts/review-gate/policy/integration-boundary-locus.js";

const LOAD_SET = {
  manifestVersion: 1,
  entries: [
    { path: ".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md", readMode: { kind: "full" } },
    { path: ".arc/active/tasks-demo.md", readMode: { kind: "partial-strategic" } },
    { path: ".arc/system/workflows/arc/process-task-loop.md", readMode: { kind: "full" } },
  ],
} satisfies LoadSetManifest;

const CLOSEOUT_LOAD_SET = {
  manifestVersion: 1,
  entries: [
    LOAD_SET.entries[0]!,
    {
      path: ".arc/system/workflows/arc/design-unit-lifecycle/verify-design-unit.md",
      readMode: { kind: "full" },
    },
  ],
} satisfies LoadSetManifest;

const INTEGRATION_LOAD_SET = {
  manifestVersion: 1,
  entries: [
    LOAD_SET.entries[0]!,
    {
      path: ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
      readMode: { kind: "full" },
    },
  ],
} satisfies LoadSetManifest;

const INTEGRATION_TASK_LOAD_SET = {
  manifestVersion: 1,
  entries: [
    LOAD_SET.entries[0]!,
    LOAD_SET.entries[1]!,
    LOAD_SET.entries[2]!,
  ],
} satisfies LoadSetManifest;

const CLOSED_INTEGRATION_TASKS = [
  "# Task List: Demo",
  "",
  "## **Phase 1:** Correction",
  "",
  "### `[x]` **1.1 Close the public member**",
  "",
  "    - `[x]` **1.1.a Preserve the reviewed target**",
  "",
  "## **Phase 2:** Finish",
  "",
  "### `[x]` **2.1 Resume integration**",
  "",
].join("\n");

const APPENDED_INTEGRATION_TASKS = CLOSED_INTEGRATION_TASKS
  .replace("### `[x]` **1.1 Close the public member**", "### `[ ]` **1.1 Close the public member**")
  .replace(
    "    - `[x]` **1.1.a Preserve the reviewed target**",
    [
      "    - `[x]` **1.1.a Preserve the reviewed target**",
      "",
      "    - `[ ]` **1.1.b Correct the public member**",
    ].join("\n"),
  );

const ADVANCED_INTEGRATION_TASKS = APPENDED_INTEGRATION_TASKS
  .replace("    - `[ ]` **1.1.b Correct the public member**", [
    "    - `[x]` **1.1.b Correct the public member**",
    "",
    "    - `[ ]` **1.1.c Prove the correction**",
  ].join("\n"));

const CLOSED_CORRECTION_TASKS = APPENDED_INTEGRATION_TASKS
  .replace("### `[ ]` **1.1 Close the public member**", "### `[x]` **1.1 Close the public member**")
  .replace("    - `[ ]` **1.1.b Correct the public member**", "    - `[x]` **1.1.b Correct the public member**");

const DELETED_SEED_TASK = ADVANCED_INTEGRATION_TASKS
  .replace("    - `[x]` **1.1.b Correct the public member**\n\n", "");

const SUBSTITUTED_SEED_TASK = ADVANCED_INTEGRATION_TASKS
  .replace("**1.1.b Correct the public member**", "**1.1.b Replace the public member**");

const CURSOR = {
  status: "found" as const,
  cursor: {
    section: { id: "2.5", title: "Recover the session", lineHint: 30 },
    leaf: { id: "2.5.a", title: "Derive the frame", lineHint: 34 },
  },
};

function seed(overrides: Partial<CompactionSeed> = {}): CompactionSeed {
  return {
    schemaVersion: 2,
    stateVersion: null,
    emittedAt: "2026-08-05T12:00:00.000Z",
    repoRoot: "/repo",
    branch: "fix/demo",
    head: "a".repeat(40),
    dirty: true,
    activeWorkUnit: "demo",
    metaPath: ".arc/active/meta-demo.md",
    sessionType: "execution",
    currentWorkflow: "process-task-loop",
    taskCursor: CURSOR.cursor,
    loadSet: LOAD_SET,
    uncommittedFiles: ["src/demo.ts"],
    locus: { checkoutPath: "/repo", parentCheckoutPath: null },
    ...overrides,
  };
}

function workUnitRow(overrides: Partial<DerivedCheckoutRow> = {}): DerivedCheckoutRow {
  return {
    kind: "work-unit",
    checkout: { folderPresent: true, path: "/repo", head: "a".repeat(40), branch: "fix/demo", detached: false, primary: true },
    markerGeneration: null,
    parentCheckoutPath: null,
    origin: null,
    identity: null,
    context: {
      kind: "resolved",
      metaPath: ".arc/active/meta-demo.md",
      owner: "andrew",
      branch: "fix/demo",
      sessionType: "execution",
      workflow: "process-task-loop",
      stage: null,
      taskListPath: ".arc/active/tasks-demo.md",
      taskCursor: CURSOR,
      cohortDocPath: null,
      loadSet: LOAD_SET,
    },
    lifecycleLocation: "active",
    diagnostics: [],
    subject: { kind: "work-unit", key: "demo" },
    ...overrides,
  } as DerivedCheckoutRow;
}

function transientRow(parentCheckoutPath: string): DerivedCheckoutRow {
  return {
    kind: "transient",
    checkout: { folderPresent: true, path: "/repo", head: "a".repeat(40), branch: "chore/recover", detached: false, primary: true },
    markerGeneration: `sha256:${"d".repeat(64)}`,
    parentCheckoutPath,
    origin: null,
    identity: {
      kind: "errand",
      key: "recover",
      claimId: "c".repeat(32),
      protection: "full",
      branch: "chore/recover",
      purpose: "errand",
      origin: "description",
      originEntry: null,
      state: "open",
      savedHead: null,
      changeRequest: null,
    },
    context: null,
    lifecycleLocation: null,
    diagnostics: [],
    subject: { kind: "errand", key: "recover", claimId: "c".repeat(32) },
  };
}

function derivedFrame(overrides: Partial<DerivedLocusFrame> = {}): DerivedLocusFrame {
  const row = workUnitRow();
  return {
    roster: [row],
    entering: { kind: "selected", row },
    primaryAvailability: { kind: "occupied", checkoutPath: "/repo", subject: row.subject! },
    identityDiscovery: { kind: "absent" },
    active: {
      checkoutPath: "/repo",
      subject: { kind: "work-unit", key: "demo" },
      context: row.context!,
    },
    ...overrides,
  };
}

function recoveryFrame(overrides: Partial<Extract<RecoveryLocusFrame, { kind: "resolved" }>> = {}): RecoveryLocusFrame {
  return {
    kind: "resolved",
    subject: { kind: "work-unit", key: "demo" },
    checkoutPath: "/repo",
    parentCheckoutPath: null,
    workflow: "process-task-loop",
    sessionType: "execution",
    ...overrides,
  };
}

function ok<T>(value: T): Probe<T> {
  return { ok: true, value };
}

function fixtureValue<T>(probe: Probe<T>): T {
  if (!probe.ok) throw new Error("Expected a successful fixture probe");
  return probe.value;
}

function recover(overrides: Partial<RecoveryAuditProbeState> = {}): RecoveryAuditProbeState {
  return {
    derivedLocusState: ok(derivedFrame()),
    recoveryFrame: ok(recoveryFrame()),
    dirty: ok({ state: "dirty", fileCount: 1 }),
    loadSet: ok(LOAD_SET),
    taskCursor: ok(CURSOR),
    ...overrides,
  };
}

async function run(options: Partial<AuditRecoveryStateOptions> = {}) {
  return auditRecoveryState({
    seed: seed(),
    recover: recover(),
    freshUncommittedFiles: ["src/demo.ts"],
    freshBranch: "fix/demo",
    freshHead: "a".repeat(40),
    freshRepoRoot: "/repo",
    resolveCommittedProgress: async () => ({ advanced: false, files: new Set() }),
    ...options,
  });
}

function archivedIntegrationOptions(options: {
  slug?: string;
  archivedMetaPath?: string;
  contextMetaPath?: string;
  archivedWorkflowPath?: string;
  metaReadMode?: LoadSetManifest["entries"][number]["readMode"];
} = {}): Partial<AuditRecoveryStateOptions> {
  const slug = options.slug ?? "demo";
  const activeMetaPath = `.arc/active/meta-${slug}.md`;
  const archivedMetaPath = options.archivedMetaPath
    ?? `.arc/completed/2026-q3/49_${slug}/meta-${slug}.md`;
  const baseline = {
    manifestVersion: 1 as const,
    entries: [
      { path: ".arc/reference/agent-briefs/AGENT-BRIEF.ARC.md", readMode: { kind: "full" as const } },
      { path: activeMetaPath, readMode: { kind: "full" as const } },
      {
        path: ".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md",
        readMode: { kind: "full" as const },
      },
    ],
  } satisfies LoadSetManifest;
  const archived = {
    manifestVersion: 1 as const,
    entries: [
      baseline.entries[0]!,
      { path: archivedMetaPath, readMode: options.metaReadMode ?? { kind: "full" as const } },
      {
        ...baseline.entries[2]!,
        path: options.archivedWorkflowPath ?? baseline.entries[2]!.path,
      },
    ],
  } satisfies LoadSetManifest;
  const contextMetaPath = options.contextMetaPath ?? archivedMetaPath;
  const row = workUnitRow({
    lifecycleLocation: "completed",
    subject: { kind: "work-unit", key: slug },
    context: {
      ...workUnitRow().context!,
      metaPath: contextMetaPath,
      sessionType: "integration",
      workflow: "integrate-work-unit",
      taskListPath: contextMetaPath.replace(/meta-[^/]+\.md$/u, `tasks-${slug}.md`),
      taskCursor: { status: "no-open-task" },
      loadSet: archived,
    },
  });
  const state = derivedFrame({
    roster: [row],
    entering: { kind: "selected", row },
    active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: slug }, context: row.context! },
  });

  return {
    seed: seed({
      activeWorkUnit: slug,
      metaPath: activeMetaPath,
      sessionType: "integration",
      currentWorkflow: "integrate-work-unit",
      taskCursor: null,
      loadSet: baseline,
    }),
    recover: recover({
      derivedLocusState: ok(state),
      recoveryFrame: ok(recoveryFrame({
        subject: { kind: "work-unit", key: slug },
        workflow: "integrate-work-unit",
        sessionType: "integration",
      })),
      loadSet: ok(archived),
      taskCursor: ok({ status: "no-open-task" }),
    }),
    freshHead: "b".repeat(40),
    resolveCommittedProgress: async () => ({ advanced: true, files: new Set() }),
  };
}

const CORRECTION_PROJECTION = { stamp: "a".repeat(40), notices: ["Read-only projection."] };

function publicIntegrationToTaskOptions(input: {
  seedContent?: string;
  freshContent?: string;
  freshLoadSet?: LoadSetManifest;
  checkoutPath?: string;
  freshWorkUnit?: string;
} = {}): Partial<AuditRecoveryStateOptions> {
  const seedContent = input.seedContent ?? CLOSED_INTEGRATION_TASKS;
  const freshContent = input.freshContent ?? APPENDED_INTEGRATION_TASKS;
  const freshLoadSet = input.freshLoadSet ?? INTEGRATION_TASK_LOAD_SET;
  const checkoutPath = input.checkoutPath ?? "/repo";
  const freshWorkUnit = input.freshWorkUnit ?? "demo";
  const freshCursor = resolveTaskListCursor(renderStampedFile({ content: freshContent, ...CORRECTION_PROJECTION }));
  if (freshCursor.status !== "found") throw new Error("expected an appended correction cursor");
  const row = workUnitRow({
    checkout: { folderPresent: true, path: checkoutPath, head: "b".repeat(40), branch: "fix/demo", detached: false, primary: true },
    subject: { kind: "work-unit", key: freshWorkUnit },
    context: {
      ...workUnitRow().context!,
      sessionType: "integration",
      workflow: "process-task-loop",
      taskCursor: freshCursor,
      loadSet: freshLoadSet,
    },
  });
  const state = derivedFrame({
    roster: [row],
    entering: { kind: "selected", row },
    active: { checkoutPath, subject: { kind: "work-unit", key: freshWorkUnit }, context: row.context! },
  });
  return {
    seed: seed({
      dirty: false,
      sessionType: "integration",
      currentWorkflow: "integrate-work-unit",
      taskCursor: null,
      loadSet: INTEGRATION_LOAD_SET,
      uncommittedFiles: [],
    }),
    recover: recover({
      derivedLocusState: ok(state),
      recoveryFrame: ok(recoveryFrame({
        subject: { kind: "work-unit", key: freshWorkUnit },
        checkoutPath,
        workflow: "process-task-loop",
        sessionType: "integration",
      })),
      dirty: ok({ state: "clean", fileCount: 0 }),
      loadSet: ok(freshLoadSet),
      taskCursor: ok(freshCursor),
    }),
    freshUncommittedFiles: [],
    freshHead: "b".repeat(40),
    resolveCommittedProgress: async () => ({
      advanced: true,
      files: new Set([".arc/active/tasks-demo.md"]),
    }),
    resolveTaskListEvidence: async () => ({
      status: "ok" as const,
      seed: seedContent,
      fresh: freshContent,
    }),
  };
}

function integrationTaskProgressionOptions(input: {
  freshContent: string;
  workflow: "process-task-loop" | "verify-work-unit" | "integrate-work-unit";
  loadSet: LoadSetManifest;
  workUnitStage?: "delivery-correction";
}): Partial<AuditRecoveryStateOptions> {
  const seedCursor = resolveTaskListCursor(renderStampedFile({ content: APPENDED_INTEGRATION_TASKS, ...CORRECTION_PROJECTION }));
  const freshCursor = resolveTaskListCursor(renderStampedFile({ content: input.freshContent, ...CORRECTION_PROJECTION }));
  if (seedCursor.status !== "found") throw new Error("expected a seed correction cursor");
  if (freshCursor.status === "malformed") throw new Error("expected a valid fresh task list");
  const row = workUnitRow({
    checkout: { folderPresent: true, path: "/repo", head: "b".repeat(40), branch: "fix/demo", detached: false, primary: true },
    context: {
      ...workUnitRow().context!,
      sessionType: "integration",
      workflow: input.workflow,
      taskCursor: freshCursor,
      loadSet: input.loadSet,
      ...(input.workUnitStage === undefined ? {} : { workUnitStage: input.workUnitStage }),
    },
  });
  const state = derivedFrame({
    roster: [row],
    entering: { kind: "selected", row },
    active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
  });
  return {
    seed: seed({
      dirty: false,
      sessionType: "integration",
      currentWorkflow: "process-task-loop",
      taskCursor: seedCursor.cursor,
      loadSet: INTEGRATION_TASK_LOAD_SET,
      uncommittedFiles: [],
    }),
    recover: recover({
      derivedLocusState: ok(state),
      recoveryFrame: ok(recoveryFrame({ workflow: input.workflow, sessionType: "integration" })),
      dirty: ok({ state: "clean", fileCount: 0 }),
      loadSet: ok(input.loadSet),
      taskCursor: ok(freshCursor),
    }),
    freshUncommittedFiles: [],
    freshHead: "b".repeat(40),
    resolveCommittedProgress: async () => ({
      advanced: true,
      files: new Set([".arc/active/tasks-demo.md"]),
    }),
    resolveTaskListEvidence: async () => ({
      status: "ok" as const,
      seed: APPENDED_INTEGRATION_TASKS,
      fresh: input.freshContent,
    }),
  };
}

function verificationToPublicOptions(input: {
  readonly includeContinuation?: boolean;
} = {}): Partial<AuditRecoveryStateOptions> {
  const candidateId = `sha256:${"c".repeat(64)}`;
  const candidateSubjectDigest = `sha256:${"d".repeat(64)}`;
  const planId = "471a3ea0-5232-4073-b9ef-e9c78917af55";
  const publicationBoundary = projectPublicationBoundary({
    workUnit: "demo",
    branch: "fix/demo",
    candidateId,
    candidateSubjectDigest,
    reservation: createStandardReviewReservation({
      candidateId,
      sourceId: "codex-pr",
      target: {
        kind: "delivery",
        repository: "owner/repo",
        workUnitId: "demo",
        planId,
      },
      obligation: {
        obligation: "required",
        reasons: ["sensitive-change-set"],
        rubricVersion: "standard-review/v1",
        rubricDigest: `sha256:${"e".repeat(64)}`,
        retrigger: "full-final",
        count: 1,
      },
    }),
    changeRequest: { repository: "owner/repo", pullRequest: 42 },
    terminus: null,
  }, 1);
  const integrationBoundary = input.includeContinuation === false
    ? publicationBoundary
    : projectCorrectiveDeliveryStatusBoundary({
        workUnit: "demo",
        candidateId,
        candidateSubjectDigest,
        supersedesCandidateId: null,
        sourceBoundary: publicationBoundary,
        deliveryContinuation: {
          schemaVersion: 1,
          semanticsVersion: "delivery-public-review-continuation/v1",
          planId,
          planRevision: 1,
          planDigest: `sha256:${"1".repeat(64)}`,
          stateRevision: 2,
          stateDigest: `sha256:${"2".repeat(64)}`,
          memberEvidenceDigest: `sha256:${"3".repeat(64)}`,
        },
      });
  const row = workUnitRow({
    checkout: { folderPresent: true, path: "/repo", head: "b".repeat(40), branch: "fix/demo", detached: false, primary: true },
    context: {
      ...workUnitRow().context!,
      sessionType: "integration",
      workflow: "integrate-work-unit",
      taskCursor: { status: "no-open-task" },
      loadSet: INTEGRATION_LOAD_SET,
      integrationBoundary,
    },
  });
  const state = derivedFrame({
    roster: [row],
    entering: { kind: "selected", row },
    active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
  });
  return {
    seed: seed({
      dirty: false,
      sessionType: "integration",
      currentWorkflow: "verify-work-unit",
      taskCursor: null,
      loadSet: CLOSEOUT_LOAD_SET,
      uncommittedFiles: [],
    }),
    recover: recover({
      derivedLocusState: ok(state),
      recoveryFrame: ok(recoveryFrame({ workflow: "integrate-work-unit", sessionType: "integration" })),
      dirty: ok({ state: "clean", fileCount: 0 }),
      loadSet: ok(INTEGRATION_LOAD_SET),
      taskCursor: ok({ status: "no-open-task" }),
    }),
    freshUncommittedFiles: [],
    freshHead: "b".repeat(40),
    resolveCommittedProgress: async () => ({ advanced: true, files: new Set() }),
  };
}

describe("auditRecoveryState", () => {
  it("accepts identical checkout, load-set, dirty-path, and task-cursor facts", async () => {
    const result = await run();
    expect(result.status).toBe("ready");
    expect(result.locusHint).toEqual({
      expected: { checkoutPath: "/repo", parentCheckoutPath: null },
      actual: { checkoutPath: "/repo", parentCheckoutPath: null },
      match: true,
    });
    expect(RecoveryAuditVerdictSchema.parse(result)).toEqual(result);
  });

  it("stops when the entering checkout differs from the seed", async () => {
    const row = workUnitRow({
      checkout: { folderPresent: true, path: "/other", head: "a".repeat(40), branch: "fix/demo", detached: false, primary: true },
    });
    const frame = derivedFrame({ roster: [row], entering: { kind: "selected", row } });
    const result = await run({
      recover: recover({
        derivedLocusState: ok(frame),
        recoveryFrame: ok(recoveryFrame({ checkoutPath: "/other" })),
      }),
    });
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "locus-hint-mismatch" }));
  });

  it("stops when the marker parent differs from the seed", async () => {
    const row = transientRow("/parent");
    const frame = derivedFrame({ roster: [row], entering: { kind: "selected", row } });
    const result = await run({
      recover: recover({
        derivedLocusState: ok(frame),
        recoveryFrame: ok(recoveryFrame({
          subject: { kind: "errand", key: "recover", claimId: "c".repeat(32) },
          parentCheckoutPath: "/parent",
          workflow: "run-errand",
        })),
      }),
    });
    expect(result.locusHint?.match).toBe(false);
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "locus-hint-mismatch" }));
  });

  it("treats a failed entering-frame probe as unresolved", async () => {
    const result = await run({
      recover: recover({
        derivedLocusState: { ok: false, error: { kind: "runtime", message: "cannot read checkout" } },
      }),
    });
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "locus-unresolved" }));
  });

  it("preserves the physical locus while refusing an unresolved selected subject", async () => {
    const unresolved = workUnitRow({
      kind: "unresolved-checkout",
      context: null,
      diagnostics: [{
        code: "topology-mismatch",
        message: "Observed checkout topology does not corroborate the authority-derived subject",
      }],
    });
    const frame = derivedFrame({
      roster: [unresolved],
      entering: { kind: "selected", row: unresolved },
      active: null,
    });
    const result = await run({
      recover: recover({
        derivedLocusState: ok(frame),
        recoveryFrame: ok(recoveryFrame()),
      }),
    });

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "locus-unresolved" }));
    expect(result.locusHint).toEqual({
      expected: { checkoutPath: "/repo", parentCheckoutPath: null },
      actual: { checkoutPath: "/repo", parentCheckoutPath: null },
      match: false,
    });
  });

  it("preserves the physical locus when recovery-frame projection fails", async () => {
    const result = await run({
      recover: recover({
        recoveryFrame: {
          ok: false,
          error: { kind: "runtime", message: "cannot project recovery context" },
        },
      }),
    });

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "locus-unresolved" }));
    expect(result.locusHint).toEqual({
      expected: { checkoutPath: "/repo", parentCheckoutPath: null },
      actual: { checkoutPath: "/repo", parentCheckoutPath: null },
      match: false,
    });
  });

  it("ignores malformed siblings when the exact entering row remains healthy", async () => {
    const healthy = workUnitRow();
    const malformed = workUnitRow({
      kind: "unresolved-checkout",
      checkout: { folderPresent: true, path: "/bad", head: "e".repeat(40), branch: null, detached: true, primary: false },
      context: null,
      diagnostics: [{ code: "marker-unreadable", message: "bad sibling" }],
      subject: null,
    });
    const frame = derivedFrame({ roster: [malformed, healthy], entering: { kind: "selected", row: healthy } });
    expect((await run({ recover: recover({ derivedLocusState: ok(frame) }) })).status).toBe("ready");
  });

  it("allows a stale marker parent to use base context when the seed and current marker agree", async () => {
    const row = transientRow("/missing-parent");
    const frame = derivedFrame({ roster: [row], entering: { kind: "selected", row } });
    const staleSeed = seed({ locus: { checkoutPath: "/repo", parentCheckoutPath: "/missing-parent" } });
    const result = await run({
      seed: staleSeed,
      recover: recover({
        derivedLocusState: ok(frame),
        recoveryFrame: ok(recoveryFrame({
          subject: { kind: "errand", key: "recover", claimId: "c".repeat(32) },
          parentCheckoutPath: "/missing-parent",
          workflow: "run-errand",
          sessionType: null,
        })),
      }),
    });
    expect(result.status).toBe("ready");
  });

  it("preserves the repository-root binding independently of the locus hint", async () => {
    const result = await run({ freshRepoRoot: "/other" });
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "repo-root-mismatch" }));
  });

  it("stops on branch or non-descendant HEAD drift", async () => {
    const branch = await run({ freshBranch: "other" });
    expect(branch.stopReasons).toContainEqual(expect.objectContaining({ kind: "branch-mismatch" }));
    const head = await run({ freshHead: "b".repeat(40) });
    expect(head.stopReasons).toContainEqual(expect.objectContaining({ kind: "head-lineage-mismatch" }));
  });

  it("records descendant HEAD advancement as explained progress", async () => {
    const result = await run({
      freshHead: "b".repeat(40),
      resolveCommittedProgress: async () => ({ advanced: true, files: new Set() }),
    });
    expect(result.status).toBe("ready");
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({ kind: "head-advanced" }));
  });

  it("stops on load-set drift", async () => {
    const result = await run({
      recover: recover({ loadSet: ok({ manifestVersion: 1, entries: [] }) }),
    });
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "load-set-drift" }));
  });

  it("admits a newly appended canonical correction cursor inside public integration", async () => {
    const result = await run(publicIntegrationToTaskOptions());

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toMatchObject({ match: true, actual: { status: "found" } });
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "integration-correction-progression",
      detail: expect.objectContaining({ transition: "public-to-task" }),
    }));
  });

  it("admits the next canonical correction leaf only after the seed leaf closes", async () => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent: ADVANCED_INTEGRATION_TASKS,
      workflow: "process-task-loop",
      loadSet: INTEGRATION_TASK_LOAD_SET,
    }));

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toMatchObject({
      match: true,
      actual: { status: "found", cursor: { leaf: { id: "1.1.c" } } },
    });
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "integration-correction-progression",
      detail: expect.objectContaining({ transition: "task-to-task" }),
    }));
  });

  it("keeps the current correction task when projection only moves its line hints", async () => {
    const stored = resolveTaskListCursor(APPENDED_INTEGRATION_TASKS);
    if (stored.status !== "found") throw new Error("Expected a stored correction cursor");
    const options = integrationTaskProgressionOptions({
      freshContent: APPENDED_INTEGRATION_TASKS,
      workflow: "process-task-loop",
      loadSet: INTEGRATION_TASK_LOAD_SET,
    });
    const result = await run({ ...options, seed: seed({ ...options.seed, taskCursor: stored.cursor }) });

    expect(result.status).toBe("ready");
    expect(result.stopReasons).toEqual([]);
    expect(result.taskCursor?.match).toBe(true);
  });

  it("admits corrective verification only after the seed leaf closes the task list", async () => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent: CLOSED_CORRECTION_TASKS,
      workflow: "verify-work-unit",
      loadSet: CLOSEOUT_LOAD_SET,
    }));

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toEqual({
      expected: expect.objectContaining({ leaf: expect.objectContaining({ id: "1.1.b" }) }),
      actual: { status: "no-open-task" },
      match: true,
    });
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "integration-correction-progression",
      detail: expect.objectContaining({ transition: "task-to-verification" }),
    }));
  });

  it("admits scoped correction continuation only while exact delivery verification remains pending", async () => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent: CLOSED_CORRECTION_TASKS,
      workflow: "integrate-work-unit",
      loadSet: INTEGRATION_LOAD_SET,
      workUnitStage: "delivery-correction",
    }));

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toEqual({
      expected: expect.objectContaining({ leaf: expect.objectContaining({ id: "1.1.b" }) }),
      actual: { status: "no-open-task" },
      match: true,
    });
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "integration-correction-progression",
      detail: expect.objectContaining({ transition: "task-to-continuation" }),
    }));
  });

  it("returns from corrective verification only through the exact public delivery boundary", async () => {
    const result = await run(verificationToPublicOptions());

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toBeNull();
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "integration-correction-progression",
      detail: expect.objectContaining({ transition: "verification-to-public" }),
    }));
  });

  it("refuses corrective verification return without Candidate-bound delivery status", async () => {
    const result = await run(verificationToPublicOptions({ includeContinuation: false }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({
      kind: "integration-correction-unresolved",
      message: expect.stringContaining("Candidate-bound delivery status"),
    }));
  });

  it.each([
    ["deletion", DELETED_SEED_TASK],
    ["title substitution", SUBSTITUTED_SEED_TASK],
  ])("refuses seed-leaf %s during corrective task progression", async (_name, freshContent) => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent,
      workflow: "process-task-loop",
      loadSet: INTEGRATION_TASK_LOAD_SET,
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({
      kind: "integration-correction-unresolved",
    }));
  });

  it.each([
    [
      "deletes an unrelated task",
      ADVANCED_INTEGRATION_TASKS.replace("### `[x]` **2.1 Resume integration**\n", ""),
    ],
    [
      "renames an unrelated task",
      ADVANCED_INTEGRATION_TASKS.replace("2.1 Resume integration", "2.1 Replace integration"),
    ],
    [
      "reparents an unrelated task",
      ADVANCED_INTEGRATION_TASKS.replace(
        "## **Phase 2:** Finish\n\n### `[x]` **2.1 Resume integration**",
        "    - `[x]` **2.1 Resume integration**\n\n## **Phase 2:** Finish",
      ),
    ],
    [
      "reorders a pre-existing task",
      ADVANCED_INTEGRATION_TASKS
        .replace("    - `[x]` **1.1.a Preserve the reviewed target**\n\n", "")
        .replace(
          "    - `[x]` **1.1.b Correct the public member**",
          "    - `[x]` **1.1.b Correct the public member**\n\n"
            + "    - `[x]` **1.1.a Preserve the reviewed target**",
        ),
    ],
    [
      "changes an unrelated task marker",
      ADVANCED_INTEGRATION_TASKS.replace(
        "### `[x]` **2.1 Resume integration**",
        "### `[~]` **2.1 Resume integration**",
      ),
    ],
  ])("refuses corrective progression that %s", async (_name, freshContent) => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent,
      workflow: "process-task-loop",
      loadSet: INTEGRATION_TASK_LOAD_SET,
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({
      kind: "integration-correction-unresolved",
      message: expect.stringContaining("task-list structure"),
    }));
  });

  it("ignores prose changes while proving corrective task progression", async () => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent: ADVANCED_INTEGRATION_TASKS.replace(
        "    - `[x]` **1.1.b Correct the public member**",
        "    - `[x]` **1.1.b Correct the public member**\n\n"
          + "        - _Outcome:_ The exact public member was corrected.",
      ),
      workflow: "process-task-loop",
      loadSet: INTEGRATION_TASK_LOAD_SET,
    }));

    expect(result.status).toBe("ready");
  });

  it("refuses a public-to-task transition that rewrites existing task structure", async () => {
    const result = await run(publicIntegrationToTaskOptions({
      freshContent: APPENDED_INTEGRATION_TASKS.replace(
        "1.1.a Preserve the reviewed target",
        "1.1.a Substitute the reviewed target",
      ),
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({
      kind: "integration-correction-unresolved",
    }));
  });

  it.each([
    ["checkout", { checkoutPath: "/other" }],
    ["work unit", { freshWorkUnit: "other" }],
  ])("refuses correction progression across a different %s", async (_name, overrides) => {
    const result = await run(publicIntegrationToTaskOptions(overrides));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({
      kind: "integration-correction-unresolved",
    }));
  });

  it("refuses a correction transition with an additional load-set entry", async () => {
    const result = await run(publicIntegrationToTaskOptions({
      freshLoadSet: {
        manifestVersion: 1,
        entries: [
          ...INTEGRATION_TASK_LOAD_SET.entries,
          { path: ".arc/reference/unrelated.md", readMode: { kind: "full" } },
        ],
      },
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "integration-correction-unresolved" }),
      expect.objectContaining({ kind: "load-set-drift" }),
    ]));
  });

  it("refuses reverse movement from a corrective task directly to public integration", async () => {
    const result = await run(integrationTaskProgressionOptions({
      freshContent: CLOSED_CORRECTION_TASKS,
      workflow: "integrate-work-unit",
      loadSet: INTEGRATION_LOAD_SET,
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "load-set-drift" }),
      expect.objectContaining({ kind: "task-cursor-unresolved" }),
    ]));
  });

  it("refuses malformed correction cursors", async () => {
    const options = publicIntegrationToTaskOptions();
    if (options.recover === undefined) throw new Error("expected recovery probes");
    const result = await run({
      ...options,
      recover: {
        ...options.recover,
        taskCursor: ok({ status: "malformed", error: { line: 4, message: "bad task marker" } }),
      },
    });

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "task-cursor-malformed" }));
  });

  const singletonPending = () => SingletonPublicationBoundarySchema.parse({ schemaVersion: 3, mode: "integration-boundary",
    workUnit: "demo", ownerUid: "11111111-1111-4111-8111-111111111111", headSha: "b".repeat(40),
    locus: "review-pending", readinessBinding: null, reservation: null,
    nextAction: { kind: "continue-review", command: "arc review pre-publication demo", interactionText: "Continue review." } });

  /** recover an execution closeout seed into a fresh prepublication frame with the given boundary and workflow */
  async function recoverIntoPrepublication(input: { boundary: ReturnType<typeof singletonPending>
    | ReturnType<typeof projectCandidateReviewBoundary>; workflow: "prepare-work-unit" | "verify-work-unit"; loadSet: LoadSetManifest }) {
    const row = workUnitRow({
      context: {
        ...workUnitRow().context!,
        sessionType: "prepublication",
        workflow: input.workflow,
        taskCursor: { status: "no-open-task" },
        loadSet: input.loadSet,
        integrationBoundary: input.boundary,
      },
    });
    const state = derivedFrame({
      roster: [row],
      entering: { kind: "selected", row },
      active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
    });
    return run({
      seed: seed({ dirty: false, currentWorkflow: "verify-work-unit", taskCursor: null, loadSet: CLOSEOUT_LOAD_SET, uncommittedFiles: [] }),
      recover: recover({
        derivedLocusState: ok(DerivedLocusFrameSchema.parse(state)),
        recoveryFrame: ok(recoveryFrame({ workflow: input.workflow, sessionType: "prepublication" })),
        dirty: ok({ state: "clean", fileCount: 0 }),
        loadSet: ok(input.loadSet),
        taskCursor: ok({ status: "no-open-task" }),
      }),
      freshUncommittedFiles: [],
      freshHead: "b".repeat(40),
      resolveCommittedProgress: async () => ({ advanced: true, files: new Set() }),
    });
  }

  const prepublicationLoadSet = {
    manifestVersion: 1 as const,
    entries: [
      LOAD_SET.entries[0]!,
      { path: ".arc/system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md", readMode: { kind: "full" as const } },
    ],
  } satisfies LoadSetManifest;

  it("recovers an exact execution-shaped seed through a retained Candidate's preparation", async () => {
    const result = await recoverIntoPrepublication({ workflow: "prepare-work-unit", loadSet: prepublicationLoadSet,
      boundary: projectCandidateReviewBoundary({ workUnit: "demo", candidateId: `sha256:${"c".repeat(64)}` }) });

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toBeNull();
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "load-set-prepublication-projection",
    }));
  });

  it("recovers an execution closeout seed into a singleton's reads with no drift to explain", async () => {
    const result = await recoverIntoPrepublication({ workflow: "verify-work-unit", loadSet: CLOSEOUT_LOAD_SET,
      boundary: singletonPending() });

    expect(result).toMatchObject({ status: "ready", stopReasons: [], taskCursor: null });
    expect(result.explainedDrift.map(drift => drift.kind)).toEqual(["head-advanced"]);
  });

  it("keeps the preparation projection from explaining a singleton boundary", async () => {
    const result = await recoverIntoPrepublication({ workflow: "prepare-work-unit", loadSet: prepublicationLoadSet,
      boundary: singletonPending() });

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "load-set-drift" }));
  });

  it("accepts exact cursorless execution verification closeout", async () => {
    const row = workUnitRow({
      context: {
        ...workUnitRow().context!,
        workflow: "verify-work-unit",
        taskCursor: { status: "no-open-task" },
        loadSet: CLOSEOUT_LOAD_SET,
      },
    });
    const state = derivedFrame({
      roster: [row],
      entering: { kind: "selected", row },
      active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
    });

    const result = await run({
      seed: seed({
        currentWorkflow: "verify-work-unit",
        taskCursor: null,
        loadSet: CLOSEOUT_LOAD_SET,
      }),
      recover: recover({
        derivedLocusState: ok(state),
        recoveryFrame: ok(recoveryFrame({ workflow: "verify-work-unit" })),
        loadSet: ok(CLOSEOUT_LOAD_SET),
        taskCursor: ok({ status: "no-open-task" }),
      }),
    });

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toBeNull();
    expect(result.stopReasons).toEqual([]);
  });

  it("accepts the exact active-to-completed meta relocation for an archived integration WU", async () => {
    const result = await run(archivedIntegrationOptions());

    expect(result.status).toBe("ready");
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "load-set-archival-relocation",
    }));
  });

  it("recognizes canonical completed meta paths across archive quarters and sequences", async () => {
    const result = await run(archivedIntegrationOptions({ archivedMetaPath: ".arc/completed/2029-q2/88_demo/meta-demo.md" }));
    expect(result.status).toBe("ready");
    expect(result.explainedDrift).toContainEqual(expect.objectContaining({ kind: "load-set-archival-relocation" }));
  });

  it.each([".arc/completed/not-a-quarter/49_demo/meta-demo.md"])("refuses a completed lookalike outside the layout: %s", async (archivedMetaPath) => {
      expect((await run(archivedIntegrationOptions({ archivedMetaPath }))).status).toBe("stop");
    });

  it.each([
    {
      name: "additional path drift",
      options: {
        archivedWorkflowPath: ".arc/system/workflows/arc/design-unit-lifecycle/other.md",
      },
    },
    {
      name: "non-full metadata read mode",
      options: {
        metaReadMode: { kind: "partial-section" as const, heading: "Metadata" },
      },
    },
    {
      name: "completed metadata path mismatch",
      options: {
        contextMetaPath: ".arc/completed/2026-q3/50_demo/meta-demo.md",
      },
    },
  ])("refuses archival relocation with $name", async ({ options }) => {
    const result = await run(archivedIntegrationOptions(options));
    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "load-set-drift" }));
  });

  it("does not let recovery slugs act as archive-path regex syntax", async () => {
    const result = await run(archivedIntegrationOptions({
      slug: "de.mo",
      archivedMetaPath: ".arc/completed/2026-q3/49_deXmo/meta-deXmo.md",
    }));

    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "load-set-drift" }));
  });

  it("explains files dirtied after the seed while every seed path stays dirty", async () => {
    const added = await run({ freshUncommittedFiles: ["src/demo.ts", "src/new.ts", "src/other.ts"] });
    expect(added.status).toBe("ready");
    expect(added.dirtyFiles).toMatchObject({ pathSetMatch: false, match: false, explainedByCommittedProgress: false });
    expect(added.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "dirty-path-drift",
      detail: { resolvedPaths: [], addedPaths: ["src/new.ts", "src/other.ts"], committedSince: "a".repeat(40) },
    }));
  });

  it("explains seed paths committed since emission, with or without files dirtied after the seed", async () => {
    const committedProgress = async () => ({ advanced: true, files: new Set(["src/demo.ts"]) });
    const committed = await run({
      freshHead: "b".repeat(40),
      freshUncommittedFiles: [],
      recover: recover({ dirty: ok({ state: "clean", fileCount: 0 }) }),
      resolveCommittedProgress: committedProgress,
    });
    expect(committed.status).toBe("ready");
    expect(committed.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "dirty-path-drift",
      detail: { resolvedPaths: ["src/demo.ts"], addedPaths: [], committedSince: "a".repeat(40) },
    }));

    const both = await run({
      freshHead: "b".repeat(40),
      freshUncommittedFiles: ["src/new.ts"],
      resolveCommittedProgress: committedProgress,
    });
    expect(both.status).toBe("ready");
    expect(both.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "dirty-path-drift",
      detail: { resolvedPaths: ["src/demo.ts"], addedPaths: ["src/new.ts"], committedSince: "a".repeat(40) },
    }));
  });

  it.each([
    { name: "a seed path left the dirty set uncommitted", freshUncommittedFiles: [] as string[] },
    { name: "a seed path left the dirty set uncommitted beside a file dirtied after the seed",
      freshUncommittedFiles: ["src/new.ts"] },
  ])("stops when $name", async ({ freshUncommittedFiles }) => {
    const result = await run({
      freshUncommittedFiles,
      recover: recover({ dirty: ok(freshUncommittedFiles.length === 0
        ? { state: "clean" as const, fileCount: 0 } : { state: "dirty" as const, fileCount: 1 }) }),
    });
    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "dirty-path-drift" }));
    expect(result.explainedDrift).not.toContainEqual(expect.objectContaining({ kind: "dirty-path-drift" }));
  });

  it("stops on added files when the dirty-state probe contradicts the path set", async () => {
    const result = await run({
      freshUncommittedFiles: ["src/demo.ts", "src/new.ts"],
      recover: recover({ dirty: ok({ state: "clean", fileCount: 0 }) }),
    });
    expect(result.status).toBe("stop");
    expect(result.stopReasons).toContainEqual(expect.objectContaining({ kind: "dirty-path-drift" }));
  });

  it("stops on task-cursor drift or a missing required cursor", async () => {
    const drifted = await run({
      recover: recover({
        taskCursor: ok({
          status: "found",
          cursor: { ...CURSOR.cursor, leaf: { ...CURSOR.cursor.leaf, id: "2.5.b" } },
        }),
      }),
    });
    expect(drifted.stopReasons).toContainEqual(expect.objectContaining({ kind: "task-cursor-mismatch" }));

    const missing = await run({ seed: seed({ taskCursor: null }) });
    expect(missing.stopReasons).toContainEqual(expect.objectContaining({ kind: "task-cursor-missing" }));
  });

  it("does not require a cursor for planning recovery", async () => {
    const planningFrame = recoveryFrame({ workflow: "draft-design", sessionType: "planning" });
    const result = await run({
      seed: seed({ sessionType: "planning", taskCursor: null }),
      recover: recover({ recoveryFrame: ok(planningFrame), taskCursor: undefined }),
    });
    expect(result.status).toBe("ready");
    expect(result.taskCursor).toBeNull();
  });

  it("recovers a Planning work unit with a written task list from its emitted seed", async () => {
    const taskCursor = resolveTaskListCursor(APPENDED_INTEGRATION_TASKS);
    if (taskCursor.status !== "found") throw new Error("Expected a written task-list cursor");
    const loadSet = resolveLoadSetManifest({
      identity: "andrew",
      activeWorkUnit: "demo",
      metaPath: ".arc/active/meta-demo.md",
      sessionType: "planning",
      planningStage: "generate-tasks",
      taskListPath: ".arc/active/tasks-demo.md",
      cohortDocPath: null,
    });
    const row = workUnitRow({
      checkout: { ...workUnitRow().checkout, branch: "plan/demo" },
      context: {
        ...workUnitRow().context!,
        branch: "plan/demo",
        sessionType: "planning",
        workflow: "planning",
        stage: "generate-tasks",
        taskCursor,
        loadSet,
        integrationBoundary: null,
      },
    });
    const state = derivedFrame({
      roster: [row],
      entering: { kind: "selected", row },
      active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
    });
    const report = JSON.parse(readFileSync(
      new URL("../../fixtures/session-envelope/recovery-audit-ready.json", import.meta.url), "utf8",
    )) as { recover: unknown };
    const baseline = SessionRecoverProbeResultSchema.parse(report.recover);
    const fresh = await runRecoverStatus({
      identity: "andrew",
      role: "maintainer",
      probes: {
        derivedLocusState: async () => state,
        worktree: async () => ({
          state: "no-remote",
          ahead: 0,
          behind: 0,
          branch: "plan/demo",
          remoteEvidence: "not-applicable",
        }),
        worktreeIdentity: async () => ({ kind: "primary" }),
        dirty: async () => ({ state: "dirty", fileCount: 1 }),
        config: async () => fixtureValue(baseline.config),
        releaseRouting: async () => fixtureValue(baseline.releaseRouting),
      },
    });
    assertSessionRecoverProbeResult(fresh);
    const emitted = await emitCompactionSeed({
      store: { version: async () => ({ status: "ok", result: StateVersionSchema.parse("planning-state") }) },
      cwd: "/repo",
      envelope: {
        identity: { identity: "andrew" },
        derivedLocusState: ok(state),
        worktree: fresh.worktree,
        active: ok({ path: ".arc/active/meta-demo.md", sessionType: "planning", currentWorkflow: "generate-tasks" }),
        loadSet: ok(loadSet),
        taskCursor: ok(taskCursor),
      },
      gitSnapshot: { branch: "plan/demo", head: "a".repeat(40), uncommittedFiles: [".arc/active/tasks-demo.md"] },
      writeSeed: async () => undefined,
    });
    expect(emitted.status).toBe("written");
    if (emitted.status !== "written") throw new Error("Expected a compaction seed");

    const result = await run({
      seed: emitted.seed,
      recover: fresh,
      freshBranch: "plan/demo",
      freshUncommittedFiles: [".arc/active/tasks-demo.md"],
    });

    expect(result.status).toBe("ready");
    expect(result.taskCursor).toBeNull();
    expect(fresh).not.toHaveProperty("taskCursor");
    expect(row.context?.taskCursor).toEqual(taskCursor);
  });
});

it.each((["null", "expired"] as const).flatMap(anchor => (["execution", "planning"] as const).map(sessionType => ({ anchor, sessionType }))))(
  "rebuilds $anchor state from an emitted $sessionType seed into cursorless verification without replacing code evidence", async ({ anchor, sessionType }) => {
    const h = createLifecycleHarness(); const primary = await h.seedMeta("demo");
    const subject = { kind: "work-unit" as const, key: "demo", uid: boundWorkUnitSubject(primary).uid };
    const beforeLoadSet = resolveLoadSetManifest({ identity: "andrew", stateOffBranch: true, activeWorkUnit: "demo", metaPath: ".arc/active/meta-demo.md",
      sessionType, planningStage: sessionType === "planning" ? "generate-tasks" : null, workUnitStage: "task-work", taskListPath: ".arc/active/tasks-demo.md", cohortDocPath: null });
    const beforeRow = workUnitRow({ subject, context: { ...workUnitRow().context!, sessionType, stage: sessionType === "planning" ? "generate-tasks" : null,
      workflow: sessionType === "planning" ? "planning" : "process-task-loop", loadSet: beforeLoadSet } });
    const before = derivedFrame({ roster: [beforeRow], entering: { kind: "selected", row: beforeRow },
      active: { checkoutPath: "/repo", subject, context: beforeRow.context! } });
    const missing = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [], condition: "History expired.", remedy: { text: "Rebuild current state." } };
    const emitted = await emitCompactionSeed({ cwd: "/repo", envelope: { identity: { identity: "andrew" }, derivedLocusState: ok(before),
      worktree: ok({ branch: "fix/demo", identity: { kind: "primary" } }), active: ok({ path: ".arc/active/meta-demo.md", sessionType, currentWorkflow: "process-task-loop" }),
      loadSet: ok(beforeLoadSet), taskCursor: ok(CURSOR) }, gitSnapshot: { branch: "fix/demo", head: "a".repeat(40), uncommittedFiles: ["src/demo.ts"] },
      store: anchor === "null" ? { version: async () => ({ status: "refused", refusal: missing }) } : h.store, writeSeed: async () => {} });
    if (emitted.status !== "written") throw new Error(JSON.stringify(emitted));
    const selected: Store = Object.create(h.store) as Store;
    if (anchor === "expired") selected.changes = async () => ({ status: "refused", refusal: missing });
    const afterLoadSet = resolveLoadSetManifest({ identity: "andrew", stateOffBranch: true, activeWorkUnit: "demo", metaPath: ".arc/active/meta-demo.md",
      sessionType: "execution", planningStage: null, workUnitStage: "verification-closeout", taskListPath: ".arc/active/tasks-demo.md", cohortDocPath: null });
    const afterRow = workUnitRow({ subject, context: { ...workUnitRow().context!, workflow: "verify-work-unit", workUnitStage: "verification-closeout",
      taskCursor: { status: "no-open-task" }, loadSet: afterLoadSet } });
    const after = derivedFrame({ roster: [afterRow], entering: { kind: "selected", row: afterRow },
      active: { checkoutPath: "/repo", subject, context: afterRow.context! } });
    const fresh = recover({ derivedLocusState: ok(after), recoveryFrame: ok(recoveryFrame({ workflow: "verify-work-unit" })), loadSet: ok(afterLoadSet), taskCursor: ok({ status: "no-open-task" }) });
    const basis = await resolveRecoveryStateBasis({ seed: emitted.seed, recover: fresh, store: selected });
    const verdict = await run({ seed: basis.seed, recover: fresh });
    expect(verdict.status).toBe("ready");
    expect(verdict.taskCursor).toBeNull();
    expect(basis).toEqual({ rebuilt: true, seed: { ...emitted.seed, stateVersion: lifecycleSuccess(await h.store.version()),
      currentWorkflow: "verify-work-unit", sessionType: "execution", loadSet: afterLoadSet, taskCursor: null } });
    expect(emitted.seed.currentWorkflow).toBe(sessionType === "planning" ? "generate-tasks" : "process-task-loop");
    expect(emitted.seed.uncommittedFiles).toEqual(["src/demo.ts"]);
  });
