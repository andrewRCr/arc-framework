/** read closure from the exact owner's launched review history */
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { readLiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { readConfirmedLocalResults } from "../../../lib/store/kinds/review/launch/local-confirmation.js";
import { readLatestReviewStartingPoint } from "../../../lib/store/kinds/review/launch/starting-point.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { compareReviewToHead } from "../../../lib/git/review-comparison.js";
import { orderedReviewDifference } from "../../../lib/git/review-read-input.js";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { readAncestry } from "../../../lib/work-unit/git-decomposition-object-readers.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import type { NativeReviewFactPorts, ReviewOutcomePort } from "../core/ports.js";
import { createReviewResponsePort } from "../../../lib/store/kinds/review/evidence-root-selection/responses.js";
import type { ReviewEvidence } from "../../../lib/store/kinds/review/evidence/schema.js";
import { countVerifiedMaterialFindings } from "../core/review-convergence.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import { launchOwedReadAt, type ReviewClosure } from "../review-closure-schema.js";
import { listAdversarialPasses } from "./adversarial-record-command.js";
import { createReviewCompositionContext } from "./composition-context.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { readPendingCodeLooks } from "./review-closure-pending.js";
import { readOwedReviewSources } from "./review-launch-routing.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import type { ReviewIntegrationBoundary } from "../../../lib/store/kinds/review/integration-boundary/schema.js";
import { nativeBoundaryTerminusReference, resolveNativeReviewTerminus } from "./native-terminus.js";
import { readAcceptedStopComparison, readAttestedLocalFailure } from "./accepted-stop-policy.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import {
  readStoppedCriteriaReads, readStoppedReviewLaunches, readStopsWithFixWithdrawals, stopNamesCodeFixSet, withdrawnCriteriaFixes, type AcceptedStopChoice,
} from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { laneSubjectOwnerMatches } from "../core/lane-admission.js";
import { laterReadRemedy, REVIEW_SOURCE_CAPABILITIES, runnableReviewSources, runsOnlyOnPullRequest, selectLaterReviewSource, type LaterReviewSource }
  from "../policy/review-source-eligibility.js";
import { compareStandingReviewEvidence } from "./standing-review-comparison.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { owesCriteriaMarks } from "./landing-reads.js";
import { criteriaStandSince, firstCriteriaReadOrSkip, isCriteriaWalkLaunch, readFixOnlyCriteriaReads } from "./review-launch-amendment.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";
import { OWED_COMPLETE_PASS_REMEDY, owedCompletePassTerms } from "./owed-complete-pass.js";

type CriteriaLaunch = Extract<ReviewLaunch, { artifacts: unknown }>;

function isCriteriaRead(launch: ReviewLaunch): launch is CriteriaLaunch {
  return "criteriaRead" in launch && launch.criteriaRead !== undefined;
}

function unfinishedCriteriaReads(launches: readonly CriteriaLaunch[], completed: ReadonlySet<string>,
  fixOnly: readonly CriteriaLaunch[]): ReviewClosure["blockers"] {
  const replaced = new Set<string>();
  const seen = new Set<string>();
  for (const launch of [...launches].reverse()) {
    const scope = JSON.stringify([launch.artifacts, launch.criteriaRead?.fixesOf]);
    if (seen.has(scope)) replaced.add(launch.id);
    seen.add(scope);
  }
  return launches.filter(launch => !completed.has(launch.id) && !replaced.has(launch.id)).map(launch => ({
    kind: "criteria-read-unfinished",
    launchId: launch.id,
    headSha: launch.binding.singleton.headSha,
    remedy: "Run the criteria read this launch admitted if it has not run, then return its result before publication "
      + `or record it after.${fixOnly.includes(launch) ? declineRemedy(launch) : ""}`,
  }));
}

/** the way past a read the Owner declines, where a stop can name the launch's fixes on its own */
function declineRemedy({ fixRoundApproval, criteriaFixWitness, postPublicationFixes }: CriteriaLaunch): string {
  if (fixRoundApproval !== undefined || criteriaFixWitness !== undefined || postPublicationFixes === undefined) return "";
  const terms = JSON.stringify({ fixes: [], withdrawals: [], unaskedFixes: postPublicationFixes.map(({ fixId }) => fixId) });
  return ` Where the Owner declines it and no finding asked for the fix, offer a stop that names the fix with arc review stop -, as terms ${terms}.`;
}

type ClosureOwner = { store: Store; owner: OwnerIdentity; repositoryId: string };
type ClosureInput = ClosureOwner & Pick<ReviewInvocationInput, "cwd" | "exec" | "reads"> &
  { readHead?: () => Promise<string>; observedHeadSha?: string; expectedHeadSha?: string; baseTipSha?: string;
    /** the command's own observation of the base tip, where it makes one; otherwise the last fetched tip */
    readObservedBaseTip?: () => Promise<string>;
    act?: "publish" | "merge"; ownerAccepted?: boolean;
    expectsCodeRead?: boolean; readOnly?: boolean; compareForSelection?: boolean;
    /** report a read still running at an earlier head as dropped, as an act drops it, and record nothing */
    dropsEarlierReads?: boolean;
    /** the code reads an Errand's push leaves to the pull request: its first, and each one after it once a request is open */
    readsAfterPublication?: { first: boolean; later: boolean };
    hasPullRequest?: boolean; localCodeReaderUnavailable?: true;
    hostedReservationHead?: string;
    stopComparison?: Awaited<ReturnType<typeof readAcceptedStopComparison>> };
