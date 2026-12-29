/** Publish one caller-approved adversarial pass on its named work-unit generation. */
import { storeRemedyText } from "../../../lib/store/native-refusal.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import { readWorkUnit } from "../../../lib/store/lifecycle-write.js";
import { resolveCurrentWorkUnit } from "../../../lib/store/current-work-unit.js";
import { RecordVersionSchema, recordReferences, sameOwner, type OwnerIdentity, type RecordVersion } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import type { StoreResult } from "../../../lib/store/refusal.js";
import type { StoreRecord } from "../../../lib/store/read.js";
import { StoreRefusalError } from "../../../lib/store/refusal-error.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { ReviewAdversarialPassSchema, type ReviewAdversarialPass } from "../../../lib/store/kinds/review/adversarial-pass/schema.js";
import { parseReviewAdversarialPass } from "../../../lib/store/kinds/review/adversarial-pass/parser.js";
import { readReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { ReviewAdversarialRecordEnvelopeSchema } from "../core/adversarial-record-schema.js";
import type { ReviewAdversarialRecordRequest, ReviewAdversarialRecordEnvelope } from "../core/adversarial-record-schema.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { resolveReviewInvocation } from "./invocation.js";
import { readAmendmentCriteriaScope } from "./review-launch-amendment.js";
import { readEarlierCodePasses } from "./review-launch-earlier-code.js";
import { adversarialRecordStep } from "../../../lib/store/pre-flip-steps.js";
import { isDesignUnitPublished } from "./design-unit-publication.js";

/** Recoverable input or storage failure at the adversarial recording boundary. */
class AdversarialRecordError extends Error {
  constructor(readonly code: "unsupported" | "invalid-input" | "corrupt-state", message: string,
    readonly remedy?: { text: string }) { super(message); this.name = "AdversarialRecordError"; }
}

/** Derive immutable recording coordinates from the store and publish one pass. */
export async function recordApprovedAdversarialPass(request: ReviewAdversarialRecordRequest,
  options: ReviewInvocationInput & { publicCommand?: true }): Promise<ReviewAdversarialRecordEnvelope> {
  const input = resolveReviewInvocation(options);
  if (!input.store.capabilities.stateOffBranch) {
    throw new AdversarialRecordError("unsupported", "Adversarial pass records require off-branch state.",
      { text: adversarialRecordStep(request.activity, request.workUnit) });
  }
  const primary = requireRead(input.store, await readWorkUnit(input.store, request.workUnit),
    `Design unit \`${request.workUnit}\`: `);
  if (primary.conflicts.length > 0)
    throw new AdversarialRecordError("corrupt-state", "Resolve the design unit's metadata conflicts, then retry.");
  const owner = primary.reference.owner;
  if (input.workItem !== undefined && !sameOwner(input.workItem, owner)) {
    throw new AdversarialRecordError("invalid-input", "The requested slug and selected work-item generation differ."
      + " Select the matching design unit, then retry.");
  }
  const code = request.activity === "verification" || request.activity === "criteria";
  if (code) await requireCheckoutHolds(input.store, options.cwd, owner, request.workUnit);
  const launch = request.launchId === undefined ? undefined : await requireCriteriaLaunch(input, owner, request.launchId);
  if (options.publicCommand === true) await requirePublishedRepairReply(input, owner, request);
  const artifacts = launch?.artifacts ?? await readArtifactVersions(input.store, owner, request.activity);
  const codeHead = launch?.binding.singleton.headSha ?? (code
    ? (await options.exec("git", ["rev-parse", "HEAD"], { cwd: options.cwd })).stdout.trim() : undefined);
  const { workUnit, launchId, ...header } = request;
  void workUnit;
  const pass = ReviewAdversarialPassSchema.parse({ ...header, artifacts,
    ...(codeHead === undefined ? {} : { codeHead }), ...(launchId === undefined ? {} : { launchId }) });
  const amendment = launch === undefined ? undefined : await readAmendmentCriteriaScope(input.store, owner, launch);
  const earlierCodePasses = launch === undefined || amendment === undefined ? []
    : await readEarlierCodePasses({ ...options, ...input }, input.store, owner, launch, amendment.launches);
  const result = await savePass(input.store, owner, pass);
  return amendment === undefined ? result : { ...result, payload: { ...result.payload, criteriaReadScope: amendment.affected,
    ...(earlierCodePasses.length === 0 ? {} : { earlierCodePasses }) } };
}

async function requirePublishedRepairReply(input: ReturnType<typeof resolveReviewInvocation>, owner: OwnerIdentity,
  request: ReviewAdversarialRecordRequest): Promise<void> {
  if (request.launchId === undefined || !request.dispositions.some(row => row.action === "fix")
    || !await isDesignUnitPublished(input, owner)) return;
  throw new ReviewOwnerSelectionError("invalid-input", `The repair from launch ${request.launchId} needs the Owner's answers after publication.`, {
    text: "Open that launch's findings question with arc review respond and reply with the Owner's approval and both answers for each repair.",
    argv: ["arc", "review", "respond", "--schema"],
  });
}

function passRecorded(key: PassKey, version: RecordVersion): ReviewAdversarialRecordEnvelope {
  return ReviewAdversarialRecordEnvelopeSchema.parse({ schemaVersion: 1, mode: "review-adversarial-record", diagnostics: [],
    state: "recorded", nextAction: "none", payload: { key, version } });
}

async function savePass(store: Store, owner: OwnerIdentity, pass: ReviewAdversarialPass): Promise<ReviewAdversarialRecordEnvelope> {
  const history = await listAdversarialPasses(store, owner, pass.activity);
  const replay = replayPass(history, pass);
  if (replay !== null) return replay;
  const highest = history.reduce((max, { key }) => Math.max(max, key.number), 0);
  if (highest >= Number.MAX_SAFE_INTEGER) {
    throw new AdversarialRecordError("corrupt-state", "The adversarial pass number is exhausted. Repair the pass history before retrying.");
  }
  const key = { activity: pass.activity, number: highest + 1 };
  const written = await store.write({ action: "put", reference: recordReferences["review/adversarial-pass"](owner, key),
    expected: null, content: canonicalize(pass), provenance: { verb: "review-adversarial-record", lifecycleAction: "create",
      ...("codeHead" in pass ? { codeHead: pass.codeHead } : {}) } });
  if ("launchId" in pass && written.status === "refused" && written.refusal.code === "version-conflict") {
    const concurrent = replayPass(await listAdversarialPasses(store, owner, pass.activity), pass);
    if (concurrent !== null) return concurrent;
  }
  return passRecorded(key, RecordVersionSchema.parse(requireWrite(store, written).version));
}

type PassKey = ReviewAdversarialRecordEnvelope["payload"]["key"];
type PassHistoryEntry = { key: PassKey; pass: ReviewAdversarialPass; version: RecordVersion };

function replayPass(history: readonly PassHistoryEntry[], pass: ReviewAdversarialPass): ReviewAdversarialRecordEnvelope | null {
  if (!("launchId" in pass)) return null;
  const matches = history.filter(entry => "launchId" in entry.pass && entry.pass.launchId === pass.launchId);
  const existing = matches[0];
  if (existing === undefined) return null;
  if (matches.length > 1) {
    throw new AdversarialRecordError("corrupt-state", "More than one criteria pass names this launch. Repair the pass history, then retry.");
  }
  if (canonicalize(existing.pass) !== canonicalize(pass)) {
    throw new AdversarialRecordError("invalid-input", "A different criteria pass was already recorded for this launch.",
      { text: "Replay the original approved pass, or launch a new criteria read." });
  }
  return passRecorded(existing.key, existing.version);
}

/** validate that the launch admitted a criteria read for this design generation */
export async function requireCriteriaLaunch(input: ReturnType<typeof resolveReviewInvocation>, owner: OwnerIdentity, id: string) {
  const launch = (await readReviewLaunch(input.store, owner, id))?.value;
  if (owner.type !== "work-item" || launch === undefined || !("artifacts" in launch)
    || launch.binding.singleton.uid !== owner.uid || launch.repositoryId !== await input.projectId()) {
    throw new AdversarialRecordError("invalid-input", "The criteria launch does not belong to this design unit generation.",
      { text: "Supply the launch that began this design unit's criteria read, then retry." });
  }
  if (launch.criteriaRead === undefined || launch.skippedReads?.some(skip => skip.read === "criteria") === true) {
    throw new AdversarialRecordError("invalid-input", "This launch did not admit a criteria read.",
      { text: "Use the recorded author marks, or launch a fresh criteria read when a reader can run." });
  }
  return launch;
}

// A code pass binds the checkout's HEAD, which is the work unit's code only in the checkout holding that work unit. A
// claim the checkout could not read, or one naming several work units, is the checkout's state to repair, not a
// direction to move.
async function requireCheckoutHolds(store: Store, cwd: string, owner: OwnerIdentity, workUnit: string): Promise<void> {
  const current = await resolveCurrentWorkUnit({ cwd, store });
  if (current.status === "resolved" && sameOwner(current.candidate.reference.owner, owner)) return;
  if (current.status !== "resolved" && current.warnings.length > 0) {
    throw new AdversarialRecordError("corrupt-state",
      `This checkout's design-unit claim could not be read. ${current.warnings.join(" ")}`);
  }
  if (current.status === "ambiguous") {
    throw new AdversarialRecordError("corrupt-state", "This checkout's claim names more than one design unit ("
      + `${current.candidates.map(({ reference }) => `\`${reference.owner.name}\``).join(", ")}). Repair the checkout's claim, then retry.`);
  }
  throw new AdversarialRecordError("invalid-input",
    `This checkout does not hold design unit \`${workUnit}\`, so its HEAD is not `
    + `that design unit's code. Run the command from design unit \`${workUnit}\`'s checkout, then retry.`);
}

