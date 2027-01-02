/** Exact-head change-request resolution behavior. */

import { describe, expect, it, vi } from "vitest";

import {
  ChangeRequestResolveResultSchema,
  resolveChangeRequest,
  resolveLocalChangeRequest,
  resolveOwnChangeRequest,
  type ChangeRequestResolutionPort,
  type ListedChangeRequest,
} from "../../../../src/scripts/review-gate/change-request.js";

const headRef = "feat/exact-head";
const headSha = "a".repeat(40);
const request = { headRef, headSha, baseRef: "main" } as const;

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    number: 42,
    url: "https://github.com/owner/repo/pull/42",
    state: "OPEN" as const,
    baseRefName: "main",
    headRefName: headRef,
    headRefOid: headSha,
    ...overrides,
  };
}

function port(overrides: Partial<ChangeRequestResolutionPort> = {}): ChangeRequestResolutionPort {
  return {
    resolveRepository: async () => "owner/repo",
    readHeadRef: async () => ({ local: headSha, remote: headSha }),
    listByHead: async () => [],
    searchByHeadSha: async () => [],
    isAncestor: async () => false,
    ...overrides,
  };
}

describe("the request a branch opened itself", () => {
  const own = (overrides: Record<string, unknown> = {}): ListedChangeRequest => ({ ...candidate(overrides), isCrossRepository: false });
  const fork = (overrides: Record<string, unknown> = {}): ListedChangeRequest => ({ ...candidate({ number: 7, url: "https://github.com/owner/repo/pull/7", ...overrides }), isCrossRepository: true });
  const plain = ({ isCrossRepository, ...shown }: ListedChangeRequest) => { void isCrossRepository; return shown; };
  const resolveAt = (byHead: readonly ListedChangeRequest[], bySha: readonly ListedChangeRequest[] = [], input = {}) =>
    resolveOwnChangeRequest({ ...request, ...input }, { ...port(), listByHead: async () => byHead, searchByHeadSha: async () => bySha });
  const states = ["OPEN", "CLOSED", "MERGED"] as const;

  it.each([["an open one", [own()], "open"], ["a closed one", [own({ state: "CLOSED" })], "closed-unmerged"], ["none", [], "none"],
    ["one for another base", [own({ baseRefName: "release" })], "blocked"]] as const)("is resolved as any other lookup does where the host shows %s", async (_what, listed, state) => {
    const { resolution, others } = await resolveAt(listed);
    expect(others).toEqual([]);
    expect(resolution).toEqual(await resolveChangeRequest(request, port({ listByHead: async () => listed.map(plain) })));
    expect(resolution.state).toBe(state);
  });

  it.each(states)("is never another repository's %s one of the same branch name, alone or beside its own", async state => {
    const other = fork({ state }), shown = plain(other);
    expect(await resolveAt([other])).toMatchObject({ others: [shown], resolution: { state: "ambiguous", nextAction: "stop", candidates: [shown] } });
    const both = await resolveAt([own(), other]);
    expect(both).toMatchObject({ others: [shown], resolution: { state: "ambiguous", candidates: [{ number: 42 }, { number: 7 }] } });
    expect(ChangeRequestResolveResultSchema.safeParse(both.resolution).success).toBe(true);
    expect(await resolveAt([], [other])).toMatchObject({ others: [shown], resolution: { state: "ambiguous" } });
  });

  it("is not held up by another repository's request into a base this change does not go to, or from another branch", async () => {
    const elsewhere = fork({ baseRefName: "release" });
    expect(await resolveAt([elsewhere])).toMatchObject({ others: [], resolution: { state: "none" } });
    expect(await resolveAt([elsewhere, own()])).toMatchObject({ others: [], resolution: { state: "open", candidate: { number: 42 } } });
    expect(await resolveAt([elsewhere], [], { acceptableBaseRefs: ["release"] })).toMatchObject({ others: [{ number: 7 }] });
    expect(await resolveAt([], [fork({ headRefName: "feat/other" })])).toMatchObject({ others: [], resolution: { state: "none" } });
  });

  it("says nothing of another repository where the host failed partway", async () => {
    const failing = { ...port(), listByHead: async () => [fork()], searchByHeadSha: async () => { throw new Error("HTTP 503"); } };
    expect(await resolveOwnChangeRequest(request, failing)).toMatchObject({ others: [], resolution: { state: "blocked", reason: "host-failure" } });
  });
});

