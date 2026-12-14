import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { observeGitDeliveryLandingResult } from "../../src/lib/delivery/git-landing-result.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

type RefFormat = "files" | "reftable";
type Strategy = "merge" | "squash" | "rebase";

async function landingFixture(format: RefFormat, strategy: Strategy) {
  const source = await createTempRepoCore({ prefix: "arc-landing-source-", refFormat: format });
  onTestFinished(() => removeGitBackedDir(source));
  const cwd = await createTempRepoCore({ prefix: "arc-landing-fetch-", refFormat: format });
  onTestFinished(() => removeGitBackedDir(cwd));
  const exec = makeGitExec(cwd);
  const sourceExec = makeGitExec(source);
  const run = async (...args: string[]) => (await sourceExec("git", args)).stdout.trim();
  const coordinates = async (head: string) => ({ head, tree: await run("rev-parse", `${head}^{tree}`) });
  const commitFile = async (name: string) => {
    await writeFile(join(source, name), `${name}\n`);
    await run("add", name);
    await run("commit", "-m", name);
    return run("rev-parse", "HEAD");
  };

  const base = await commitFile("base.txt");
  await run("checkout", "-b", "member");
  await commitFile("feature-a.txt");
  const member = await commitFile("feature-b.txt");
  await run("checkout", "-b", "target", base);
  const predecessor = await commitFile("ambient.txt");

  await exec("git", ["remote", "add", "landing", source]);
  await exec("git", ["fetch", "landing"]);
  if (strategy === "merge") {
    await run("merge", "--no-ff", "-m", "Merge member", member);
  } else if (strategy === "squash") {
    await run("merge", "--squash", member);
    await run("commit", "-m", "Squash member");
  } else {
    await run("checkout", "-b", "rebased", member);
    await run("rebase", "--onto", predecessor, base);
  }
  const resultHead = await run("rev-parse", "HEAD");
  await exec("git", ["config", "--add", "remote.landing.fetch", `${resultHead}:refs/replace/${predecessor}`]);
  await exec("git", ["config", "--add", "remote.landing.fetch", `${resultHead}:refs/arc/landing`]);
  await expect(exec("git", ["cat-file", "-e", `${resultHead}^{commit}`])).rejects.toThrow();
  return {
    exec, resultHead,
    observe: async () => observeGitDeliveryLandingResult({
      exec, cwd, remote: "landing", strategy, resultHead, beforeMember: { base, ...await coordinates(member) },
    }),
    expected: { predecessor: await coordinates(predecessor), member: await coordinates(resultHead) },
  };
}

describe.each(["files", "reftable"] as const)("delivery landing fetch (%s)", (format) => {
  it("fetches the landing commit without writing store or replacement refs", async () => {
    const { exec, resultHead, observe } = await landingFixture(format, "merge");
    await observe();
    await exec("git", ["cat-file", "-e", `${resultHead}^{commit}`]);
    expect((await exec("git", ["for-each-ref", "--format=%(refname)", "refs/arc/", "refs/replace/"])).stdout).toBe("");
  });

  it.each(["merge", "squash", "rebase"] as const)("derives the landing coordinates for %s", async (strategy) => {
    const { observe, expected } = await landingFixture(format, strategy);
    await expect(observe()).resolves.toEqual(expected);
  });
});
