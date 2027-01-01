/** the design copy a singleton commits on its reviewed head before the push, where the project tracks one */
import type { GitExec } from "../../../lib/git/exec.js";
import { resolveWorkUnitSpecExportPath } from "../../../lib/layout/index.js";
import type { Store } from "../../../lib/store/contract.js";
import type { Remedy } from "../../../lib/store/refusal.js";
import type { SingletonPublicationBoundary } from "../../../lib/store/kinds/review/integration-boundary/singleton.js";
import { writeDesignCopy } from "../../../lib/work-unit/design-export.js";
import type { ReviewLaunchDesign } from "../core/review-launch-design.js";
import { createSingletonStandardReviewReservation } from "../policy/integration-boundary-locus.js";
import { spineRemedy, type SpineRemedy } from "../../integration/spine-refusal.js";
import { resolveCommitInterlock } from "../../../lib/config/resolved-settings.js";
import type { PublishResult } from "../../../lib/work-unit/verbs/publish.js";
import { readBoundLaunchDesign } from "./review-launch-design.js";
import type { SingletonLaunch } from "./review-launch-amendment.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";

type Checkout = { cwd: string; exec: GitExec };
type ReadyBoundary = Extract<SingletonPublicationBoundary, { locus: "publication-ready" }>;
type SettledBoundary = Exclude<SingletonPublicationBoundary, { locus: "review-pending" }>;
/** the checkout publication runs in, with the options its re-run after a commit stop carries again */
type CopyCheckout = Checkout & { workUnit: string; rerun?: readonly string[] };

/** the one copy publication commits: its path and the exact text the design gives it */
export interface PublicationCopy { path: string; content: string }

/** a copy that cannot be committed as it stands, with the step that clears it */
export class PublicationCopyRefusal extends Error {
  constructor(readonly condition: string, readonly remedy: Remedy) {
    super(`${condition} ${remedy.text}`);
    this.name = "PublicationCopyRefusal";
  }
}

/** one deterministic copy of a design: the spec itself, or the PRD and then the RFC */
export function composeDesignCopy(design: ReviewLaunchDesign): string {
  return design.length === 1 ? design[0].content : design.map(part => part.content.replace(/\n*$/u, "\n")).join("\n");
}

/** read the design versions the latest launch bound into the copy publication commits, or nothing where the project tracks
 * no design documents */
export async function readPublicationCopy(input: { store: Store; owner: OwnerIdentity; workUnit: string; trackDesignDocs: string }):
Promise<PublicationCopy | null> {
  if (input.trackDesignDocs !== "specs") return null;
  const launch = (await listLiveReviewLaunches(input.store, input.owner)).map(({ value }) => value)
    .filter((value): value is SingletonLaunch => "artifacts" in value).at(-1);
  // readiness no launch reached bound no design for its reads, so there is no reviewed design to copy
  if (launch === undefined) return null;
  const design = await readBoundLaunchDesign(input.store, input.owner, launch.artifacts.design, "size the changeset and record a "
    + "criteria-walk launch, which binds the design as it stands, then settle pre-publication review and retry publication.");
  return { path: resolveWorkUnitSpecExportPath(input.workUnit), content: composeDesignCopy(design) };
}

async function readHead({ cwd, exec }: Checkout): Promise<string> {
  return (await exec("git", ["rev-parse", "--verify", "HEAD^{commit}"], { cwd })).stdout.trim();
}

// the exact tree check: one parent, the reviewed head, and a difference of the copy alone, holding its exact text
async function addsOnlyCopy({ cwd, exec }: Checkout, reviewedHead: string, head: string, copy: PublicationCopy): Promise<boolean> {
  const blob = (revision: string) => exec("git", ["rev-parse", "--verify", "--quiet", revision], { cwd })
    .then(result => result.stdout.trim(), () => "");
  const [parents, changed, held, expected] = await Promise.all([
    exec("git", ["rev-list", "--parents", "-n", "1", head], { cwd }),
    exec("git", ["diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", reviewedHead, head], { cwd }),
    blob(`${head}:${copy.path}`),
    exec("git", ["hash-object", "--stdin", `--path=${copy.path}`], { cwd, input: copy.content }),
  ]);
  return parents.stdout.trim() === `${head} ${reviewedHead}` && changed.stdout.split("\0").filter(Boolean).join("\n") === copy.path
    && held !== "" && held === expected.stdout.trim();
}

/** the head publication pushes: the reviewed head, an earlier run's commit of exactly this copy on it, or null */
export async function readPublicationHead(checkout: Checkout, reviewedHead: string, copy: PublicationCopy | null): Promise<string | null> {
  const head = await readHead(checkout);
  if (head === reviewedHead) return head;
  return copy !== null && await addsOnlyCopy(checkout, reviewedHead, head, copy) ? head : null;
}

/** the stop a manual commit interlock gives publication: the copy written and staged, and its exact commit left to the session */
export interface PublicationCopyCommitStop { status: "commit-required"; reason: string; continuation: SpineRemedy; retry: SpineRemedy }

/** the caller's own publication options, which its re-run after the copy's commit carries again */
export function publishRerun(options: { action?: string; allowAdvisories?: boolean }): string[] {
  return [...options.action === undefined ? [] : ["--action", options.action], ...options.allowAdvisories === true
    ? ["--allow-advisories"] : []];
}

