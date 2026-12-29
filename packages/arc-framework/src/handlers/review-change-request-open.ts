/** open the change request for one exact head from a title file and a body file */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { z } from "zod";

import { resolvePushInterlock, resolveReleaseOptedIn } from "../lib/config/resolved-settings.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import type { GitExec } from "../lib/git/exec.js";
import { createGitExec } from "../lib/io-context.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { resolveArcRoot } from "../lib/paths.js";
import { resolveReleaseRouting } from "../lib/release/routing.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import { readStoredSubmissionBoundaryVersioned } from "../lib/store/kinds/review/integration-boundary/access.js";
import { readLiveReviewVehicle } from "../lib/store/kinds/review/live-vehicle.js";
import { spineRemedy, type SpineRemedy } from "../scripts/integration/spine-refusal.js";
import {
  changeRequestOpenArgv, resolveChangeRequest, type ChangeRequestCandidate, type ChangeRequestTargetRef,
} from "../scripts/review-gate/change-request.js";
import {
  blockedOpen, ChangeRequestOpenCliInputSchema, ChangeRequestOpenResultSchema, openChangeRequest, type ChangeRequestOpenCliInput,
  type ChangeRequestOpenClosure, type ChangeRequestOpenRequest, type ChangeRequestOpenResult,
} from "../scripts/review-gate/change-request-open.js";
import { createGhChangeRequestOpenWrites, createGhChangeRequestResolutionPort } from "../scripts/review-gate/hosts/github/change-request.js";
import { readLocalReviewLiveContext } from "../scripts/review-gate/hosts/local/live-context.js";
import { readMergeLockSetting } from "../scripts/review-gate/hosts/local/merge-lock-config.js";
import { observeReviewBaseTip } from "../scripts/review-gate/hosts/local/repository-target.js";
import { resolveMergeLock } from "../scripts/review-gate/merge-lock.js";
import { StandardReviewPolicyCommandRequestSchema } from "../scripts/review-gate/policy/review-policy-driver.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { requireErrandActReview, resolveErrandActClosure } from "../scripts/review-gate/runtime/errand-act-closure.js";
import { createReviewInvocationResolver, resolveReviewInvocation, type ReviewInvocationContext } from "../scripts/review-gate/runtime/invocation.js";
import { readReviewLaunchHead } from "../scripts/review-gate/runtime/review-launch-source.js";
import { readSingletonLandingClosure } from "../scripts/review-gate/runtime/review-closure.js";
import { defaultReviewHandlerBoundary, requireReviewRepository } from "./review-handler.js";
import { writeCommandResult } from "./command-result-reading.js";

type ErrandRequest = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
type Bound = ReviewInvocationContext & { cwd: string };
type Vehicle = { kind: "errand"; request: ErrandRequest } | { kind: "singleton"; owner: OwnerIdentity };

/** the verb's input schema, keyed by its command-line sites */
export const reviewChangeRequestOpenInputRegistration: CommandInputRegistration = {
  commandPath: "review change-request open",
  schema: ChangeRequestOpenCliInputSchema,
  schemaFields: {
    "option.head-ref": "headRef",
    "option.head-sha": "headSha",
    "option.title-file": "titleFile",
    "option.body-file": "bodyFile",
    "option.source": "source",
    "operand.input": "input",
  },
};

/** the verb's command-line options */
export interface ReviewChangeRequestOpenOptions {
  headRef: string;
  headSha: string;
  titleFile: string;
  bodyFile: string;
  source?: string[];
}

/** the verb's own command line, for every retry */
function openArgv(input: Omit<ChangeRequestOpenCliInput, "input">, withRequest: boolean): string[] {
  return changeRequestOpenArgv({ headRef: input.headRef, headSha: input.headSha, titleFile: input.titleFile,
    bodyFile: input.bodyFile, sources: input.source, withRequest });
}

class OpenRefusal extends Error {
  constructor(readonly result: ChangeRequestOpenResult) {
    super(result.state === "blocked" ? result.detail : result.state);
  }
}

function refuse(reason: Extract<ChangeRequestOpenResult, { state: "blocked" }>["reason"], detail: string, remedy: SpineRemedy,
  retry?: SpineRemedy): never {
  throw new OpenRefusal(blockedOpen(null, reason, detail, remedy, retry === undefined ? {} : { retry }));
}

