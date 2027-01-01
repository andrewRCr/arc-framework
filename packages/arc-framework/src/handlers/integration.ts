/** CLI adapter for typed integration procedures. */
import { readReviewWorkUnitByRef } from "../lib/store/review-work-unit.js";
import { readCheckedOutHeadTree } from "../lib/checks/head-merge-gate.js";


import { z } from "zod";

import type { CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { GitReplacementRefError, requireUnreplacedGitObjects } from "../lib/git/replacement-refs.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { createGitExec } from "../lib/io-context.js";
import { resolveArcRoot } from "../lib/paths.js";
import {
  checkpointInputRefusal,
  checkpointOperationRefusal,
  IntegrationCheckpointRequestSchema,
  IntegrationCheckpointResultSchema,
  type IntegrationCheckpointResult,
} from "../scripts/integration/checkpoint.js";
import { createIntegrationCheckpointDependencies } from "../scripts/integration/checkpoint-composition.js";
import { runIntegrationCheckpoint } from "../scripts/integration/checkpoint-reconcile.js";
import { continueCheckpoint, IntegrationCheckpointPrintedResultSchema } from "../scripts/integration/checkpoint-continuation.js";
import { createIntegrationMergeDependencies } from "../scripts/integration/merge-composition.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationOptions } from "../scripts/review-gate/runtime/invocation.js";
import { resolveNamedReviewWorkUnitInvocation } from "../scripts/review-gate/runtime/review-work-unit.js";
import { ProjectIdentityError } from "../lib/store/project-identity.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { SpineRemedySchema, spineRemedy } from "../scripts/integration/spine-refusal.js";
import { CheckpointReviewFactsSchema } from "../scripts/integration/checkpoint-review-facts.js";
import { AcceptedReviewRiskSchema, describeAcceptedReviewRisk } from "../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { HEAD_CHECKS_UNREPORTED_NOTE } from "../scripts/review-gate/checks-await.js";
import { commandLine, writeCommandResult, type ReadingFacts } from "./command-result-reading.js";
import {
  IntegrationMergeResultSchema,
  mergeIntegration,
  mergeInputRefusal,
  mergeOperationRefusal,
  type IntegrationMergeResult,
} from "../scripts/integration/merge.js";

/** what a ready checkpoint notes beside the host's answer where no check has reported, as the merge notes it */
function unreportedNote(result: Parameters<ReadingFacts>[0]): string[] {
  if (result.state !== "ready") return [];
  const shown = z.object({ interlockSurface: z.object({ machineEvidence: z.object({ text: z.string() }) }) }).safeParse(result.payload);
  return shown.success && shown.data.interlockSurface.machineEvidence.text.includes(HEAD_CHECKS_UNREPORTED_NOTE)
    ? [`Note: ${HEAD_CHECKS_UNREPORTED_NOTE}`] : [];
}

/** the review facts a checkpoint states, which the Owner's merge ask shows */
const checkpointFacts: ReadingFacts = (result) => {
  const facts = CheckpointReviewFactsSchema.safeParse(result.reviewFacts);
  const note = unreportedNote(result);
  if (!facts.success) return note;
  const { closure, comparison, heldPass, hostReview } = facts.data;
  const verdict = comparison.state === "read" ? comparison.verdict : comparison.state;
  const lines = [`Review: closure ${closure.state}; comparison ${verdict}; held pass ${heldPass.state}; host review ${hostReview.state}.`];
  if (result.state !== "ready" && (closure.state !== "unevaluated" || hostReview.state !== "unevaluated")) {
    const coordinates = z.object({ observedBaseOid: z.string(), observedHeadOid: z.string() }).safeParse(result.coordinates);
    if (coordinates.success) lines.push(`Head ${coordinates.data.observedHeadOid} on observed base ${coordinates.data.observedBaseOid}.`);
  }
  return [...lines, ...note];
};

/** a merge that waits on its checks names the retry in its payload */
const mergeFacts: ReadingFacts = (result) => {
  const payload = typeof result.payload === "object" && result.payload !== null ? result.payload as Record<string, unknown> : {};
  const retry = SpineRemedySchema.safeParse(payload.retry);
  const risk = AcceptedReviewRiskSchema.safeParse(payload.acceptedRisk);
  return [...(risk.success ? [describeAcceptedReviewRisk(risk.data)] : []),
    ...(typeof payload.note === "string" ? [`Note: ${payload.note}`] : []),
    ...(retry.success ? [`Retry: ${commandLine(retry.data)}`] : [])];
};

export const IntegrationCheckpointCommandInputSchema = z.strictObject({
  name: IntegrationCheckpointRequestSchema.shape.workUnit,
});

export const IntegrationMergeCommandInputSchema = z.strictObject({
  name: IntegrationCheckpointRequestSchema.shape.workUnit,
  checkpoint: z.string().regex(
    /^checkpoint-v1:(?:[0-9a-f]{40}|[0-9a-f]{64}):sha256:[0-9a-f]{64}$/u,
  ),
});

const integrationCheckpointInputRegistration = {
  commandPath: "integrate checkpoint",
  schema: IntegrationCheckpointCommandInputSchema,
  schemaFields: { "operand.name": "name" },
} satisfies CommandInputRegistration;

const integrationMergeInputRegistration = {
  commandPath: "integrate merge",
  schema: IntegrationMergeCommandInputSchema,
  schemaFields: { "operand.name": "name", "option.checkpoint": "checkpoint" },
} satisfies CommandInputRegistration;

/** Command-input schema registrations owned by integration procedures. */
export const integrationCommandInputRegistrations = [
  integrationCheckpointInputRegistration,
  integrationMergeInputRegistration,
] as const satisfies readonly CommandInputRegistration[];

/** Command-input policy declarations owned by integration procedures. */
export const integrationCommandInputPolicyDeclarations = [{
  commandPath: "integrate checkpoint",
  aliases: [],
  sites: [],
}, {
  commandPath: "integrate merge",
  aliases: [],
  sites: [],
}] as const satisfies readonly CommandInputDeclaration[];

/** `arc integrate checkpoint` takes no options; the verb always emits its typed verdict. */
export type IntegrationCheckpointOptions = Record<string, never>;

export interface IntegrationMergeOptions {
  checkpoint: string;
}

export interface IntegrationCheckpointHandlerDependencies {
  resolveRoot(): string | null;
  checkpoint(cwd: string, workUnit: string): Promise<IntegrationCheckpointResult>;
  write(text: string): void;
  setExitCode(code: number): void;
}

export interface IntegrationMergeHandlerDependencies {
  resolveRoot(): string | null;
  merge(cwd: string, workUnit: string, checkpoint: string): Promise<IntegrationMergeResult>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function stableOperationFailureDetail(error: unknown): string {
  const message = error instanceof ProjectIdentityError && error.failure.remedy.argv !== undefined
    ? spineRemedy(error.failure.reason, error.failure.remedy.text, error.failure.remedy.argv).text
    : error instanceof Error ? error.message : String(error);
  const detail = message.replace(/\s+/gu, " ").trim();
  return (detail || "The integration operation failed without diagnostic detail.").slice(0, 4_096);
}

async function resolveIntegrationReviewInvocation(options: ReviewInvocationInput, workUnit: string): Promise<ReviewInvocationInput & ReturnType<typeof resolveReviewInvocation>> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  if (!input.store.capabilities.stateOffBranch) return input;
  await input.projectId();
  if (input.workItem === undefined) {
    const branch = (await input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: input.cwd })).stdout.trim();
    const linked = await readReviewWorkUnitByRef(input, branch);
    if (linked?.name === workUnit) return { ...input, workItem: linked.record.reference.owner };
  }
  const selected = await resolveNamedReviewWorkUnitInvocation(input, workUnit);
  if (selected.workItem === undefined) {
    throw new Error(`No stored design unit is named \`${workUnit}\`. Name the design unit to integrate, then retry.`);
  }
  return selected;
}

