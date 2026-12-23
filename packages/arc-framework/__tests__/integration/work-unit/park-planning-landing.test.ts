/** Validation of committed planning relocations used as retirement evidence. */

import { mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { GitExec } from "../../../src/lib/git/exec.js";
import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";
import { validateCommittedParkPlanningTransitionStrict, type ParkPlanningTransitionValidationDeps } from "../../../src/lib/work-unit/park-planning-landing.js";
import { readGitBlobBytes } from "../../../src/lib/io-context.js";
import { renderMetaProjectionFile } from "../../../src/lib/active/meta-reader.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const activeDraft = ".arc/active/draft-sample.md";
const plannedDraft = ".arc/backlog/planned/sample/draft-sample.md";
const roadmap = ".arc/backlog/ROADMAP.md";

async function committedPark(options: { branch?: string; extraPath?: string; alter?: (root: string) => Promise<void> } = {}) {
  const root = await mkdtemp(join(tmpdir(), "arc-park-transition-"));
  roots.push(root);
  const rawExec = createExecaGitExec();
  const exec: GitExec = (command, args, execOptions) => rawExec(command, args, { ...execOptions, cwd: root });
  await exec("git", ["init", "-b", "plan/sample"]);
  await exec("git", ["config", "user.name", "ARC Test"]);
  await exec("git", ["config", "user.email", "arc@example.test"]);
  await mkdir(join(root, ".arc/active"), { recursive: true });
  const meta = renderMetaProjectionFile("sample", {
    State: "Planning",
    Branch: options.branch ?? "plan/sample",
    Cohort: "[none]",
  });
  await writeFile(join(root, ".arc/active/meta-sample.md"), meta);
  await writeFile(join(root, activeDraft), "# Draft\n");
  await mkdir(join(root, ".arc/backlog"), { recursive: true });
  await writeFile(join(root, roadmap), "# Roadmap: Project Status\n\n| Active | sample |\n");
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-m", "planning source"]);
  await mkdir(join(root, ".arc/backlog/planned/sample"), { recursive: true });
  await exec("git", ["mv", ".arc/active/meta-sample.md", ".arc/backlog/planned/sample/meta-sample.md"]);
  await exec("git", ["mv", activeDraft, plannedDraft]);
  await options.alter?.(root);
  if (options.extraPath !== undefined) await writeFile(join(root, options.extraPath), "unrelated\n");
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-m", "park planning"]);
  const parkHead = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  return { root, exec, parkHead };
}

async function planningRepo() {
  const root = await mkdtemp(join(tmpdir(), "arc-park-transition-"));
  roots.push(root);
  const rawExec = createExecaGitExec();
  const exec: GitExec = (command, args, execOptions) => rawExec(command, args, { ...execOptions, cwd: root });
  await exec("git", ["init", "-b", "plan/sample"]);
  await exec("git", ["config", "user.name", "ARC Test"]);
  await exec("git", ["config", "user.email", "arc@example.test"]);
  await mkdir(join(root, ".arc/active"), { recursive: true });
  const meta = renderMetaProjectionFile("sample", {
    State: "Planning",
    Branch: "plan/sample",
    Cohort: "[none]",
  });
  await writeFile(join(root, ".arc/active/meta-sample.md"), meta);
  await writeFile(join(root, ".arc/active/draft-sample.md"), "# Draft\n");
  await exec("git", ["add", "."]);
  await exec("git", ["commit", "-m", "planning source"]);
  return { root, exec };
}

describe("committed park transition validation", () => {
  it("accepts the exact structural relocation commit", async () => {
    const repo = await committedPark();
    const readBlob = vi.fn<ParkPlanningTransitionValidationDeps["readBlob"]>(
      (ref, path) => readGitBlobBytes(repo.root, ref, path),
    );

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob,
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: repo.parkHead,
    })).resolves.toMatchObject({ status: "resolved", transition: { commit: repo.parkHead } });
    expect(readBlob).toHaveBeenCalledWith(repo.parkHead, ".arc/backlog/planned/sample/meta-sample.md");
    expect(readBlob).toHaveBeenCalledWith(repo.parkHead, plannedDraft);
    expect(readBlob).toHaveBeenCalledTimes(2);
  });

  it.each([
    { name: "edited destination bytes", alter: (root: string) => writeFile(join(root, plannedDraft), "# Edited draft\n"),
      diagnostic: "does not relocate the complete source artifact group" },
    { name: "an incomplete artifact group", alter: (root: string) => unlink(join(root, plannedDraft)),
      diagnostic: "does not relocate the complete source artifact group" },
    { name: "a surviving source artifact", alter: (root: string) => writeFile(join(root, activeDraft), "# Draft\n"),
      diagnostic: "does not cover the complete relocation" },
    { name: "an invalid ROADMAP change", alter: (root: string) => writeFile(join(root, roadmap), "# Roadmap: Project Status\n\n| Completed | sample |\n"),
      diagnostic: "invalid ROADMAP lifecycle change: Active -> Completed" },
  ])("rejects a relocation with $name", async ({ alter, diagnostic }) => {
    const repo = await committedPark({ alter });

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: repo.parkHead,
    })).rejects.toThrow(diagnostic);
  });

  it("rejects unrelated changes in the park commit", async () => {
    const repo = await committedPark({ extraPath: "unrelated.txt" });

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: repo.parkHead,
    })).rejects.toThrow("touches a path outside its result");
  });

  it("rejects a later commit even when the planned result remains unchanged", async () => {
    const repo = await committedPark();
    await writeFile(join(repo.root, "later.txt"), "later\n");
    await repo.exec("git", ["add", "."]);
    await repo.exec("git", ["commit", "-m", "later work"]);
    const laterHead = (await repo.exec("git", ["rev-parse", "HEAD"])).stdout.trim();

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: laterHead,
    })).resolves.toMatchObject({ status: "rejected" });
  });

  it("rejects a relocation whose meta declares another branch without marking evidence absent", async () => {
    const repo = await committedPark({ branch: "plan/other" });

    const result = await validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: repo.parkHead,
    });

    expect(result).toMatchObject({ status: "rejected" });
    expect(result).not.toHaveProperty("evidence");
  });

  it("classifies an ordinary in-flight planning head as absent park evidence", async () => {
    const repo = await planningRepo();
    await writeFile(join(repo.root, ".arc/active/draft-sample.md"), "# Draft\n\nMore planning.\n");
    await repo.exec("git", ["add", "."]);
    await repo.exec("git", ["commit", "-m", "more planning"]);
    const head = (await repo.exec("git", ["rev-parse", "HEAD"])).stdout.trim();

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: head,
    })).resolves.toMatchObject({ status: "rejected", evidence: "absent" });
  });

  it("classifies a root commit as absent park evidence", async () => {
    const repo = await planningRepo();
    const head = (await repo.exec("git", ["rev-parse", "HEAD"])).stdout.trim();

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: head,
    })).resolves.toMatchObject({ status: "rejected", evidence: "absent" });
  });

  it("classifies a base-merge tip as absent park evidence", async () => {
    const repo = await planningRepo();
    await repo.exec("git", ["checkout", "-b", "side"]);
    await writeFile(join(repo.root, "side.txt"), "side\n");
    await repo.exec("git", ["add", "."]);
    await repo.exec("git", ["commit", "-m", "side work"]);
    await repo.exec("git", ["checkout", "plan/sample"]);
    await writeFile(join(repo.root, ".arc/active/draft-sample.md"), "# Draft\n\nDiverged.\n");
    await repo.exec("git", ["add", "."]);
    await repo.exec("git", ["commit", "-m", "diverge"]);
    await repo.exec("git", ["merge", "--no-edit", "side"]);
    const head = (await repo.exec("git", ["rev-parse", "HEAD"])).stdout.trim();

    await expect(validateCommittedParkPlanningTransitionStrict({
      cwd: repo.root,
      exec: repo.exec,
      readBlob: (ref, path) => readGitBlobBytes(repo.root, ref, path),
    }, {
      name: "sample",
      branch: "plan/sample",
      commit: head,
    })).resolves.toMatchObject({ status: "rejected", evidence: "absent" });
  });
});