type CriteriaPasses = Awaited<ReturnType<typeof listAdversarialPasses>>;
type CodeFixRead = NonNullable<ReviewClosure["skippedCodeFixReads"]>[number];
type CodeFix = { fact: Omit<CodeFixRead, "reason">; producerId: string; origin: string; findings: readonly string[] };
type CodeClosure = ReviewClosure & { fixes: CodeFix[]; concluded: { launch: ReviewLaunch; outcome: ReviewOutcome; approval?: ReviewEvidence }[] };

function currentLaunchIntents(launches: readonly ReviewLaunch[]): ReviewLaunch[] {
  const superseded = new Set(launches.map(launch => launch.supersedes));
  return launches.filter(launch => !superseded.has(launch.id));
}

async function readCriteriaBlockers(input: ClosureInput, launches: readonly ReviewLaunch[], withdrawals: readonly AcceptedStopChoice[]) {
  const reads = launches.filter(isCriteriaRead);
  if (reads.length === 0) return [];
  const passes = await listAdversarialPasses(input.store, input.owner, "criteria");
  const completed = new Set(passes.flatMap(({ pass }) => "launchId" in pass ? [pass.launchId] : []));
  // a read a stop ended stands in for no earlier one, which is then owed again
  const fixOnly = await readFixOnlyCriteriaReads(input.store, input.owner, launches);
  const stopped = await readStoppedCriteriaReads(input, fixOnly);
  const asked = reads.filter(({ id }) => completed.has(id) || !stopped.has(id));
  return [...unfinishedCriteriaReads(asked, completed, fixOnly), ...await criteriaFixBlockers(input, launches, passes, completed, withdrawals)];
}

async function criteriaFixBlockers(input: ClosureInput, launches: readonly ReviewLaunch[], passes: CriteriaPasses,
  completed: ReadonlySet<string>, withdrawals: readonly AcceptedStopChoice[]): Promise<ReviewClosure["blockers"]> {
  const singletonLaunches = launches.filter(launch => "artifacts" in launch);
  const admitted = new Set(singletonLaunches.filter(isCriteriaRead).map(launch => launch.id));
  const blockers = await Promise.all(passes.map(async ({ pass, key }) => {
    if (!("launchId" in pass) || !admitted.has(pass.launchId)) return [];
    const performed = new Set<string>();
    const read = new Set<string>();
    const boundedHeads = new Set(singletonLaunches.filter(launch => launch.criteriaRead?.fixesOf === key.number
      && completed.has(launch.id)).map(launch => launch.binding.singleton.headSha));
    for (const launch of singletonLaunches) {
      const witness = launch.criteriaFixWitness;
      if (witness?.pass !== key.number || witness.readHeadSha !== pass.codeHead) continue;
      for (const id of witness.findingIds) performed.add(id);
      // a stop that ended this launch's read over another fix leaves this one's read owed
      if (launch.skippedReads?.some(skip => skip.read === "criteria" && (skip.reason !== "owner-accepted"
        || launch.criteriaMarking === "accepted-unconfirmed"))
        || await fixedHeadWasRead(input, launch.binding.singleton.headSha, boundedHeads)) {
        for (const id of witness.findingIds) read.add(id);
      }
    }
    const fixes = pass.dispositions.filter(finding => finding.action === "fix").map(finding => finding.findingId);
    const look = { launchId: pass.launchId, headSha: pass.codeHead, pass: key.number };
    const withdrawn = withdrawnCriteriaFixes(withdrawals, key.number);
    const owed = fixes.filter(id => !withdrawn.has(id));
    return criteriaFixRemedies(look, owed.filter(id => !performed.has(id)), owed.filter(id => performed.has(id) && !read.has(id)));
  }));
  return blockers.flat();
}

async function fixedHeadWasRead(input: ClosureInput, fixed: string, readHeads: ReadonlySet<string>): Promise<boolean> {
  if (readHeads.has(fixed)) return true;
  for (const head of readHeads) {
    if (await descendsFromFix(input, fixed, head)) return true;
  }
  return false;
}

async function descendsFromFix({ cwd, exec }: ClosureInput, fixed: string, read: string): Promise<boolean> {
  return await readAncestry((command, args, options) => exec(command, args, { ...options, cwd }), fixed, read) === "ancestor";
}

function criteriaFixRemedies(look: { launchId: string; headSha: string; pass: number }, unperformed: string[],
  unread: string[]): ReviewClosure["blockers"] {
  return [
    ...(unperformed.length === 0 ? [] : [{ ...look, findingIds: unperformed, kind: "criteria-fix-unperformed" as const,
      remedy: "Perform the approved criteria fixes, then launch at the fixed head with their criteria pass and fix IDs." }]),
    ...(unread.length === 0 ? [] : [{ ...look, findingIds: unread, kind: "criteria-fix-read-owed" as const,
      remedy: "Launch a bounded criteria read naming the approved criteria pass, then return its result before publication or "
        + "record it after." }]),
  ];
}

