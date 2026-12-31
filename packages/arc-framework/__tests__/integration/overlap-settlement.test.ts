/** what a base comparison says about a file both sides changed, once a check vouches for it, in real repositories */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCurrentBaseDriftAdapters } from "../../src/lib/base-drift/current-adapters.js";
import { runBaseDrift } from "../../src/lib/git/base-distance.js";
import { execFileAsync, makeGitExec } from "../helpers/integration.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { createLifecycleHarness } from "../helpers/store/lifecycle-harness.js";

const SHARED = "sums.txt";
const DECLARATION = ".arc/system/arc-checks.yml";
const sums = (a: string, c: string) => `a ${a}\n\nb beta\n\nc ${c}\n`;
// reads only Git's index, so it sees the combined result rather than the checkout
const CHECK = `import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
appendFileSync(".git/check-runs", "run\\n");
const show = path => execFileSync("git", ["show", ":" + path], { encoding: "utf8" }).trim();
const wrong = show("sums.txt").split("\\n").filter(Boolean)
  .filter(line => show("docs/" + line.split(" ")[0]) !== line.split(" ")[1]);
if (wrong.length > 0) { console.error("wrong sums: " + wrong.join(", ")); process.exit(1); }
`;
const declaration = (settles: boolean, command = "[node, check-sums.mjs]") => `checks:
  sums:
    command: ${command}
    gate: commit
    reads_index: true
${settles ? `    settles_overlap: [${SHARED}]\n` : ""}`;

// a second check that vouches for the same file, listed before or after the one that finds the wrong sum
const passes = `  passes:
    command: [node, --version]
    gate: commit
    reads_index: true
    settles_overlap: [${SHARED}]
`;
const besidePassing = (order: "first" | "last") => order === "last" ? declaration(true) + passes
  : declaration(true).replace("checks:\n", `checks:\n${passes}`);

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.();
});

async function commit(cwd: string, files: Record<string, string>, message: string): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
  }
  await execFileAsync("git", ["add", "."], { cwd });
  await execFileAsync("git", ["commit", "-m", message], { cwd });
}

/** a branch and a base that moved, each with its own change on top of the same three documents */
async function diverge(sides: { base?: string; branch: Record<string, string>; main: Record<string, string> }) {
  const { cloneA: main, cloneB: branch, cleanup } = await setupMultiClone();
  cleanups.push(cleanup);
  await commit(main, { "docs/a": "alpha\n", "docs/b": "beta\n", "docs/c": "gamma\n", [SHARED]: sums("alpha", "gamma"),
    "check-sums.mjs": CHECK, [DECLARATION]: sides.base ?? declaration(true) }, "Add the documents");
  await execFileAsync("git", ["push", "origin", "HEAD:main"], { cwd: main });
  await execFileAsync("git", ["pull", "origin", "main"], { cwd: branch });
  await execFileAsync("git", ["switch", "-c", "feat/change"], { cwd: branch });
  await commit(branch, sides.branch, "Change the branch");
  await commit(main, sides.main, "Change the base");
  await execFileAsync("git", ["push", "origin", "HEAD:main"], { cwd: main });
  const exec = makeGitExec(branch);
  const adapters = createCurrentBaseDriftAdapters(exec, createLifecycleHarness().store);
  return { branch, compare: () => runBaseDrift({ exec, baseBranch: "main", mode: "authoritative", ...adapters }) };
}

const branchChange = { "docs/a": "one\n", [SHARED]: sums("one", "gamma") };
const mainChange = { "docs/c": "three\n", [SHARED]: sums("alpha", "three") };

