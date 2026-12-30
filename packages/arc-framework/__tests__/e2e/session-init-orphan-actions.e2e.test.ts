/** Execute the cleanup action offered for a branch whose rebased commits all landed. */
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SessionInitProbeResultSchema } from "../../src/commands/status/schema.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { readProjectIdentityBinding } from "../../src/lib/store/project-identity.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { timeLimit } from "../helpers/time-limit.js";
import { cleanupTempDir, createTempRepo, git, runArc } from "./helpers.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => cleanupTempDir(root)));
});

/** Link a branch through an Errand record that has ended, so the sweep resolves the branch to that record. */
async function linkEndedErrand(root: string, slug: string, branch: string): Promise<void> {
  const repository = (await readProjectIdentityBinding(selectStore(createDefaultStorePorts({ checkoutRoot: root }), {}))).id;
  await seedStore(root, SlugSchema.parse("test-user"), [{
    reference: RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: slug } }),
    content: JSON.stringify({ version: 3, slug, claimId: "a".repeat(32), createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z", kind: "errand", purpose: "errand", intent: "Fix", owner: "test-user", branch,
      state: "open", savedHead: null, changeRequest: null, origin: "description", originEntry: null }),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    links: { branches: [{ repository, ref: branch, linkedAs: "created", excluded: [] }] },
  }]);
}