async function readCodeBlockers(input: ClosureOwner, launches: readonly ReviewLaunch[], head: string,
  withdrawals: readonly AcceptedStopChoice[]): Promise<CodeClosure> {
  const closure: CodeClosure = { blockers: [], retired: [], fixes: [], concluded: [] };
  const active = reviewLaunchRequestIds(launches);
  if (active.size === 0) return closure;
  const launchesByRequest = new Map(currentLaunchIntents(launches).flatMap(launch => launch.codeRead === undefined
    ? [] : [[launch.codeRead.requestId, launch] as const]));
  const { outcomes, evidence } = await createReviewResponsePort(input.store, input.owner).list();
  const approvals = new Map(evidence.map(({ value }) => [value.result.outcomeKey, value]));
  const confirmed = await readConfirmedLocalResults(createReviewDecisionPort(input.store, input.owner));
  for (const { value } of outcomes) {
    const requestId = reviewOutcomeLaunchRequestId(value);
    if (requestId === null || !active.has(requestId) || value.lineage.kind === "delivery-member") continue;
    const launch = launchesByRequest.get(requestId);
    if (launch === undefined) continue;
    const key = reviewOutcomeKey(value);
    if (value.local?.receipt !== undefined && !confirmed.has(key)) {
      const look = { launchId: launch.id, headSha: value.target.headSha };
      if (look.headSha === head) closure.blockers.push({ ...look, kind: "code-read-pending", requestId,
        remedy: "Resume the exact local operation with arc review local resume to confirm its recorded receipt." });
      else closure.retired.push(look);
    } else readCodeEnding(closure, launch, value, approvals.get(key), withdrawals);
  }
  return closure;
}

function readCodeEnding(closure: CodeClosure, launch: ReviewLaunch, outcome: ReviewOutcome,
  approval: ReviewEvidence | undefined, withdrawals: readonly AcceptedStopChoice[]): void {
  if (outcome.outcome === "clean" || outcome.outcome === "findings") closure.concluded.push({ launch, outcome, approval });
  if (outcome.outcome !== "findings" || outcome.findings.length === 0) return;
  const fixes = approval?.dispositionSet.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId) ?? [];
  if (approval !== undefined && withdrawals.some(stop => stopNamesCodeFixSet(stop, "withdrawals", approval.dispositionSet.dispositionSetId, fixes))) return;
  closure.blockers.push(...responseBlockers(launch, outcome, approval));
  if (approval?.performance !== undefined && fixes.length > 0) {
    closure.fixes.push({ fact: { launchId: launch.id, headSha: approval.performance.producedHeadSha,
      dispositionSetId: approval.dispositionSet.dispositionSetId }, producerId: outcome.attemptId, origin: outcome.target.headSha,
      findings: fixes });
  }
}

async function readAdditionalPassClosure(input: ClosureInput, code: CodeClosure, routes: Omit<ReviewClosure, "retired">,
  headSha: string, readProgress: NativeReviewFactPorts["readLaunchedPassProgress"]): Promise<Omit<ReviewClosure, "retired">> {
  const held = await readHeldAdditionalPass(input);
  if (held !== undefined) return heldPassClosure(input, held.value, launchedSources(routes, headSha), headSha, readProgress);
  return { blockers: await readLegacyAdditionalPassClosure(input, code, headSha) };
}

/** the sources a launch at this head left to its code read, where it recorded that no local reader runs there */
function launchedSources(routes: Omit<ReviewClosure, "retired">, headSha: string): string[] | undefined {
  const owed = launchOwedReadAt(routes.owedOnPullRequest, headSha);
  if (owed !== undefined) return owed.sources;
  return routes.blockers.some(blocker => blocker.kind === "code-reader-unavailable" && blocker.headSha === headSha) ? [] : undefined;
}

async function heldPassClosure(input: ClosureInput, value: NonNullable<Awaited<ReturnType<typeof readHeldAdditionalPass>>>["value"],
  launched: string[] | undefined, headSha: string, readProgress: NativeReviewFactPorts["readLaunchedPassProgress"]): Promise<Omit<ReviewClosure, "retired">> {
  const { settings } = await readConfigSettings(input.cwd);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const runnable = launched ?? runnableReviewSources(sources, input.localCodeReaderUnavailable);
  const hostedOnly = runsOnlyOnPullRequest(runnable);
  const decisionKey = reviewDecisionKey(value);
  if (input.act === "publish" && hostedOnly) return { blockers: [], owedOnPullRequest: { headSha, decisionKey, sources: runnable } };
  const run = hostedOnly ? "Run the additional complete pass on the pull request with arc review hosted request."
    : runnable.length === 0 ? "Restore a routed reviewer and run the additional complete pass."
    : "Run the additional complete pass with arc review local prepare.";
  const laterRead = selectLaterReviewSource({ sources: runnable, hasPullRequest: true });
  const progress = laterRead.kind === "local" ? await readProgress?.() : undefined;
  const completedPasses = progress?.completedPasses ?? value.choice.completedPasses;
  return { blockers: [{ kind: "additional-pass-owed", headSha, decisionKey, laterRead,
    ...(value.choice.basis.kind === "producer" ? { producerId: value.choice.basis.producerId } : {}),
    ...(laterRead.kind !== "local" ? {} : { localAuthorization: { headSha, decisionKey, basis: value.choice.basis,
      completedPasses, nextPass: progress?.next ?? completedPasses + 1 } }),
    remedy: `${run} Alternatively, obtain an Owner-accepted stop naming this held pass, then retry.` }] };
}

