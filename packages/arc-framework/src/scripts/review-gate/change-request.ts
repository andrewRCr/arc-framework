/** Exact-head change-request resolution independent of the invoking checkout's ref freshness. */

import { z } from "zod";

import { SpineRemedySchema, spineRemedy, type SpineRemedy } from "../integration/spine-refusal.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";

export const ChangeRequestCandidateSchema = z.object({
  number: z.number().int().positive(),
  url: z.url(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  baseRefName: z.string().min(1),
  headRefName: z.string().min(1),
  headRefOid: GitObjectIdSchema,
}).strict();

export type ChangeRequestCandidate = z.infer<typeof ChangeRequestCandidateSchema>;

export interface ChangeRequestResolutionPort {
  resolveRepository(): Promise<string>;
  readHeadRef(headRef: string): Promise<{ local: string | null; remote: string | null }>;
  listByHead(repository: string, headRef: string): Promise<readonly ChangeRequestCandidate[]>;
  searchByHeadSha(repository: string, headSha: string): Promise<readonly ChangeRequestCandidate[]>;
  /** Whether local history shows `ancestor` behind `descendant`; false when either commit is absent locally. */
  isAncestor(ancestor: string, descendant: string): Promise<boolean>;
}

/** a request as the host lists it, with whether its head is in another repository than the one it was asked about */
export interface ListedChangeRequest extends ChangeRequestCandidate { readonly isCrossRepository: boolean }

/**
 * the observations of a command that takes a request as its branch's own, or opens one. a branch's name alone doesn't say
 * whose it is, since a fork can have one of the same name. a command that only reads a request may be after a fork's
 */
export interface OwnChangeRequestResolutionPort extends ChangeRequestResolutionPort {
  listByHead(repository: string, headRef: string): Promise<readonly ListedChangeRequest[]>;
  searchByHeadSha(repository: string, headSha: string): Promise<readonly ListedChangeRequest[]>;
}

type HeadRefs = Awaited<ReturnType<ChangeRequestResolutionPort["readHeadRef"]>>;

/** the branch and request observations needed by a local reader */
export interface LocalChangeRequestResolutionPort extends ChangeRequestResolutionPort {
  confirmLocalCandidate(repository: string, candidate: ChangeRequestCandidate): Promise<boolean>;
}

/** a branch head available for a local read, with any observed ancestor it advances */
export interface LocalHeadAdvance {
  readonly target: ChangeRequestTargetRef;
  readonly ancestorSha: string | null;
  readonly candidate: ChangeRequestCandidate | null;
}

export const ChangeRequestMergeCoordinatesSchema = z.strictObject({
  repository: z.string().trim().min(1),
  changeRequest: z.number().int().positive(),
  baseRef: z.string().trim().min(1),
  base: GitObjectIdSchema,
  head: GitObjectIdSchema,
});
export type ChangeRequestMergeCoordinates = z.infer<typeof ChangeRequestMergeCoordinatesSchema>;

const MergeObservationCoordinatesShape = ChangeRequestMergeCoordinatesSchema.shape;
const MergeObservationEvidenceShape = { evidenceRef: z.string().trim().min(1).optional() };

/** A host admission refusal that another observation of the same coordinates cannot change. */
export const HostAdmissionRefusalConditionSchema = z.enum(["head-moved", "base-ref-mismatch", "not-mergeable"]);
export type HostAdmissionRefusalCondition = z.infer<typeof HostAdmissionRefusalConditionSchema>;

/** Provider-neutral, exact-coordinate host admission observation. */
export const ChangeRequestMergeObservationSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...MergeObservationCoordinatesShape,
    ...MergeObservationEvidenceShape,
    state: z.literal("mergeable"),
  }),
  z.strictObject({
    ...MergeObservationCoordinatesShape,
    ...MergeObservationEvidenceShape,
    state: z.literal("base-currentness-required"),
    detail: z.string().trim().min(1),
  }),
  z.strictObject({
    ...MergeObservationCoordinatesShape,
    ...MergeObservationEvidenceShape,
    state: z.literal("refused"),
    detail: z.string().trim().min(1),
    condition: HostAdmissionRefusalConditionSchema.optional(),
  }),
  z.strictObject({
    ...MergeObservationCoordinatesShape,
    ...MergeObservationEvidenceShape,
    state: z.literal("unresolved"),
    detail: z.string().trim().min(1),
    condition: z.literal("stale-base-test-merge").optional(),
  }),
]);
export type ChangeRequestMergeObservation = z.infer<typeof ChangeRequestMergeObservationSchema>;