/** Run the integration checkpoint for one exact work-unit name. */
export async function handleIntegrationCheckpoint(
  name: string,
  _options: IntegrationCheckpointOptions,
  interaction?: InteractionContext,
  overrides: Partial<IntegrationCheckpointHandlerDependencies> = {},
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const exec = createGitExec(interaction?.subprocess);
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies: IntegrationCheckpointHandlerDependencies = {
    resolveRoot: () => resolveArcRoot(),
    checkpoint: (root, workUnit) => commandReads.run(async () => {
      await requireUnreplacedGitObjects(exec, root, "checkpoint");
      const bound = await resolveIntegrationReviewInvocation({ ...invocation, commandReads, cwd: root, exec }, workUnit);
      return runIntegrationCheckpoint({ schemaVersion: 1, workUnit }, {
        ...createIntegrationCheckpointDependencies(bound),
        mergeGate: { run: async () => (await import("./check/run-cli.js")).runMergeGate(root), readHeadTree: (head, tree) => readCheckedOutHeadTree(bound.exec, root, head, tree) },
        verification: bound,
      });
    }),
    write: (text) => { writeCommandResult(text, checkpointFacts); },
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const parsed = IntegrationCheckpointCommandInputSchema.safeParse({ name });
  if (!parsed.success) {
    dependencies.write(`${JSON.stringify(checkpointInputRefusal(
      parsed.error.issues.map(({ message }) => message).join("; "),
    ))}\n`);
    dependencies.setExitCode(64);
    return;
  }
  const cwd = dependencies.resolveRoot();
  if (cwd === null) {
    dependencies.write(`${JSON.stringify(checkpointOperationRefusal(
      parsed.data.name,
      "Not inside an ARC project.",
    ))}\n`);
    dependencies.setExitCode(1);
    return;
  }
  try {
    const result = IntegrationCheckpointPrintedResultSchema.parse(continueCheckpoint(IntegrationCheckpointResultSchema.parse(
      await dependencies.checkpoint(cwd, parsed.data.name),
    )));
    dependencies.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    dependencies.write(`${JSON.stringify(checkpointOperationRefusal(
      parsed.data.name,
      stableOperationFailureDetail(error),
    ))}\n`);
    dependencies.setExitCode(1);
  }
}

/** Run the exact-checkpoint post-approval integration merge. */
export async function handleIntegrationMerge(
  name: string,
  options: IntegrationMergeOptions,
  interaction?: InteractionContext,
  overrides: Partial<IntegrationMergeHandlerDependencies> = {},
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const exec = createGitExec(interaction?.subprocess);
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies: IntegrationMergeHandlerDependencies = {
    resolveRoot: () => resolveArcRoot(),
    merge: (root, workUnit, checkpoint) => commandReads.run(async () => {
      await requireUnreplacedGitObjects(exec, root, "integration merge");
      return mergeIntegration(
        { schemaVersion: 1, workUnit, checkpointHandle: checkpoint },
        createIntegrationMergeDependencies({ ...invocation, commandReads, cwd: root, exec, workUnit }),
      );
    }),
    write: (text) => { writeCommandResult(text, mergeFacts); },
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const parsed = IntegrationMergeCommandInputSchema.safeParse({ name, checkpoint: options.checkpoint });
  if (!parsed.success) {
    dependencies.write(`${JSON.stringify(mergeInputRefusal(
      parsed.error.issues.map(({ message }) => message).join("; "),
    ))}\n`);
    dependencies.setExitCode(64);
    return;
  }
  const cwd = dependencies.resolveRoot();
  if (cwd === null) {
    dependencies.write(`${JSON.stringify(mergeOperationRefusal(
      parsed.data.name,
      "Not inside an ARC project.",
    ))}\n`);
    dependencies.setExitCode(1);
    return;
  }
  try {
    const result = IntegrationMergeResultSchema.parse(await dependencies.merge(
      cwd,
      parsed.data.name,
      parsed.data.checkpoint,
    ));
    dependencies.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    dependencies.write(`${JSON.stringify(mergeOperationRefusal(
      parsed.data.name,
      error instanceof FrontlineReviewWorkError ? error : stableOperationFailureDetail(error),
      parsed.data.checkpoint,
      error instanceof GitReplacementRefError
        ? spineRemedy("Integration merge requires the original Git objects.", error.message + " Run",
          ["arc", "integrate", "merge", parsed.data.name, "--checkpoint", parsed.data.checkpoint])
        : undefined,
    ))}\n`);
    dependencies.setExitCode(1);
  }
}