async function readLegacyAdditionalPassClosure(input: ClosureInput, code: CodeClosure, headSha: string): Promise<ReviewClosure["blockers"]> {
  if (code.concluded.length === 0) return [];
  const listing = await createReviewDecisionPort(input.store, input.owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const decisions = listing.records.map(record => record.value);
  const withdrawals = new Set(decisions.flatMap(value => value.choice.kind === "withdrawal" ? [value.choice.decisionKey] : []));
  const applicable = decisions.filter(value => value.lane === "standard" && value.subject.headSha === headSha
    && value.choice.kind === "extra-pass" && value.choice.precondition.kind === "additional"
    && !withdrawals.has(reviewDecisionKey(value)));
  if (applicable.length === 0) return [];
  const { settings } = await readConfigSettings(input.cwd);
  const sources = resolveConfiguredLanePolicy({ lane: "standard", settings }).sources;
  const beforePublication = input.act === "publish" && sources.length > 0
    && sources.every(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  if (beforePublication) return [];
  return applicable.flatMap(value => additionalPassBlocker(value, code, headSha));
}

function additionalPassBlocker(value: ReviewDecision, code: CodeClosure, headSha: string): ReviewClosure["blockers"] {
  if (value.choice.kind !== "extra-pass" || value.choice.precondition.kind !== "additional") return [];
  const producerId = value.choice.precondition.precedingProducerId;
  const prior = code.concluded.find(({ outcome }) => outcome.attemptId === producerId && outcome.target.headSha === headSha
    && laneSubjectOwnerMatches(outcome.lineage, value.subject.lineage));
  if (prior === undefined) return [];
  const completed = code.concluded.some(({ outcome }) => outcome.target.headSha === headSha
    && laneSubjectOwnerMatches(outcome.lineage, value.subject.lineage)
    && outcome.logicalPass > prior.outcome.logicalPass && outcome.requestedCoverage === "complete"
    && outcome.effectiveCoverage === "complete");
  return completed ? [] : [{ kind: "additional-pass-owed", launchId: prior.launch.id, headSha, producerId,
    decisionKey: reviewDecisionKey(value), remedy: "Run the approved additional complete pass at this head, then retry." }];
}

async function readPerformedFixClosure(input: ClosureInput, code: CodeClosure, routes: Omit<ReviewClosure, "retired">,
  outcomes: ReviewOutcomePort, headSha: string, singleton: boolean): Promise<Omit<ReviewClosure, "retired">> {
  if (code.fixes.length === 0) return { blockers: [] };
  const unread = await readUnreadCodeFixes(input, code);
  if (input.ownerAccepted === true) return acceptedCodeFixReads(input, unread);
  if (unread.length === 0) return { blockers: [] };
  const { settings } = await readConfigSettings(input.cwd);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0) return { blockers: [],
    skippedCodeFixReads: unread.map(({ fact }) => ({ ...fact, reason: "review-off" })) };
  if (input.act === "publish" && (routes.owedOnPullRequest !== undefined
    || (input.readsAfterPublication?.later === true && input.hasPullRequest === true))) {
    return { blockers: [] };
  }
  const standing = await readLatestReviewStartingPoint({ ...input, outcomes });
  const source = closureLaterRead(input, sources);
  const next = await codeFixReadRemedy(input, standing, settings["branch.base"], headSha, singleton, source);
  return { blockers: next === null ? [] : unread.map(({ fact, findings }) =>
    ({ ...fact, ...next, findingIds: [...findings], kind: "code-fix-read-owed" })) };
}

function acceptedCodeFixReads(input: ClosureInput, unread: readonly CodeFix[]): Omit<ReviewClosure, "retired"> {
  const stop = input.stopComparison?.stop.value.choice;
  const skippedCodeFixReads = unread.filter(fix =>
    stopNamesCodeFixSet(stop, "fixes", fix.fact.dispositionSetId, fix.findings))
    .map(({ fact }) => ({ ...fact, reason: "owner-accepted" as const }));
  return { blockers: [], ...(skippedCodeFixReads.length === 0 ? {} : { skippedCodeFixReads }) };
}

async function readUnreadCodeFixes(input: ClosureInput, code: CodeClosure): Promise<CodeFix[]> {
  const unread: CodeFix[] = [];
  for (const fix of code.fixes) {
    const reads = code.concluded.filter(({ outcome }) => namesApprovedRepairs(fix, outcome));
    if (!await hasCompletedFixRead(input, fix, reads)) unread.push(fix);
  }
  return unread;
}

function namesApprovedRepairs(fix: CodeFix, outcome: ReviewOutcome): boolean {
  const scope = outcome.correctionScope;
  return outcome.local !== undefined && outcome.effectiveCoverage === "incremental"
    && scope?.predecessorProducerId === fix.producerId && scope.predecessorHeadSha === fix.origin
    && fix.findings.every(findingId => scope.requiredFindings.some(finding =>
      finding.producerId === fix.producerId && finding.findingId === findingId));
}

async function hasCompletedFixRead(input: ClosureInput, fix: CodeFix, reads: CodeClosure["concluded"]): Promise<boolean> {
  if (reads.some(({ outcome }) => outcome.target.headSha === fix.fact.headSha)) return true;
  for (const { launch, outcome } of reads) {
    const read = launch.codeRead;
    if (read?.kind !== "local" || read.orderedRead === null || read.orderedRead.startingPoint.headSha !== fix.origin) continue;
    const [start, end] = orderedReviewDifference(read.orderedRead.input).commits;
    // only a comparison starting at the fix's producer can credit the fix at a later head
    if (start === fix.origin && end === outcome.target.headSha && await descendsFromFix(input, fix.fact.headSha, end)) return true;
  }
  return false;
}

async function codeFixReadRemedy(input: ClosureInput, standing: Awaited<ReturnType<typeof readLatestReviewStartingPoint>>,
  baseRef: string, headSha: string, singleton: boolean, { laterRead, remedy }: LaterRead):
Promise<{ remedy: string; laterRead?: LaterReviewSource } | null> {
  if (standing.kind === "unavailable") return { remedy: `${standing.detail} Restore the reviewed commits, then retry.` };
  const rerun = { laterRead, remedy: laterRead.kind === "local"
    ? "Use arc review local prepare for the code fix's read at the current head, or obtain an Owner-accepted stop."
    : remedy };
  if (standing.startingPoint === null) return rerun;
  const verdict = await compareReviewToHead({ ...input, rawExec: input.reads?.rawExec(), currentHeadSha: headSha, startingPoint: standing.startingPoint,
    baseTipSha: input.baseTipSha ?? await (input.readObservedBaseTip?.() ?? readLocalReviewBaseTip({ ...input, baseRef })),
    treatmentContext: singleton ? workUnitPathTreatmentContext(input.owner.name) : {} });
  if (verdict.kind === "carries") return null;
  if (verdict.kind === "could-not-run") return { remedy: `${verdict.detail} ${verdict.recovery.remedy}` };
  return verdict.kind === "reconcile-first" ? { remedy: verdict.remedy } : rerun;
}

interface LaterRead { laterRead: LaterReviewSource; remedy: string }

/** the reader of an owed read with its ways on, which name the pull request's reviewer before there is a pull request to run it on */
function closureLaterRead(input: ClosureInput, sources: readonly string[]): LaterRead {
  const laterRead = selectLaterReviewSource({ sources, hasPullRequest: input.hasPullRequest ?? input.act === "merge",
    localCodeReaderUnavailable: input.localCodeReaderUnavailable });
  const unopened = laterRead.kind === "accepted-stop" && sources.some(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  return { laterRead, remedy: unopened ? "No local reader can run the owed read. Leave it to the pull request's reviewer by recording "
    + "arc review launch - with localCodeReaderUnavailable: true, or obtain an Owner-accepted stop through arc review stop."
    : laterReadRemedy(laterRead) };
}

function responseBlockers(launch: ReviewLaunch, outcome: ReviewOutcome, approval: ReviewEvidence | undefined): ReviewClosure["blockers"] {
  const look = { launchId: launch.id, headSha: outcome.target.headSha, producerId: outcome.attemptId };
  if (approval === undefined) return [{ ...look, kind: "findings-undisposed",
    remedy: "Dispose the findings for this producer with arc review respond, then retry." }];
  if (approval.performance === undefined && approval.dispositionSet.findings.some(finding => finding.disposition === "fix")) {
    return [{ ...look, kind: "response-unperformed", dispositionSetId: approval.dispositionSet.dispositionSetId,
      remedy: approval.policyProjectionPending === true
        ? "The approval did not finish recording. Send the same approval again with arc review respond before you make its fixes, then retry."
        : "Perform the approved fixes and record their performance with arc review respond, then retry." }];
  }
  return [];
}

/** determine which launched reads need a result before an act can proceed */
export async function readReviewClosure(input: ClosureInput): Promise<ReviewClosure> {
  const launches = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === input.repositoryId);
  if (launches.length === 0 && input.act === undefined && input.stopComparison === undefined) {
    const held = await readHeldAdditionalPass(input);
    if (held === undefined) return { blockers: [], retired: [] };
  }
  const context = createReviewCompositionContext({ ...input, workItem: input.owner, projectId: () => Promise.resolve(input.repositoryId) });
  if (context.family.mode !== "stored") return { blockers: [], retired: [] };
  const looks = currentLaunchIntents(launches).flatMap(({ id, binding, codeRead }) => codeRead === undefined ? []
    : [{ launchId: id, requestId: codeRead.requestId, kind: codeRead.kind,
      headSha: binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha }]);
  const readHead = input.readHead ?? (async () => (await input.exec("git", ["rev-parse", "--verify", "HEAD^{commit}"],
    { cwd: input.cwd })).stdout.trim());
  const headSha = input.observedHeadSha ?? await readHead();
  const expectedHead = input.expectedHeadSha ?? input.stopComparison?.currentHeadSha;
  if (expectedHead !== undefined && expectedHead !== headSha) throw closureHeadMoved();
  const stoppedLaunches = await readStoppedReviewLaunches(input, launches);
  const pending = await readPendingCodeLooks({ ...input, ...context, ports: context.family.ports, readHead },
    input.repositoryId, looks, headSha, stoppedLaunches);
  const withdrawals = launches.length === 0 ? [] : await readStopsWithFixWithdrawals(input);
  const [criteria, code, failure] = await Promise.all([
    readCriteriaBlockers(input, launches, withdrawals), readCodeBlockers(input, launches, headSha, withdrawals),
    failedLocalReviewBlockers(input, headSha),
  ]);
  const routes = input.ownerAccepted === true ? { blockers: [] }
    : await readRoutedClosure(input, launches, context.family.ports.outcomes, input.act);
  const additional = await readAdditionalPassClosure(input, code, routes, headSha, context.family.ports.inFlight.nativeFacts?.readLaunchedPassProgress);
  const routed = { ...routes, ...additional, blockers: [...routes.blockers, ...additional.blockers] };
  const singleton = await readLiveReviewVehicle(input.store, input.owner) === "singleton";
  const fixes = await readPerformedFixClosure(input, code, routed, context.family.ports.outcomes, headSha, singleton);
  const comparison = await readComparisonClosure(input, routed, context.family.ports.outcomes, headSha, singleton);
  const codeBar = readCreditedCodeBar(code, comparison);
  const acceptedStop = input.stopComparison?.acceptedStop;
  const marks = await criteriaMarksBlockers(input, singleton, launches, headSha, { comparison: comparison.comparison, acceptedStop });
  if (await readHead() !== headSha) throw closureHeadMoved();
  return { ...routed, ...fixes, comparison: comparison.comparison, creditedLook: comparison.creditedLook, acceptedStop,
    ...(codeBar === undefined ? {} : { codeBar }),
    blockers: [...pending.blockers, ...criteria, ...code.blockers, ...failure, ...routed.blockers, ...fixes.blockers,
      ...comparison.blockers, ...await owedPassBlockers(input, code, codeBar, headSha), ...marks],
    ...(pending.cancelled === undefined ? {} : { cancelled: pending.cancelled }),
    retired: [...pending.retired, ...code.retired] };
}

async function criteriaMarksBlockers(input: ClosureInput, singleton: boolean, launches: readonly ReviewLaunch[], headSha: string,
  closure: Pick<ReviewClosure, "acceptedStop" | "comparison">): Promise<ReviewClosure["blockers"]> {
  if (input.act === undefined || !singleton) return [];
  const last = currentLaunchIntents(launches).filter(isCriteriaWalkLaunch).at(-1);
  if (last === undefined) return [{ kind: "criteria-launch-required", headSha,
    remedy: "Record the author's criteria walk with arc review launch -, then retry." }];
  const { branch } = await readReviewLaunchHead(input);
  const { basis } = await readReviewLaunchSource({ ...input, projectId: () => Promise.resolve(input.repositoryId) }, branch);
  if (basis.kind !== "singleton" || basis.owner.type !== "work-item" || input.owner.type !== "work-item"
    || basis.owner.uid !== input.owner.uid) {
    throw new ReviewOwnerSelectionError("invalid-input", "The checkout does not select the design unit whose marks are being checked.",
      { text: "Use the design unit's linked checkout and retry." });
  }
  if (!await criteriaStandSince(input.store, input.owner, basis.artifacts)(last)) {
    return [{ kind: "criteria-launch-required", launchId: last.id, headSha,
      remedy: "The design or its criteria changed since the last marking. Record the current marks with arc review launch -, then retry." }];
  }
  if (last.criteria.length > 0 && closure.acceptedStop?.kind !== "holds"
    && firstCriteriaReadOrSkip(launches) === -1) {
    return [{ kind: "criteria-launch-required", headSha,
      remedy: `The first independent criteria read has no launch or recorded skip. Run arc review pre-publication ${input.owner.name} `
        + "for its criteria-walk launch, then retry." }];
  }
  return input.act !== "merge" || !await owesCriteriaMarks(last, { ...input, headSha }, closure) ? [] : [{
    kind: "criteria-marks-owed", launchId: last.id, headSha,
    remedy: "Every criterion is owed a new mark at this head. Run arc review launch - as a marks-only launch, then retry.",
  }];
}

function readCreditedCodeBar(code: CodeClosure, comparison: Omit<ReviewClosure, "retired">): ReviewClosure["codeBar"] {
  const throughProducerId = comparison.creditedLook?.producerId;
  if (throughProducerId === undefined) return undefined;
  const looks = new Map(code.concluded
    .filter(({ outcome }) => outcome.hosted?.sealedResult?.completion?.kind !== "refused-completion")
    .map(look => [look.outcome.attemptId, look]));
  let critical = 0;
  let major = 0;
  let localFixReads = false;
  let producerId: string | undefined = throughProducerId;
  while (producerId !== undefined) {
    const look: CodeClosure["concluded"][number] | undefined = looks.get(producerId);
    if (look === undefined || (look.outcome.outcome === "findings" && look.approval === undefined)) return undefined;
    const grades = countVerifiedMaterialFindings(look.approval?.dispositionSet.findings ?? []);
    critical += grades.critical;
    major += grades.major;
    localFixReads ||= look.outcome.local !== undefined && (look.outcome.correctionScope?.requiredFindings.length ?? 0) > 0;
    if (look.outcome.effectiveCoverage === "complete") {
      return { completeProducerId: producerId, throughProducerId, critical, major, localFixReads };
    }
    looks.delete(producerId);
    producerId = look.outcome.correctionScope?.predecessorProducerId;
  }
  return undefined;
}

/** the complete pass a merge waits for where the lane's reads ended short of its bar; a push does not wait for it */
async function owedPassBlockers(input: ClosureInput, code: CodeClosure, bar: ReviewClosure["codeBar"], headSha: string):
Promise<ReviewClosure["blockers"]> {
  if (input.act !== "merge" || input.ownerAccepted === true || input.expectsCodeRead === false) return [];
  const complete = code.concluded.find(({ outcome }) => outcome.attemptId === bar?.completeProducerId)?.outcome;
  if (owedCompletePassTerms(bar, complete) === undefined) return [];
  const { settings } = await readConfigSettings(input.cwd);
  return resolveConfiguredLanePolicy({ lane: "standard", settings }).sources.length === 0 ? []
    : [{ kind: "code-read-owed", headSha, remedy: OWED_COMPLETE_PASS_REMEDY }];
}

function closureHeadMoved(): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input",
    "The head moved while reading review closure.", { text: "Retry with the current checkout head." });
}

