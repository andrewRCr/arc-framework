/** the commands a local read's results name next, with their input */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation } from "./review-continuation.js";
import { LocalAttestEnvelopeSchema, LocalPrepareEnvelopeSchema, LocalResumeEnvelopeSchema, ReduceEnvelopeSchema }
  from "./review-command-envelope.js";
import { LocalCancelEnvelopeSchema } from "./local-cancel-envelope.js";

type Operation = { operationId: string; operationRef?: string };
/** a validated local prepare request, carried whole as the next prepare's input */
type PrepareRequest = Readonly<Record<string, unknown>>;

export const LOCAL_PREPARE_ARGV = ["arc", "review", "local", "prepare", "-"] as const;
export const LOCAL_ATTEST_ARGV = ["arc", "review", "local", "attest", "-"] as const;
export const LOCAL_RESUME_ARGV = ["arc", "review", "local", "resume", "-"] as const;
export const LOCAL_CANCEL_ARGV = ["arc", "review", "local", "cancel", "-"] as const;
export const REDUCE_ARGV = ["arc", "review", "reduce", "-"] as const;
export const RESPOND_ARGV = ["arc", "review", "respond", "-"] as const;

/** the request that names one operation, as reduce, resume and cancel take it */
export function operationRequest({ operationId, operationRef }: Operation) {
  return { schemaVersion: 1 as const, operationId, ...(operationRef === undefined ? {} : { operationRef }) };
}

/** reduce the operation whose receipt is recorded */
export function reduceContinuation(operation: Operation, invariant = "The read's receipt is recorded."): ReviewContinuation {
  return reviewContinuation({ invariant, correction: "Reduce the operation", argv: REDUCE_ARGV, stdin: operationRequest(operation) });
}

/** attest the evaluator's result for one prepared operation */
export function attestContinuation(operation: Operation, invariant: string): ReviewContinuation {
  return reviewContinuation({ invariant, correction: "Run the evaluator on the prepared read, then attest its result",
    argv: LOCAL_ATTEST_ARGV, stdin: operationRequest(operation),
    supply: [{ path: ["result"], detail: "The evaluator's result for this operation, as it returned it." }] });
}

/** the launch a fresh read binds to, which the author composes over the sizing run at the read's head */
export const LAUNCH_SUPPLY = { path: ["launch"], detail: "The read's launch: its purpose and marks, with the sizedAt binding "
  + "and scope that `arc review changeset resolve` with forLaunch returns at this head." };

/**
 * prepare a fresh local read; a prepare request in hand is carried whole, and otherwise the caller adds its routing
 * judgments, the evaluator it launches and the read's launch
 */
export function prepareContinuation(invariant: string, request?: PrepareRequest): ReviewContinuation {
  if (request !== undefined) {
    return reviewContinuation({ invariant, correction: "Prepare the read again", argv: LOCAL_PREPARE_ARGV, stdin: request });
  }
  return reviewContinuation({ invariant, correction: "Prepare a fresh read at the current head", argv: LOCAL_PREPARE_ARGV,
    stdin: { schemaVersion: 1 }, supply: [
      { path: ["evaluatorIdentity"], detail: "The identity of the evaluator the caller launches for the read." },
      { path: ["routingFacts"], detail: "The change set's routing judgments, as the review's entry was composed from." },
      LAUNCH_SUPPLY,
    ] });
}

/** propose the response to a read's findings */
export function respondContinuation(source: unknown, invariant: string): ReviewContinuation {
  return reviewContinuation({ invariant, correction: "Propose the response to its findings", argv: RESPOND_ARGV,
    stdin: { schemaVersion: 1, source }, supply: [
      { path: ["report"], detail: "The author's report on the findings: tags, rubric anchors, triggers and reading." },
      { path: ["proposal"], detail: "The author's proposed disposition for each finding." },
    ] });
}

type PrepareResult = z.infer<typeof LocalPrepareEnvelopeSchema>;
function nameAfterPrepare(request: PrepareRequest, result: PrepareResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "coverage-required":
      return reviewContinuation({ invariant: "The read's coverage is not yet chosen.", correction: "Prepare it with one offered coverage",
        argv: LOCAL_PREPARE_ARGV, stdin: request, supply: [{ path: ["coverageAdmission"],
          detail: "One of the choices in payload.coverageSelectionAction.choices, as the Owner or author selects it." }] });
    case "review-complete": return reduceContinuation(result.payload, "The read at this head is already attested.");
    case "ready": return attestContinuation(result.payload, "The local read is prepared at this head.");
    case "unavailable": return prepareContinuation("No local reader can run this read; repair or restore it first.", request);
    case "stale-target": return prepareContinuation("The head moved before the read was prepared.", request);
    case "exempt": return undefined;
  }
}

