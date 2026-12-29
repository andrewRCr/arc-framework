/**
 * the publication act a returned criteria read's ask approves: the read's record, verification's close, then the
 * publication itself.
 *
 * each effect is written once: the recorder replays a pass already recorded for its launch, a closed task is left as it
 * is, and a readiness the act's own record moved is carried to the boundary before the claim reads it. A retry after
 * any of them completes the rest.
 *
 * @module
 */
import { SlugSchema } from "../lib/kernel/schema/slug.js";
import { recordReferences, type OwnerIdentity } from "../lib/store/identity.js";
import type { StoreRecord } from "../lib/store/read.js";
import { readStoredSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../lib/store/kinds/review/integration-boundary/access.js";
import { readNamedVerificationTask, VerificationTaskRefusal } from "../lib/work-unit/verification-task.js";
import { runTaskClose } from "../lib/work-unit/verbs/task-close.js";
import { spineRemedy, type SpineRemedy } from "../scripts/integration/spine-refusal.js";
import { PublicationCriteriaActSchema, type PublicationCriteriaAct } from "../scripts/review-gate/core/adversarial-record-schema.js";
import { recordApprovedAdversarialPass } from "../scripts/review-gate/runtime/adversarial-record-command.js";
import { createReviewCompositionContext } from "../scripts/review-gate/runtime/composition-context.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "../scripts/review-gate/runtime/invocation.js";
import { readSingletonPublicationReadiness } from "../scripts/review-gate/runtime/readiness-binding.js";

type Snapshot = Awaited<ReturnType<typeof readStoredSubmissionBoundaryVersioned>>;
type ActResult = { status: "acted"; snapshot: Snapshot } | { status: "rejected"; reason: string; remedy: SpineRemedy };

interface ActInput {
  invocation: ReviewInvocationInput & ReviewInvocationContext & { workItem: OwnerIdentity };
  workUnit: string;
  baseBranch: string;
  readText(source: string): Promise<string>;
  source: string;
}

function rejected(workUnit: string, reason: string, repair: string): ActResult {
  return { status: "rejected", reason, remedy: spineRemedy(reason, repair, ["arc", "publish", workUnit, "--json", "--criteria-result", "-"]) };
}

/** write the returned read's record, close verification and carry readiness, then reread the boundary to claim */
export async function actOnPublicationCriteria(input: ActInput): Promise<ActResult> {
  const { invocation, workUnit } = input;
  const act = PublicationCriteriaActSchema.safeParse(JSON.parse(await input.readText(input.source)));
  if (!act.success) {
    return rejected(workUnit, `The publication act's criteria result is malformed: ${act.error.issues[0]?.message ?? "invalid input"}.`,
      "Resubmit the stdin the publication ask's continuation carries, with the Owner's approval added");
  }
  let pass: number;
  try { pass = await recordReturnedRead(invocation, workUnit, act.data); }
  catch (error) {
    if (!(error instanceof Error) || !("remedy" in error)) throw error;
    const remedy = (error as { remedy?: { text?: string } }).remedy?.text;
    return rejected(workUnit, error.message, remedy ?? "Repair the criteria pass history, then retry");
  }
  const closed = await closeVerification(input);
  if (closed !== null) return closed;
  return { status: "acted", snapshot: await carryReadiness(invocation, workUnit, pass) };
}

/** record a clean criteria read under the Owner's answer at the ask that showed it, and name its pass */
export async function recordReturnedRead(invocation: ActInput["invocation"], workUnit: string, act: PublicationCriteriaAct): Promise<number> {
  const { approval, schemaVersion, ...result } = act;
  const recorded = await recordApprovedAdversarialPass({ ...result, schemaVersion, activity: "criteria",
    workUnit: SlugSchema.parse(workUnit), dispositions: [], ...approval }, invocation);
  return recorded.payload.key.number;
}

// an unreadable task list is left to publication's own witness check, which refuses with its repair
async function closeVerification({ invocation, workUnit, baseBranch }: ActInput): Promise<ActResult | null> {
  let task;
  try { ({ task } = await readNamedVerificationTask(invocation.store, workUnit, invocation.workItem)); }
  catch (error) {
    if (!(error instanceof VerificationTaskRefusal)) throw error;
    return null;
  }
  if (task.state === "closed") return null;
  const closed = await runTaskClose({ store: invocation.store, projectId: invocation.projectId, cwd: invocation.cwd, slug: workUnit,
    exec: invocation.exec, baseBranch }, { ids: [task.id], stateOnly: true });
  return closed.status === "closed" ? null : rejected(workUnit, closed.reason, closed.remedy.text);
}

// the stored readiness was composed before this act's record existed; it still holds where that record is the only fact
// that moved since, and anything else that moved leaves it for the claim to refuse
async function carryReadiness(invocation: ActInput["invocation"], workUnit: string, pass: number): Promise<Snapshot> {
  const { workItem: owner, cwd } = invocation;
  const store = invocation.reads?.live ?? invocation.store;
  const { family } = createReviewCompositionContext(invocation);
  const lock = family.ports.inFlight.withReviewAdmissionLock;
  if (lock === undefined) throw new Error("The singleton admission lock is unavailable.");
  return lock(async () => {
    const snapshot = await readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store, owner });
    const { boundary } = snapshot;
    if (boundary?.schemaVersion !== 3 || boundary.locus !== "publication-ready") return snapshot;
    const repositoryId = await invocation.projectId();
    const record = recordReferences["review/adversarial-pass"](owner, { activity: "criteria", number: pass });
    const omit = ({ reference }: StoreRecord) => reference.kind === record.kind && typeof reference.key === "object"
      && reference.key.activity === "criteria" && reference.key.number === pass;
    const read = (left?: typeof omit) => readSingletonPublicationReadiness({ store, workItem: owner, repositoryId,
      inFlight: family.ports.inFlight, ...(left === undefined ? {} : { omit: left }) });
    const live = await read();
    if (live.status !== "complete" || live.digest === boundary.readinessBinding) return snapshot;
    const before = await read(omit);
    if (before.status !== "complete" || before.digest !== boundary.readinessBinding) return snapshot;
    await writeSubmissionBoundary(cwd, { ...boundary, readinessBinding: live.digest }, snapshot.version, { store, owner });
    return readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store, owner });
  });
}