async function readComparisonClosure(input: ClosureInput, routes: Omit<ReviewClosure, "retired">,
  outcomes: ReviewOutcomePort, headSha: string, singleton: boolean): Promise<Omit<ReviewClosure, "retired">> {
  if (input.act === undefined && input.compareForSelection !== true) {
    return readResolveComparisonClosure(input.stopComparison?.comparison, headSha);
  }
  const { settings } = await readConfigSettings(input.cwd);
  const sources = resolveConfiguredLanePolicy({ lane: "standard", settings }).sources;
  if (input.act === undefined && sources.length === 0) return readResolveComparisonClosure(input.stopComparison?.comparison, headSha);
  const standing = input.stopComparison?.comparison === undefined
    ? await compareStandingReviewEvidence({ ...input, outcomes, currentHeadSha: headSha,
    readBaseTip: input.readObservedBaseTip ?? (() => readLocalReviewBaseTip({ ...input, baseRef: settings["branch.base"] })),
    treatmentContext: singleton ? workUnitPathTreatmentContext(input.owner.name) : {} })
    : { comparison: input.stopComparison.comparison };
  const { comparison } = standing;
  const creditedLook = creditedClosureLook(comparison, standing.credited);
  if (input.act === undefined) return { ...readSelectionComparison(comparison, headSha), comparison, creditedLook };
  return { comparison, creditedLook, blockers: comparisonActBlockers(input, routes, comparison, headSha, sources) };
}

