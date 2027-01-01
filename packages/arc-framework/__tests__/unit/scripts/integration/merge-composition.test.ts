/** Production integration-merge target refresh coverage. */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import * as baseDistance from "../../../../src/lib/git/base-distance.js";
import type { BaseDriftResult } from "../../../../src/lib/git/base-drift-types.js";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import type { ChangeRequestResolutionPort } from
  "../../../../src/scripts/review-gate/change-request.js";
import { HostedProcessError } from
  "../../../../src/scripts/review-gate/hosted/gh-process.js";
import { RepositoryDeliveryMemberLookup } from
  "../../../../src/scripts/review-gate/hosts/local/delivery-member-lookup.js";
import {
  composeIntegrationFinalPlan,
  createIntegrationMergeDependencies,
  finalBaseMovementUnavailableDetail,
} from "../../../../src/scripts/integration/merge-composition.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { inRepoStoreAt } from "../../../helpers/store/in-repo-ports.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { publishedCheckHost, publishedTarget } from "../../../helpers/github-published-checks.js";

const oid = (character: string): string => character.repeat(40);

function port(headSha: string): ChangeRequestResolutionPort {
  return {
    resolveRepository: async () => "owner/repo",
    readHeadRef: async () => ({ local: null, remote: headSha }),
    listByHead: async () => [{
      number: 42,
      url: "https://example.test/owner/repo/pull/42",
      state: "OPEN",
      baseRefName: "main",
      headRefName: "feat/example",
      headRefOid: headSha,
    }],
    searchByHeadSha: async () => [],
    isAncestor: async () => false,
  };
}

