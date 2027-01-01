/**
 * an Errand with its merge approved ahead, reviewed and published, in the primary checkout of a repository that also holds
 * finished ones, up to its merge or just past it
 */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect } from "vitest";
import { runArc, runArcWithStdin } from "../../e2e/helpers.js";
import { localOutcome } from "../../fixtures/review-outcome.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { readErrandLog } from "../../../src/lib/merge-word/errand-log-read.js";
import { ReviewOutcomeSchema } from "../../../src/lib/store/kinds/review/outcome/schema.js";
import { readProjectIdentityBinding } from "../../../src/lib/store/project-identity.js";
import { recordReferences, type Store, type WritePlacement } from "../../../src/lib/store/index.js";
import { deriveLocalReviewTarget } from "../../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { execFileWithTimeLimit } from "../exec-file-with-time-limit.js";
import { makeGitExec } from "../integration.js";
import { PREPARED_REMOTE_PATH } from "../prepared-repository.js";
import { installReviewScenarioHost, readResult } from "../review-closure-e2e.js";
import { claimId, openErrands, type ErrandOwner } from "./finished-errand-fixture.js";
import { seedLocalReviewLaunch } from "./review-launch.js";
import { success } from "./suite-tools.js";

export const landing = "landing-ahead";
const branch = `chore/${landing}`, repository = "owner/repo", pullRequest = 42, url = `https://github.com/${repository}.git`;
const CONFIG = ".arc/system/arc-config.yml", changed = "src/landing.ts";
const settings = `branch.base: main\nbranch.protection: full\nreview.standard_sources: [delegated-agent]\nmerge.lock: draft\n`
  + "merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*]\nmerge.given_ahead_max_lines: 40\n";
/** the request that merges on the approval, which the primary checkout keeps out of its tree */
export const mergeRequest = ".git/merge.json";

const hostDirectory = (root: string): string => join(root, ".git", "scenario-host");
/** let a command find the repository's stand-in for the host first */
export const atHost = (root: string): NodeJS.ProcessEnv => ({ PATH: `${hostDirectory(root)}${delimiter}${process.env.PATH ?? ""}` });

/** the base branch takes the settings that let a merge be given ahead, and its remote reads as one on the host */
async function configureProject(root: string): Promise<void> {
  const git = makeGitExec(root), remote = join(root, PREPARED_REMOTE_PATH);
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  await writeFile(join(root, CONFIG), settings);
  await git("git", ["add", CONFIG]);
  await git("git", ["commit", "-m", "Let a merge be approved ahead"]);
  await git("git", ["remote", "set-url", "origin", url]);
  await git("git", ["config", `url.${remote}.insteadOf`, url]);
  await git("git", ["push", "--quiet", "origin", "main"]);
  await git("git", ["switch", "--quiet", "-c", branch, "main"]);
}

/** open the Errand as the command does, with the owner and the linked branch that the finished ones' records leave out */
async function openOwnErrand(own: Store, repositoryId: string): Promise<ErrandOwner> {
  const [owner] = await openErrands(own, [landing], false);
  if (owner === undefined) throw new Error("The Errand was not opened");
  const { reference, version, content, placement } = success(await own.read({ reference: recordReferences["work-item/record"](owner) }));
  const record = TransientIdentityRecordSchema.parse({ ...JSON.parse(content) as object, owner: "andrew" });
  success(await own.write({ action: "put", reference, expected: version, content: serializeTransientIdentityRecord(record),
    placement: placement as WritePlacement, links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "created", excluded: [] }] },
    provenance: { verb: "fixture", lifecycleAction: "seed" } }));
  return owner;
}