// Absence and a slug naming an Errand are the caller's input to correct; a stored record that does not decode, and every
// other refusal, report as the store's.
function requireRead<T>(store: Store, result: StoreResult<T>, context = ""): T {
  if (result.status === "ok") return result.result;
  const refusal = result.refusal;
  if (refusal.code === "not-found" || (refusal.code === "record-malformed" && refusal.rule === "lifecycle.work-unit")) {
    throw new AdversarialRecordError("invalid-input", `${context}${refusal.condition} ${storeRemedyText(store, refusal.remedy)}`);
  }
  throw new StoreRefusalError(refusal, store.capabilities.stateOffBranch);
}

// A refused write check is the caller's approved pass to correct; every other refusal reports as the store's.
function requireWrite<T>(store: Store, result: StoreResult<T>): T {
  if (result.status === "ok") return result.result;
  if (result.refusal.code === "not-found" || result.refusal.code === "record-malformed") {
    throw new AdversarialRecordError("invalid-input", `${result.refusal.condition} ${storeRemedyText(store, result.refusal.remedy)}`);
  }
  throw new StoreRefusalError(result.refusal, store.capabilities.stateOffBranch);
}

async function artifactVersion(store: Store, owner: OwnerIdentity, artifact: "draft" | "spec" | "task-list",
  optional = false): Promise<RecordVersion | undefined> {
  const read = await store.read({ reference: recordReferences[`work-item/${artifact}`](owner) });
  if (optional && read.status === "refused" && read.refusal.code === "not-found") return undefined;
  const record = requireRead(store, read);
  if (record.conflicts.length > 0) throw new AdversarialRecordError("corrupt-state", `Resolve the ${artifact} conflicts, then retry.`);
  return record.version;
}

