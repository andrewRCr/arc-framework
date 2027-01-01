/** JSON request transport shared by review handlers. */
import { readFile } from "node:fs/promises";
import { z, type ZodType } from "zod";
import { resolveArcRoot } from "../lib/paths.js";
import { writeCommandResult } from "./command-result-reading.js";
import { ReviewCommandErrorEnvelopeSchema } from "../scripts/review-gate/core/review-command-envelope.js";
import { reviewFailureRequestRemedy } from "../scripts/review-gate/runtime/project-identity-remedy.js";
import { reviewContinuationRequestError } from "../scripts/review-gate/runtime/continuation-invocation.js";
import type { SpineRemedy } from "../scripts/integration/spine-refusal.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { reviewCommandError, type ReviewFamilyMode, type ReviewHandlerErrorPhase } from "./review-handler-errors.js";
import type { GitExec } from "../lib/git/exec.js";
import { requireUnreplacedGitObjects } from "../lib/git/replacement-refs.js";
import { stampSteps, withGeneration, withoutGeneration } from "../scripts/review-gate/core/run-fields.js";
import { readCommandRun } from "../scripts/review-gate/runtime/review-run.js";
import type { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";

/** require the original Git object view before deriving coordinates or returning a saved review */
export async function requireReviewRepository(exec: GitExec, cwd: string): Promise<void> {
  await requireUnreplacedGitObjects(exec, cwd, "review command");
}
/**
 * Build the request-source operand schema owned by one review command.
 *
 * Each command registers its own instance: the registry keys schemas by identity,
 * so sharing one instance between registered command paths would collide.
 *
 * @returns One review command's request-source operand schema
 */
export function reviewCommandInputSchema(): z.ZodType<{ input: string }> {
  return z.object({
    input: z.string().trim().min(1, "A JSON request file path, or - for stdin, is required."),
  }).strict();
}

/** Request-source operand schema shared by the review handlers' own validation. */
export const ReviewCommandInputSchema = reviewCommandInputSchema();

/** Read the complete standard-input request. */
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Buffer | string>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export interface ReviewHandlerBoundary {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/** Build the process and filesystem boundaries used by review commands. */
export function defaultReviewHandlerBoundary(): ReviewHandlerBoundary {
  return {
    resolveRoot: resolveArcRoot,
    readText: async (source) => source === "-" ? readStdin() : readFile(source, "utf8"),
    // the command's output scope decides between its reading and its JSON result
    write: (text) => { writeCommandResult(text); },
    setExitCode: (code) => {
      process.exitCode = code;
    },
  };
}

/** Validate one request, execute it, and emit one validated JSON envelope. */
export async function executeReviewHandler(input: {
  mode: ReviewFamilyMode;
  source: string;
  requestSchema: ZodType;
  /** A typed request refusal may need the selected project's reference context. */
  parseRequest?(request: unknown, root: string): Promise<unknown>;
  resultSchema: ZodType;
  /** Error envelope owning `input.mode`; the review family's own by default. */
  errorSchema?: ZodType;
  dependencies: ReviewHandlerBoundary;
  execute(request: unknown, root: string): Promise<unknown>;
  commandReads?: ReviewCommandReads;
  checkRepository?(root: string): Promise<void>;
  /** Corrective continuation for an execution refusal, given the request exactly as submitted. */
  remedyFor?(error: unknown, submittedRequest: unknown): SpineRemedy | undefined;
  /** name the command an ordinary result's next action runs, given the request it answered */
  continueWith?(request: unknown, result: unknown): unknown;
  /** leave the run's generation in the request, for the command that checks its act by it */
  checksGeneration?: true;
}): Promise<void> {
  const errorSchema = input.errorSchema ?? ReviewCommandErrorEnvelopeSchema;
  const operand = ReviewCommandInputSchema.safeParse({ input: input.source });
  if (!operand.success) {
    emitReviewCommandError(input.mode, operand.error, "request", input.dependencies, errorSchema);
    return;
  }

  let root: string;
  try {
    const resolved = input.dependencies.resolveRoot(process.cwd());
    if (resolved === null) throw new Error("Not inside an ARC project.");
    root = resolved;
    await input.checkRepository?.(root);
  } catch (error) {
    emitReviewCommandError(input.mode, error, "execution", input.dependencies, errorSchema);
    return;
  }

  let submittedRequest: unknown;
  let request: unknown;
  try {
    submittedRequest = JSON.parse(await input.dependencies.readText(operand.data.input));
    request = input.parseRequest === undefined
      ? input.requestSchema.parse(submittedRequest)
      : await input.parseRequest(submittedRequest, root);
  } catch (error) {
    const failure = input.commandReads === undefined ? error
      : await input.commandReads.run(() => Promise.resolve(error)).catch((cause: unknown) => cause);
    const remedy = reviewFailureRequestRemedy(input.mode, failure, submittedRequest);
    emitReviewCommandError(input.mode, failure, "request", input.dependencies, errorSchema, remedy, submittedRequest);
    return;
  }

  // what a caller gave is never printed back: each result and refusal carries the generation this command read
  const given = withoutGeneration(request);
  let rawResult: unknown;
  try {
    const execute = () => input.execute(input.checksGeneration === true ? request : given, root);
    rawResult = await (input.commandReads?.run(execute) ?? execute());
  } catch (error) {
    if (error instanceof FrontlineReviewWorkError) await error.completeVehicle();
    const resubmitted = withoutGeneration(submittedRequest);
    const remedy = reviewFailureRequestRemedy(input.mode, error, resubmitted) ?? input.remedyFor?.(error, resubmitted);
    emitReviewCommandError(input.mode, error, "execution", input.dependencies, errorSchema, remedy, resubmitted,
      (await readCommandRun(input.commandReads))?.generation);
    return;
  }

  try {
    const { generation } = await readCommandRun(input.commandReads) ?? {};
    const result = input.resultSchema.parse(withGeneration(input.continueWith?.(given, rawResult) ?? rawResult, generation));
    input.dependencies.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    emitReviewCommandError(input.mode, error, "output", input.dependencies, errorSchema);
  }
}

function emitReviewCommandError(
  mode: ReviewFamilyMode,
  error: unknown,
  phase: ReviewHandlerErrorPhase,
  dependencies: Pick<ReviewHandlerBoundary, "write" | "setExitCode">,
  errorSchema: ZodType,
  remedy?: SpineRemedy,
  submittedRequest?: unknown,
  generation?: string,
): void {
  const remedyFor = remedy === undefined ? undefined : () => remedy;
  const requestError = reviewContinuationRequestError(mode, error, phase === "request");
  const envelope = stampSteps(reviewCommandError(mode, requestError, phase, errorSchema, remedyFor, submittedRequest), generation);
  dependencies.write(`${JSON.stringify(envelope)}\n`);
  dependencies.setExitCode(1);
}
