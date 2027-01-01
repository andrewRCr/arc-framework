/** the merge command as it is wired: a merge given ahead goes by the log of its own checkout, and today's request never looks at it */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { handleErrandMerge } from "../../src/handlers/errand-merge.js";
import type { Store } from "../../src/lib/store/index.js";
import { ErrandMergeResultSchema, type ErrandMergeResult } from "../../src/scripts/integration/errand-merge.js";
import { errandLog } from "../fixtures/merge-word-log.js";
import { digest } from "../helpers/approved-merge.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { ENDING, ending, WORD, word } from "../helpers/given-ahead-errand.js";
import { errandInTwoClones, provenance } from "../helpers/store/errand-log-clones.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeTempRoot, removeGitBackedDir } from "../helpers/temp-repo.js";

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

const slug = "tidy-imports", claimId = "ab".repeat(16), branch = "chore/tidy-imports";

/** an Errand's checkout at its pushed head, with a stand-in for the host's command that writes down everything it is asked */
async function checkout(landed: boolean) {
  const { h: { a, b, origin }, log } = await errandInTwoClones();
  const git = async (...args: string[]) => (await a.exec("git", args)).stdout.trim();
  await mkdir(join(a.root, ".arc/system"), { recursive: true });
  await writeFile(join(a.root, ".arc/system/arc-config.yml"), "branch.base: main\nbranch.protection: full\n");
  await git("switch", "-c", branch);
  await writeFile(join(a.root, "imports.ts"), "export {};\n");
  await git("add", "imports.ts");
  await git("commit", "-m", "Sort the imports");
  await git("push", "origin", branch);
  // the host is found by the remote's address, and Git still reaches the local repository behind it
  await git("remote", "set-url", "origin", "https://github.com/owner/repo.git");
  await git("config", `url.${origin}.insteadOf`, "https://github.com/owner/repo.git");
  const head = await git("rev-parse", "HEAD"), target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: branch, headSha: head };
  const bin = await makeTempRoot("arc-word-host-bin-"), asked = join(bin, "asked");
  onTestFinished(() => removeGitBackedDir(bin));
  await writeFile(asked, "");
  const listed = landed ? [{ number: 42, url: "https://github.com/owner/repo/pull/42", state: "MERGED", baseRefName: "main", headRefName: branch, headRefOid: head }] : [];
  const pull = { number: 42, merged: landed, merge_commit_sha: landed ? head : null, base: { ref: "main" }, head: { ref: branch, sha: head } };
  vi.stubEnv("PATH", await writeFakeProgram(bin, "gh", { runtime: "shell", basePath: process.env.PATH ?? "", body: [
    `echo "$*" >> '${asked}'`, 'case "$1:$2" in', `pr:list) printf '%s\\n' '${JSON.stringify(listed)}' ;;`,
    `api:repos/owner/repo/pulls/42) printf '%s\\n' '${JSON.stringify(pull)}' ;;`, '*) echo "unexpected host invocation: $*" >&2; exit 1 ;;', "esac", ""].join("\n") }));
  const identity = { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` };
  const given = { schemaVersion: 1, kind: "given-ahead", identity, approvedTarget: target, lane: "reviewed" };
  const today = { schemaVersion: 1, identity, approvedTarget: target, lane: "reviewed", mergeMethod: { method: "merge", policyFingerprint: digest("d") } };
  const run = async (request: object): Promise<ErrandMergeResult> => {
    let output = "";
    await handleErrandMerge(slug, "-", { json: true }, undefined, { readText: async () => JSON.stringify(request), resolveRoot: () => a.root,
      resolveIdentity: async () => "andrew", write: text => { output += text; }, setExitCode: () => {} });
    return ErrandMergeResultSchema.parse(JSON.parse(output));
  };
  return { a, b, log, origin, git, given, today, run, hostAsked: () => readFile(asked, "utf8") };
}

it("goes by the log of its own checkout, which today's request does not look at", async () => {
  const f = await checkout(false);
  expect(await f.run(f.given)).toMatchObject({ state: "approval-needed", conditions: [{ condition: "word", reason: "no-word" }] });
  await f.git("remote", "add", "upstream", f.origin);
  await f.git("config", "remote.upstream.arc-state", "read");
  expect(await f.run(f.given)).toMatchObject({ state: "approval-needed", conditions: [{ condition: "word", reason: "read-source", detail: expect.stringContaining("upstream") }] });
  expect(["approval-needed", "conditions-unread"]).not.toContain((await f.run(f.today)).state);
  expect(await f.hostAsked()).not.toMatch(/pr merge|ready|PUT/u);
}, 60_000);

it("gives today's request the same result with an approval in the log as without one, and pulls nothing for it", async () => {
  const f = await checkout(false), { a, b, log } = f;
  const held = async () => (await f.git("for-each-ref", "refs/arc", "refs/remotes")).split("\n").filter(line => !line.includes("refs/arc/tmp/"));
  const without = await f.run(f.today);
  const put = async (store: Store, content: string) => success(await store.write({ action: "put", reference: log, expected: null, content, provenance }));
  await put(b.store, errandLog([ENDING, ending]));
  success(await b.store.push());
  await put(a.store, errandLog([ENDING, ending], [WORD, { ...word, head: f.today.approvedTarget.headSha, branch }]));
  const before = await held();
  expect(await f.run(f.today)).toEqual(without);
  expect(await held()).toEqual(before);
  await f.run(f.given);
  expect(await held()).not.toEqual(before);
}, 60_000);

it("reports a landing with its close to finish where the close's own pull fails, and sends no second merge", async () => {
  const f = await checkout(true);
  await f.git("remote", "add", "second", f.origin);
  await f.git("config", "remote.second.arc-state", "push");
  const result = await f.run(f.given);
  expect(result).toMatchObject({ state: "merged", nextAction: "retry", close: { state: "blocked" },
    continuation: { argv: ["arc", "errand", "close", slug, "--confirm-foreign-generation", `errand-v1/${slug}/${claimId}`, "--json"] } });
  expect("detail" in result ? result.detail : "").toMatch(/More than one state remote/u);
  expect(result).not.toHaveProperty("approvalAskedAgain");
  expect(await f.hostAsked()).not.toMatch(/pr merge|ready|PUT/u);
}, 60_000);
