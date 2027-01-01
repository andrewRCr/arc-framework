/** the conditions on a merge given ahead, over what the merge command itself reads of a real repository and a stand-in GitHub, and the merge they let through */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readGivenAheadSettings } from "../../src/lib/merge-given-ahead/settings.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { machineIdPath } from "../../src/lib/store/machine-id.js";
import { createErrandMergeDependencies } from "../../src/scripts/integration/errand-merge-composition.js";
import { ErrandMergeRequestSchema, readApprovedMerge } from "../../src/scripts/integration/errand-merge.js";
import { createGivenAheadMergeDependencies } from "../../src/scripts/integration/errand-merge-word-composition.js";
import { GivenAheadMergeRequestSchema, mergeErrandGivenAhead } from "../../src/scripts/integration/errand-merge-word.js";
import { checkGivenAheadConditions, type GivenAheadResult } from "../../src/scripts/integration/given-ahead-conditions.js";
import { composeGivenAheadInput, createGivenAheadPorts } from "../../src/scripts/integration/given-ahead-reads.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import type { ReviewClosure } from "../../src/scripts/review-gate/review-closure-schema.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { errandLog, MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { publishedCheckHost, publishedRepository, pullRequestRun } from "../helpers/github-published-checks.js";
import { createOverlapFixture, writeIn } from "../helpers/in-flight-overlap-fixture.js";
import { addBareRemote, makeGitExec } from "../helpers/integration.js";

const repository = "owner/repo", testMerge = "9".repeat(40);
const reviewed: ReviewClosure = { blockers: [], retired: [],
  codeBar: { completeProducerId: "pass-1", throughProducerId: "pass-1", critical: 0, major: 0, localFixReads: false } };
const row = (state: "SUCCESS" | "SKIPPED") => ({ name: "CI", state, bucket: state === "SUCCESS" ? "pass" : "skipping",
  link: `https://github.com/${repository}/actions/runs/151/job/123` });

/** what GitHub answers now, which a case changes between the reads it means to tell apart, and what was asked of it that changes anything */
interface GitHub { mergeState: () => "clean" | "blocked"; rows: () => unknown[]; squash: boolean; draft: boolean; merged: boolean; changed: string[] }

function github({ head, base, branch }: { head: string; base: string; branch: string }, now: GitHub): HostedProcessRunner {
  const checks = publishedCheckHost({ contexts: ["CI"], rows: () => now.rows(), head: () => head, base: () => base, mergeState: () => now.mergeState(),
    runs: () => [pullRequestRun({ head_sha: head, pull_requests: [{ number: 42, head: { sha: head }, base: { repo: { id: publishedRepository.id } } }] })] });
  return { run: async (args, options) => {
    const endpoint = args.at(-1) ?? "", answer = (value: object) => ({ stdout: JSON.stringify(value), stderr: "" });
    if (endpoint === `repos/${repository}`) return answer({ allow_merge_commit: true, allow_rebase_merge: false, allow_squash_merge: now.squash });
    if (endpoint.endsWith(`/commits/${testMerge}`)) return answer({ parents: [{ sha: base }, { sha: head }] });
    if (args[0] === "repo") return answer({ nameWithOwner: repository, defaultBranchRef: { name: "main" } });
    if (args[0] === "pr" && args[1] === "ready") {
      now.draft = args.includes("--undo");
      now.changed.push(now.draft ? "locked" : "unlocked");
      return answer({});
    }
    if (args.includes("PUT")) {
      now.merged = true;
      now.changed.push(args.filter(arg => /^(?:sha|merge_method)=/u.test(arg)).join(" "));
      return answer({ merged: true, sha: testMerge, message: "Merged." });
    }
    const result = await checks.run(args, options);
    if (!endpoint.endsWith("/pulls/42")) return result;
    const { head: at, ...pull } = JSON.parse(result.stdout) as { head: object };
    return answer({ ...pull, state: "open", draft: now.draft, merged: now.merged, mergeable: true, merge_commit_sha: testMerge,
      head: { ...at, ref: branch, repo: { full_name: repository } } });
  } };
}

/** an Errand's published change to one file, beside one other Errand in flight, at a base whose settings let its merge be given ahead */
async function publishedErrand() {
  const f = await createOverlapFixture(), { root, asking } = f;
  const git = async (cwd: string, ...args: string[]) => (await makeGitExec(cwd)("git", args)).stdout.trim();
  await writeIn(root, ".arc/system/arc-config.yml", "branch.base: main\nbranch.protection: full\nteam.mode: false\nsession.remote_sync: disabled\nmerge.lock: draft\n"
    + "merge.given_ahead: true\nmerge.given_ahead_excluded_paths: [.github/*]\n");
  await git(root, "commit", "-qam", "let a merge be given ahead");
  const other = await f.errand("other", { files: { "src/other.ts": "changed\n" } });
  await addBareRemote(root);
  await git(asking.path, "reset", "-q", "--hard", "main");
  await writeIn(asking.path, "src/shared.ts", "export const shared = 2;\n");
  await git(asking.path, "commit", "-qam", "change a file");
  const head = await git(asking.path, "rev-parse", "HEAD"), base = await git(root, "rev-parse", "main");

  const now: GitHub = { mergeState: () => "clean", rows: () => [row("SUCCESS")], squash: false, draft: false, merged: false, changed: [] };
  const runner = github({ head, base, branch: asking.branch }, now), { path: cwd } = asking, exec = makeGitExec(cwd), { store } = f;
  const merge = { ...createErrandMergeDependencies({ cwd, exec, store, identity: "test-user", slug: asking.slug, hostedRunner: runner,
    changeRequestPort: { resolveRepository: async () => repository, readHeadRef: async () => ({ local: head, remote: head }),
      listByHead: async () => [{ number: 42, url: `https://example.test/${repository}/pull/42`, state: "OPEN", baseRefName: "main",
        headRefName: asking.branch, headRefOid: head }],
      searchByHeadSha: async () => [], isAncestor: async () => false } }), readClosure: async () => reviewed };
  const settings = await readGivenAheadSettings(cwd, base), method = await merge.resolveMergeMethod(repository, "main");
  if (settings.state !== "on" || method.state !== "validated") throw new Error("Expected a merge that can be given ahead.");
  const { policyFingerprint } = method;
  const shown = { termsDigest: settings.termsDigest, baseBranch: "main", method: method.method, policyFingerprint };
  const check = async (): Promise<GivenAheadResult> => {
    const request = ErrandMergeRequestSchema.parse({ schemaVersion: 1, identity: await merge.readCurrentIdentity(), lane: "reviewed",
      approvedTarget: { repository, pullRequest: 42, baseRef: "main", headRef: asking.branch, headSha: head },
      mergeMethod: { method: method.method, policyFingerprint } });
    const read = await readApprovedMerge({ submitted: request, completed: request }, merge);
    if (read.stopped !== undefined) throw new Error(`The merge stopped before its lock: ${JSON.stringify(read.stopped)}`);
    return checkGivenAheadConditions(composeGivenAheadInput(read, shown, true),
      createGivenAheadPorts({ cwd, exec, rawExec: createRawGitExec(cwd), runner, store, identity: "test-user" }));
  };
  const target = { repository, pullRequest: 42, baseRef: "main", headRef: asking.branch, headSha: head };
  /** run the merge given ahead as the command does, over this store and this host */
  const mergeAhead = async () => {
    const identity = await merge.readCurrentIdentity(), command = new ReviewCommandReads(exec);
    return command.run(() => mergeErrandGivenAhead(
      GivenAheadMergeRequestSchema.parse({ schemaVersion: 1, kind: "given-ahead", identity, approvedTarget: target, lane: "reviewed" }),
      createGivenAheadMergeDependencies(merge, { reads: command.forCheckout(cwd, { store, readIdentity: async () => SlugSchema.parse("test-user") }),
        cwd, identity: "test-user", errand: identity, hostedRunner: runner })));
  };
  const log = recordReferences["work-item/autonomy-log"](OwnerIdentitySchema.parse({ type: "work-item", name: asking.slug }));
  const logged = async () => { const read = await store.read({ reference: log }); return read.status === "ok" ? readErrandLog(read.result.content) : null; };
  /** store an approval of this merge, as this clone gives it once it has an ID of its own */
  const approve = async (): Promise<void> => {
    const clone = (await readFile(machineIdPath(join(f.root, ".git"), "test-user"), "utf8")).trim();
    await f.seed(log, errandLog(["1a2b3c4d", { ...MERGE_ENTRIES.ending, clone }], ["4d5e6f70", { ...MERGE_ENTRIES.word, clone, head, branch: asking.branch,
      method: shown.method, policy: policyFingerprint, terms: shown.termsDigest, endings: ["1a2b3c4d"] }]));
  };
  const evidence = { settings: base, method: policyFingerprint, paths: 1, size: 2, review: "pass-1", checks: 1, hostReview: 0, overlap: 1 };
  return { ...f, git, cwd, other, now, check, evidence, target, mergeAhead, approve, logged };
}

/** the conditions that did not pass, by name */
const unmet = ({ conditions }: GivenAheadResult) => Object.fromEntries(Object.values(conditions).flatMap((answer, index) =>
  answer.state === "passed" ? [] : [[Object.keys(conditions)[index], `${answer.state}: ${answer.reason}`]]));

it("passes on what the merge command and the production reads find, with the evidence of each", async () => {
  const { check, evidence } = await publishedErrand();
  expect(await check()).toMatchObject({ evidence });
});

it("fails the settings where the plan fetched a branch of another name at the same commit", async () => {
  const { cwd, git, check } = await publishedErrand();
  await git(cwd, "push", "-q", "origin", "main:release");
  const config = await git(cwd, "show", "main:.arc/system/arc-config.yml");
  await writeIn(cwd, ".arc/system/arc-config.yml", `${config.replace("branch.base: main", "branch.base: release")}\n`);
  expect(unmet(await check())).toEqual({ settings: "failed: base-branch-changed" });
});

it("fails the method where the host's policy changed and still allows it", async () => {
  const { now, check } = await publishedErrand();
  now.squash = true;
  expect(unmet(await check())).toEqual({ method: "failed: policy-changed" });
});

it("goes by the checks read while the host was asked, where the one that succeeded was skipped since", async () => {
  const { now, check } = await publishedErrand();
  let reads = 0;
  // the host holds the merge until the checks were read a second time, which is how the hold is explained
  now.mergeState = () => reads < 2 ? "blocked" : "clean";
  now.rows = () => [row((reads += 1) === 1 ? "SUCCESS" : "SKIPPED")];
  expect(unmet(await check())).toEqual({ checks: "failed: none-succeeded" });
});

it("fetches first, so work that only the remote holds is compared with the change's paths", async () => {
  const { root, other, git, commitTo, check } = await publishedErrand();
  const pushed = await commitTo(other.branch, { "src/shared.ts": "export const shared = 3;\n" });
  await git(root, "push", "-q", "origin", `${pushed}:refs/heads/${other.branch}`);
  await git(root, "update-ref", "-d", `refs/remotes/origin/${other.branch}`);
  await git(root, "branch", "-f", other.branch, "main");
  const result = await check();
  expect(unmet(result)).toEqual({ overlap: "failed: overlap" });
  expect(result.conditions.overlap).toMatchObject({ detail: expect.stringContaining("other (src/shared.ts)") });
});

describe("the merge that the conditions let through", () => {
  it("goes out as the command is wired, once its log says that it was admitted", async () => {
    const { now, evidence, target, mergeAhead, approve, logged } = await publishedErrand(), { headSha: head, baseRef: base, repository, pullRequest } = target;
    now.draft = true;
    expect(await mergeAhead()).toMatchObject({ state: "approval-needed", conditions: [{ condition: "word", reason: "no-word" }] });
    await approve();
    expect(await mergeAhead()).toMatchObject({ state: "merged", nextAction: "complete", providerMergeId: testMerge });
    expect(await logged()).toMatchObject({ status: "read", malformed: [], unknown: [], entries: [{ entry: "ending" }, { entry: "word" },
      { type: "act", kind: "merge", namedBy: "arc review resolve", target: { repository, pullRequest, base, head, method: "merge" }, word: "4d5e6f70", evidence }] });
    expect(now.changed).toEqual(["unlocked", `sha=${head} merge_method=merge`]);
  });

  it("stays locked and unsent where the checkout's own settings name no review source", async () => {
    const { cwd, git, now, mergeAhead, approve, logged } = await publishedErrand();
    now.draft = true;
    await mergeAhead();
    await approve();
    const config = await git(cwd, "show", "main:.arc/system/arc-config.yml");
    await writeIn(cwd, ".arc/system/arc-config.yml", `${config}\nreview.standard_sources: []\n`);
    expect(await mergeAhead()).toMatchObject({ state: "approval-needed", conditions: [{ condition: "review", reason: "review-off" }] });
    expect(await logged()).toMatchObject({ entries: [{ entry: "ending" }, { entry: "word" }] });
    expect(now).toMatchObject({ draft: true, merged: false, changed: [] });
  });
});
