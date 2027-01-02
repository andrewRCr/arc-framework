/** CLI adapter for the exact-effect Errand terminal merge. */

import { readFile } from "node:fs/promises";

import { z } from "zod";

import {
  declareCliOperandSite,
  declareCliOptionSite,
  declareInteractionSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { resolveIdentity } from "../lib/git/index.js";
import { requireUnreplacedGitObjects } from "../lib/git/replacement-refs.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { AutonomyGenerationShape } from "../scripts/review-gate/core/run-fields.js";
import { createGitExec } from "../lib/io-context.js";
import { SlugSchema } from "../lib/kernel/schema/slug.js";
import { resolveArcRoot } from "../lib/paths.js";
import { AcceptedReviewRiskSchema, describeAcceptedReviewRisk } from "../lib/store/kinds/review/decision/accepted-stop-schema.js";
import {
  errandMergeOperationRefusal,
  ErrandMergeRequestSchema,
  ErrandMergeResultSchema,
  mergeErrand,
  type ErrandMergeRequest,
  type ErrandMergeResult,
} from "../scripts/integration/errand-merge.js";
import { createErrandMergeDependencies } from "../scripts/integration/errand-merge-composition.js";
import { createErrandMergeRun } from "../scripts/integration/errand-merge-run.js";
import { settleErrandMerge } from "../scripts/integration/errand-run.js";
import { closeMergedErrandGeneration, keepErrandLanding, readErrandGenerationClosed } from "./errand-merge-close.js";
import { readCommandResult, type ReadingFacts } from "./command-result-reading.js";
import { describeFinishedEntries } from "./errand-queue-report.js";
import { FinishedQueueEntriesSchema } from "../lib/errand/terminal-result.js";
import { SpineRemedySchema, spineRemedy } from "../scripts/integration/spine-refusal.js";

import {
  ErrandBaseReconcileInputSchema, ErrandBaseReconcileResultSchema, ErrandBaseReconcilePrintedResultSchema,
  blockedErrandBaseReconcile, continueErrandBaseReconcile, runErrandBaseReconcile,
  type ErrandBaseReconcileInput, type ErrandBaseReconcileResult,
} from "../scripts/integration/errand-base-reconcile.js";

export const ErrandMergeCommandInputSchema = z.strictObject({
  slug: SlugSchema,
  input: z.string().trim().min(1),
  json: z.boolean().optional(),
});

const ErrandMergeInputRefusalSchema = z.strictObject({
  schemaVersion: z.literal(1),
  mode: z.literal("errand-merge"),
  state: z.literal("refused"),
  nextAction: z.literal("stop"),
  reason: z.literal("invalid-input"),
  detail: z.string().trim().min(1),
  identity: z.null(),
  approvedTarget: z.null(),
  lane: z.null(),
  coordinates: z.strictObject({ observedTarget: z.null(), observedBaseOid: z.null() }),
  continuation: z.strictObject({ kind: z.literal("remedy"), remedy: SpineRemedySchema }),
});

export const ErrandMergeCommandResultSchema = z.union([
  ErrandMergeResultSchema,
  ErrandMergeInputRefusalSchema,
  ErrandBaseReconcilePrintedResultSchema,
  ErrandBaseReconcileResultSchema,
]);
export type ErrandMergeCommandResult = z.infer<typeof ErrandMergeCommandResultSchema>;

export const errandMergeCommandInputRegistration = {
  commandPath: "errand merge",
  schema: ErrandMergeCommandInputSchema,
  schemaFields: { "operand.slug": "slug", "operand.input": "input", "option.json": "json" },
} satisfies CommandInputRegistration;

export const errandMergeCommandInputPolicyDeclarations = [{
  commandPath: "errand merge",
  aliases: [],
  sites: [
    declareCliOperandSite("slug", {
      acquisition: "parser-required", schemaOwnership: "owned", schemaField: "slug",
      cancellation: "not-applicable",
      automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["<slug>"] },
      mutationBoundary: "Errand merge identity selection", subprocess: "none",
    }),
    declareCliOperandSite("input", {
      acquisition: "handler-required", schemaOwnership: "owned", schemaField: "input",
      cancellation: "not-applicable",
      automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["<json-path>", "-"] },
      mutationBoundary: "exact Errand merge request validation", subprocess: "explicit-stdin",
    }),
    declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json",
      cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    }),
    declareInteractionSite(
      { file: "handlers/errand-merge.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence: 1 },
      {
        acquisition: "explicit-stdin", schemaOwnership: "none", cancellation: "not-applicable",
        automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] },
        mutationBoundary: "exact Errand merge request read", subprocess: "explicit-stdin",
      },
    ),
  ],
}] satisfies readonly CommandInputDeclaration[];

export interface ErrandMergeOptions { readonly json?: boolean }