function comparisonActBlockers(input: ClosureInput, routes: Omit<ReviewClosure, "retired">,
  comparison: NonNullable<ReviewClosure["comparison"]>, headSha: string, sources: readonly string[]): ReviewClosure["blockers"] {
  if (sources.length > 0 && comparison.kind === "could-not-run") {
    return [unavailableComparisonBlocker(comparison, headSha)];
  }
  if (sources.length === 0 || routes.blockers.length > 0
    || (input.act === "publish" && routes.owedOnPullRequest !== undefined)) return [];
  if (comparisonDeferred(input, comparison.kind, headSha, sources)) return [];
  const ended = input.stopComparison?.acceptedStop;
  const expectsRead = input.ownerAccepted !== true && input.expectsCodeRead === true;
  if (comparison.kind === "none" && expectsRead && runnableReviewSources(sources, input.localCodeReaderUnavailable).length === 0) {
    return [unreadableFirstLook(headSha)];
  }
  const later = closureLaterRead(input, sources);
  const blocker = ended?.kind === "ended" && ended.next === "complete-pass"
    ? firstPassAfterStop(headSha, later)
    : comparisonBlocker(comparison, headSha, expectsRead, later);
  return blocker === null ? [] : [blocker];
}

function firstPassAfterStop(headSha: string, { laterRead, remedy }: LaterRead): ReviewClosure["blockers"][number] {
  return { kind: "code-read-owed", headSha, laterRead, remedy: laterRead.kind === "local"
    ? "Run arc review local prepare for a complete pass at this head, then retry."
    : remedy };
}