const HOST_ADMISSION_REFUSAL_CORRECTIONS: Record<HostAdmissionRefusalCondition, string> = {
  "head-moved": "Publish the approved head to the change request, or recompose over the head it now carries",
  "base-ref-mismatch": "Retarget the change request to the approved base branch",
  "not-mergeable": "Reconcile the branch with its current base and resolve the conflicts the host reports",
};

/**
 * Name the correction a typed host admission refusal asks for.
 *
 * @param admission - The normalized host admission observation.
 * @returns The refusal condition's correction, or `null` when the observation carries no typed condition.
 */
export function hostAdmissionRefusalCorrection(admission: ChangeRequestMergeObservation): string | null {
  return admission.state === "refused" && admission.condition !== undefined
    ? HOST_ADMISSION_REFUSAL_CORRECTIONS[admission.condition]
    : null;
}

export interface ChangeRequestMergeObservationPort {
  observe(
    coordinates: ChangeRequestMergeCoordinates,
    options?: { signal?: AbortSignal; baseContained?: boolean },
  ): Promise<unknown>;
}

function unresolvedMergeObservation(
  coordinates: ChangeRequestMergeCoordinates,
  detail: string,
): ChangeRequestMergeObservation {
  return { ...coordinates, state: "unresolved", detail };
}

/** Normalize one adapter observation to the provider-neutral exact-coordinate contract. */
export async function observeChangeRequestMergeAdmission(
  input: ChangeRequestMergeCoordinates,
  port: ChangeRequestMergeObservationPort,
  options?: { signal?: AbortSignal; baseContained?: boolean },
): Promise<ChangeRequestMergeObservation> {
  const coordinates = ChangeRequestMergeCoordinatesSchema.parse(input);
  let observed: unknown;
  try {
    observed = await port.observe(coordinates, options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const detail = message.replace(/\s+/gu, " ").trim().slice(0, 1_024);
    return unresolvedMergeObservation(
      coordinates,
      detail === "" ? "Host admission observation failed." : `Host admission observation failed: ${detail}`,
    );
  }
  const parsed = ChangeRequestMergeObservationSchema.safeParse(observed);
  if (!parsed.success) {
    return unresolvedMergeObservation(
      coordinates,
      "Host admission evidence was malformed or unavailable.",
    );
  }
  const value = parsed.data;
  if (
    value.repository !== coordinates.repository
    || value.changeRequest !== coordinates.changeRequest
    || value.baseRef !== coordinates.baseRef
    || value.base !== coordinates.base
    || value.head !== coordinates.head
  ) {
    return unresolvedMergeObservation(
      coordinates,
      "Host admission evidence did not match the requested coordinates.",
    );
  }
  return value;
}

export const ChangeRequestResolveCliInputSchema = z.object({
  headRef: z.string().trim().min(1),
  headSha: GitObjectIdSchema,
  requireRemote: z.boolean().optional(),
}).strict();

export const ChangeRequestResolveInputSchema = ChangeRequestResolveCliInputSchema.extend({
  baseRef: z.string().trim().min(1),
  acceptableBaseRefs: z.array(z.string().trim().min(1)).readonly().optional(),
}).strict();
export type ChangeRequestResolveInput = z.infer<typeof ChangeRequestResolveInputSchema>;

export const ChangeRequestTargetRefSchema = z.strictObject({
  repository: z.string().trim().min(1),
  headRef: z.string().trim().min(1),
  headSha: GitObjectIdSchema,
});
export type ChangeRequestTargetRef = z.infer<typeof ChangeRequestTargetRefSchema>;

/** the opening verb's command line; files a caller composes appear as placeholders */
export function changeRequestOpenArgv(input: { headRef: string; headSha: string; titleFile?: string; bodyFile?: string;
  sources?: readonly string[]; withRequest?: boolean }): string[] {
  return ["arc", "review", "change-request", "open", "--head-ref", input.headRef, "--head-sha", input.headSha,
    "--title-file", input.titleFile ?? "<title-file>", "--body-file", input.bodyFile ?? "<body-file>",
    ...(input.sources ?? []).flatMap(source => ["--source", source]), ...(input.withRequest === true ? ["-"] : [])];
}

/** name the opening verb as a route's continuation, with the request an Errand passes on stdin */
export function changeRequestOpenContinuation(invariant: string,
  input: { headRef: string; headSha: string; sources?: readonly string[] }, stdin?: unknown): SpineRemedy {
  return spineRemedy(invariant, "Write the pull request's one-line title file and body file, then open it",
    changeRequestOpenArgv({ ...input, withRequest: stdin !== undefined }), stdin);
}

const ChangeRequestResultBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-change-request-resolve"),
  targetRef: ChangeRequestTargetRefSchema,
};