describe("session orphan cleanup actions", () => {
  it("preserves merge-only work and offers deletion after the merge reaches base", async () => {
    const root = await createTempRepo(), origin = await mkdtemp(join(tmpdir(), "arc-orphan-merge-origin-"));
    roots.push(root, origin);
    const initialized = await runArc(["init", "--yes", "--name", "orphan-merge"], root);
    expect(initialized.exitCode, initialized.stderr).toBe(0);
    await git(root, ["config", "arc.identity", "test-user"]);
    await git(root, ["add", "."]); await git(root, ["commit", "-m", "chore: initialize"]);
    await git(root, ["init", "--bare", origin]); await git(root, ["remote", "add", "origin", origin]);
    await git(root, ["push", "-u", "origin", "main"]);
    const branch = "feat/merge-work";
    await git(root, ["branch", branch]); await linkEndedErrand(root, "merge-work", branch);
    await git(root, ["checkout", "-b", "side"]);
    await writeFile(join(root, "side.txt"), "Side work\n");
    await git(root, ["add", "side.txt"]); await git(root, ["commit", "-m", "feat: side work"]);
    await git(root, ["checkout", branch]); await git(root, ["merge", "--no-ff", "--no-commit", "side"]);
    await writeFile(join(root, "merge-only.txt"), "Merge resolution work\n");
    await git(root, ["add", "merge-only.txt"]); await git(root, ["commit", "-m", "feat: merge resolution"]);
    const preservedHead = await git(root, ["rev-parse", "HEAD"]);
    await git(root, ["push", "-u", "origin", branch]); await git(root, ["checkout", "main"]);
    await git(root, ["merge", "--ff-only", "side"]); await git(root, ["push", "origin", "main"]);
    await git(origin, ["update-ref", "-d", `refs/heads/${branch}`]); await git(root, ["fetch", "--prune", "origin"]);
    expect(await git(root, ["cherry", "main", branch])).toBe("");
    await expect(git(root, ["show", "main:merge-only.txt"])).rejects.toThrow();
    await expect(git(root, ["branch", "-d", branch])).rejects.toThrow();
    const report = async () => {
      const result = await runArc(["status", "--session-init", "--json"], root);
      expect(result.exitCode, result.stderr).toBe(0);
      const envelope = SessionInitProbeResultSchema.parse(JSON.parse(result.stdout));
      if (envelope.orphanBranchSweep?.ok !== true) throw new Error("orphan sweep failed");
      const orphan = envelope.orphanBranchSweep.value.orphans.find(item => item.branch === branch);
      if (orphan === undefined) throw new Error("orphan evidence missing");
      return orphan;
    };
    expect(await report()).toEqual({ branch, merged: false, shippedWorkUnit: null });
    expect(await git(root, ["rev-parse", branch])).toBe(preservedHead);
    expect(await git(root, ["show", `${branch}:merge-only.txt`])).toBe("Merge resolution work");
    await git(root, ["merge", "--ff-only", branch]); await git(root, ["push", "origin", "main"]);
    const repaired = await report();
    if (repaired.merged === null) throw new Error("merge evidence unavailable after repair");
    const argv = repaired.actions?.[0]?.argv;
    expect(repaired.merged).toBe(true); expect(argv).toEqual(["git", "branch", "-D", branch]);
    if (argv === undefined || argv[0] !== "git") throw new Error("missing Git cleanup action");
    await git(root, argv.slice(1));
    expect(await git(root, ["for-each-ref", `refs/heads/${branch}`])).toBe("");
    expect(await git(root, ["show", "main:merge-only.txt"])).toBe("Merge resolution work");
  }, timeLimit("derived65685ms"));

  it("deletes a rebased orphan by executing its offered argv", async () => {
    const root = await createTempRepo();
    roots.push(root);
    const origin = await mkdtemp(join(tmpdir(), "arc-orphan-origin-"));
    roots.push(origin);
    const initialized = await runArc(["init", "--yes", "--name", "orphan-actions"], root);
    expect(initialized.exitCode, initialized.stderr).toBe(0);
    await git(root, ["config", "arc.identity", "test-user"]);
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "chore: initialize"]);
    await git(root, ["init", "--bare", origin]);
    await git(root, ["remote", "add", "origin", origin]);
    await git(root, ["push", "-u", "origin", "main"]);
    const branch = "feat/rebased";
    await git(root, ["checkout", "-b", branch]);
    await linkEndedErrand(root, "rebased", branch);
    const commits: string[] = [];
    for (const name of ["first", "second"]) {
      await writeFile(join(root, `${name}.txt`), `${name} patch\n`);
      await git(root, ["add", `${name}.txt`]);
      await git(root, ["commit", "-m", `feat: ${name}`]);
      commits.push(await git(root, ["rev-parse", "HEAD"]));
    }
    await git(root, ["push", "-u", "origin", branch]);
    await git(root, ["checkout", "main"]);
    await writeFile(join(root, "base-advance.txt"), "advance base\n");
    await git(root, ["add", "base-advance.txt"]);
    await git(root, ["commit", "-m", "chore: advance base"]);
    await git(root, ["cherry-pick", ...commits]);
    await git(root, ["push", "origin", "main"]);
    await git(origin, ["update-ref", "-d", `refs/heads/${branch}`]);
    await git(root, ["fetch", "--prune", "origin"]);
    await expect(git(root, ["merge-base", "--is-ancestor", branch, "main"])).rejects.toThrow();
    await expect(git(root, ["branch", "-d", branch])).rejects.toThrow();

    const result = await runArc(["status", "--session-init", "--json"], root);
    expect(result.exitCode, result.stderr).toBe(0);
    const envelope = SessionInitProbeResultSchema.parse(JSON.parse(result.stdout));
    if (envelope.orphanBranchSweep?.ok !== true) throw new Error("orphan sweep failed");
    const report = envelope.orphanBranchSweep.value.orphans.find((orphan) => orphan.branch === branch);
    if (report === undefined || report.merged === null) throw new Error("orphan evidence missing");
    expect(report.merged).toBe(true);
    expect(report.shippedWorkUnit).toBeNull();
    const argv = report.actions?.[0]?.argv;
    expect(argv).toEqual(["git", "branch", "-D", branch]);
    if (argv === undefined || argv[0] !== "git") throw new Error("missing Git cleanup action");
    await git(root, argv.slice(1));
    expect(await git(root, ["for-each-ref", `refs/heads/${branch}`])).toBe("");
  }, timeLimit("derived65685ms"));
});