describe("integration merge composition", () => {
  it("fails closed when final drift analyzed a different local head than the refreshed host target", () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    expect(composeIntegrationFinalPlan({
      drift: {
        verdict: "clean",
        baseOid: oid("b"),
        headOid: oid("d"),
        movement: "disjoint",
        integrationEvidence: null,
        overlap: null,
      },
      target,
      feasibility: { state: "clean", base: oid("b"), head: target.headSha },
      admission: {
        state: "mergeable",
        repository: target.repository,
        changeRequest: target.pullRequest,
        baseRef: target.baseRef,
        base: oid("b"),
        head: target.headSha,
      },
    })).toMatchObject({
      status: "unavailable",
      baseOid: oid("b"),
      detail: expect.stringContaining(oid("d")),
    });
  });

  it("revalidates the head around single required and diagnostic check reads", async () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    const reads: string[] = [];
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner: {
        run: async (args) => {
          const key = args.join(" ");
          reads.push(key);
          if (args[0] === "repo") {
            return { stdout: JSON.stringify({ nameWithOwner: target.repository }), stderr: "" };
          }
          if (args[0] === "api") {
            return { stdout: JSON.stringify({ head: { sha: target.headSha } }), stderr: "" };
          }
          if (args.includes("--required")) {
            return {
              stdout: JSON.stringify([{ name: "merge-ok", state: "PENDING", bucket: "pending" }]),
              stderr: "",
            };
          }
          return {
            stdout: JSON.stringify([
              { name: "merge-ok", state: "PENDING", bucket: "pending" },
              { name: "E2E shard 3", state: "FAILURE", bucket: "fail" },
            ]),
            stderr: "",
          };
        },
      },
    });

    await expect(dependencies.observeChecks(target)).resolves.toMatchObject({
      state: "pending",
      nextAction: "retry",
      checks: [{ name: "merge-ok", state: "pending" }],
      diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
    });
    expect(reads.filter((read) => read.startsWith("api "))).toHaveLength(3);
    expect(reads.filter((read) => read.includes("--required"))).toHaveLength(1);
    expect(reads.filter((read) => read.startsWith("pr checks ") && !read.includes("--required"))).toHaveLength(1);
  });

  it("confirms the exact merged request and returns the provider merge identity", async () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    let reads = 0;
    const hostedRunner = {
      run: async () => {
        reads += 1;
        return reads === 1
          ? {
              stdout: JSON.stringify({ merged: true, message: "merged", sha: oid("d") }),
              stderr: "",
            }
          : {
              stdout: JSON.stringify({
                number: 42,
                merged: true,
                merge_commit_sha: oid("d"),
                base: { ref: "main" },
                head: { ref: "feat/example", sha: oid("c") },
              }),
              stderr: "",
            };
      },
    };
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner,
    });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toEqual({
      state: "merged",
      target,
      providerMergeId: oid("d"),
    });
  });

  it("returns confirmed success after an ambiguous mutating response", async () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    let reads = 0;
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner: {
        run: async () => {
          reads += 1;
          if (reads === 1) throw new Error("The mutating request timed out.");
          return {
            stdout: JSON.stringify({
              number: 42,
              merged: true,
              merge_commit_sha: oid("d"),
              base: { ref: "main" },
              head: { ref: "feat/example", sha: oid("c") },
            }),
            stderr: "",
          };
        },
      },
    });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toEqual({
      state: "merged",
      target,
      providerMergeId: oid("d"),
    });
  });

  it.each([
    ["cannot be read back", null, "The read timed out."],
    ["reads back with another base", "release", "no longer identifies the exact approved change request and target"],
  ] as const)("keeps the host's answer that it merged, without a landing, when the request %s", async (_case, readBack, detail) => {
    const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: oid("c") };
    const run = vi.fn()
      .mockResolvedValueOnce({ stdout: JSON.stringify({ merged: true, message: "merged", sha: oid("d") }), stderr: "" })
      .mockImplementationOnce(async () => {
        if (readBack === null) throw new Error("The read timed out.");
        return { stdout: JSON.stringify({ number: 42, merged: true, merge_commit_sha: oid("d"), base: { ref: readBack },
          head: { ref: "feat/example", sha: oid("c") } }), stderr: "" };
      });
    const dependencies = createIntegrationMergeDependencies({ cwd: "/candidate", exec: vi.fn() as unknown as GitExec,
      workUnit: "example", changeRequestPort: port(target.headSha), hostedRunner: { run } });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toEqual({ state: "merge-outcome-unknown", target, hostMerged: true,
      mutationDetail: "merged", confirmationDetail: expect.stringContaining(detail) });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("preserves mutation and confirmation diagnostics when the outcome stays unknown", async () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    let reads = 0;
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner: {
        run: async () => {
          reads += 1;
          throw new Error(reads === 1 ? "mutation timed out" : "confirmation unavailable");
        },
      },
    });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toEqual({
      state: "merge-outcome-unknown",
      target,
      mutationDetail: "mutation timed out",
      confirmationDetail: "Exact merged-state confirmation was unavailable: confirmation unavailable",
    });
  });

  it.each([
    [false, 1], [true, 1], [false, 0], [true, 0],
  ] as const)(
    "classifies strict-currentness only when the exact head is behind (non-2xx: %s, behind: %s)",
    async (non2xx, behind) => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    const drift = vi.spyOn(baseDistance, "runBaseDrift").mockResolvedValue({
      mode: "authoritative",
      verdict: behind > 0 ? "reconcile" : "clean",
      state: behind > 0 ? "diverged" : "local-ahead",
      ahead: 1,
      behind,
      base: "main",
      baseOid: oid("b"),
      headOid: target.headSha,
      movement: "disjoint",
      integrationEvidence: null,
      overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
      register: null,
    } as BaseDriftResult);
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner: {
        run: async (args) => {
          const endpoint = args.find((argument) => argument.startsWith("repos/")) ?? "";
          if (endpoint.endsWith("/merge")) {
            if (non2xx) throw new HostedProcessError("HTTP 405: Merge refused.", "", 1, 405);
            return { stdout: JSON.stringify({ merged: false, message: "Merge refused.", sha: null }), stderr: "" };
          }
          if (endpoint.endsWith("/pulls/42")) {
            return {
              stdout: JSON.stringify({
                number: 42,
                merged: false,
                merge_commit_sha: null,
                base: { ref: "main" },
                head: { ref: "feat/example", sha: oid("c") },
              }),
              stderr: "",
            };
          }
          if (endpoint.includes("/rules/branches/main")) {
            return { stdout: JSON.stringify([[]]), stderr: "" };
          }
          if (endpoint.includes("/branches/main")) {
            return {
              stdout: JSON.stringify({ protection: { required_status_checks: { strict: true, contexts: [] } } }),
              stderr: "",
            };
          }
          throw new Error(`unexpected hosted args: ${args.join(" ")}`);
        },
      },
    });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toMatchObject({
      state: behind > 0 ? "base-currentness-required" : "refused",
      target,
    });
    expect(drift).toHaveBeenCalledWith(expect.objectContaining({
      baseBranch: "main",
      mode: "authoritative",
    }));
    drift.mockRestore();
    },
  );

  it("classifies native head movement from exact confirmation", async () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    };
    let reads = 0;
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: port(target.headSha),
      hostedRunner: {
        run: async () => {
          reads += 1;
          return reads === 1
            ? { stdout: JSON.stringify({ merged: false, message: "Head changed.", sha: null }), stderr: "" }
            : {
                stdout: JSON.stringify({
                  number: 42,
                  merged: false,
                  merge_commit_sha: null,
                  base: { ref: "main" },
                  head: { ref: "feat/example", sha: oid("f") },
                }),
                stderr: "",
              };
        },
      },
    });

    await expect(dependencies.mergePinned(target, "merge")).resolves.toEqual({
      state: "head-moved",
      target,
      actualHead: oid("f"),
      detail: "The change-request head moved before exact merge confirmation.",
    });
  });

  it("refreshes the checkpointed pull request from host state without consulting local HEAD", async () => {
    const exec = vi.fn(async () => {
      throw new Error("unexpected Git invocation");
    }) as unknown as GitExec;
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec,
      workUnit: "example",
      changeRequestPort: port(oid("f")),
    });

    await expect(dependencies.refreshTarget({
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    })).resolves.toEqual({
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("f"),
    });
    expect(exec).not.toHaveBeenCalled();
  });

  it("takes a repository named with other capital letters as the same one", async () => {
    const dependencies = createIntegrationMergeDependencies({ cwd: "/candidate", exec: vi.fn() as unknown as GitExec,
      workUnit: "example", changeRequestPort: port(oid("c")) });
    const target = { pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: oid("c") };
    await expect(dependencies.refreshTarget({ ...target, repository: "Owner/Repo" })).resolves.toEqual({ ...target, repository: "owner/repo" });
  });

  it("refuses a live pull request whose stable identity moved", async () => {
    const moved: ChangeRequestResolutionPort = {
      ...port(oid("f")),
      listByHead: async () => [{
        number: 43,
        url: "https://example.test/owner/repo/pull/43",
        state: "OPEN",
        baseRefName: "main",
        headRefName: "feat/example",
        headRefOid: oid("f"),
      }],
    };
    const dependencies = createIntegrationMergeDependencies({
      cwd: "/candidate",
      exec: vi.fn() as unknown as GitExec,
      workUnit: "example",
      changeRequestPort: moved,
    });

    await expect(dependencies.refreshTarget({
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("c"),
    })).rejects.toThrow(/no longer open/u);
  });

  describe("an already-merged change request", () => {
    // the merge check reads the project settings here, so the folder must be absolute on Windows too
    const cwd = resolve("/candidate");
    const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: oid("c") };
    const merged: ChangeRequestResolutionPort = { ...port(target.headSha), listByHead: async () => [{
      number: 42, url: "https://example.test/owner/repo/pull/42", state: "MERGED", baseRefName: "main",
      headRefName: "feat/example", headRefOid: target.headSha }] };
    const confirmation = (head: string) => async () => ({ stderr: "", stdout: JSON.stringify({ number: 42, merged: true,
      merge_commit_sha: oid("d"), base: { ref: "main" }, head: { ref: "feat/example", sha: head } }) });
    const unavailable = async () => { throw new Error("confirmation unavailable"); };
    const dependencies = async (run: () => Promise<{ stdout: string; stderr: string }>, native: boolean) => {
      const harness = createReviewHarness(), exec = vi.fn() as unknown as GitExec;
      const owner = native ? { store: harness.store, workItem: (await harness.seedMeta("example")).reference.owner }
        : { store: inRepoStoreAt(cwd, exec) };
      return createIntegrationMergeDependencies({ cwd, exec,
        workUnit: "example", changeRequestPort: merged, hostedRunner: { run }, ...owner });
    };

    it("reads in-repo merged state from the change request alone, reporting no merge identity", async () => {
      await expect((await dependencies(confirmation(target.headSha), false)).readMerged(target))
        .resolves.toEqual({ merged: true, providerMergeId: null });
      await expect((await dependencies(unavailable, false)).readMerged(target))
        .resolves.toEqual({ merged: true, providerMergeId: null });
    });

    it("reads the merge of a repository named with other capital letters", async () => {
      await expect((await dependencies(confirmation(target.headSha), true)).readMerged({ ...target, repository: "Owner/Repo" }))
        .resolves.toEqual({ merged: true, providerMergeId: oid("d") });
    });

    it("reads a native merge without confirming its identity when the caller records no landing link", async () => {
      const harness = createReviewHarness();
      const calls: string[][] = [];
      const dependencies = createIntegrationMergeDependencies({ cwd, exec: vi.fn() as unknown as GitExec,
        workUnit: "example", changeRequestPort: merged, store: harness.store, confirmMergeIdentity: false,
        hostedRunner: { run: async args => { calls.push([...args]); return await unavailable(); } } });
      await expect(dependencies.readMerged(target)).resolves.toEqual({ merged: true, providerMergeId: null });
      expect(calls).toEqual([]);
    });

    it("reads no merge when a stacked change request landed on the branch below it", async () => {
      const below = "delivery/plan-1/member-1";
      const lookup = vi.spyOn(RepositoryDeliveryMemberLookup.prototype, "resolveMemberByHead").mockResolvedValue({ status: "resolved",
        member: { planId: "plan-1", deliverableId: "member-2", workUnitId: "example", base: oid("b"), baseRef: below,
          headRef: target.headRef, head: target.headSha, candidateHead: target.headSha, successorHeads: [], isFinalMember: true } });
      onTestFinished(() => { lookup.mockRestore(); });
      const harness = createReviewHarness(), landed = (await merged.listByHead(target.repository, "feat/example"))[0];
      if (landed === undefined) throw new Error("Expected the merged change request");
      const at = (baseRefName: string) => createIntegrationMergeDependencies({ cwd, exec: vi.fn() as unknown as GitExec,
        workUnit: "example", store: harness.store, hostedRunner: { run: confirmation(target.headSha) },
        changeRequestPort: { ...merged, listByHead: async () => [{ ...landed, baseRefName }] } });
      await expect(at(below).readMerged(target)).resolves.toEqual({ merged: false, providerMergeId: null });
      await expect(at(below).readMerged({ ...target, baseRef: below }), "an approval that kept the branch below")
        .resolves.toEqual({ merged: false, providerMergeId: null });
      await expect(at("main").readMerged(target)).resolves.toEqual({ merged: true, providerMergeId: oid("d") });
    });

    it("fills the native merge identity from exact confirmation", async () => {
      await expect((await dependencies(confirmation(target.headSha), true)).readMerged(target))
        .resolves.toEqual({ merged: true, providerMergeId: oid("d") });
    });

    it.each([
      ["unavailable", unavailable, "Exact merged-state confirmation was unavailable: confirmation unavailable"],
      ["reports a moved head", confirmation(oid("f")), "The change-request head moved before exact merge confirmation."],
    ] as const)(
      "keeps a native merge when its confirmation is %s, leaving the merge identity unknown and saying why",
      async (_case, run, confirmationDetail) => {
        await expect((await dependencies(run, true)).readMerged(target))
          .resolves.toEqual({ merged: true, providerMergeId: null, confirmationDetail });
      },
    );
  });
});