export interface ErrandMergeHandlerDependencies {
  readonly readText: (source: string) => Promise<string>;
  readonly resolveRoot: () => string | null;
  readonly resolveIdentity: () => Promise<string | null>;
  readonly merge: (root: string, identity: string, request: ErrandMergeRequest, generation: string | undefined) => Promise<ErrandMergeResult>;
  readonly reconcile: (root: string, identity: string, input: ErrandBaseReconcileInput) => Promise<ErrandBaseReconcileResult>;
  readonly write: (text: string, stream: "stdout" | "stderr") => void;
  readonly setExitCode: (code: number) => void;
}

export interface ErrandMergeFormattedResult {
  readonly stream: "stdout" | "stderr";
  readonly text: string;
  readonly exitCode: number;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer | string>) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function stableFailureDetail(error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim();
  return detail.slice(0, 1_024) || "The Errand merge operation failed without diagnostic detail.";
}

function inputRefusal(detail: string): ErrandMergeCommandResult {
  return ErrandMergeCommandResultSchema.parse({
    schemaVersion: 1,
    mode: "errand-merge",
    state: "refused",
    nextAction: "stop",
    reason: "invalid-input",
    detail,
    identity: null,
    approvedTarget: null,
    lane: null,
    coordinates: { observedTarget: null, observedBaseOid: null },
    continuation: {
      kind: "remedy",
      remedy: spineRemedy(
        "Errand merge requires a valid slug and exact request envelope.",
        "Review command usage",
        ["arc", "errand", "merge", "--help"],
      ),
    },
  });
}

function defaultDependencies(
  interaction: InteractionContext | undefined,
): ErrandMergeHandlerDependencies {
  const exec = createGitExec(interaction?.subprocess);
  const command = interaction?.reviewReads ?? new ReviewCommandReads(exec);
  return {
    readText: (source) => source === "-" ? readStdin() : readFile(source, "utf8"),
    resolveRoot: () => resolveArcRoot(),
    resolveIdentity: () => {
      const root = resolveArcRoot();
      return root === null ? resolveIdentity({ exec }) : command.forCheckout(root).identity();
    },
    merge: (root, identity, request, generation) => keepErrandLanding(command, async () => {
      await requireUnreplacedGitObjects(exec, root, "Errand merge");
      const reads = command.forCheckout(root, { readIdentity: () => Promise.resolve(SlugSchema.parse(identity)) });
      const bound = { cwd: root, exec: reads.exec, store: reads.store, reads };
      const run = createErrandMergeRun({ store: reads.store, checkoutRoot: root, exec: reads.exec, identity: SlugSchema.parse(identity), now: () => new Date(), random: Math.random }, generation);
      const result = await mergeErrand(request, { ...createErrandMergeDependencies({ ...bound, identity, slug: request.identity.slug }), run,
        readGenerationClosed: generation => readErrandGenerationClosed(reads, identity, generation, interaction),
        closeGeneration: (generation, landed) => closeMergedErrandGeneration(reads, root, identity, generation, landed, interaction) });
      return settleErrandMerge(result, bound);
    }),
    reconcile: (root, identity, input) => command.run(() => {
      const reads = command.forCheckout(root, { readIdentity: () => Promise.resolve(SlugSchema.parse(identity)) });
      const bound = { cwd: root, exec: reads.exec, store: reads.store, reads, identity };
      return runErrandBaseReconcile(input, { ...bound, authority: createErrandMergeDependencies({ ...bound, slug: input.request.identity.slug }) });
    }),
    write: (text, stream) => {
      const output = text.endsWith("\n") ? text : `${text}\n`;
      if (stream === "stdout") process.stdout.write(output);
      else process.stderr.write(output);
    },
    setExitCode: (code) => { process.exitCode = code; },
  };
}

function errandMergeExitCode(result: ErrandMergeCommandResult): number {
  if (result.mode === "base-merge") return result.state === "blocked" ? 1 : 0;
  if (result.state === "refused") return 64;
  return result.state === "operation-failed" ? 1 : 0;
}

/** the accepted review risk, and any close notice and finished queue entries the merged Errand carries */
const errandMergeFacts: ReadingFacts = (result) => {
  const risk = AcceptedReviewRiskSchema.safeParse(result.acceptedRisk);
  const close = result.close;
  const notice = typeof close === "object" && close !== null && "notice" in close ? close.notice : undefined;
  const finished = FinishedQueueEntriesSchema.safeParse(typeof close === "object" && close !== null && "finished" in close ? close.finished : []);
  return [...(risk.success ? [describeAcceptedReviewRisk(risk.data)] : []),
    ...(typeof result.note === "string" ? [`Note: ${result.note}`] : []), ...(typeof notice === "string" ? [notice] : []),
    ...describeFinishedEntries(finished.data ?? [])];
};

