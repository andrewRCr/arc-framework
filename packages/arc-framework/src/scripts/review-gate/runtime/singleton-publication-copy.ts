/** the design copy a singleton commits on its reviewed head before the push, where the project tracks one */
import type { GitExec } from "../../../lib/git/exec.js";
import { resolveWorkUnitSpecExportPath } from "../../../lib/layout/index.js";
import type { Store } from "../../../lib/store/contract.js";
import type { Remedy } from "../../../lib/store/refusal.js";
import type { SingletonPublicationBoundary } from "../../../lib/store/kinds/review/integration-boundary/singleton.js";
import { writeDesignCopy } from "../../../lib/work-unit/design-export.js";
import type { ReviewLaunchDesign } from "../core/review-launch-design.js";
import { createSingletonStandardReviewReservation } from "../policy/integration-boundary-locus.js";
import { spineRemedy } from "../../integration/spine-refusal.js";
import type { PublishResult } from "../../../lib/work-unit/verbs/publish.js";
import { readBoundLaunchDesign } from "./review-launch-design.js";
import type { SingletonLaunch } from "./review-launch-amendment.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";

type Checkout = { cwd: string; exec: GitExec };
type ReadyBoundary = Extract<SingletonPublicationBoundary, { locus: "publication-ready" }>;
type SettledBoundary = Exclude<SingletonPublicationBoundary, { locus: "review-pending" }>;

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
    exec("git", ["diff", "--name-only", "--no-renames", "-z", reviewedHead, head], { cwd }),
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

/** commit the copy on the reviewed head, refusing staged changes beyond it; the caller checks the head it made */
export async function commitPublicationCopy(checkout: Checkout & { workUnit: string }, copy: PublicationCopy): Promise<void> {
  const { cwd, exec } = checkout;
  const staged = (await exec("git", ["diff", "--cached", "--name-only", "--no-renames", "-z", "HEAD"], { cwd })).stdout
    .split("\0").filter(path => path !== "" && path !== copy.path);
  if (staged.length > 0) {
    throw new PublicationCopyRefusal(`The index holds staged changes beyond the design copy: ${staged.join(", ")}.`, {
      text: "Set them aside and retry publication, or commit them and review the new head first",
      argv: ["git", "stash", "push", "--staged", "--message", `set aside before publishing ${checkout.workUnit}`] });
  }
  await writeDesignCopy({ cwd, exec, stageMatching: true }, copy.path, copy.content);
  // a reviewed head that already holds this exact copy publishes as it is
  if ((await exec("git", ["diff", "--cached", "--name-only", "HEAD", "--", copy.path], { cwd })).stdout.trim() === "") return;
  await exec("git", ["commit", "--quiet", "-m", `docs(${checkout.workUnit}): add the design copy for review`,
    "-m", `Context: meta-${checkout.workUnit}.md (prepublication)`, "--", copy.path], { cwd });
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

/** under the admission lock, commit the copy where one is owed, then publish the boundary at the head that results */
export async function publishWithDesignCopy(checkout: Checkout & { workUnit: string }, boundary: SettledBoundary,
  copy: PublicationCopy | null, publish: (published: SettledBoundary, reviewedHead?: string) =>
    Promise<PublishResult<SingletonPublicationBoundary>>): Promise<PublishResult<SingletonPublicationBoundary>> {
  if (copy === null || boundary.locus !== "publication-ready") return publish(boundary);
  try {
    if (await readHead(checkout) === boundary.headSha) await commitPublicationCopy(checkout, copy);
  } catch (error) {
    if (!(error instanceof PublicationCopyRefusal)) throw error;
    return { status: "rejected", reason: error.condition,
      remedy: spineRemedy(error.condition, error.remedy.text, error.remedy.argv ?? ["arc", "publish", checkout.workUnit]) };
  }
  const head = await readPublicationHead(checkout, boundary.headSha, copy);
  if (head === null) return publicationHeadMoved(checkout.workUnit);
  return publish(boundaryAtPublishedHead(boundary, head), head === boundary.headSha ? undefined : boundary.headSha);
}
