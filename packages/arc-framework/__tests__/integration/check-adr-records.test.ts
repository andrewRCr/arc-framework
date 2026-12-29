/** ADR checks read immutable Git objects, including snapshots of uncommitted files. */
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execa } from "execa";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanupTempDir, createTempRepo, makeCommit } from "../helpers/integration.js";
import { gitExec } from "../../src/lib/io-context.js";
import { environmentForGitCwd } from "../../src/lib/git/process-executor.js";
import { createWorktreeSnapshot } from "../../src/lib/checks/tree.js";

const script = fileURLToPath(new URL("../../src/scripts/check-adr-records.ts", import.meta.url));
const loader = import.meta.resolve("tsx");
const original = ".arc/reference/adr/adr-001-original.md";
const proposed = ".arc/reference/adr/adr-020-proposed.md";
const added = ".arc/reference/adr/adr-041-new.md";
const accepted = "Accepted (2026-10-10).\n\nOriginal realization note.";
let root: string;
let base: string;

async function git(args: string[]): Promise<string> {
  return (await gitExec("git", args, { cwd: root })).stdout.trim();
}
async function write(path: string, status: string | null): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), `# Decision\n\n${status === null ? "" : `## Status\n\n${status}\n\n`}## Context\n\nThe context.\n`);
}
async function commit(): Promise<string> {
  await git(["add", "-A"]);
  return makeCommit(root, "fixture content");
}
async function check(rule: "status" | "numbers", paths: string[], tree: string, comparison?: string) {
  const env = { ...environmentForGitCwd(root) };
  delete env.ARC_CHECK_TREE;
  delete env.ARC_CHECK_BASE;
  delete env.ARC_CHECK_MERGED;
  delete env.FORCE_COLOR;
  env.ARC_CHECK_TREE = tree;
  if (comparison !== undefined) env.ARC_CHECK_BASE = comparison;
  return run([rule, ...paths], env);
}
async function run(args: string[], env: NodeJS.ProcessEnv) {
  const result = await execa(process.execPath, ["--import", loader, script, ...args], { cwd: root, env, extendEnv: false, reject: false });
  return { exitCode: result.exitCode, output: result.stdout + result.stderr };
}
async function next() {
  return run(["next"], { ...environmentForGitCwd(root) });
}

beforeEach(async () => {
  root = await createTempRepo("arc-adr-check-");
  await write(original, accepted);
  await write(proposed, "Proposed.");
  base = await commit();
});
afterEach(async () => { await cleanupTempDir(root); });