/** record one clean pass of the head, as the review that the merge rests on */
async function seedReview(root: string, owner: ErrandOwner, repositoryId: string): Promise<void> {
  const exec = makeGitExec(root);
  const target = await deriveLocalReviewTarget({ cwd: root, exec, baseRef: "main", repositoryId });
  const { family, store } = createReviewCompositionContext({ cwd: root, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review");
  const pass = ReviewOutcomeSchema.parse(localOutcome({ target, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    vehicle: { kind: "errand", identity: landing, claimId: claimId(landing) },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId(landing), headSha: target.headSha } }));
  await family.ports.outcomes.create(pass);
  await seedLocalReviewLaunch(store, owner, pass);
}

/**
 * let the primary checkout hold an open Errand, whose merge was given at its change gate and whose reviewed head is
 * published with its draft pull request open. a close keeps that checkout, where it would remove a linked one.
 */
export async function holdErrandToLand({ root, own }: { root: string; own: Store }): Promise<void> {
  const exec = makeGitExec(root), git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
  const { id: repositoryId } = await readProjectIdentityBinding(own), owner = await openOwnErrand(own, repositoryId);
  await configureProject(root);
  await writeWorktreeMarker(root, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-12-23T00:00:00.000Z",
    createdFor: { kind: "errand", slug: landing, claimId: claimId(landing) }, provisioning: "ready" });
  const host = await installReviewScenarioHost({ directory: hostDirectory(root), origin: join(root, PREPARED_REMOTE_PATH),
    branch, repository, pull: pullRequest });
  await host.control({ check: "SUCCESS" });
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, changed), "export const landing = true;\n");
  await git("add", changed);
  const asked = await runArc(["errand", "merge-word", "ask", landing, "--at", "change-gate", "--json"], root, { env: host.env });
  const { give } = readResult(asked, 0) as unknown as { give?: { argv: string[]; stdin: unknown } };
  if (give === undefined) throw new Error(`The merge was not offered: ${asked.stdout}`);
  await git("commit", "-m", "Land the change");
  const given = await runArcWithStdin(give.argv.slice(1), root, JSON.stringify(give.stdin), { env: host.env });
  expect(readResult(given, 0)).toMatchObject({ state: "written" });
  await git("push", "--quiet", "origin", branch);
  await host.open();
  await host.hold({ pull: { draft: true } });
  await seedReview(root, owner, repositoryId);
  await writeFile(join(root, mergeRequest), JSON.stringify({ schemaVersion: 1, kind: "given-ahead",
    identity: { slug: landing, claimId: claimId(landing), branch, generation: `errand-v1/${landing}/${claimId(landing)}` },
    approvedTarget: { repository, pullRequest, baseRef: "main", headRef: branch, headSha: await git("rev-parse", "HEAD") }, lane: "reviewed" }));
}

/** hold the Errand the same way, and have its pull request merged at the host by somebody else */
export async function holdLandedErrand(copy: { root: string; own: Store }): Promise<void> {
  await holdErrandToLand(copy);
  const { stdout } = await makeGitExec(copy.root)("git", ["rev-parse", "HEAD"]);
  await execFileWithTimeLimit(join(hostDirectory(copy.root), "gh"), ["api", `repos/${repository}/pulls/${String(pullRequest)}/merge`, "--method", "PUT",
    "--raw-field", `sha=${stdout.trim()}`, "--raw-field", "merge_method=merge"], { timeout: 30_000 });
}

/** the kinds of entry in the log of the Errand once it has landed, wherever the archive keeps it */
export async function landedLog(own: Store): Promise<string[]> {
  const listing = success(await own.list({ family: "work-item", kind: "work-item/record", filter: { locations: ["completed"] } }));
  const owner = listing.status === "complete" ? listing.records.find(({ reference }) => reference.owner.name === landing)?.reference.owner : undefined;
  if (owner === undefined) throw new Error("The landed Errand was not archived");
  const log = readErrandLog(success(await own.read({ reference: recordReferences["work-item/autonomy-log"](owner) })).content);
  if (log.status !== "read") throw new Error(log.reason);
  return log.entries.map(entry => entry.type === "merge-word" ? entry.entry : entry.type);
}