/** print the copy's commit stop: its JSON, or the commit's text and then the re-run's */
export function writeCopyCommitStop(stop: PublicationCopyCommitStop, json: boolean): void {
  process.stdout.write(json ? `${JSON.stringify(stop)}\n` : `${stop.continuation.text}\n${stop.retry.text}\n`);
}

function copyCommitArgs(workUnit: string, path: string): string[] {
  return ["commit", "-m", `docs(${workUnit}): add the design copy for review`, "-m", `Context: meta-${workUnit}.md (prepublication)`,
    "--", path];
}

/** stage the copy on the reviewed head, refusing staged changes beyond it; whether its commit is still owed */
async function stagePublicationCopy(checkout: Checkout & { workUnit: string }, copy: PublicationCopy): Promise<boolean> {
  const { cwd, exec } = checkout;
  const staged = (await exec("git", ["diff", "--cached", "--name-only", "--no-renames", "--ignore-submodules=none", "-z",
    "HEAD"], { cwd })).stdout.split("\0").filter(path => path !== "" && path !== copy.path);
  if (staged.length > 0) {
    throw new PublicationCopyRefusal(`The index holds staged changes beyond the design copy: ${staged.join(", ")}.`, {
      text: "Set them aside and retry publication, or commit them and review the new head first. A stash leaves a submodule "
        + "staged: unstage one with `git restore --staged -- <path>`",
      argv: ["git", "stash", "push", "--staged", "--message", `set aside before publishing ${checkout.workUnit}`] });
  }
  await writeDesignCopy({ cwd, exec, stageMatching: true }, copy.path, copy.content);
  // a reviewed head that already holds this exact copy publishes as it is
  return (await exec("git", ["diff", "--cached", "--name-only", "HEAD", "--", copy.path], { cwd })).stdout.trim() !== "";
}

/**
 * commit the staged copy where the interlock releases workflow commits, or name the commit and publication's re-run;
 * the caller checks the head either makes
 */
async function commitPublicationCopy(checkout: CopyCheckout, copy: PublicationCopy): Promise<PublicationCopyCommitStop | null> {
  const { cwd, exec, workUnit, rerun = [] } = checkout;
  if (!await stagePublicationCopy(checkout, copy)) return null;
  const args = copyCommitArgs(workUnit, copy.path);
  if ((await resolveCommitInterlock({ cwd, exec })).value === "on-workflow") {
    await exec("git", args, { cwd });
    return null;
  }
  const reason = `Publication staged the design copy ${copy.path} on the reviewed head; its commit is the session's own.`;
  return { status: "commit-required", reason,
    continuation: spineRemedy(reason, "Commit the design copy alone under the commit interlock", ["git", ...args]),
    retry: spineRemedy("After the commit, publication finds the design copy's commit on the reviewed head and publishes it.",
      "Run publication again", ["arc", "publish", workUnit, ...rerun]) };
}

/** the ready boundary at the head publication pushes, any reserved hosted review pinned to that head */
export function boundaryAtPublishedHead(boundary: ReadyBoundary, headSha: string): ReadyBoundary {
  if (headSha === boundary.headSha) return boundary;
  const { reservation } = boundary;
  if (reservation === null || reservation.target.kind !== "pinned-head") return { ...boundary, headSha };
  const [sourceId = ""] = reservation.sources;
  return { ...boundary, headSha, reservation: createSingletonStandardReviewReservation({ ownerUid: boundary.ownerUid, headSha,
    repository: reservation.target.repository, sourceId, sources: reservation.sources, obligation: reservation.obligation }) };
}

/** the refusal a head that is neither the reviewed head nor its copy's commit takes */
export function publicationHeadMoved(workUnit: string): Extract<PublishResult, { status: "rejected" }> {
  const reason = "The checkout moved after pre-publication readiness.";
  return { status: "rejected", reason, remedy: spineRemedy(reason, "Resolve pre-publication review at this head and retry",
    ["arc", "review", "pre-publication", workUnit]) };
}

/**
 * under the admission lock, publish the boundary at the copy's commit once the workflow or the session has made it
 */
export async function publishWithDesignCopy(checkout: CopyCheckout, boundary: SettledBoundary,
  copy: PublicationCopy | null, publish: (published: SettledBoundary, reviewedHead?: string) =>
    Promise<PublishResult<SingletonPublicationBoundary>>): Promise<PublishResult<SingletonPublicationBoundary> | PublicationCopyCommitStop> {
  if (copy === null || boundary.locus !== "publication-ready") return publish(boundary);
  try {
    const stop = await readHead(checkout) === boundary.headSha ? await commitPublicationCopy(checkout, copy) : null;
    if (stop !== null) return stop;
  } catch (error) {
    if (!(error instanceof PublicationCopyRefusal)) throw error;
    return { status: "rejected", reason: error.condition,
      remedy: spineRemedy(error.condition, error.remedy.text, error.remedy.argv ?? ["arc", "publish", checkout.workUnit]) };
  }
  const head = await readPublicationHead(checkout, boundary.headSha, copy);
  if (head === null) return publicationHeadMoved(checkout.workUnit);
  return publish(boundaryAtPublishedHead(boundary, head), head === boundary.headSha ? undefined : boundary.headSha);
}
