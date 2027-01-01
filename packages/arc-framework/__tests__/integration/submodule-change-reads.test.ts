/** every read that decides review coverage, overlap or checks lists a changed submodule, whatever Git is set to hide */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { createDeliveryReviewFixReleaseEffectPorts } from "../../src/handlers/delivery-review-fix-release-effects.js";
import { affectedPaths, resolveChangeSet } from "../../src/lib/change-facts.js";
import { resolveChangeStats } from "../../src/lib/change-stats.js";
import { readMergeCheckPaths } from "../../src/lib/checks/merge.js";
import { readTreeChange } from "../../src/lib/checks/tree.js";
import { absorbGitDeliveryChain } from "../../src/lib/delivery/chain-absorption.js";
import { classifyGitDeliveryTerminalDelta } from "../../src/lib/delivery/git-lifecycle-contribution.js";
import { readDeliveryAuthoredPaths } from "../../src/lib/delivery/review-fix-candidate-gate.js";
import { deliveryReviewFixRecordCommitMessage } from "../../src/lib/delivery/review-fix-record-effects.js";
import { analyzeRevisionOverlap } from "../../src/lib/git/base-overlap.js";
import { detectForeignArtifactOverlap } from "../../src/lib/git/foreign-artifact-detection.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { validateManagedPath } from "../../src/lib/kernel/index.js";
import { canonicalDigest } from "../../src/lib/kernel/canonical/canonical-json.js";
import { readChangedPaths } from "../../src/lib/reach-check.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { confirmCandidateResponseHeadContinuation } from
  "../../src/scripts/review-gate/runtime/candidate-response-head-continuation.js";
import { publishWithDesignCopy, readPublicationHead } from "../../src/scripts/review-gate/runtime/singleton-publication-copy.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

const caseLimitMs = 30_000;
const component = "vendor/component";
const copy = { path: ".arc/specs/example/spec-example.md", content: "# Spec\n" };
const pinned = (character: string) => character.repeat(40);

/** the two settings that hide a submodule: a person's own, and one the project commits */
const HIDING = [
  { setting: "diff.ignoreSubmodules", entry: "", config: true },
  { setting: "a .gitmodules ignore entry", entry: "\tignore = all\n", config: false },
] as const;

/** a repository whose base pins a submodule, on a branch that has not changed yet */
async function repository({ entry, config }: (typeof HIDING)[number]) {
  const cwd = await createTempRepoCore({ prefix: "arc-submodule-reads-", objectFormat: "sha1" });
  onTestFinished(() => removeGitBackedDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout.trim();
  const write = async (path: string, text: string) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), text);
    await git("add", path);
  };
  const pin = (character: string) => git("update-index", "--add", "--cacheinfo", `160000,${pinned(character)},${component}`);
  const commit = async (message: string) => {
    await git("commit", "-m", message);
    return git("rev-parse", "HEAD");
  };
  // an empty folder is how Git leaves a submodule nobody has checked out
  await mkdir(join(cwd, component), { recursive: true });
  await write(".gitmodules", `[submodule "component"]\n\tpath = ${component}\n\turl = ./component\n${entry}`);
  await write("src/app.ts", "export const app = 1;\n");
  await pin("1");
  const base = await commit("base");
  await git("switch", "-c", "feat/example");
  if (config) await git("config", "diff.ignoreSubmodules", "all");
  // without this, the cases below would pass on a repository that hides nothing
  await pin("2");
  expect(await git("diff", "--cached", "--name-only")).toBe("");
  await git("reset", "--mixed", "-q");
  return { cwd, exec, git, write, pin, commit, base, raw: createRawGitExec(cwd),
    coordinate: async (head: string) => ({ head, tree: await git("rev-parse", `${head}^{tree}`) }) };
}