export const ChangeRequestResolveResultSchema = z.union([
  z.strictObject({ ...ChangeRequestResultBaseShape, state: z.literal("none"), nextAction: z.literal("create-change-request"),
    continuation: SpineRemedySchema }),
  z.strictObject({ ...ChangeRequestResultBaseShape, state: z.literal("open"), nextAction: z.literal("reuse-change-request"), candidate: ChangeRequestCandidateSchema }),
  z.strictObject({ ...ChangeRequestResultBaseShape, state: z.literal("merged-at-head"), nextAction: z.literal("complete"), candidate: ChangeRequestCandidateSchema }),
  z.strictObject({ ...ChangeRequestResultBaseShape, state: z.literal("merged-stale-head"), nextAction: z.literal("reconcile-head"), candidate: ChangeRequestCandidateSchema }),
  z.strictObject({ ...ChangeRequestResultBaseShape, state: z.literal("closed-unmerged"), nextAction: z.literal("reopen-change-request"),
    candidate: ChangeRequestCandidateSchema, continuation: SpineRemedySchema }),
  z.strictObject({
    ...ChangeRequestResultBaseShape,
    state: z.literal("ambiguous"),
    nextAction: z.literal("stop"),
    candidates: z.array(ChangeRequestCandidateSchema),
    /**
     * The requested head descends from the open request's head and the remote tip: the request lags only a newer head
     * that is unpushed or not yet seen by the host.
     */
    headAhead: z.literal(true).optional(),
    /** The remote already carries the requested head while the host still reports its ancestor. */
    headPublished: z.literal(true).optional(),
    remedy: SpineRemedySchema.optional(),
  }),
  z.strictObject({
    schemaVersion: z.literal(1),
    mode: z.literal("review-change-request-resolve"),
    targetRef: ChangeRequestTargetRefSchema.nullable(),
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.enum(["head-mismatch", "base-mismatch", "host-failure", "invalid-input"]),
    detail: z.string().trim().min(1),
    remedy: SpineRemedySchema.optional(),
  }),
]);
export type ChangeRequestResolveResult = z.infer<typeof ChangeRequestResolveResultSchema>;

async function lagsOnlyNewerHead(
  port: ChangeRequestResolutionPort,
  requestHead: string,
  remoteHead: string | null,
  headSha: string,
): Promise<boolean> {
  if (remoteHead === null || !(await port.isAncestor(requestHead, headSha))) return false;
  return remoteHead === requestHead || await port.isAncestor(remoteHead, headSha);
}

