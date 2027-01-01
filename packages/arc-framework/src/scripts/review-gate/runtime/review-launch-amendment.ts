/** derive an amendment's criteria evidence from the owner's launches */
import { isDeepStrictEqual } from "node:util";
import type { Store } from "../../../lib/store/contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../../lib/store/identity.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { ReviewAdversarialPassSchema } from "../../../lib/store/kinds/review/adversarial-pass/schema.js";
import { readStoppedCriteriaReads } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { decodeReviewFactListing, reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import type { ReviewLaunchArtifacts } from "../../../lib/store/kinds/review/launch/artifacts.js";
import type { ReviewLaunchCriterion, ReviewLaunchCriterionIdentity, ReviewLaunchMark } from "../../../lib/store/kinds/review/launch/criteria.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import type { CriteriaAmendment } from "../core/review-launch-command-schema.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { bindReviewLaunchCriteria, identifyCriteria, invalidCriteria, readDesignCriterionReferences } from "./review-launch-criteria.js";

export type SingletonLaunch = Extract<ReviewLaunch, { artifacts: ReviewLaunchArtifacts }>;
type LaunchOwner = { store: Store; owner: OwnerIdentity; repositoryId: string; headSha: string };
type CriteriaChange = Pick<CriteriaAmendment, "voided" | "affected">;
type ResultSlice = CriteriaAmendment["carriedResults"][number];
type VersionReader = (reference: RecordReference, version: RecordVersion) => Promise<string>;

/** whether a launch includes the author's walk, even where there were no criteria to mark */
export function isCriteriaWalkLaunch(launch: ReviewLaunch): launch is SingletonLaunch {
  return "artifacts" in launch && (launch.criteria.length > 0 || launch.codeRead === undefined || launch.criteriaRead !== undefined
    || launch.skippedReads?.some(skip => skip.read === "criteria") === true);
}

function amendmentRead(launch: SingletonLaunch): boolean {
  return launch.codeRead === undefined && launch.criteriaFixWitness === undefined && launch.criteriaRead?.fixesOf === undefined;
}

function asksOrSkipsCriteriaRead(launch: ReviewLaunch): boolean {
  return "artifacts" in launch && ((launch.criteriaRead !== undefined && launch.criteriaRead.fixesOf === undefined)
    || launch.skippedReads?.some(skip => skip.read === "criteria") === true);
}

/** find the first full read or skip in order, since a bounded amendment read requires one before it */
export function firstCriteriaReadOrSkip(launches: readonly ReviewLaunch[]): number {
  return launches.findIndex(asksOrSkipsCriteriaRead);
}

function criterionIdentity({ locus, headingPath, ordinal, digest }: ReviewLaunchCriterion): ReviewLaunchCriterionIdentity {
  return { locus, headingPath, ordinal, digest };
}

function changedCriteria(earlier: readonly ReviewLaunchCriterionIdentity[],
  current: readonly ReviewLaunchCriterionIdentity[], superseded: readonly ReviewLaunchCriterionIdentity[]): CriteriaChange {
  const earlierByLocus = new Map(earlier.map(criterion => [criterion.locus, criterion]));
  const currentByLocus = new Map(current.map(criterion => [criterion.locus, criterion]));
  return {
    voided: earlier.filter(criterion => superseded.includes(criterion) || !isDeepStrictEqual(criterion, currentByLocus.get(criterion.locus))),
    affected: current.filter(criterion => superseded.some(old => isDeepStrictEqual(criterion, old))
      || !isDeepStrictEqual(criterion, earlierByLocus.get(criterion.locus))),
  };
}

async function artifactAtVersion(store: Store, reference: RecordReference, version: RecordVersion): Promise<string> {
  const history = unwrapReviewRecordResult(store, await store.history({ reference }));
  const content = history.find(entry => entry.version === version)?.content;
  if (content != null) return content;
  const name = typeof reference.key === "string" ? reference.key : reference.kind;
  throw new ReviewOwnerSelectionError("corrupt-state", `The launch's ${name} version ${version} is missing.`,
    { text: "Restore the exact artifact version to the design unit's history, then retry the launch." });
}

function versionReader(store: Store): VersionReader {
  const reads = new Map<string, Promise<string>>();
  return (reference, version) => {
    const key = JSON.stringify([reference.kind, reference.key, version]);
    const existing = reads.get(key);
    if (existing !== undefined) return existing;
    const read = artifactAtVersion(store, reference, version);
    reads.set(key, read);
    return read;
  };
}

async function readDesignReferences(owner: OwnerIdentity, artifacts: ReviewLaunchArtifacts, read: VersionReader) {
  return Promise.all(artifacts.design.map(async ({ part, version }) => {
    const reference = part === "spec" ? recordReferences["work-item/spec"](owner)
      : recordReferences["work-item/companion"](owner, `spec-${part}`);
    return { part, ...readDesignCriterionReferences(await read(reference, version)) };
  }));
}

function resolveSupersededCriterion({ part, id, reference }: { part: string; id: string; reference: string },
  sections: ReadonlySet<string>, previousCriteria: readonly ReviewLaunchCriterionIdentity[]): ReviewLaunchCriterionIdentity[] {
  const parsed = /^\u00a7 (Success Criteria(?: > [^¶]+)?)\s+¶\s*([1-9]\d*)$/u.exec(reference);
  const section = parsed?.[1]?.trim();
  const locus = section === undefined ? reference : `${section} > ${parsed?.[2] ?? ""}`;
  const matches = previousCriteria.filter(criterion => criterion.locus === locus);
  const refersToDesign = section !== undefined && sections.has(section);
  if (refersToDesign && matches.length === 0) return [];
  if (matches.length === 1 && matches[0] !== undefined && !refersToDesign) return [matches[0]];
  const problem = refersToDesign ? "could also refer to the design" : "does not identify one prior criterion";
  throw new ReviewOwnerSelectionError("invalid-input", `The ${part} amendment ${id} ${problem}: ${reference}.`,
    { text: "Cite the task-list criterion by its exact earlier Success Criteria locus, save it, then size and launch again." });
}

async function readNewSupersessions(owner: OwnerIdentity, previous: SingletonLaunch, artifacts: ReviewLaunchArtifacts,
  previousCriteria: readonly ReviewLaunchCriterionIdentity[], read: VersionReader): Promise<ReviewLaunchCriterionIdentity[]> {
  const [earlier, current] = await Promise.all([
    readDesignReferences(owner, previous.artifacts, read), readDesignReferences(owner, artifacts, read),
  ]);
  return current.flatMap(({ part, sections, supersessions }) => {
    const old = earlier.find(value => value.part === part);
    const allSections = new Set([...sections, ...old?.sections ?? []]);
    return supersessions.filter(row => !old?.supersessions.some(entry => isDeepStrictEqual(entry, row)))
      .flatMap(row => resolveSupersededCriterion({ part, ...row }, allSections, previousCriteria));
  });
}

async function readCriteriaChange(owner: OwnerIdentity, previous: SingletonLaunch, artifacts: ReviewLaunchArtifacts,
  content: string, read: VersionReader) {
  const taskList = recordReferences["work-item/task-list"](owner);
  const previousCriteria = identifyCriteria(await read(taskList, previous.artifacts.taskList));
  if (!isDeepStrictEqual(previousCriteria, previous.criteria.map(criterionIdentity))) {
    throw invalidCriteria("The previous launch's identities do not match its task-list version.");
  }
  const superseded = isDeepStrictEqual(previous.artifacts.design, artifacts.design) ? []
    : await readNewSupersessions(owner, previous, artifacts, previousCriteria, read);
  return changedCriteria(previousCriteria, identifyCriteria(content), superseded);
}

/**
 * whether a launch's marks stand in these artifacts: the design as it was, and every criterion it marked unchanged,
 * none new, changed or moved. a task-list edit outside the criteria, such as a task's checkbox, changes none; a design
 * change takes the amendment route
 */
export function criteriaStandSince(store: Store, owner: OwnerIdentity, artifacts: ReviewLaunchArtifacts):
(launch: SingletonLaunch) => Promise<boolean> {
  const read = versionReader(store);
  return async launch => {
    if (!isDeepStrictEqual(launch.artifacts.design, artifacts.design)) return false;
    if (launch.artifacts.taskList === artifacts.taskList) return true;
    const content = await read(recordReferences["work-item/task-list"](owner), artifacts.taskList);
    return marksMatchCriteria(launch, content);
  };
}

/**
 * the launches whose criteria read was asked for only because of the fixes they name. the first read, a read of a criteria
 * pass's own fixes, and one that a changed design or criterion also owes are never among them.
 */
export async function readFixOnlyCriteriaReads(store: Store, owner: OwnerIdentity,
  launches: readonly ReviewLaunch[]): Promise<SingletonLaunch[]> {
  const walks = launches.filter(isCriteriaWalkLaunch);
  const asked = walks.filter(launch => launch.criteriaRead !== undefined && launch.criteriaRead.fixesOf === undefined
    && launch.postPublicationFixes !== undefined);
  const unchanged = await Promise.all(asked.map(launch => walkedUnchanged(store, owner, launch.artifacts, walks.slice(0, walks.indexOf(launch)))));
  return asked.filter((_, index) => unchanged[index]);
}

/** whether a stop the Owner accepted ended this launch's criteria read */
export async function isCriteriaReadStopped(input: Omit<LaunchOwner, "headSha">, launches: readonly ReviewLaunch[],
  launchId: string): Promise<boolean> {
  const fixOnly = (await readFixOnlyCriteriaReads(input.store, input.owner, launches)).filter(({ id }) => id === launchId);
  return (await readStoppedCriteriaReads(input, fixOnly)).has(launchId);
}

/** whether the latest independent read or skip among these walks covered the same design and criteria */
export async function walkedUnchanged(store: Store, owner: OwnerIdentity, artifacts: ReviewLaunchArtifacts,
  earlier: readonly SingletonLaunch[]): Promise<boolean> {
  const previous = earlier.filter(asksOrSkipsCriteriaRead).at(-1);
  return previous !== undefined && criteriaStandSince(store, owner, artifacts)(previous);
}

function marksMatchCriteria(launch: SingletonLaunch, content: string): boolean {
  const { voided, affected } = changedCriteria(launch.criteria.map(criterionIdentity), identifyCriteria(content), []);
  return voided.length === 0 && affected.length === 0;
}

function needsAmendment(previous: SingletonLaunch, artifacts: ReviewLaunchArtifacts, content: string): boolean {
  return !isDeepStrictEqual(previous.artifacts.design, artifacts.design)
    || (previous.artifacts.taskList !== artifacts.taskList && !marksMatchCriteria(previous, content));
}

async function fixedHeadLaunches({ store, owner, repositoryId, headSha }: LaunchOwner, throughId?: string) {
  const launches = (await listLiveReviewLaunches(store, owner)).map(entry => entry.value)
    .filter((launch): launch is SingletonLaunch => launch.repositoryId === repositoryId && isCriteriaWalkLaunch(launch)
      && owner.type === "work-item" && launch.binding.singleton.uid === owner.uid);
  const end = throughId === undefined ? launches.length : launches.findIndex(launch => launch.id === throughId) + 1;
  if (throughId !== undefined && end === 0) {
    throw new ReviewOwnerSelectionError("corrupt-state", "The criteria launch is absent from its owner's launch history.",
      { text: "Restore the complete launch history and retry recording the criteria read." });
  }
  let start = end;
  while (start > 0 && launches[start - 1]?.binding.singleton.headSha === headSha) start -= 1;
  const firstRead = firstCriteriaReadOrSkip(launches.slice(0, end));
  return { launches: launches.slice(start, end), firstRead: firstRead === -1 ? Infinity : firstRead - start };
}

async function readCriteriaPassNumbers({ store, owner, headSha }: LaunchOwner, launches: readonly SingletonLaunch[]) {
  const listing = decodeReviewFactListing(store, await store.list({ family: "review", kind: "review/adversarial-pass", owner }),
    ReviewAdversarialPassSchema);
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const numbers = new Map<string, number>();
  const byId = new Map(launches.map(launch => [launch.id, launch]));
  for (const { reference, value } of listing.records) {
    if (!("launchId" in value)) continue;
    const launch = byId.get(value.launchId);
    if (launch === undefined) continue;
    const key = reference.key;
    if (typeof key !== "object" || key.activity !== "criteria" || value.codeHead !== headSha
      || !isDeepStrictEqual(value.artifacts, launch.artifacts) || numbers.has(launch.id)) {
      throw new ReviewOwnerSelectionError("corrupt-state", `Criteria result for launch ${launch.id} has an inconsistent binding.`,
        { text: "Restore the exact criteria pass and launch history, then retry." });
    }
    numbers.set(launch.id, key.number);
  }
  return numbers;
}

async function resultSlices(owner: OwnerIdentity, launches: readonly SingletonLaunch[],
  firstRead: number, passNumbers: ReadonlyMap<string, number>, read: VersionReader) {
  const results: ResultSlice[] = [];
  let preceding: SingletonLaunch | undefined;
  for (const [index, launch] of launches.entries()) {
    const criteria = launch.criteria.map(criterionIdentity);
    const change = preceding === undefined ? undefined : await changesSinceLaunch(owner, preceding, launch, read);
    if (change !== undefined) {
      const voided = new Set(change.voided.map(criterion => criterion.locus));
      for (const result of results) result.loci = result.loci.filter(locus => !voided.has(locus));
    }
    const pass = passNumbers.get(launch.id);
    if (pass !== undefined && launch.criteriaRead !== undefined && launch.criteriaRead.fixesOf === undefined) {
      const bounded = firstRead < index && change !== undefined && amendmentRead(launch);
      results.push({ launchId: launch.id, pass, loci: (bounded ? change.affected : criteria).map(criterion => criterion.locus) });
    }
    preceding = launch;
  }
  return results;
}

async function changesSinceLaunch(owner: OwnerIdentity, previous: SingletonLaunch, launch: SingletonLaunch, read: VersionReader):
Promise<CriteriaChange | undefined> {
  if (isDeepStrictEqual(previous.artifacts, launch.artifacts)) return undefined;
  const content = await read(recordReferences["work-item/task-list"](owner), launch.artifacts.taskList);
  return needsAmendment(previous, launch.artifacts, content) ? readCriteriaChange(owner, previous, launch.artifacts, content, read) : undefined;
}

function amendedMarks(content: string, marks: readonly ReviewLaunchMark[], previous: SingletonLaunch, change: CriteriaChange) {
  if (previous.criteriaMarking === "re-mark-required" || previous.criteriaMarking === "re-mark-after-read") {
    return bindReviewLaunchCriteria(content, marks);
  }
  const voided = new Set(change.voided.map(criterion => criterion.locus));
  const carried = new Map(previous.criteria.filter(criterion => !voided.has(criterion.locus)).map(criterion => {
    const { locus, state, evidence, deviation } = criterion;
    return [locus, { locus, state, evidence, deviation }] as const;
  }));
  const affected = new Set(change.affected.map(criterion => criterion.locus));
  const replacements = marks.filter(mark => affected.has(mark.locus));
  const submitted = new Set(marks.map(mark => mark.locus));
  if (submitted.size !== marks.length || marks.some(mark => !affected.has(mark.locus) && !isDeepStrictEqual(mark, carried.get(mark.locus)))) {
    throw invalidCriteria("Renew the affected criterion marks and carry the unaffected marks from the previous launch.");
  }
  return bindReviewLaunchCriteria(content, [...carried.values(), ...replacements]);
}

/** prepare the exact mark and result slices for a same-head amendment */
export async function prepareCriteriaAmendment(input: LaunchOwner, artifacts: ReviewLaunchArtifacts, content: string,
  marks: readonly ReviewLaunchMark[]): Promise<{
    criteria: ReviewLaunchCriterion[]; facts: Omit<CriteriaAmendment, "marksOnly">; previousRecordedAt: string;
  } | undefined> {
  const { launches, firstRead } = await fixedHeadLaunches(input);
  const previous = launches.at(-1);
  if (previous === undefined || firstRead >= launches.length || !needsAmendment(previous, artifacts, content)) return undefined;
  const read = versionReader(input.store);
  const change = await readCriteriaChange(input.owner, previous, artifacts, content, read);
  const criteria = amendedMarks(content, marks, previous, change);
  const results = await resultSlices(input.owner, launches, firstRead, await readCriteriaPassNumbers(input, launches), read);
  const voidedLoci = new Set(change.voided.map(criterion => criterion.locus));
  const slice = (voided: boolean) => results.map(result => ({ ...result,
    loci: result.loci.filter(locus => voidedLoci.has(locus) === voided),
  })).filter(result => result.loci.length > 0);
  return { criteria, previousRecordedAt: previous.recordedAt,
    facts: { previousLaunchId: previous.id, ...change, carriedResults: slice(false), voidedResults: slice(true) } };
}

/** serialize publication against another launch that could change the amendment's preceding version */
export async function publishCriteriaAmendment<T>(input: LaunchOwner & Pick<ReviewInvocationInput, "cwd" | "exec" | "reads">,
  previousLaunchId: string, publish: () => Promise<T>): Promise<T> {
  const { owner } = input;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("An amendment requires the exact design unit generation.");
  return withRepositoryReviewOperationLock(input.exec, input.cwd, `review-admission/${owner.uid}`, 10_000, async () => {
    const { launches } = await fixedHeadLaunches(input);
    const previous = launches.at(-1);
    if (previous?.id !== previousLaunchId) {
      throw new ReviewOwnerSelectionError("invalid-input", "The preceding criteria launch changed before this amendment could be recorded.",
        { text: "Continue from the latest launch, or size the current inputs and launch again." });
    }
    return publish();
  }, input.reads);
}

/** recover a bounded read's scope from the launches as of the read, even after later edits */
export async function readAmendmentCriteriaScope(store: Store, owner: OwnerIdentity,
  launch: SingletonLaunch): Promise<{ affected: ReviewLaunchCriterionIdentity[]; launches: SingletonLaunch[] } | undefined> {
  if (!amendmentRead(launch)) return undefined;
  const input = { store, owner, repositoryId: launch.repositoryId, headSha: launch.binding.singleton.headSha };
  const { launches, firstRead } = await fixedHeadLaunches(input, launch.id);
  const previous = launches.at(-2);
  if (previous === undefined || firstRead >= launches.length - 1 || isDeepStrictEqual(previous.artifacts, launch.artifacts)) return undefined;
  const read = versionReader(store);
  const content = await read(recordReferences["work-item/task-list"](owner), launch.artifacts.taskList);
  if (!isDeepStrictEqual(identifyCriteria(content), launch.criteria.map(criterionIdentity))) {
    throw invalidCriteria("The selected launch's identities do not match its task-list version.");
  }
  if (!needsAmendment(previous, launch.artifacts, content)) return undefined;
  const change = await readCriteriaChange(owner, previous, launch.artifacts, content, read);
  if (change.affected.length === 0 || launch.criteriaRead === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "This launch did not admit an amended criteria read.",
      { text: "Use the recorded marks and carried criteria results, or supply the launch that admitted the read." });
  }
  return { affected: change.affected, launches };
}