function readErrandReconcile(result: ErrandBaseReconcileResult) {
  const printed = continueErrandBaseReconcile(result);
  const reinstall = result.state === "merged" && result.nextAction === "run-quality-gates" && result.dependencyChange !== null;
  const reading = readCommandResult(printed, () => reinstall ? ["Reinstall dependencies before running checks."] : []);
  if (result.state !== "merged" || result.nextAction !== "run-quality-gates" || !("review" in result)
    || result.review.kind !== "local-read") return reading;
  const review = readCommandResult({ state: "Local review after checks", continuation: result.review.continuation });
  return { ...reading, text: `${reading.text}\n${review.text}` };
}

/** end a reading with the stop its command logged on the run, whose ask is relayed whole */
function readStop<Reading extends { readonly text: string }>(reading: Reading, result: ErrandMergeCommandResult): Reading {
  if (!("breakOut" in result) || result.breakOut === undefined) return reading;
  const { entry, ask } = result.breakOut;
  return { ...reading, text: `${reading.text}\nThe run stopped, and its log holds the stop as ${entry}. Show the person all that follows, unchanged:\n\n${ask}` };
}

/** Format one validated Errand merge result: its reading, or with `--json` its JSON. */
export function formatErrandMergeResult(
  result: ErrandMergeCommandResult,
  json: boolean,
): ErrandMergeFormattedResult {
  const exitCode = errandMergeExitCode(result);
  if (result.mode === "base-merge") {
    if (json) return { stream: "stdout", exitCode,
      text: `${JSON.stringify(ErrandMergeCommandResultSchema.parse(continueErrandBaseReconcile(result)))}\n` };
    return { ...readStop(readErrandReconcile(result), result), exitCode };
  }
  if (json) return { stream: "stdout", text: `${JSON.stringify(ErrandMergeCommandResultSchema.parse(result))}\n`, exitCode };
  return { ...readStop(readCommandResult(result, errandMergeFacts), result), exitCode };
}

/** the approved merge as its command takes it, with the generation of a run beside it */
const ErrandMergeInputSchema = ErrandMergeRequestSchema.safeExtend(AutonomyGenerationShape);

function parseMergeSubmission(decoded: unknown, slug: string) {
  const reconcile = ErrandBaseReconcileInputSchema.safeParse(decoded);
  const request = ErrandMergeInputSchema.safeParse(reconcile.success ? reconcile.data.request : decoded);
  if (!request.success) {
    return { kind: "refused" as const, detail: request.error.issues.map(({ message }) => message).join("; ") };
  }
  if (request.data.identity.slug !== slug) {
    return { kind: "refused" as const, detail: "The command slug does not match the request identity." };
  }
  const { autonomyGeneration: generation, ...approved } = request.data;
  return { kind: "parsed" as const, request: approved, generation, reconcile: reconcile.data };
}

/** Validate and execute one exact Errand merge request. */
export async function handleErrandMerge(
  slug: string,
  input: string,
  options: ErrandMergeOptions,
  interaction?: InteractionContext,
  overrides: Partial<ErrandMergeHandlerDependencies> = {},
): Promise<void> {
  const dependencies = { ...defaultDependencies(interaction), ...overrides };
  const emit = (result: ErrandMergeCommandResult): void => {
    const formatted = formatErrandMergeResult(result, options.json === true);
    dependencies.write(formatted.text, formatted.stream);
    dependencies.setExitCode(formatted.exitCode);
  };
  const command = ErrandMergeCommandInputSchema.safeParse({ slug, input, json: options.json });
  if (!command.success) {
    emit(inputRefusal(command.error.issues.map(({ message }) => message).join("; ")));
    return;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(await dependencies.readText(command.data.input));
  } catch (error) {
    emit(inputRefusal(`The request could not be read as JSON: ${stableFailureDetail(error)}`));
    return;
  }
  const submission = parseMergeSubmission(decoded, command.data.slug);
  if (submission.kind === "refused") {
    emit(inputRefusal(submission.detail));
    return;
  }
  const { request, generation, reconcile } = submission;
  // a base merge may come before any approval, so its failure repeats that merge and never the Errand's
  const refuse = (detail: string): void => {
    emit(reconcile === undefined ? errandMergeOperationRefusal(request, detail) : blockedErrandBaseReconcile(reconcile, detail));
  };
  const root = dependencies.resolveRoot();
  if (root === null) {
    refuse("Not inside an ARC project.");
    return;
  }
  let identity: string | null;
  try {
    identity = await dependencies.resolveIdentity();
  } catch (error) {
    refuse(stableFailureDetail(error));
    return;
  }
  if (identity === null) {
    refuse("No ARC identity is configured.");
    return;
  }
  try {
    emit(reconcile === undefined ? ErrandMergeResultSchema.parse(await dependencies.merge(root, identity, request, generation))
      : await dependencies.reconcile(root, identity, reconcile));
  } catch (error) {
    refuse(stableFailureDetail(error));
  }
}