/** a required first look no configured reader can run, whose only exit is an accepted stop */
function unreadableFirstLook(headSha: string): ReviewClosure["blockers"][number] {
  return { kind: "code-read-owed", headSha, laterRead: { kind: "accepted-stop" }, remedy: "No configured reader can run the required "
    + "code read at this head. Restore a routed reader and run it, or obtain an Owner-accepted stop, then retry." };
}

function comparisonDeferred(input: ClosureInput, kind: NonNullable<ReviewClosure["comparison"]>["kind"],
  headSha: string, sources: readonly string[]): boolean {
  if (kind !== "none" && kind !== "difference" && kind !== "conflicted-reapplication") return false;
  const { first, later } = input.readsAfterPublication ?? { first: false, later: false };
  return (kind === "none" ? first : later && input.hasPullRequest === true) || hostedReviewOwedAfterPublication(input, headSha, sources);
}

function readSelectionComparison(comparison: NonNullable<ReviewClosure["comparison"]>, headSha: string):
Omit<ReviewClosure, "retired"> {
  if (comparison.kind === "none" || comparison.kind === "carries") return { blockers: [] };
  return readResolveComparisonClosure(comparison, headSha);
}

/** distinguish an owed fix read from a difference ordered by the standing comparison */
export function laterCodeReadBasis(closure?: ReviewClosure): "fix" | "difference" | undefined {
  return closure?.owedOnPullRequest === undefined ? outstandingReadBasis(closure) : undefined;
}

/**
 * whether a launch at this head already owes a fix's or a difference's read on the pull request.
 *
 * the launch chose its reader, so the read runs there as a complete pass and is not routed again as a later read.
 */
export function owesLaterReadOnPullRequest(closure: ReviewClosure, headSha: string): boolean {
  return launchOwedReadAt(closure.owedOnPullRequest, headSha) !== undefined && outstandingReadBasis(closure) !== undefined;
}

function outstandingReadBasis(closure?: ReviewClosure): "fix" | "difference" | undefined {
  if (closure?.acceptedStop !== undefined && closure.acceptedStop.kind !== "ended") return undefined;
  if (closure?.blockers.some(blocker => blocker.kind === "findings-undisposed" || blocker.kind === "response-unperformed")) return undefined;
  if (closure?.blockers.some(blocker => blocker.kind === "code-fix-read-owed" && blocker.laterRead !== undefined) === true) return "fix";
  const comparison = closure?.comparison?.kind;
  return comparison === "difference" || comparison === "conflicted-reapplication" ? "difference" : undefined;
}

function creditedClosureLook(comparison: NonNullable<ReviewClosure["comparison"]>, outcome?: ReviewOutcome): ReviewClosure["creditedLook"] {
  return comparison.kind === "carries" && outcome !== undefined
    ? { producerId: outcome.attemptId, headSha: outcome.target.headSha, sourceId: outcome.source.sourceId } : undefined;
}