async function readArtifactVersions(store: Store, owner: OwnerIdentity, activity: ReviewAdversarialRecordRequest["activity"]) {
  if (activity === "draft-readiness") return { draft: await artifactVersion(store, owner, "draft") };
  const spec = await artifactVersion(store, owner, "spec");
  if (activity === "spec-finalization") {
    const draft = await artifactVersion(store, owner, "draft", true);
    return { spec, ...(draft === undefined ? {} : { draft }) };
  }
  return { spec, taskList: await artifactVersion(store, owner, "task-list") };
}

/** read the complete approved pass history for one activity and owner */
export async function listAdversarialPasses(store: Store, owner: OwnerIdentity,
  activity: ReviewAdversarialPass["activity"]): Promise<PassHistoryEntry[]> {
  const listing = requireRead(store, await store.list({ family: "review", kind: "review/adversarial-pass", owner }));
  if (listing.status === "absent") return [];
  if (listing.status === "unreadable") throw new AdversarialRecordError("corrupt-state", `${listing.condition} ${storeRemedyText(store, listing.remedy)}`);
  if (listing.missed || listing.diagnostics.length > 0) {
    const details = listing.diagnostics.map(entry => `${entry.condition} ${storeRemedyText(store, entry.remedy)}`).join(" ");
    throw new AdversarialRecordError("corrupt-state", `Adversarial pass listing is incomplete. ${details} Restore a complete listing, then retry.`);
  }
  return listing.records.map(readPassEntry).filter(entry => entry.key.activity === activity);
}

function readPassEntry(record: StoreRecord): PassHistoryEntry {
  const pass = parseReviewAdversarialPass(record.content), key = record.reference.key;
  if (record.conflicts.length > 0 || pass === null || typeof key !== "object" || key.activity !== pass.activity) {
    throw new AdversarialRecordError("corrupt-state", "Repair the conflicting or malformed adversarial pass records, then retry.");
  }
  return { key: { activity: pass.activity, number: key.number }, pass, version: record.version };
}