describe("a file both sides changed, with a check that vouches for it", () => {
  it("counts as disjoint once the check passes on the combined result, and leaves the checkout alone", async () => {
    const { branch, compare } = await diverge({ branch: branchChange, main: mainChange });
    const state = async () => (await Promise.all([["status", "--porcelain"], ["ls-files", "--stage"]]
      .map(args => execFileAsync("git", args, { cwd: branch })))).map(({ stdout }) => stdout);
    const before = await state();

    expect(await compare()).toMatchObject({ verdict: "reconcile", movement: "disjoint",
      overlap: { status: "available", substantivePaths: [], settledPaths: [{ path: SHARED, check: "sums" }] } });
    expect(await state()).toEqual(before);
    expect(await readFile(join(branch, SHARED), "utf8")).toBe(sums("one", "gamma"));

    // a merge reads the comparison several times, and the same two commits need the check only once
    await compare();
    expect(await readFile(join(branch, ".git", "check-runs"), "utf8")).toBe("run\n");
  });

  it.each([
    ["the check fails on the combined result", { branch: { [SHARED]: sums("one", "gamma") }, main: mainChange },
      "sums did not pass on the combined result: wrong sums: a one"],
    ["the first of two checks that vouch for it fails", { base: besidePassing("last"),
      branch: { [SHARED]: sums("one", "gamma") }, main: mainChange }, "sums did not pass on the combined result: wrong sums: a one"],
    ["the last of two checks that vouch for it fails", { base: besidePassing("first"),
      branch: { [SHARED]: sums("one", "gamma") }, main: mainChange }, "sums did not pass on the combined result: wrong sums: a one"],
    ["the check reports that it could not run", { branch: { ...branchChange,
      "check-sums.mjs": 'import { appendFileSync } from "node:fs";\nappendFileSync(process.env.ARC_CHECK_NOTICE, "not run: no runner is free\\n");\nprocess.exit(1);\n' },
      main: mainChange }, "sums could not run on the combined result: no runner is free"],
    ["Git cannot combine the two sides", { branch: { [SHARED]: sums("one", "gamma") }, main: { [SHARED]: sums("two", "gamma") } },
      `Git cannot combine both sides of ${SHARED}`],
    ["the check cannot run", { base: declaration(true, "[arc-test-no-such-program]"), branch: branchChange, main: mainChange },
      "sums could not run on the combined result"],
  ])("still counts when %s", async (_case, sides, detail) => {
    const { compare } = await diverge(sides);
    const drift = await compare();
    expect(drift).toMatchObject({ movement: "overlapping", overlap: { substantivePaths: [SHARED],
      unsettledDetail: expect.stringContaining(detail) } });
    expect(drift.register?.text).toContain(detail);
  });

  it.each([
    ["the two sides run the check with different commands", {
      branch: { ...branchChange, [DECLARATION]: declaration(true, "[node, other.mjs]") } }],
    ["the branch's check reads its checkout", {
      branch: { ...branchChange, [DECLARATION]: declaration(false).replace("reads_index: true", "reads_index: false") } }],
    ["the branch's check fixes files", { branch: { ...branchChange, [DECLARATION]: `${declaration(false)}    fixes: true\n` } }],
    ["the branch's check does not vouch for it yet", { base: declaration(false), branch: branchChange,
      main: { ...mainChange, [DECLARATION]: declaration(true) } }],
    ["the branch lacks one of two checks that vouch for it", { base: besidePassing("last"),
      branch: { ...branchChange, [DECLARATION]: declaration(true) } }],
  ])("still counts, without running the check, when %s", async (_case, sides) => {
    const { branch, compare } = await diverge({ main: mainChange, ...sides });
    expect(await compare()).toMatchObject({ movement: "overlapping", overlap: { substantivePaths: [SHARED],
      unsettledDetail: expect.stringMatching(/^This branch does not declare (sums|passes) as its base does\./u) } });
    await expect(readFile(join(branch, ".git", "check-runs"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("still counts while an uncommitted change could alter what the check runs", async () => {
    const { branch, compare } = await diverge({ branch: { [SHARED]: sums("one", "gamma") }, main: mainChange });
    await writeFile(join(branch, "check-sums.mjs"), "process.exit(0);\n");
    expect(await compare()).toMatchObject({ movement: "overlapping",
      overlap: { unsettledDetail: expect.stringContaining("The checkout has uncommitted changes") } });
  });

  it.each([
    ["only the branch's declaration names it", { base: declaration(false),
      branch: { ...branchChange, [DECLARATION]: declaration(true) }, main: mainChange }, [SHARED]],
    ["both sides also changed a file no check vouches for", { branch: { ...branchChange, "docs/b": "beta\nbranch\n" },
      main: { ...mainChange, "docs/b": "main\nbeta\n" } }, ["docs/b", SHARED]],
    ["the base's declaration cannot be read", { base: declaration(true).replace("gate: commit", "gate: never"),
      branch: branchChange, main: mainChange }, [SHARED]],
  ])("still counts, without running the check, when %s", async (_case, sides, substantivePaths) => {
    const { branch, compare } = await diverge(sides);
    expect(await compare()).toMatchObject({ movement: "overlapping", overlap: { substantivePaths } });
    await expect(readFile(join(branch, ".git", "check-runs"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
});