function hostedReviewOwedAfterPublication(input: ClosureInput, headSha: string, sources: readonly string[]): boolean {
  return input.act === "publish" && input.stopComparison?.acceptedStop.kind === "ended" && input.hostedReservationHead === headSha
    && sources.every(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
}

function readResolveComparisonClosure(comparison: NonNullable<ReviewClosure["comparison"]> | undefined, headSha: string):
Omit<ReviewClosure, "retired"> {
  const blocker = comparison?.kind === "could-not-run" || comparison?.kind === "reconcile-first"
    ? comparisonBlocker(comparison, headSha, false) : null;
  return { comparison, blockers: blocker === null ? [] : [blocker] };
}

function unavailableComparisonBlocker(
  comparison: Extract<NonNullable<ReviewClosure["comparison"]>, { kind: "could-not-run" }>, headSha: string,
): ReviewClosure["blockers"][number] {
  return { kind: "code-comparison-unavailable", headSha, remedy: `${comparison.detail} ${comparison.recovery.remedy}` };
}

function comparisonBlocker(comparison: NonNullable<ReviewClosure["comparison"]>, headSha: string, expectsRead: boolean,
  later?: LaterRead):
ReviewClosure["blockers"][number] | null {
  switch (comparison.kind) {
    case "carries": return null;
    case "none": return expectsRead ? { kind: "code-read-owed", headSha,
      remedy: "Run arc review local prepare for the required code read at this head, then retry." } : null;
    case "difference":
    case "conflicted-reapplication": return { kind: "code-read-owed", headSha, laterRead: later?.laterRead,
      remedy: later === undefined || later.laterRead.kind === "local"
        ? "Run arc review local prepare to read the difference and any conflicted paths from the last credited review, then retry."
        : later.remedy };
    case "reconcile-first": return { kind: "base-reconcile-owed", headSha, remedy: comparison.remedy };
    case "could-not-run": return unavailableComparisonBlocker(comparison, headSha);
  }
}

/** bind closure to the stop assessed at the current head and observed base */
export async function readActReviewClosure(input: ClosureInput & {
  subject: ReviewDecision["subject"]; boundary?: ReviewIntegrationBoundary | null; exactPublicationReplay?: boolean;
  reservation?: ReviewIntegrationBoundary["reservation"];
}): Promise<ReviewClosure> {
  const stopComparison = await readAcceptedStopComparison({ ...input, headSha: input.subject.headSha ?? undefined });
  const ownerAccepted = stopComparison?.acceptedStop.kind === "holds" || await readLegacyPublicationReplayStop(input);
  const reservation = input.reservation === undefined ? input.boundary?.reservation : input.reservation;
  const hostedReservationHead = reservation?.target.kind === "pinned-head" ? reservation.target.headSha : undefined;
  return readReviewClosure({ ...input, stopComparison, ownerAccepted, hostedReservationHead });
}

async function failedLocalReviewBlockers(input: ClosureInput, headSha: string): Promise<ReviewClosure["blockers"]> {
  if (input.act === undefined || input.expectsCodeRead === false) return [];
  const failure = await readAttestedLocalFailure({ ...input, headSha });
  return failure === undefined ? [] : [{ kind: "code-read-owed", headSha,
    remedy: "Resolve the failed local review before retrying this act." }];
}

async function readLegacyPublicationReplayStop(input: Parameters<typeof readActReviewClosure>[0]): Promise<boolean> {
  if (input.exactPublicationReplay !== true) return false;
  const reference = nativeBoundaryTerminusReference(input.boundary, input.subject);
  if (reference.decisionKey === undefined) return false;
  const decisions = createReviewDecisionPort(input.store, input.owner);
  const retained = await decisions.read(reference.decisionKey);
  if (retained?.value.choice.kind === "accepted-stop") return false;
  return await resolveNativeReviewTerminus({ facts: { decisions }, subject: input.subject, ...reference }) !== undefined;
}

/** read the singleton's closure and recorded stop at landing */
export async function readSingletonLandingClosure(input: ClosureInput & { workUnit: string }): Promise<ReviewClosure> {
  const stopComparison = await readAcceptedStopComparison({ ...input, headSha: input.expectedHeadSha });
  return readReviewClosure({ ...input, stopComparison, ownerAccepted: stopComparison?.acceptedStop.kind === "holds" });
}

async function readRoutedClosure(input: ClosureOwner, launches: readonly ReviewLaunch[],
  outcomes: Parameters<typeof readOwedReviewSources>[0]["outcomes"], act?: "publish" | "merge"):
Promise<Omit<ReviewClosure, "retired">> {
  const owed = launches.filter(launch => launch.owedCodeRead !== undefined).at(-1);
  const sources = owed === undefined ? undefined : await readOwedReviewSources({ ...input, outcomes });
  if (owed !== undefined && sources !== undefined) {
    const fact = { launchId: owed.id, headSha: owed.binding.kind === "errand" ? owed.binding.headSha : owed.binding.singleton.headSha,
      sources: [...sources] };
    return { owedOnPullRequest: fact, blockers: act !== "merge" ? [] : [{
      launchId: fact.launchId, headSha: fact.headSha, kind: "code-read-owed",
      remedy: "Run the owed pull-request review on its recorded sources or obtain an Owner-accepted stop, then retry.",
    }] };
  }
  const latest = launches.filter(launch => !("criteriaMarking" in launch) || launch.criteriaMarking !== "re-marked").at(-1);
  if (latest?.skippedReads?.some(skip => skip.read === "code" && skip.reason === "no-reader") !== true) return { blockers: [] };
  const headSha = latest.binding.kind === "errand" ? latest.binding.headSha : latest.binding.singleton.headSha;
  return { blockers: [{ launchId: latest.id, headSha, kind: "code-reader-unavailable",
    remedy: "Restore a routed code reader and launch its read, or obtain an Owner-accepted stop, then retry." }] };
}
