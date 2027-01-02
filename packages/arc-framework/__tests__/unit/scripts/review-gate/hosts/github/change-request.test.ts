/** GitHub change-request adapter boundary behavior. */

import { describe, expect, it, vi } from "vitest";

import type { GitExec } from "../../../../../../src/lib/git/exec.js";
import { createGhChangeRequestResolutionPort, createGhOwnChangeRequestResolutionPort } from "../../../../../../src/scripts/review-gate/hosts/github/change-request.js";
import { scriptGitExec } from "../../../../../helpers/git-exec-fake.js";

const head = "a".repeat(40);
const candidate = {
  number: 42,
  url: "https://github.com/owner/repo/pull/42",
  state: "OPEN",
  baseRefName: "main",
  headRefName: "feat/example",
  headRefOid: head,
};

describe("GitHub change-request port", () => {
  it.each([
    "https://github.com/owner/repo.git",
    "ssh://git@github.com/owner/repo.git",
    "git@github.com:owner/repo.git",
  ])("resolves supported origin %s", async (origin) => {
    const exec = vi.fn<GitExec>(async () => ({ stdout: `${origin}\n` }));
    const port = createGhChangeRequestResolutionPort(exec, "/repo");

    await expect(port.resolveRepository()).resolves.toBe("owner/repo");
    expect(exec).toHaveBeenCalledWith("git", ["config", "--get", "remote.origin.url"], { cwd: "/repo" });
  });

  it("reads qualified local and remote branch identities with exact argv", async () => {
    const { exec, calls } = scriptGitExec([
      { match: ["check-ref-format", "--branch", "feat/example"], responses: [{ stdout: "" }] },
      { match: ["rev-parse", "--verify", "refs/heads/feat/example^{commit}"],
        responses: [{ stdout: `${head}\n` }] },
      { match: ["ls-remote", "--heads", "origin", "refs/heads/feat/example"],
        responses: [{ stdout: `${head}\trefs/heads/feat/example\n` }] },
    ]);
    const port = createGhChangeRequestResolutionPort(exec, "/repo");

    await expect(port.readHeadRef("feat/example")).resolves.toEqual({ local: head, remote: head });
    expect(calls.map(({ command, args, options }) => [command, args, options])).toEqual([
      ["git", ["check-ref-format", "--branch", "feat/example"], { cwd: "/repo" }],
      ["git", ["rev-parse", "--verify", "refs/heads/feat/example^{commit}"], { cwd: "/repo" }],
      ["git", ["ls-remote", "--heads", "origin", "refs/heads/feat/example"], { cwd: "/repo" }],
    ]);
  });

  it("resolves repository and remote heads through the selected non-origin remote", async () => {
    const { exec, calls } = scriptGitExec([
      { match: ["config", "--get", "remote.upstream.url"],
        responses: [{ stdout: "git@github.com:owner/repo.git\n" }] },
      { match: ["check-ref-format", "--branch", "feat/example"], responses: [{ stdout: "" }] },
      { match: ["rev-parse", "--verify", "refs/heads/feat/example^{commit}"],
        responses: [{ failure: { exitCode: 1, stderr: "missing local branch" } }] },
      { match: ["ls-remote", "--heads", "upstream", "refs/heads/feat/example"],
        responses: [{ stdout: `${head}\trefs/heads/feat/example\n` }] },
    ]);
    const port = createGhChangeRequestResolutionPort(exec, "/repo", "upstream");

    await expect(port.resolveRepository()).resolves.toBe("owner/repo");
    await expect(port.readHeadRef("feat/example")).resolves.toEqual({ local: null, remote: head });
    expect(calls).toContainEqual({ command: "git", args: ["config", "--get", "remote.upstream.url"], options: { cwd: "/repo" } });
    expect(calls).toContainEqual({
      command: "git", args: ["ls-remote", "--heads", "upstream", "refs/heads/feat/example"],
      options: { cwd: "/repo" },
    });
  });

  it("represents an absent local and remote branch without inventing an identity", async () => {
    const { exec, calls } = scriptGitExec([
      { match: ["check-ref-format", "--branch", "feat/example"], responses: [{ stdout: "" }] },
      { match: ["rev-parse", "--verify", "refs/heads/feat/example^{commit}"],
        responses: [{ failure: { exitCode: 1, stderr: "missing local branch" } }] },
      { match: ["ls-remote", "--heads", "origin", "refs/heads/feat/example"],
        responses: [{ stdout: "" }] },
    ]);

    await expect(createGhChangeRequestResolutionPort(exec, "/repo").readHeadRef("feat/example"))
      .resolves.toEqual({ local: null, remote: null });
    expect(calls.map(({ args }) => args[0])).toEqual(["check-ref-format", "rev-parse", "ls-remote"]);
  });

  it("confirms ancestry from local objects only", async () => {
    const descendant = "b".repeat(40);
    const { exec, calls } = scriptGitExec([
      { match: ["rev-parse", "--verify", "--quiet", "--end-of-options", `${head}^{commit}`],
        responses: [{ stdout: `${head}\n` }] },
      { match: ["rev-parse", "--verify", "--quiet", "--end-of-options", `${descendant}^{commit}`],
        responses: [{ stdout: `${descendant}\n` }] },
      { match: ["merge-base", "--is-ancestor", head, descendant], responses: [{ stdout: "" }] },
    ]);

    await expect(createGhChangeRequestResolutionPort(exec, "/repo").isAncestor(head, descendant)).resolves.toBe(true);
    expect(calls.map(({ args, options }) => [args[0], options])).toEqual([
      ["rev-parse", { cwd: "/repo", objectAccess: "local-only" }],
      ["rev-parse", { cwd: "/repo", objectAccess: "local-only" }],
      ["merge-base", { cwd: "/repo", objectAccess: "local-only" }],
    ]);
  });

  it("answers no ancestry when Git reports none", async () => {
    const descendant = "b".repeat(40);
    const { exec } = scriptGitExec([
      { match: { prefix: ["rev-parse", "--verify", "--quiet", "--end-of-options"] },
        responses: [{ stdout: `${head}\n` }, { stdout: `${descendant}\n` }] },
      { match: ["merge-base", "--is-ancestor", head, descendant],
        responses: [{ failure: { exitCode: 1, stderr: "" } }] },
    ]);

    await expect(createGhChangeRequestResolutionPort(exec, "/repo").isAncestor(head, descendant)).resolves.toBe(false);
  });

  it("answers no ancestry without comparing when a commit is absent locally", async () => {
    const descendant = "b".repeat(40);
    const { exec, calls } = scriptGitExec([
      { match: ["rev-parse", "--verify", "--quiet", "--end-of-options", `${head}^{commit}`],
        responses: [{ failure: { exitCode: 1, stderr: "" } }] },
    ]);

    await expect(createGhChangeRequestResolutionPort(exec, "/repo").isAncestor(head, descendant)).resolves.toBe(false);
    expect(calls.map(({ args }) => args[0])).toEqual(["rev-parse"]);
  });

  it("surfaces any other ancestry failure", async () => {
    const descendant = "b".repeat(40);
    const { exec } = scriptGitExec([
      { match: { prefix: ["rev-parse", "--verify", "--quiet", "--end-of-options"] },
        responses: [{ stdout: `${head}\n` }, { stdout: `${descendant}\n` }] },
      { match: ["merge-base", "--is-ancestor", head, descendant],
        responses: [{ failure: { exitCode: 128, stderr: "fatal: bad object" } }] },
    ]);

    await expect(createGhChangeRequestResolutionPort(exec, "/repo").isAncestor(head, descendant)).rejects.toThrow();
  });

  it("bounds both host searches and validates their payloads", async () => {
    const exec = vi.fn<GitExec>(async () => ({ stdout: JSON.stringify([candidate]) }));
    const port = createGhChangeRequestResolutionPort(exec, "/repo");

    await expect(port.listByHead("owner/repo", "feat/example")).resolves.toEqual([candidate]);
    await expect(port.searchByHeadSha("owner/repo", head)).resolves.toEqual([candidate]);
    expect(exec.mock.calls).toEqual([
      ["gh", [
        "pr", "list", "--repo", "owner/repo", "--state", "all", "--head", "feat/example",
        "--limit", "100", "--json", "number,url,state,baseRefName,headRefName,headRefOid",
      ], { cwd: "/repo" }],
      ["gh", [
        "pr", "list", "--repo", "owner/repo", "--state", "all", "--search", head,
        "--limit", "100", "--json", "number,url,state,baseRefName,headRefName,headRefOid",
      ], { cwd: "/repo" }],
    ]);
  });

  it("asks where each request's head is for a command that takes one as its own, and takes no answer without that", async () => {
    const listed = { ...candidate, isCrossRepository: true }, exec = vi.fn<GitExec>(async () => ({ stdout: JSON.stringify([listed]) }));
    const port = createGhOwnChangeRequestResolutionPort(exec, "/repo"), fields = "number,url,state,baseRefName,headRefName,headRefOid,isCrossRepository";
    await expect(port.listByHead("owner/repo", "feat/example")).resolves.toEqual([listed]);
    await expect(port.searchByHeadSha("owner/repo", head)).resolves.toEqual([listed]);
    expect(exec.mock.calls.map(([, args]) => args)).toEqual([["--head", "feat/example"], ["--search", head]].map(filter =>
      ["pr", "list", "--repo", "owner/repo", "--state", "all", ...filter, "--limit", "100", "--json", fields]));
    const silent: GitExec = async () => ({ stdout: JSON.stringify([candidate]) });
    await expect(createGhOwnChangeRequestResolutionPort(silent, "/repo").listByHead("owner/repo", "feat/example")).rejects.toThrow();
  });

  it("rejects malformed and schema-invalid host payloads", async () => {
    const malformed: GitExec = async () => ({ stdout: "not json" });
    const invalid: GitExec = async () => ({ stdout: JSON.stringify([{ ...candidate, number: "42" }]) });

    await expect(createGhChangeRequestResolutionPort(malformed, "/repo").listByHead("owner/repo", "feat/example"))
      .rejects.toBeInstanceOf(SyntaxError);
    await expect(createGhChangeRequestResolutionPort(invalid, "/repo").searchByHeadSha("owner/repo", head))
      .rejects.toThrow();
  });
});