describe("ADR Git-tree checks", () => {
  it("admits an Accepted ADR with underlined Markdown headings", async () => {
    await write(added, "Accepted (2026-11-05)");
    await writeFile(join(root, added), "Decision\n========\n\nStatus\n------\n\nAccepted (2026-11-05)\n\nContext\n-------\n\nThe context.\n");
    expect(await check("status", [added], await commit(), base)).toEqual({ exitCode: 0, output: "" });
  });
  it.each(["Proposed.", null])("rejects a new ADR reading %s, then admits acceptance from the supplied tree", async status => {
    await write(added, status);
    const failure = await check("status", [added], await commit(), base);
    expect(failure.exitCode, failure.output).toBe(1);
    expect(failure.output).toContain(added);
    expect(failure.output).toMatch(/Accepted \(\d{4}-\d{2}-\d{2}\)/u);
    await write(added, "Accepted (2026-11-04).");
    const tree = await commit();
    await write(added, "Proposed.");
    expect(await check("status", [added], tree, base)).toEqual({ exitCode: 0, output: "" });
  });
  it.each(["Proposed.", null])("restores the base Status section after %s", async status => {
    await write(original, status);
    const failure = await check("status", [original], await commit(), base);
    expect(failure.exitCode, failure.output).toBe(1);
    expect(failure.output).toContain(`(${original} at ${base.slice(0, 7)}):\n  Accepted (2026-10-10).\n  \n  Original realization note.`);
    await write(original, accepted);
    expect(await check("status", [original], await commit(), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("admits a renamed base-Proposed record", async () => {
    const renamed = ".arc/reference/adr/adr-020-renamed.md";
    await rename(join(root, proposed), join(root, renamed));
    expect(await check("status", [renamed], await commit(), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("examines an uncommitted ADR through the controller's snapshot", async () => {
    const spaced = ".arc/reference/adr/adr-041-space name.md";
    await write(spaced, "Proposed.");
    expect(await git(["ls-tree", "--name-only", "HEAD", "--", spaced])).toBe("");
    const snapshot = await createWorktreeSnapshot(gitExec, root);
    try {
      await write(spaced, "Accepted.");
      const result = await check("status", [spaced], snapshot.tree, base);
      expect(result.exitCode, result.output).toBe(1);
      expect(result.output).toContain(`${spaced} is a new ADR reading Proposed`);
    } finally { await snapshot.remove(); }
  });
  it("refuses status without an inherited or supplied base", async () => {
    const result = await check("status", [proposed], base);
    expect(result.exitCode, result.output).toBe(1);
    expect(result.output).toContain("No base to compare ADRs against");
    expect(result.output).toContain("--range <merge-base>");
  });
  it("names an added collision and admits its renumber", async () => {
    const collision = ".arc/reference/adr/adr-001-collision.md";
    await write(collision, "Accepted.");
    const result = await check("numbers", [], await commit(), base);
    expect(result.exitCode, result.output).toBe(1);
    expect(result.output).toContain(original);
    expect(result.output).toContain(`Renumber ${collision} to ADR-021`);
    await rename(join(root, collision), join(root, ".arc/reference/adr/adr-021-renumbered.md"));
    expect(await check("numbers", [], await commit(), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("reports collisions without a base and explains how to select the renumber", async () => {
    const collision = ".arc/reference/adr/adr-001-collision.md";
    await write(collision, "Accepted.");
    const result = await check("numbers", [], await commit());
    expect(result.exitCode, result.output).toBe(1);
    expect(result.output).toContain(original);
    expect(result.output).toContain(collision);
    expect(result.output).toContain("first-parent history");
    expect(result.output).toContain("Make the base branch resolvable and rerun");
  });
});

describe("ADR numbers on other branches", () => {
  const ours = ".arc/reference/adr/adr-041-ours.md";
  // sorts before ours, so ours is the one to renumber
  const theirs = ".arc/reference/adr/adr-041-another.md";
  const at = (minute: number): string => `2026-11-05T10:${String(minute).padStart(2, "0")}:00Z`;

  async function commitAt(minute: number): Promise<string> {
    await git(["add", "-A"]);
    await execa("git", ["commit", "--quiet", "-m", "fixture content"], {
      cwd: root, env: { ...environmentForGitCwd(root), GIT_COMMITTER_DATE: at(minute), GIT_AUTHOR_DATE: at(minute) }, extendEnv: false,
    });
    return git(["rev-parse", "HEAD"]);
  }
  async function branchAdding(branch: string, path: string, minute: number): Promise<string> {
    await git(["checkout", "--quiet", "-b", branch, base]);
    await write(path, "Accepted.");
    return commitAt(minute);
  }

  it("refuses only the ADR whose path sorts later, whichever was committed first, and admits the renumber", async () => {
    const mine = await branchAdding("mine", ours, 1);
    const first = await branchAdding("first", theirs, 2);
    await git(["branch", "third", first]);
    expect(await check("numbers", [], first, base)).toEqual({ exitCode: 0, output: "" });

    await git(["checkout", "--quiet", "mine"]);
    const refused = await check("numbers", [], mine, base);
    expect(refused.exitCode, refused.output).toBe(1);
    expect(refused.output).toContain("ADR-041 is already used on another branch:");
    expect(refused.output).toContain(`  ${theirs} on first, third`);
    expect(refused.output).toContain(`Renumber ${ours} to ADR-042.`);

    await rename(join(root, ours), join(root, ".arc/reference/adr/adr-042-ours.md"));
    expect(await check("numbers", [], await commitAt(3), base)).toEqual({ exitCode: 0, output: "" });
    await git(["checkout", "--quiet", "first"]);
    expect(await check("numbers", [], first, base)).toEqual({ exitCode: 0, output: "" });
  });
  it("compares an uncommitted ADR with a branch known only from its remote", async () => {
    const pushed = await branchAdding("theirs", theirs, 1);
    await git(["update-ref", "refs/remotes/origin/theirs", pushed]);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await git(["branch", "--quiet", "-D", "theirs"]);
    await write(ours, "Accepted.");
    const snapshot = await createWorktreeSnapshot(gitExec, root);
    try {
      const result = await check("numbers", [], snapshot.tree, base);
      expect(result.exitCode, result.output).toBe(1);
      expect(result.output).toContain(`  ${theirs} on origin/theirs`);
    } finally { await snapshot.remove(); }
  });
  it("takes one path on two branches as the same ADR, whatever each says", async () => {
    await branchAdding("theirs", ours, 1);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await write(ours, "Accepted, worded differently.");
    expect(await check("numbers", [], await commitAt(2), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("takes its own earlier name, still on the pushed copy and a branch built on it, as no clash", async () => {
    const pushed = await branchAdding("ours", theirs, 1);
    await git(["update-ref", "refs/remotes/origin/ours", pushed]);
    await git(["checkout", "--quiet", "-b", "stacked"]);
    await writeFile(join(root, "stacked.txt"), "more\n");
    await commitAt(2);
    await git(["checkout", "--quiet", "ours"]);
    await rename(join(root, theirs), join(root, ours));
    expect(await check("numbers", [], await commitAt(3), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("takes a later name of its own ADR, on a branch that built on this one, as no clash", async () => {
    const mine = await branchAdding("mine", ours, 1);
    await git(["checkout", "--quiet", "-b", "stacked"]);
    await rename(join(root, ours), join(root, theirs));
    await commitAt(2);
    await git(["checkout", "--quiet", "mine"]);
    expect(await check("numbers", [], mine, base)).toEqual({ exitCode: 0, output: "" });
  });
  it("takes an earlier name that a merge itself added as no clash", async () => {
    await git(["checkout", "--quiet", "-b", "side", base]);
    await writeFile(join(root, "side.txt"), "side\n");
    await commitAt(1);
    await git(["checkout", "--quiet", "-b", "merged", base]);
    await git(["merge", "--quiet", "--no-ff", "--no-commit", "side"]);
    await write(theirs, "Accepted.");
    await commitAt(2);
    await git(["branch", "stacked"]);
    await rename(join(root, theirs), join(root, ours));
    expect(await check("numbers", [], await commitAt(3), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("counts a number still held by a branch this one contains and has since dropped", async () => {
    await branchAdding("ours", theirs, 1);
    await git(["branch", "dropped"]);
    await git(["rm", "--quiet", theirs]);
    await commitAt(2);
    expect(await next()).toEqual({ exitCode: 0, output: "ADR-042" });
  });
  it("reads the same files whatever pathspec settings it inherits", async () => {
    await branchAdding("theirs", theirs, 1);
    const later = await branchAdding("ours", ours, 2);
    await write(".arc/reference/adr/adr-044-draft.md", "Proposed.");
    const literal = { ...environmentForGitCwd(root), GIT_LITERAL_PATHSPECS: "1" };
    expect(await run(["next"], literal)).toEqual({ exitCode: 0, output: "ADR-045" });
    expect(await run(["numbers"], { ...literal, ARC_CHECK_TREE: later, ARC_CHECK_BASE: base })).toMatchObject({ exitCode: 1 });
  });
  it("fails when it cannot read a branch's ADR folder", async () => {
    const pushed = await branchAdding("theirs", theirs, 1);
    const folder = await git(["rev-parse", `${pushed}:.arc/reference`]);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await rm(join(root, ".git", "objects", folder.slice(0, 2), folder.slice(2)));
    expect(await next()).toMatchObject({ exitCode: 1 });
    expect(await check("numbers", [], base, base)).toMatchObject({ exitCode: 1 });
  });
  it("names every ADR to renumber when two of its own share a number another branch keeps", async () => {
    const second = ".arc/reference/adr/adr-041-second.md";
    await branchAdding("theirs", theirs, 1);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await write(ours, "Accepted.");
    await write(second, "Accepted.");
    const result = await check("numbers", [], await commitAt(2), base);
    expect(result.output).toContain(`Renumber ${ours} to ADR-042.`);
    expect(result.output).toContain(`Renumber ${second} to ADR-043.`);
    await rename(join(root, ours), join(root, ".arc/reference/adr/adr-042-ours.md"));
    await rename(join(root, second), join(root, ".arc/reference/adr/adr-043-second.md"));
    expect(await check("numbers", [], await commitAt(3), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("takes a base ADR's new name as no clash with a branch that still edits the old one", async () => {
    await git(["checkout", "--quiet", "-b", "shared", base]);
    await write(theirs, "Accepted.");
    const shared = await commitAt(1);
    await git(["checkout", "--quiet", "-b", "dropping"]);
    await git(["rm", "--quiet", theirs]);
    await commitAt(2);
    await git(["checkout", "--quiet", "-b", "keeping", shared]);
    await writeFile(join(root, "kept.txt"), "kept\n");
    await commitAt(3);
    await git(["merge", "--quiet", "--no-ff", "--no-commit", "dropping"]);
    await write(theirs, "Superseded.");
    await commitAt(4);
    await git(["checkout", "--quiet", "-b", "renaming", shared]);
    await rename(join(root, theirs), join(root, ours));
    expect(await check("numbers", [], await commitAt(5), shared)).toEqual({ exitCode: 0, output: "" });
  });
  it("also settles the ADRs that keep a number when only one of them has to give it up", async () => {
    const between = ".arc/reference/adr/adr-041-seventh.md";
    const [first, second, third] = ["first", "second", "third"].map(name => `.arc/reference/adr/adr-041-${name}.md`) as [string, string, string];
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await write(first, "Accepted.");
    await write(second, "Accepted.");
    await commitAt(1);
    await branchAdding("theirs", between, 2);
    await git(["checkout", "--quiet", "ours"]);
    await write(third, "Accepted.");
    const result = await check("numbers", [], await commitAt(3), base);
    expect(result.output).toContain(`ADR-041 is shared by:\n  ${first}\n  ${second}\n`);
    expect(result.output).toContain("Renumber either added path to ADR-042.");
    expect(result.output).toContain(`Renumber ${third} to ADR-043.`);
    await rename(join(root, second), join(root, ".arc/reference/adr/adr-042-second.md"));
    await rename(join(root, third), join(root, ".arc/reference/adr/adr-043-third.md"));
    expect(await check("numbers", [], await commitAt(4), base)).toEqual({ exitCode: 0, output: "" });
  });
  it.each(["LITERAL", "GLOB", "NOGLOB", "ICASE"])("matches an ADR's exact name when Git is told to use %s pathspecs", async (setting) => {
    const plain = ".arc/reference/adr/adr-041-a.md", bracketed = ".arc/reference/adr/adr-041-[a].md";
    await branchAdding("theirs", bracketed, 2);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await write(plain, "Accepted.");
    await commitAt(1);
    await git(["rm", "--quiet", plain]);
    await write(ours, "Accepted.");
    const later = await commitAt(3);
    for (const env of [{}, { [`GIT_${setting}_PATHSPECS`]: "1" }]) {
      const result = await run(["numbers"], { ...environmentForGitCwd(root), ...env, ARC_CHECK_TREE: later, ARC_CHECK_BASE: base });
      expect(result.exitCode, result.output).toBe(1);
      expect(result.output).toContain(`Renumber ${ours} to ADR-042.`);
    }
  });
  it("judges only the ADRs a change adds", async () => {
    await branchAdding("theirs", ".arc/reference/adr/adr-020-theirs.md", 1);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    await write(proposed, "Proposed, with an edit.");
    expect(await check("numbers", [], await commitAt(2), base)).toEqual({ exitCode: 0, output: "" });
  });
  it("prints the next number free on every branch and among uncommitted files", async () => {
    await branchAdding("theirs", theirs, 1);
    await git(["checkout", "--quiet", "-b", "ours", base]);
    expect(await next()).toEqual({ exitCode: 0, output: "ADR-042" });
    await write(".arc/reference/adr/adr-044-draft.md", "Proposed.");
    expect(await next()).toEqual({ exitCode: 0, output: "ADR-045" });
  });
});
