/** a stand-in for GitHub's own command that knows one pull request, and the remote address it goes by */
import { spawnSync } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { pathToFileURL } from "node:url";

import { expect } from "vitest";

import type { ErrandRepository } from "./store-errand-fixture.js";

/** the pull request it knows */
export const pullRequest = { number: 42, url: "https://github.com/test-owner/test-repo/pull/42" };
/** the arguments with which a person closes that pull request */
export const closeArgs = ["pr", "close", "42", "--repo", "github.com/test-owner/test-repo"];

/** put the stand-in before the real command, with the pull request open at a branch's head */
export async function promotionHost(repo: ErrandRepository, branch: string, head: string) {
  const bin = join(repo.root, ".git", "fake-host");
  await mkdir(bin);
  const data = join(bin, "pulls.json");
  const pull = { ...pullRequest, state: "OPEN", headRefName: branch, headRefOid: head,
    baseRefName: "main", reviewDecision: "", isCrossRepository: false };
  await writeFile(data, JSON.stringify([pull]));
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const file = ${JSON.stringify(data)};
const pulls = JSON.parse(fs.readFileSync(file, "utf8"));
if (args[0] !== "pr" || !["github.com/test-owner/test-repo", "test-owner/test-repo"].includes(option("--repo"))) throw Error(args.join(" "));
if (args[1] === "close" && args[2] === "42") {
  fs.writeFileSync(file, JSON.stringify(pulls.map(pr => pr.number === 42 ? { ...pr, state: "CLOSED" } : pr)));
} else if (args[1] === "list" && args.includes("--head") && !args.includes("--search")) {
  const keys = option("--json").split(",");
  const matches = pulls.filter(pr => pr.headRefName === option("--head")
    && (option("--state") === "all" || pr.state.toLowerCase() === option("--state")));
  process.stdout.write(JSON.stringify(matches.map(pr => Object.fromEntries(keys.map(key => [key, pr[key]])))));
} else throw Error(args.join(" "));
`;
  await writeFile(join(bin, "gh"), script);
  await chmod(join(bin, "gh"), 0o755);
  await writeFile(join(bin, "gh.cjs"), script);
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  await repo.git(["remote", "set-url", "origin", "https://github.com/test-owner/test-repo.git"]);
  await repo.git(["config", `url.${pathToFileURL(repo.remote).href}.insteadOf`, "https://github.com/test-owner/test-repo.git"]);
  const env = { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
  return {
    env,
    setPull(overrides: Partial<typeof pull>) {
      return writeFile(data, JSON.stringify([{ ...pull, ...overrides }]));
    },
    async close() {
      expect(JSON.parse(await readFile(data, "utf8"))).toEqual([pull]);
      const closed = spawnSync(process.execPath, [join(bin, "gh.cjs"), ...closeArgs],
        { encoding: "utf8" });
      expect(closed.status, closed.stderr).toBe(0);
      expect(JSON.parse(await readFile(data, "utf8"))).toEqual([{ ...pull, state: "CLOSED" }]);
    },
  };
}