describe.each(HIDING)("a submodule change hidden by $setting", hiding => {
  it("is part of the change a review covers, staged or committed", async () => {
    const { cwd, exec, raw, pin, commit, base } = await repository(hiding);
    const subject = async (revision?: string) => {
      const collected = await collectGitCandidateSubject({ cwd, name: "example", baseBranch: "main", exec,
        ...(revision === undefined ? {} : { revision }) });
      return collected.status === "collected" ? collected.target.subject.entries.map(entry => entry.path) : collected;
    };
    await pin("2");
    expect(await subject()).toEqual([component]);
    const head = await commit("move the submodule");
    expect(await subject(head)).toEqual([component]);
    expect(affectedPaths((await resolveChangeSet(raw, base, head)).changes)).toEqual([component]);
    expect(await resolveChangeStats(raw, base, head)).toEqual({ kind: "known", metrics: { lines: 2, files: 1 } });
  }, caseLimitMs);

  it("overlaps the same submodule's change on the base, and another branch's", async () => {
    const { cwd, exec, git, pin, commit } = await repository(hiding);
    await pin("2");
    const head = await commit("move the submodule");
    await git("switch", "main");
    await pin("3");
    const main = await commit("move the submodule on the base");
    expect(await analyzeRevisionOverlap({ exec, leftRevision: head, rightRevision: main, treatmentContext: {} }))
      .toMatchObject({ status: "available", overlap: { substantivePaths: [component] } });
    expect((await detectForeignArtifactOverlap({ exec, baseBranch: "main", originatingWorktreePath: cwd,
      targetPaths: [component], roster: { warnings: [], entries: [{ branch: "feat/example", errand: "example", remoteOnly: false }] } }))
      .overlaps).toMatchObject([{ branch: "feat/example", matchedPaths: [component] }]);
  }, caseLimitMs);

  it("selects the checks that read it, in a commit and in a merge", async () => {
    const { cwd, exec, git, write, pin, commit, base } = await repository(hiding);
    await pin("2");
    const head = await commit("move the submodule");
    expect(await readTreeChange(exec, cwd, base, head)).toMatchObject({ status: "known", paths: [{ path: component, status: "M" }] });
    expect(await readChangedPaths(exec, cwd, base, head)).toEqual([component]);
    await git("switch", "main");
    await write("src/base.ts", "export const base = 1;\n");
    await commit("move the base");
    await git("switch", "feat/example");
    await git("merge", "--no-commit", "--no-ff", "main");
    await pin("3");
    expect(await readMergeCheckPaths(exec, cwd, head, await git("write-tree"))).toMatchObject({ paths: [component] });
  }, caseLimitMs);

  it("keeps a commit from passing for one that adds only the design copy", async () => {
    const { cwd, exec, write, pin, commit, base } = await repository(hiding);
    const continues = (toHeadSha: string) => confirmCandidateResponseHeadContinuation({ cwd, exec, workUnit: "example",
      candidateId: canonicalDigest("candidate"), dispositionSetId: canonicalDigest("set"),
      expectedResponseId: canonicalDigest("response"), originatingHeadSha: base, verifiedHeadSha: base,
      fromHeadSha: base, toHeadSha, approvedBy: "owner", appliedBy: "agent", stateOffBranch: true });
    await write(copy.path, copy.content);
    const alone = await commit("add the design copy");
    expect(await readPublicationHead({ cwd, exec }, base, copy)).toBe(alone);
    expect(await continues(alone)).toBe(true);
    await exec("git", ["reset", "--soft", base]);
    await pin("2");
    const carrying = await commit("add the design copy and move the submodule");
    expect(await readPublicationHead({ cwd, exec }, base, copy)).toBeNull();
    expect(await continues(carrying)).toBe(false);
  }, caseLimitMs);

  it("stops publication while it is staged beside the design copy", async () => {
    const { cwd, exec, git, pin, base } = await repository(hiding);
    const publish = vi.fn();
    const ready = { locus: "publication-ready", headSha: base } as Parameters<typeof publishWithDesignCopy>[1];
    await pin("2");
    const stopped = await publishWithDesignCopy({ cwd, exec, workUnit: "example" }, ready, copy, publish);
    expect(stopped).toMatchObject({
      status: "rejected", reason: `The index holds staged changes beyond the design copy: ${component}.` });
    expect(publish).not.toHaveBeenCalled();
    expect(await git("rev-parse", "HEAD")).toBe(base);
    // the command the stop prints is a stash, which leaves a submodule staged, so its text says what to do with one
    expect(stopped).toMatchObject({ remedy: { text: expect.stringContaining("so commit or unstage that one") } });
    await git("restore", "--staged", "--", component);
    expect(await publishWithDesignCopy({ cwd, exec, workUnit: "example" }, ready, copy, publish))
      .toMatchObject({ status: "commit-required" });
  }, caseLimitMs);

  it("counts as a delivery correction's own change", async () => {
    const { cwd, exec, pin, commit, base } = await repository(hiding);
    await pin("2");
    const moved = await commit("move the submodule");
    expect(await readDeliveryAuthoredPaths(exec, cwd, base, moved)).toEqual([component]);
    // a finding names the old path, so a correction that renames it lists both
    await exec("git", ["update-index", "--force-remove", component]);
    await exec("git", ["update-index", "--add", "--cacheinfo", `160000,${pinned("2")},vendor/renamed`]);
    expect(await readDeliveryAuthoredPaths(exec, cwd, moved, await commit("rename the submodule")))
      .toEqual([component, "vendor/renamed"]);
  }, caseLimitMs);

  it("stays hidden where checks are selected from uncommitted files", async () => {
    const { cwd, exec, pin, base } = await repository(hiding);
    await pin("2");
    expect(await readChangedPaths(exec, cwd, base, undefined)).toEqual([]);
  }, caseLimitMs);

  it("keeps a delivery's record commit and closing range from passing as records alone", async () => {
    const { cwd, exec, write, pin, commit, base } = await repository(hiding);
    const ports = createDeliveryReviewFixReleaseEffectPorts({ cwd, remote: "origin", identity: "alice", exec });
    const record = "record.json";
    const candidates = [{ recordClass: "boundary-projection" as const, paths: [record],
      message: deliveryReviewFixRecordCommitMessage("boundary-projection", "standalone (code review)", []) }];
    await write(record, "{}\n");
    await commit(candidates[0]?.message ?? "");
    // with no remote to read, a commit recognized as the record's is refused rather than passed over
    expect(await ports.readRecoverableCommit({ candidates })).toMatchObject({ status: "refused" });
    await exec("git", ["reset", "--soft", base]);
    await pin("2");
    expect(await ports.listStagedPaths()).toEqual([record, component]);
    const head = await commit(candidates[0]?.message ?? "");
    expect(await ports.readRecoverableCommit({ candidates })).toEqual({ status: "none" });
    expect(await classifyGitDeliveryTerminalDelta({ exec, stateOffBranch: true, workUnitId: "example",
      activeMetaPath: validateManagedPath(".arc/active/meta-example.md"), protectedBaseRef: base, topRef: head,
      fromRevision: base, toRevision: head, readDirectory: async () => [] }))
      .toEqual({ kind: "carries-non-lifecycle", lifecyclePaths: [], nonLifecyclePaths: [record, component] });
  }, caseLimitMs);

  it("is absorbed from a refreshed predecessor rather than read as already present", async () => {
    const { git, write, pin, commit, raw, coordinate } = await repository(hiding);
    await write("src/member.ts", "export const member = 1;\n");
    const member = await commit("member");
    await git("branch", "refreshed");
    await write("src/top.ts", "export const top = 1;\n");
    const top = await commit("top");
    await git("switch", "refreshed");
    await pin("2");
    const refreshed = await commit("move the submodule");
    await git("switch", "feat/example");
    const absorbed = await absorbGitDeliveryChain({ exec: raw, topRef: "refs/heads/feat/example", top: await coordinate(top),
      previousHighestMember: await coordinate(member), highestMember: await coordinate(refreshed) });
    expect(absorbed).toMatchObject({ status: "absorbed" });
    expect(await git("ls-tree", "HEAD", component)).toContain(pinned("2"));
  }, caseLimitMs);
});