type AttestRequest = { operationId: string; operationRef?: string; result: unknown };
type AttestResult = z.infer<typeof LocalAttestEnvelopeSchema>;
function nameAfterAttest(request: AttestRequest, result: AttestResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "attested-current": return reduceContinuation(result.payload);
    case "disclosure-missing":
      return reviewContinuation({ invariant: result.payload.condition, correction: "Attest the evaluator's result with its disclosure",
        argv: LOCAL_ATTEST_ARGV, stdin: operationRequest(request),
        supply: [{ path: ["result"], detail: "The same result, with the disclosure the evaluator gives." }] });
    case "separation-failure":
      return reviewContinuation({ invariant: result.payload.condition, correction: "Ask the Owner to accept the result or rerun it",
        argv: RESPOND_ARGV, stdin: { schemaVersion: 1, pendingLocalAttestation: request } });
    case "stale-target": return prepareContinuation("The head moved after the read was prepared.");
    case "expired": case "terminal-operation": case "not-attestable": case "author-run":
      return prepareContinuation(`The local read ended as ${result.state}.`);
  }
}

type ResumeResult = z.infer<typeof LocalResumeEnvelopeSchema>;
function nameAfterResume(request: Operation, result: ResumeResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "suspended":
      return reviewContinuation({ invariant: "The local read is still running.", correction: "Resume it again after the evaluator returns",
        argv: LOCAL_RESUME_ARGV, stdin: operationRequest(request) });
    case "review-complete": return reduceContinuation(result.payload);
    case "respond-to-findings": return respondContinuation(result.payload.responsePlan.source, "The local read found findings.");
    case "stale-target": return prepareContinuation("The head moved after the read was prepared.");
    case "expired": case "terminal-operation": return prepareContinuation(`The local read ended as ${result.state}.`);
  }
}

type CancelResult = z.infer<typeof LocalCancelEnvelopeSchema>;
function nameAfterCancel(request: Operation, result: CancelResult): ReviewContinuation | undefined {
  if (result.nextAction === "finish-cancel") {
    return reviewContinuation({ invariant: "The cancel left the read's source to release.", correction: "Cancel it again",
      argv: LOCAL_CANCEL_ARGV, stdin: operationRequest(request) });
  }
  if (result.nextAction === "resume-review") {
    return reviewContinuation({ invariant: "The read had already ended before the cancel.", correction: "Resume it for its result",
      argv: LOCAL_RESUME_ARGV, stdin: operationRequest(request) });
  }
  return prepareContinuation("The local read is cancelled.");
}

type ReduceResult = z.infer<typeof ReduceEnvelopeSchema>;
function nameAfterReduce(request: Operation, result: ReduceResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "findings": return respondContinuation(result.payload.responseSource, "The read's findings are reduced.");
    case "retryable": return attestContinuation(request, "The read's evaluator failed or was unavailable.");
    case "stale-target": return prepareContinuation("The head moved after the read.");
    case "settled": case "advisory-complete": return undefined;
  }
}

export const LocalPrepareCommandEnvelopeSchema = continuedResultSchema(LocalPrepareEnvelopeSchema);
export const LocalAttestCommandEnvelopeSchema = continuedResultSchema(LocalAttestEnvelopeSchema);
export const LocalResumeCommandEnvelopeSchema = continuedResultSchema(LocalResumeEnvelopeSchema);
export const LocalCancelCommandEnvelopeSchema = continuedResultSchema(LocalCancelEnvelopeSchema);
export const ReduceCommandEnvelopeSchema = continuedResultSchema(ReduceEnvelopeSchema);

export const continueAfterPrepare = continueResult(LocalPrepareEnvelopeSchema, nameAfterPrepare);
export const continueAfterAttest = continueResult(LocalAttestEnvelopeSchema, nameAfterAttest);
export const continueAfterResume = continueResult(LocalResumeEnvelopeSchema, nameAfterResume);
export const continueAfterCancel = continueResult(LocalCancelEnvelopeSchema, nameAfterCancel);
export const continueAfterReduce = continueResult(ReduceEnvelopeSchema, nameAfterReduce);