describe("exact-head change-request resolution", () => {
  it("permits creation when the host has no candidate and names the verb that opens it", async () => {
    await expect(resolveChangeRequest(request, port())).resolves.toEqual({
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      targetRef: { repository: "owner/repo", headRef, headSha },
      state: "none",
      nextAction: "create-change-request",
      continuation: expect.objectContaining({ argv: ["arc", "review", "change-request", "open", "--head-ref", headRef,
        "--head-sha", headSha, "--title-file", "<title-file>", "--body-file", "<body-file>"] }),
    });
  });

  it("reuses one open change request at the exact head", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [candidate()],
    }))).resolves.toMatchObject({
      state: "open",
      nextAction: "reuse-change-request",
      candidate: { number: 42, headRefOid: headSha },
    });
  });

  it("completes when one merged change request matches the exact head", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [candidate({ state: "MERGED" })],
    }))).resolves.toMatchObject({
      state: "merged-at-head",
      nextAction: "complete",
      candidate: { number: 42 },
    });
  });

  it("reconciles when the branch merged at a different head", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [candidate({ state: "MERGED", headRefOid: "b".repeat(40) })],
    }))).resolves.toMatchObject({
      state: "merged-stale-head",
      nextAction: "reconcile-head",
      candidate: { headRefOid: "b".repeat(40) },
    });
  });

  it("offers reopening for one exact closed-unmerged change request through the verb", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [candidate({ state: "CLOSED" })],
    }))).resolves.toMatchObject({
      state: "closed-unmerged",
      nextAction: "reopen-change-request",
      candidate: { number: 42 },
      continuation: { argv: expect.arrayContaining(["arc", "review", "change-request", "open", "--head-sha", headSha]) },
    });
  });

  it("offers reopening when the sole closed request remains at the prior head", async () => {
    const movedHead = "b".repeat(40);
    await expect(resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: movedHead }),
      listByHead: async () => [candidate({ state: "CLOSED", headRefOid: headSha })],
    }))).resolves.toMatchObject({
      state: "closed-unmerged",
      nextAction: "reopen-change-request",
      candidate: { number: 42, headRefOid: headSha },
    });
  });

  it("stops with every candidate when host state is ambiguous", async () => {
    const candidates = [candidate(), candidate({ number: 43, url: "https://github.com/owner/repo/pull/43" })];
    const result = await resolveChangeRequest(request, port({
      listByHead: async () => candidates,
    }));
    expect(result).toMatchObject({
      state: "ambiguous",
      nextAction: "stop",
      candidates,
    });
    expect(result).not.toHaveProperty("remedy");
  });

  it("precomposes push and re-resolution for one open request at the prior head", async () => {
    const movedHead = "b".repeat(40);
    await expect(resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: headSha }),
      listByHead: async () => [candidate()],
    }))).resolves.toMatchObject({
      state: "ambiguous",
      nextAction: "stop",
      candidates: [{ number: 42, headRefOid: headSha }],
      remedy: {
        invariant: "An open change request exists at a different head.",
        argv: [
          "arc",
          "review",
          "change-request",
          "resolve",
          "--head-ref",
          headRef,
          "--head-sha",
          movedHead,
        ],
      },
    });
  });

  it("marks one open request whose head the requested head descends from", async () => {
    const movedHead = "b".repeat(40);
    const isAncestor = vi.fn<ChangeRequestResolutionPort["isAncestor"]>(async () => true);
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: headSha }),
      listByHead: async () => [candidate()],
      isAncestor,
    }));

    expect(result).toMatchObject({
      state: "ambiguous",
      nextAction: "stop",
      candidates: [{ number: 42, headRefOid: headSha }],
      headAhead: true,
      remedy: { invariant: "An open change request exists at a different head." },
    });
    expect(isAncestor).toHaveBeenCalledExactlyOnceWith(headSha, movedHead);
  });

  it("leaves the mark off when the open request's head is not behind the requested head", async () => {
    const movedHead = "b".repeat(40);
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: headSha }),
      listByHead: async () => [candidate()],
      isAncestor: async () => false,
    }));

    expect(result).toMatchObject({ state: "ambiguous", nextAction: "stop" });
    expect(result).not.toHaveProperty("headAhead");
  });

  it("marks the request when the remote tip lies between its head and the requested head", async () => {
    const movedHead = "b".repeat(40);
    const remoteHead = "c".repeat(40);
    const isAncestor = vi.fn<ChangeRequestResolutionPort["isAncestor"]>(async () => true);
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: remoteHead }),
      listByHead: async () => [candidate()],
      isAncestor,
    }));

    expect(result).toMatchObject({ state: "ambiguous", headAhead: true });
    expect(isAncestor.mock.calls).toEqual([[headSha, movedHead], [remoteHead, movedHead]]);
  });

  it("marks the request when the host has not caught up with an already pushed head", async () => {
    const movedHead = "b".repeat(40);
    const isAncestor = vi.fn<ChangeRequestResolutionPort["isAncestor"]>(async () => true);
    let hostHead = headSha;
    const ports = port({
      readHeadRef: async () => ({ local: movedHead, remote: movedHead }),
      listByHead: async () => [candidate({ headRefOid: hostHead })],
      isAncestor,
    });
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, ports);

    expect(await resolveChangeRequest(request, ports)).toMatchObject({ state: "blocked", reason: "head-mismatch" });
    expect(result).toMatchObject({ state: "ambiguous", headAhead: true,
      remedy: { text: expect.stringMatching(/wait.*host/iu),
        argv: ["arc", "review", "change-request", "resolve", "--head-ref", headRef, "--head-sha", movedHead] } });
    expect(isAncestor.mock.calls).toEqual([[headSha, movedHead], [movedHead, movedHead]]);
    if (result.state !== "ambiguous" || result.remedy === undefined) throw new Error("Missing retry");
    hostHead = movedHead;
    expect(await resolveChangeRequest({ ...request, headSha: result.remedy.argv.at(-1) ?? "" }, ports))
      .toMatchObject({ state: "open", candidate: { headRefOid: movedHead } });
  });

  it("leaves the mark off when the remote tip has diverged from the requested head", async () => {
    const movedHead = "b".repeat(40);
    const remoteHead = "c".repeat(40);
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: remoteHead }),
      listByHead: async () => [candidate()],
      isAncestor: async (ancestor) => ancestor === headSha,
    }));

    expect(result).toMatchObject({ state: "ambiguous", nextAction: "stop" });
    expect(result).not.toHaveProperty("headAhead");
  });

  it("leaves the mark off when the remote branch is absent", async () => {
    const movedHead = "b".repeat(40);
    const isAncestor = vi.fn<ChangeRequestResolutionPort["isAncestor"]>(async () => true);
    const result = await resolveChangeRequest({ ...request, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: null }),
      listByHead: async () => [candidate()],
      isAncestor,
    }));

    expect(result).toMatchObject({ state: "ambiguous", nextAction: "stop" });
    expect(result).not.toHaveProperty("headAhead");
    expect(isAncestor).not.toHaveBeenCalled();
  });

  it("reads no ancestry when several requests make the host state ambiguous", async () => {
    const isAncestor = vi.fn<ChangeRequestResolutionPort["isAncestor"]>(async () => true);
    const result = await resolveChangeRequest(request, port({
      listByHead: async () => [candidate(), candidate({ number: 43, url: "https://github.com/owner/repo/pull/43" })],
      isAncestor,
    }));

    expect(result).toMatchObject({ state: "ambiguous", nextAction: "stop" });
    expect(result).not.toHaveProperty("headAhead");
    expect(isAncestor).not.toHaveBeenCalled();
  });

  it("shell-quotes an unusual valid branch name without changing the structured remedy", async () => {
    const unusualHeadRef = "feat/operator's-review";
    const movedHead = "b".repeat(40);
    const result = await resolveChangeRequest({ ...request, headRef: unusualHeadRef, headSha: movedHead }, port({
      readHeadRef: async () => ({ local: movedHead, remote: headSha }),
      listByHead: async () => [candidate()],
    }));

    expect(result).toMatchObject({
      state: "ambiguous",
      remedy: {
        argv: [
          "arc",
          "review",
          "change-request",
          "resolve",
          "--head-ref",
          unusualHeadRef,
          "--head-sha",
          movedHead,
        ],
        text: expect.stringContaining("'feat/operator'\"'\"'s-review'"),
      },
    });
  });

  it.each(["OPEN", "CLOSED"])("drops a request in state %s found by SHA on another branch", async (state) => {
    await expect(resolveChangeRequest(request, port({
      searchByHeadSha: async () => [candidate({ state, headRefName: "chore/errand-source" })],
    }))).resolves.toMatchObject({ state: "none", nextAction: "create-change-request" });
  });

  it("finds an exact merged head after the local and remote branch refs disappear", async () => {
    await expect(resolveChangeRequest(request, port({
      readHeadRef: async () => ({ local: null, remote: null }),
      searchByHeadSha: async () => [candidate({ state: "MERGED", headRefName: "feat/renamed" })],
    }))).resolves.toMatchObject({
      state: "merged-at-head",
      nextAction: "complete",
      candidate: { headRefName: "feat/renamed", headRefOid: headSha },
    });
  });

  it.each([
    { local: headSha, remote: null },
    { local: null, remote: headSha },
    { local: headSha, remote: headSha },
  ])("ignores a merged request on another branch while either branch ref exists (%j)", async refs => {
    await expect(resolveChangeRequest(request, port({
      readHeadRef: async () => refs,
      searchByHeadSha: async () => [candidate({ state: "MERGED", headRefName: "feat/other" })],
    }))).resolves.toMatchObject({ state: "none", nextAction: "create-change-request" });
  });

  it("returns a typed stop when the host lookup fails", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => { throw new Error("authentication required"); },
    }))).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "host-failure",
    });
  });

  it("blocks a supplied head that matches neither the local nor remote branch ref", async () => {
    await expect(resolveChangeRequest(request, port({
      readHeadRef: async () => ({ local: "b".repeat(40), remote: "c".repeat(40) }),
    }))).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "head-mismatch",
    });
  });

  it("requires the remote branch itself to carry a pre-create head", async () => {
    await expect(resolveChangeRequest({ ...request, requireRemote: true }, port({
      readHeadRef: async () => ({ local: headSha, remote: null }),
    }))).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "head-mismatch",
      detail: expect.stringContaining("remote branch ref"),
    });
  });

  it("blocks a change request that targets a different configured base", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [candidate({ baseRefName: "release" })],
    }))).resolves.toMatchObject({ state: "blocked", reason: "base-mismatch" });
  });

  it("accepts a caller-resolved delivery-member base", async () => {
    await expect(resolveChangeRequest({
      ...request,
      acceptableBaseRefs: ["delivery/plan-1/member-1"],
    }, port({
      listByHead: async () => [candidate({ baseRefName: "delivery/plan-1/member-1" })],
    }))).resolves.toMatchObject({
      state: "open",
      candidate: { number: 42, baseRefName: "delivery/plan-1/member-1" },
    });
  });

  it("names the branch a stacked change request merged into when that is the branch below it", async () => {
    await expect(resolveChangeRequest({
      ...request,
      acceptableBaseRefs: ["delivery/plan-1/member-1"],
    }, port({
      listByHead: async () => [candidate({ state: "MERGED", baseRefName: "delivery/plan-1/member-1" })],
    }))).resolves.toMatchObject({
      state: "merged-at-head",
      candidate: { number: 42, baseRefName: "delivery/plan-1/member-1" },
    });
  });

  it("still blocks an unrelated base when delivery-member bases are admitted", async () => {
    await expect(resolveChangeRequest({
      ...request,
      acceptableBaseRefs: ["delivery/plan-1/member-1"],
    }, port({
      listByHead: async () => [candidate({ baseRefName: "release" })],
    }))).resolves.toMatchObject({ state: "blocked", reason: "base-mismatch" });
  });

  it("selects the configured-base request when another base is also visible", async () => {
    await expect(resolveChangeRequest(request, port({
      listByHead: async () => [
        candidate({ number: 41, baseRefName: "release" }),
        candidate({ number: 42, baseRefName: "main" }),
      ],
    }))).resolves.toMatchObject({ state: "open", candidate: { number: 42, baseRefName: "main" } });
  });
});