/** both files are read and checked before the host is touched */
async function readComposition(input: ChangeRequestOpenCliInput, argv: string[], stdin: unknown): Promise<string> {
  const read = (path: string) => readFile(path, "utf8").catch(() => null);
  const [title, body] = await Promise.all([read(input.titleFile), read(input.bodyFile)]);
  const lines = title?.trim().split(/\r?\n/u) ?? [];
  const problems = [
    ...(title === null ? [`the title file ${input.titleFile} cannot be read`] : []),
    ...(title !== null && (lines.length !== 1 || lines[0] === "") ? [`the title file ${input.titleFile} must hold one non-empty line`] : []),
    ...(body === null ? [`the body file ${input.bodyFile} cannot be read`] : []),
    ...(body !== null && body.trim() === "" ? [`the body file ${input.bodyFile} is empty`] : []),
  ];
  if (problems.length === 0) return lines[0] ?? "";
  const detail = `The change request was not opened: ${problems.join("; ")}.`;
  return refuse("invalid-input", detail, spineRemedy(detail, "Write a one-line title file and a non-empty body file",
    argv, stdin));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readErrandRequest(source: string | undefined, input: ChangeRequestOpenCliInput): Promise<ErrandRequest | undefined> {
  if (source === undefined) return undefined;
  const text = await defaultReviewHandlerBoundary().readText(source).catch(() => "null");
  const parsed = StandardReviewPolicyCommandRequestSchema.safeParse(parseJson(text));
  if (parsed.success && parsed.data.target.headSha === input.headSha) return parsed.data;
  const detail = parsed.success ? `The Errand's review request targets ${parsed.data.target.headSha}, not ${input.headSha}.`
    : "The Errand's review request is not a standard-review request.";
  return refuse("invalid-input", detail, spineRemedy(detail,
    "Pass the Errand's current review request, as given to arc review resolve, on stdin", openArgv(input, true)));
}

async function readVehicle(bound: Bound, input: ChangeRequestOpenCliInput, request: ErrandRequest | undefined): Promise<Vehicle> {
  const [live, { branch, headSha: head }] = await Promise.all([readLocalReviewLiveContext(bound), readReviewLaunchHead(bound)]);
  if (branch !== input.headRef || head !== input.headSha) {
    const detail = `The checkout is on ${branch} at ${head}, not ${input.headRef} at ${input.headSha}.`;
    refuse("invalid-input", detail, spineRemedy(detail, `Run the verb from the checkout of ${input.headRef} at that head`,
      openArgv(input, request !== undefined), request));
  }
  if (live.errandRecord !== undefined) {
    if (request !== undefined) return { kind: "errand", request };
    const detail = "An Errand's change request opens with the Errand's review request.";
    return refuse("invalid-input", detail, spineRemedy(detail,
      "Pass the review request given to arc review resolve on stdin", openArgv(input, true)));
  }
  const owner = live.workItem;
  if (owner === undefined || await readLiveReviewVehicle(bound.store, owner) !== "singleton") {
    const detail = `The checkout of ${branch} holds neither an Errand nor a singleton design unit.`;
    refuse("vehicle-unsupported", detail, owner === undefined
      ? spineRemedy(detail, "Run the verb from the checkout of the Errand or design unit, or open an Errand for the change",
        ["arc", "errand", "open", "--help"])
      : spineRemedy(detail, "Open a stack member's request through its delivery publication instead",
        ["arc", "delivery", "publish", "--help"]));
  }
  return { kind: "singleton", owner };
}

async function readErrandClosure(bound: Bound, request: ErrandRequest): Promise<ChangeRequestOpenClosure> {
  const result = await resolveErrandActClosure({ ...bound, ...resolveReviewInvocation(bound, request) },
    { ...request, errandAct: "push" }, "push");
  const blocker = result.closure.blockers[0];
  if (result.state === "closure-open" || blocker !== undefined) {
    return { kind: "open", closure: result.closure, remedy: blocker?.remedy ?? "Finish the review the closure names." };
  }
  const deferred = "deferredSources" in result && Array.isArray(result.deferredSources) ? result.deferredSources : undefined;
  return { kind: "ready", closure: result.closure, ...(deferred === undefined ? {} : { reservedSources: deferred }) };
}

/** the singleton's publication claim at this head, or its stop naming the publication still owed */
async function readSingletonPublication(bound: Bound, owner: OwnerIdentity, input: ChangeRequestOpenCliInput) {
  const { boundary } = await readStoredSubmissionBoundaryVersioned(bound.cwd, owner.name, { store: bound.store, owner });
  if (boundary?.schemaVersion !== 3 || boundary.locus !== "publication-claimed" || boundary.headSha !== input.headSha) {
    const ready = boundary?.schemaVersion === 3 && boundary.locus === "publication-ready" && boundary.headSha === input.headSha;
    const detail = `Design unit ${owner.name} is not published at ${input.headSha}.`;
    refuse("publication-owed", detail, spineRemedy(detail, ready ? "Publish it" : "Settle its pre-publication review at this head",
      ready ? ["arc", "publish", owner.name] : ["arc", "review", "pre-publication", owner.name]),
    spineRemedy("Once it is published at this head, the verb opens its request.", "Run the verb again", openArgv(input, false)));
  }
  return boundary;
}

async function readSingletonClosure(bound: Bound, owner: OwnerIdentity, input: ChangeRequestOpenCliInput,
  readObservedBaseTip: () => Promise<string>): Promise<ChangeRequestOpenClosure> {
  const boundary = await readSingletonPublication(bound, owner, input);
  const reservation = boundary.reservation;
  const closure = await readSingletonLandingClosure({ ...bound, owner, repositoryId: await bound.projectId(), workUnit: owner.name,
    act: "publish", expectedHeadSha: input.headSha, readObservedBaseTip,
    hostedReservationHead: reservation?.target.kind === "pinned-head" ? reservation.target.headSha : undefined });
  const blocker = closure.blockers[0];
  if (blocker !== undefined) return { kind: "open", closure, remedy: blocker.remedy };
  const reservedSources = reservation?.sources ?? closure.owedOnPullRequest?.sources;
  return { kind: "ready", closure, ...(reservedSources === undefined ? {} : { reservedSources }) };
}

function followUp(vehicle: Vehicle) {
  return (targetRef: ChangeRequestTargetRef, candidate: ChangeRequestCandidate, reservedSources?: readonly string[]): SpineRemedy => {
    const invariant = `Pull request #${candidate.number} is open at ${targetRef.headSha}.`;
    const source = reservedSources?.[0];
    if (vehicle.kind === "singleton") {
      return spineRemedy(invariant, "Read its review status and submit the returned review-hosted-request action unchanged",
        ["arc", "review", "status", "--target", JSON.stringify(targetRef), ...(source === undefined ? [] : ["--source", source])]);
    }
    const { errandAct: _act, ...request } = requireErrandActReview(vehicle.request);
    void _act;
    const target = { ...request.target, pullRequest: candidate.number };
    return spineRemedy(invariant, "Resolve the Errand's review on the opened pull request and submit a ready / hosted-request "
      + "action unchanged", ["arc", "review", "resolve", "-"], { ...request, target,
      ...(request.scopeSelection === undefined ? {} : { scopeSelection: { ...request.scopeSelection, target } }),
      ...(source === undefined ? {} : { invocation: { mode: "force", sourceId: source } }) });
  };
}

async function workflowPush(bound: Bound): Promise<ChangeRequestOpenRequest["push"]> {
  const [push, optedIn] = await Promise.all([resolvePushInterlock(bound), resolveReleaseOptedIn(bound)]);
  const { workflowPush: route } = resolveReleaseRouting({ pushInterlock: push.value, releaseOptedIn: optedIn.value === "true",
    commitInterlock: "manual" });
  return { route, requiresApproval: push.value !== "on-workflow" };
}

async function openFromCheckout(root: string, input: ChangeRequestOpenCliInput, exec: GitExec, commandReads: ReviewCommandReads):
  Promise<ChangeRequestOpenResult> {
  const request = await readErrandRequest(input.input, input);
  const argv = openArgv(input, request !== undefined);
  const title = await readComposition(input, argv, request);
  await requireReviewRepository(exec, root);
  const bound: Bound = { ...createReviewInvocationResolver(exec, { commandReads })(root), cwd: root };
  const { settings, warnings } = await readConfigSettings(root);
  if (warnings.length > 0) {
    const detail = warnings.join("; ");
    refuse("invalid-input", detail, spineRemedy(detail, "Repair the ARC configuration", argv, request));
  }
  const vehicle = await readVehicle(bound, input, request);
  const baseRef = settings["branch.base"];
  const readBaseTip = observeReviewBaseTip({ ...bound, baseRef: baseRef.trim() });
  const resolution = createGhChangeRequestResolutionPort(bound.exec, root);
  const [repository, push] = await Promise.all([resolution.resolveRepository(), workflowPush(bound)]);
  const { markReady, ...writes } = createGhChangeRequestOpenWrites(bound.exec, root, { repository, baseRef, headRef: input.headRef,
    title, bodyFile: input.bodyFile });
  return openChangeRequest({ headRef: input.headRef, headSha: input.headSha, sources: input.source, argv, stdin: request, push,
    followUp: followUp(vehicle) }, {
    ...writes,
    resolve: requireRemote => resolveChangeRequest({ headRef: input.headRef, headSha: input.headSha, baseRef, requireRemote },
      { ...resolution, resolveRepository: () => Promise.resolve(repository) }),
    readClosure: () => vehicle.kind === "errand" ? readErrandClosure(bound, vehicle.request) : readSingletonClosure(bound, vehicle.owner, input, readBaseTip),
    // a singleton's publication puts its request before people, so a draft it reuses is marked ready
    ...(vehicle.kind === "singleton"
      ? { requirePublished: async () => { await readSingletonPublication(bound, vehicle.owner, input); }, markReady } : {}),
    readMergeLock: () => resolveMergeLock({ schemaVersion: 1, treeRoot: root }, { readMergeLock: readMergeLockSetting }),
  });
}

function failure(error: unknown, input: ChangeRequestOpenCliInput): ChangeRequestOpenResult {
  if (error instanceof OpenRefusal) return error.result;
  const detail = error instanceof Error ? error.message : String(error);
  const remedy = typeof error === "object" && error !== null && "remedy" in error
    && typeof (error as { remedy?: { text?: unknown } }).remedy?.text === "string"
    ? (error as { remedy: { text: string } }).remedy.text : "Repair what the detail names";
  return blockedOpen(null, "host-failure", detail, spineRemedy(detail, remedy, openArgv(input, input.input !== undefined)));
}

/**
 * Open, reopen, reuse, or report the change request for one exact head.
 *
 * @param source - The Errand's review request file, or - for stdin; a design unit passes none.
 * @param options - The exact head, the title and body files, and any carried sources.
 * @param interaction - The command's interaction context.
 */
export async function handleReviewChangeRequestOpen(source: string | undefined, options: ReviewChangeRequestOpenOptions,
  interaction?: InteractionContext): Promise<void> {
  const write = (result: ChangeRequestOpenResult, code: number) => {
    writeCommandResult(`${JSON.stringify(ChangeRequestOpenResultSchema.parse(result))}\n`);
    if (code !== 0) process.exitCode = code;
  };
  // the output option belongs to the command's output scope, not to the verb's input
  const { headRef, headSha, titleFile, bodyFile, source: sources } = options;
  const parsed = ChangeRequestOpenCliInputSchema.safeParse({ headRef, headSha, titleFile, bodyFile,
    ...(sources === undefined ? {} : { source: sources }), ...(source === undefined ? {} : { input: source }) });
  if (!parsed.success) {
    const detail = parsed.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    write(blockedOpen(null, "invalid-input", detail, spineRemedy("Opening a change request requires an exact branch, head and "
      + "both files.", "Review command usage", ["arc", "review", "change-request", "open", "--help"])), 64);
    return;
  }
  const cwd = process.cwd();
  const root = resolveArcRoot(cwd);
  if (root === null) {
    const detail = "Opening a change request must run inside an ARC project.";
    write(blockedOpen(null, "invalid-input", detail, spineRemedy(detail, "Run it from the project's checkout",
      openArgv(parsed.data, false))), 1);
    return;
  }
  const exec = createGitExec(interaction?.subprocess);
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(exec);
  const input = { ...parsed.data, bodyFile: resolve(cwd, parsed.data.bodyFile) };
  const result = await commandReads.run(() => openFromCheckout(root, input, exec, commandReads))
    .catch((error: unknown) => failure(error, input));
  write(result, result.state === "blocked" || result.state === "closure-open" ? 1 : 0);
}