async function classifyCandidates(
  targetRef: ChangeRequestTargetRef,
  candidates: readonly ChangeRequestCandidate[],
  baseRef: string,
  acceptableBaseRefs: readonly string[],
  observed: { port: ChangeRequestResolutionPort; remoteHead: string | null },
): Promise<ChangeRequestResolveResult> {
  const base = { schemaVersion: 1, mode: "review-change-request-resolve", targetRef } as const;
  const acceptedBases = new Set([baseRef, ...acceptableBaseRefs]);
  const matching = candidates.filter((candidate) => acceptedBases.has(candidate.baseRefName));
  if (candidates.length > 0 && matching.length === 0) {
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "base-mismatch",
      detail: `The visible change request targets a different base than ${baseRef}.`,
    };
  }
  if (matching.length === 0) {
    return { ...base, state: "none", nextAction: "create-change-request",
      continuation: changeRequestOpenContinuation("No change request carries this head.", targetRef) };
  }
  if (matching.length !== 1) return { ...base, state: "ambiguous", nextAction: "stop", candidates: matching };
  const candidate = matching[0];
  if (candidate === undefined) return { ...base, state: "ambiguous", nextAction: "stop", candidates: matching };
  if (candidate.state === "OPEN" && candidate.headRefOid === targetRef.headSha) {
    return { ...base, state: "open", nextAction: "reuse-change-request", candidate };
  }
  if (candidate.state === "MERGED" && candidate.headRefOid === targetRef.headSha) {
    return { ...base, state: "merged-at-head", nextAction: "complete", candidate };
  }
  if (candidate.state === "MERGED") {
    return { ...base, state: "merged-stale-head", nextAction: "reconcile-head", candidate };
  }
  if (candidate.state === "CLOSED") {
    return { ...base, state: "closed-unmerged", nextAction: "reopen-change-request", candidate,
      continuation: changeRequestOpenContinuation(`Pull request #${candidate.number} is closed and unmerged.`, targetRef) };
  }
  const headAhead = await lagsOnlyNewerHead(
    observed.port,
    candidate.headRefOid,
    observed.remoteHead,
    targetRef.headSha,
  );
  const headPublished = headAhead && observed.remoteHead === targetRef.headSha;
  return {
    ...base,
    state: "ambiguous",
    nextAction: "stop",
    candidates: matching,
    ...(headAhead ? { headAhead: true as const } : {}),
    ...(headPublished ? { headPublished: true as const } : {}),
    remedy: openHeadRemedy(targetRef, headPublished),
  };
}

function openHeadRemedy(targetRef: ChangeRequestTargetRef, headPublished: boolean): z.infer<typeof SpineRemedySchema> {
  return spineRemedy(
    headPublished ? "The open change request still shows an ancestor of the pushed head."
      : "An open change request exists at a different head.",
    headPublished ? "Wait for the host to observe the pushed head, then re-run exact-head resolution"
      : "Push the target branch, then re-run exact-head resolution",
    ["arc", "review", "change-request", "resolve", "--head-ref", targetRef.headRef, "--head-sha", targetRef.headSha],
  );
}