describe("local change-request resolution", () => {
  const ancestor = "b".repeat(40);
  const priorRequest = candidate({ headRefOid: ancestor });
  const localPort = { ...port({ isAncestor: async (older, newer) => older === ancestor && newer === headSha }),
    confirmLocalCandidate: async () => true };

  it("uses the retained open request head when the remote branch ref is absent", async () => {
    const local = await resolveLocalChangeRequest(request, { ...localPort,
      readHeadRef: async () => ({ local: headSha, remote: null }), listByHead: async () => [priorRequest] });
    expect(local.advance).toMatchObject({ ancestorSha: ancestor, candidate: priorRequest });
    expect(local.resolution.state).toBe("ambiguous");
  });

  it("admits a local advance of the remote branch with no pull request", async () => {
    const local = await resolveLocalChangeRequest(request, { ...localPort,
      readHeadRef: async () => ({ local: headSha, remote: ancestor }) });
    expect(local.advance).toMatchObject({ ancestorSha: ancestor, candidate: null });
    expect(local.resolution.state).toBe("none");
  });

  it("distinguishes a failed branch lookup from a missing ref and can retry", async () => {
    const readHeadRef = vi.fn<ChangeRequestResolutionPort["readHeadRef"]>()
      .mockRejectedValueOnce(new Error("Could not read the remote branch"))
      .mockResolvedValue({ local: headSha, remote: null });
    const observed = { ...localPort, readHeadRef, listByHead: async () => [priorRequest] };
    const failed = await resolveLocalChangeRequest(request, observed);
    expect(failed.advance).toBeUndefined();
    expect(failed.resolution).toMatchObject({ state: "blocked", reason: "host-failure", detail: "Could not read the remote branch" });
    expect((await resolveLocalChangeRequest(request, observed)).advance).toMatchObject({ ancestorSha: ancestor });
  });

  it("refuses a different source repository even when both heads are related", async () => {
    const observed = { ...localPort, readHeadRef: async () => ({ local: headSha, remote: ancestor }),
      listByHead: async () => [priorRequest] };
    const refused = await resolveLocalChangeRequest(request, { ...observed, confirmLocalCandidate: async () => false });
    expect(refused).toMatchObject({ detail: expect.stringContaining("repository") });
    expect(refused.advance).toBeUndefined();
    expect((await resolveLocalChangeRequest(request, observed)).advance).toMatchObject({ ancestorSha: ancestor });
  });
});
