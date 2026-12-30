/** Explicit member refs resolve their own policy coordinates while a successor occupies the checkout. */
import { expect, it } from "vitest";
import { scriptGitExec } from "../../../../helpers/git-exec-fake.js";
import { createReviewTarget } from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { resolveLocalPolicyTarget } from "../../../../../src/scripts/review-gate/runtime/local-correction-context.js";

const aheadHead = "a".repeat(40);
const requestHead = "e".repeat(40);
const projectId = "123e4567-e89b-42d3-a456-426614174099";
const branch = "feat/reconcile";
const localTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
  repositoryId: projectId, baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40),
  headSha: aheadHead, headTree: "d".repeat(40) });

function aheadCheckout() {
  const { exec } = scriptGitExec([
    { match: ["config", "--get", "remote.origin.url"], responses: [{ stdout: "https://github.com/owner/repo.git" }] },
    { match: ["check-ref-format", "--branch", branch], responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", `refs/heads/${branch}^{commit}`], responses: [{ stdout: aheadHead }] },
    { match: ["ls-remote", "--heads", "origin", `refs/heads/${branch}`], responses: [{ stdout: `${requestHead}\trefs/heads/${branch}` }] },
    { command: "gh", match: ["pr", "list", "--repo", "owner/repo", "--state", "all", "--head", branch, "--limit", "100",
      "--json", "number,url,state,baseRefName,headRefName,headRefOid"], responses: [{ stdout: JSON.stringify([{ number: 41,
        url: "https://github.com/owner/repo/pull/41", state: "OPEN", baseRefName: "main", headRefName: branch,
        headRefOid: requestHead }]) }] },
    ...[requestHead, aheadHead].map(oid => ({ match: ["rev-parse", "--verify", "--quiet", "--end-of-options", `${oid}^{commit}`],
      responses: [{ stdout: oid }] })),
    { match: ["merge-base", "--is-ancestor", requestHead, aheadHead], responses: [{ stdout: "" }] },
    { command: "gh", match: ["pr", "view", "https://github.com/owner/repo/pull/41", "--json",
      "number,url,state,baseRefName,headRefName,headRefOid,isCrossRepository"], responses: [{ stdout: JSON.stringify({ number: 41,
        url: "https://github.com/owner/repo/pull/41", state: "OPEN", baseRefName: "main", headRefName: branch,
        headRefOid: requestHead, isCrossRepository: false }) }] },
  ]);
  return { cwd: "/repo", exec, headRef: branch };
}

it("binds a local head ahead of its open pull request without requiring a push", async () => {
  await expect(resolveLocalPolicyTarget(aheadCheckout(), projectId, localTarget, "main"))
    .resolves.toEqual({ repository: "owner/repo", pullRequest: 41, headSha: aheadHead });
});

it("binds a member policy target through its retained branch rather than the successor checkout", async () => {
  const headSha = "a".repeat(40), repositoryId = "123e4567-e89b-42d3-a456-426614174099";
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "delivery-member",
    repositoryId, baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40), headSha, headTree: "d".repeat(40) });
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "member-2" }] },
    { match: ["config", "--get", "remote.origin.url"], responses: [{ stdout: "https://github.com/owner/repo.git" }] },
    { match: ["check-ref-format", "--branch", "member-1"], responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", "refs/heads/member-1^{commit}"], responses: [{ stdout: headSha }] },
    { match: ["ls-remote", "--heads", "origin", "refs/heads/member-1"], responses: [{ stdout: `${headSha}\trefs/heads/member-1` }] },
    { command: "gh", match: ["pr", "list", "--repo", "owner/repo", "--state", "all", "--head", "member-1", "--limit", "100",
      "--json", "number,url,state,baseRefName,headRefName,headRefOid"], responses: [{ stdout: JSON.stringify([{ number: 41,
        url: "https://github.com/owner/repo/pull/41", state: "OPEN", baseRefName: "main", headRefName: "member-1", headRefOid: headSha }]) }] },
  ]);
  const input = { cwd: "/repo", exec, headRef: "member-1" };
  await expect(resolveLocalPolicyTarget(input, repositoryId, target, "main"))
    .resolves.toEqual({ repository: "owner/repo", pullRequest: 41, headSha });
});

it("keeps a local-only review target when the repository cannot be discovered", async () => {
  const { exec } = scriptGitExec([{ match: ["config", "--get", "remote.origin.url"],
    responses: [{ failure: { exitCode: 1 } }] }]);
  await expect(resolveLocalPolicyTarget({ cwd: ".", exec, headRef: "feat/change" }, projectId, localTarget, "main"))
    .resolves.toEqual({ repository: `local/${projectId}`, pullRequest: null, headSha: aheadHead });
});

it("stops local review when a known repository's host is unreachable and recovers after repair", async () => {
  const headRef = "feat/change";
  const reply = (stdout: string) => ({ stdout, stderr: "" });
  const { exec } = scriptGitExec([
    { match: ["config", "--get", "remote.origin.url"], responses: [reply("https://github.com/owner/repo.git")] },
    { match: ["check-ref-format", "--branch", headRef], responses: [reply(headRef)] },
    { match: ["rev-parse", "--verify", `refs/heads/${headRef}^{commit}`], responses: [reply(aheadHead)] },
    { match: ["ls-remote", "--heads", "origin", `refs/heads/${headRef}`],
      responses: [reply(`${aheadHead}\trefs/heads/${headRef}`)] },
    { command: "gh", match: { prefix: ["pr", "list"] },
      responses: [{ failure: { exitCode: 1, stderr: "Host unreachable" } }, reply("[]")] },
  ]);
  const resolve = () => resolveLocalPolicyTarget({ cwd: ".", exec, headRef }, projectId, localTarget, "main");
  await expect(resolve()).rejects.toThrow(/Host unreachable.*Restore the matching branch and change request/isu);
  await expect(resolve()).resolves.toEqual({ repository: "owner/repo", pullRequest: null, headSha: aheadHead });
});