describe("the final plan's base movement refusal", () => {
  it("names the drift read's own cause when the final base movement is unavailable", () => {
    const timedOut = baseDistance.unavailableBaseDrift("fetch-timeout", "main", "The fetch was bounded at 30 s.");
    expect(finalBaseMovementUnavailableDetail(timedOut, oid("c"))).toBe("The final authoritative base movement could "
      + "not be established: Fetching origin/main timed out before drift evidence was available. The fetch was "
      + "bounded at 30 s.");
    expect(finalBaseMovementUnavailableDetail({ ...timedOut, headOid: oid("d") }, oid("c")))
      .toBe(`The authoritative drift head ${oid("d")} does not match the refreshed host head ${oid("c")}.`);
  });
});

describe("the merge command's reads of the host", () => {
  it.each(["draft", "none"] as const)("reads a %s merge lock and the verdict through the command's own runner", async lock => {
    const cwd = await mkdtemp(join(tmpdir(), "arc-merge-host-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, ".arc/system"), { recursive: true });
    await writeFile(join(cwd, ".arc/system/arc-config.yml"), `merge.lock: ${lock}\n`);
    const { hostMerge } = createIntegrationMergeDependencies({ cwd, exec: scriptGitExec([]).exec, workUnit: "example",
      hostedRunner: publishedCheckHost({ mergeState: () => "blocked" }) });
    await expect(hostMerge.readMergeLock()).resolves.toBe(lock);
    await expect(hostMerge.openPorts(publishedTarget.headSha).verdict.read(publishedTarget, AbortSignal.timeout(5_000)))
      .resolves.toMatchObject({ state: "read", verdict: "held" });
  });

  it.each([
    { name: "an ancestor", response: { stdout: "", stderr: "" }, contains: true },
    { name: "no ancestor", response: { failure: { exitCode: 1 } }, contains: false },
    { name: "an ancestor it cannot tell", response: { failure: { exitCode: 128 } }, contains: null },
  ])("answers $contains where Git finds the base $name of the head", async ({ response, contains }) => {
    const [base, head] = [oid("b"), oid("c")];
    const { exec } = scriptGitExec([
      ...[base, head].map(commit => ({ match: ["rev-parse", "--verify", `${commit}^{commit}`], responses: [{ stdout: `${commit}\n`, stderr: "" }] })),
      { match: ["merge-base", "--is-ancestor", base, head], responses: [response] },
    ]);
    const { hostMerge } = createIntegrationMergeDependencies({ cwd: "/candidate", exec, workUnit: "example" });
    await expect(hostMerge.readHeadContainsBase(base, head)).resolves.toBe(contains);
  });
});