/** Resolve host change-request state for one exact proposed head. */
export async function resolveChangeRequest(
  input: ChangeRequestResolveInput,
  port: ChangeRequestResolutionPort,
): Promise<ChangeRequestResolveResult> {
  const request = ChangeRequestResolveInputSchema.parse(input);
  let targetRef: ChangeRequestTargetRef | null = null;
  try {
    const repository = await port.resolveRepository();
    targetRef = ChangeRequestTargetRefSchema.parse({
      repository,
      headRef: request.headRef,
      headSha: request.headSha,
    });
    const refs = await port.readHeadRef(request.headRef);
    if (request.requireRemote === true && refs.remote !== request.headSha) {
      return {
        schemaVersion: 1,
        mode: "review-change-request-resolve",
        targetRef,
        state: "blocked",
        nextAction: "stop",
        reason: "head-mismatch",
        detail: "The remote branch ref does not match the exact head required for change-request creation.",
      };
    }
    const visibleRefs = [refs.local, refs.remote].filter((oid): oid is string => oid !== null);
    if (refs.remote !== null && !visibleRefs.includes(request.headSha)) {
      return {
        schemaVersion: 1,
        mode: "review-change-request-resolve",
        targetRef,
        state: "blocked",
        nextAction: "stop",
        reason: "head-mismatch",
        detail: "The supplied head matches neither the local nor remote branch ref.",
      };
    }
    const byRef = await port.listByHead(repository, request.headRef);
    const acceptableBaseRefs = request.acceptableBaseRefs ?? [];
    const observed = { port, remoteHead: refs.remote };
    if (byRef.length !== 0) {
      return await classifyCandidates(targetRef, byRef, request.baseRef, acceptableBaseRefs, observed);
    }
    const bySha = await port.searchByHeadSha(repository, request.headSha);
    return await classifyCandidates(
      targetRef,
      bySha.filter(candidate => candidate.headRefName === request.headRef
        || (refs.local === null && refs.remote === null && candidate.state === "MERGED"
          && candidate.headRefOid === request.headSha)),
      request.baseRef,
      acceptableBaseRefs,
      observed,
    );
  } catch (error) {
    return {
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      targetRef,
      state: "blocked",
      nextAction: "stop",
      reason: "host-failure",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/** what the host shows for a branch: its own request, and each one from another repository that stands beside it */
export interface OwnRequestResolution {
  readonly resolution: ChangeRequestResolveResult;
  /** the requests from a branch of the same name elsewhere, into a base this change goes to. none is ever the branch's own */
  readonly others: readonly ChangeRequestCandidate[];
}

/**
 * resolve the request that a branch of this repository opened. where a request from another repository has the same branch
 * name and goes to the same base, the head can't choose between them, whatever state that one is in
 */
export async function resolveOwnChangeRequest(input: ChangeRequestResolveInput, port: OwnChangeRequestResolutionPort): Promise<OwnRequestResolution> {
  const seen = new Map<number, ListedChangeRequest>();
  const keepOwn = (listed: readonly ListedChangeRequest[]): ChangeRequestCandidate[] => {
    for (const each of listed) seen.set(each.number, each);
    return listOwn(listed);
  };
  const resolution = await resolveChangeRequest(input, { ...port,
    listByHead: async (repository, headRef) => keepOwn(await port.listByHead(repository, headRef)),
    searchByHeadSha: async (repository, headSha) => keepOwn(await port.searchByHeadSha(repository, headSha)) });
  const bases = [input.baseRef, ...input.acceptableBaseRefs ?? []];
  const beside = [...seen.values()].filter(({ headRefName, baseRefName }) => headRefName === input.headRef && bases.includes(baseRefName));
  const others = beside.filter(({ isCrossRepository }) => isCrossRepository).map(withoutOrigin), { targetRef } = resolution;
  // a listing that failed halfway says nothing of the whole
  if (others.length === 0 || targetRef === null || (resolution.state === "blocked" && resolution.reason === "host-failure")) return { resolution, others: [] };
  return { others, resolution: { schemaVersion: 1, mode: "review-change-request-resolve", targetRef, state: "ambiguous", nextAction: "stop",
    candidates: beside.map(withoutOrigin) } };
}

/**
 * the same observations, with no request that came from another repository. it is for a command that has its request's number:
 * a fork's is then none of its requests, under any number, and one beside its own keeps nothing from being told apart
 */
export function onlyOwnRequests(port: OwnChangeRequestResolutionPort): ChangeRequestResolutionPort {
  return { ...port, listByHead: async (repository, headRef) => listOwn(await port.listByHead(repository, headRef)),
    searchByHeadSha: async (repository, headSha) => listOwn(await port.searchByHeadSha(repository, headSha)) };
}

function listOwn(listed: readonly ListedChangeRequest[]): ChangeRequestCandidate[] { return listed.filter(({ isCrossRepository }) => !isCrossRepository).map(withoutOrigin); }

function withoutOrigin({ isCrossRepository, ...candidate }: ListedChangeRequest): ChangeRequestCandidate {
  void isCrossRepository;
  return candidate;
}

type LocalRequestResolution = {
  readonly resolution: ChangeRequestResolveResult;
  readonly refs: HeadRefs | null;
  readonly advance?: LocalHeadAdvance;
  readonly detail?: string;
};

/** reuse exact resolution facts to bind a local read at an unpublished or advanced head */
export async function resolveLocalChangeRequest(
  input: Omit<ChangeRequestResolveInput, "requireRemote">,
  port: LocalChangeRequestResolutionPort,
): Promise<LocalRequestResolution> {
  const observed: { refs: HeadRefs | null } = { refs: null };
  const resolution = await resolveChangeRequest(input, { ...port, readHeadRef: async (headRef) => {
    observed.refs = await port.readHeadRef(headRef);
    return observed.refs;
  } });
  const refs = observed.refs;
  const result = { resolution, refs };
  if (refs === null || resolution.targetRef === null || input.headSha !== refs.local) return result;
  const candidate = localOpenCandidate(resolution);
  const hostHead = candidate?.headRefOid;
  const ancestorSha = refs.remote === input.headSha ? hostHead : refs.remote ?? hostHead;
  if (ancestorSha === undefined || ancestorSha === input.headSha) {
    return resolution.state === "none"
      ? { ...result, advance: { target: resolution.targetRef, ancestorSha: null, candidate: null } }
      : result;
  }
  if (resolution.state === "blocked") {
    return { ...result, detail: `${resolution.detail} Restore the matching branch and change request, then retry.` };
  }
  try {
    return { ...result, ...await proveLocalHeadAdvance(port, resolution.targetRef, resolution, ancestorSha, candidate) };
  } catch (error) {
    return { ...result, detail: error instanceof Error ? error.message : String(error) };
  }
}

function localOpenCandidate(resolution: ChangeRequestResolveResult): ChangeRequestCandidate | null {
  if (resolution.state === "open") return resolution.candidate;
  if (resolution.state !== "ambiguous" || resolution.candidates.length !== 1) return null;
  const candidate = resolution.candidates[0];
  return candidate?.state === "OPEN" ? candidate : null;
}

async function proveLocalHeadAdvance(
  port: LocalChangeRequestResolutionPort,
  target: ChangeRequestTargetRef,
  resolution: ChangeRequestResolveResult,
  ancestorSha: string,
  candidate: ChangeRequestCandidate | null,
): Promise<Pick<LocalRequestResolution, "advance" | "detail">> {
  if (!await port.isAncestor(ancestorSha, target.headSha)) {
    return { detail: `The local head does not descend from the observed branch or pull request head ${ancestorSha}. Fetch and reconcile the branch, then retry.` };
  }
  if (candidate === null && resolution.state !== "none") return {};
  if (candidate !== null && (candidate.headRefName !== target.headRef
    || !await port.confirmLocalCandidate(target.repository, candidate))) {
    return { detail: "The open pull request does not match the repository, branch, base and head observed for the local read. Restore the matching request or refresh its coordinates, then retry." };
  }
  const requestHead = candidate?.headRefOid;
  if (requestHead !== undefined && requestHead !== ancestorSha && requestHead !== target.headSha
    && !await port.isAncestor(requestHead, target.headSha)) {
    return { detail: `The local head does not descend from pull request head ${requestHead}. Fetch and reconcile the branch, then retry.` };
  }
  return { advance: { target, ancestorSha, candidate } };
}
