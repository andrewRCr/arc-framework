/** opening one exact head's change request under the live merge lock */
import { describe, expect, it, vi } from "vitest";

import { resolveChangeRequest, type ChangeRequestCandidate } from "../../../../src/scripts/review-gate/change-request.js";
import {
  ChangeRequestOpenResultSchema, openChangeRequest, type ChangeRequestOpenClosure, type ChangeRequestOpenRequest,
} from "../../../../src/scripts/review-gate/change-request-open.js";
import { resolveMergeLock, type MergeLockSetting } from "../../../../src/scripts/review-gate/merge-lock.js";
import { spineRemedy } from "../../../../src/scripts/integration/spine-refusal.js";

const repository = "owner/repo";
const headRef = "feat/opened";
const headSha = "a".repeat(40);
const olderSha = "b".repeat(40);
const argv = ["arc", "review", "change-request", "open", "--head-ref", headRef, "--head-sha", headSha,
  "--title-file", "title.txt", "--body-file", "body.txt"];
const owedRead = "Run arc review local prepare for the required code read at this head, then retry.";
const openClosure: ChangeRequestOpenClosure = { kind: "open", remedy: owedRead,
  closure: { blockers: [{ kind: "code-read-owed", headSha, remedy: owedRead }], retired: [] } };

type Pull = ChangeRequestCandidate & { isDraft: boolean };

/** a host whose lookups, writes and faults the verb only sees through its port */
function host(options: { pulls?: Pull[]; remote?: string | null; lock?: MergeLockSetting; closure?: ChangeRequestOpenClosure;
  search?: (sha: string) => ChangeRequestCandidate[] } = {}) {
  const state = {
    pulls: options.pulls ?? [], remote: options.remote === undefined ? headSha : options.remote, local: headSha as string | null,
    lock: options.lock ?? { state: "absent" } as MergeLockSetting, closure: options.closure ?? { kind: "ready" } as ChangeRequestOpenClosure,
    lag: 0, writes: [] as string[], faults: new Set<"create-lost" | "create-refused" | "convert" | "reopen-lost" | "down">(),
  };
  const pull = (number: number) => {
    const found = state.pulls.find(entry => entry.number === number);
    if (found === undefined) throw new Error(`no pull ${number}`);
    return found;
  };
  const visible = () => {
    if (state.faults.has("down")) throw new Error("HTTP 503 from the host");
    return listed();
  };
  const listed = () => state.lag > 0 ? (state.lag--, [])
    : state.pulls.map(({ number, url, state: pullState, baseRefName, headRefName, headRefOid }) =>
      ({ number, url, state: pullState, baseRefName, headRefName, headRefOid }));
  const resolutionPort = {
    resolveRepository: async () => repository,
    readHeadRef: async () => ({ local: state.local, remote: state.remote }),
    listByHead: async (_repository: string, ref: string) => visible().filter(entry => entry.headRefName === ref),
    searchByHeadSha: async (_repository: string, sha: string) => options.search?.(sha)
      ?? visible().filter(entry => entry.headRefOid === sha),
    isAncestor: async (ancestor: string, descendant: string) => ancestor === descendant || (ancestor === olderSha && descendant === headSha),
  };
  const port = {
    resolve: (requireRemote: boolean) => resolveChangeRequest({ headRef, headSha, baseRef: "main", requireRemote }, resolutionPort),
    readClosure: async () => state.closure,
    readMergeLock: () => resolveMergeLock({ schemaVersion: 1, treeRoot: "/repo" }, { readMergeLock: async () => state.lock }),
    create: async ({ draft }: { draft: boolean }) => {
      state.writes.push(draft ? "create --draft" : "create");
      if (state.faults.has("create-refused")) throw new Error("connection reset before the host answered");
      const number = 40 + state.pulls.length + 1;
      state.pulls.push({ number, url: `https://github.com/${repository}/pull/${number}`, state: "OPEN", baseRefName: "main",
        headRefName: headRef, headRefOid: state.remote ?? headSha, isDraft: draft });
      if (state.faults.has("create-lost")) throw new Error("gateway timeout");
    },
    reopen: async (candidate: ChangeRequestCandidate) => {
      state.writes.push(`reopen ${candidate.number}`);
      pull(candidate.number).state = "OPEN";
      if (state.faults.has("reopen-lost")) throw new Error("gateway timeout");
    },
    convertToDraft: async (candidate: ChangeRequestCandidate) => {
      state.writes.push(`ready --undo ${candidate.number}`);
      if (state.faults.has("convert")) throw new Error("conversion refused");
      pull(candidate.number).isDraft = true;
    },
    view: async (candidate: ChangeRequestCandidate) => {
      const { number, url, state: pullState, isDraft } = pull(candidate.number);
      return { number, url, state: pullState, isDraft };
    },
  };
  return { state, port, pull };
}

function pullAt(overrides: Partial<Pull> = {}): Pull {
  return { number: 41, url: `https://github.com/${repository}/pull/41`, state: "OPEN", baseRefName: "main", headRefName: headRef,
    headRefOid: headSha, isDraft: false, ...overrides };
}

const request: ChangeRequestOpenRequest = {
  headRef, headSha, argv, push: { route: "raw", requiresApproval: true },
  followUp: (targetRef, candidate, reservedSources) => spineRemedy(`#${candidate.number} is open.`, "Read its review status",
    ["arc", "review", "status", "--target", JSON.stringify(targetRef), ...(reservedSources?.[0] === undefined ? [] : ["--source", reservedSources[0]])]),
};

async function open(fixture: ReturnType<typeof host>, input: ChangeRequestOpenRequest = request) {
  return ChangeRequestOpenResultSchema.parse(await openChangeRequest(input, fixture.port));
}

describe("opening a change request", () => {
  it("opens a plain request without a lock and names its first review request", async () => {
    const fixture = host();
    expect(await open(fixture)).toMatchObject({ state: "open", nextAction: "review", effect: "created", draft: false,
      candidate: { number: 41, headRefOid: headSha },
      continuation: { argv: ["arc", "review", "status", "--target", JSON.stringify({ repository, headRef, headSha })] },
      residualRace: expect.stringContaining("separate host calls") });
    expect(fixture.state.writes).toEqual(["create"]);
  });

  it("opens a draft under the draft lock and confirms it by reading it again", async () => {
    const fixture = host({ lock: { state: "value", value: "draft" } });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", draft: true });
    expect(fixture.state.writes).toEqual(["create --draft"]);
  });

  it("stops before any request exists when the lock cannot be resolved, and opens after the setting is repaired", async () => {
    const fixture = host({ lock: { state: "value", value: "sometimes" } });
    const stopped = await open(fixture);
    expect(stopped).toMatchObject({ state: "blocked", reason: "lock-blocked", detail: expect.stringContaining("No request was opened"),
      remedy: { argv, text: expect.stringContaining("merge.lock") } });
    expect(fixture.state.writes).toEqual([]);
    fixture.state.lock = { state: "value", value: "none" };
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", draft: false });
  });

  it("reuses the open request at the head, leaving its draft state as it found it", async () => {
    const fixture = host({ pulls: [pullAt({ isDraft: true })], lock: { state: "value", value: "none" } });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", draft: true, candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual([]);
  });

  it("asks the Owner before changing an open ready request under the draft lock", async () => {
    const fixture = host({ pulls: [pullAt()], lock: { state: "value", value: "draft" } });

    expect(await open(fixture)).toMatchObject({
      state: "blocked", nextAction: "stop", reason: "draft-unconfirmed", targetRef: { repository, headRef, headSha },
      candidates: [{ number: 41, headRefOid: headSha }], observed: { number: 41, state: "OPEN", isDraft: false },
      remedy: { argv, text: expect.stringContaining("Confirm with the Owner") },
    });
    expect(fixture.state.writes).toEqual([]);
  });

  it.each([
    { state: "CLOSED", resumed: { state: "open", effect: "reopened", draft: true }, writes: ["reopen 41", "ready --undo 41"] },
    { state: "MERGED", resumed: { state: "merged-at-head", nextAction: "complete" }, writes: [] },
  ] as const)("looks up the request again on retry when the host view shows it as $state", async ({ state, resumed, writes }) => {
    const fixture = host({ pulls: [pullAt()], lock: { state: "value", value: "draft" } });
    const view = fixture.port.view;
    vi.spyOn(fixture.port, "view").mockImplementationOnce(candidate => {
      fixture.pull(candidate.number).state = state;
      return view(candidate);
    });

    expect(await open(fixture)).toMatchObject({
      state: "blocked", nextAction: "stop", reason: "unconfirmed",
      observed: { number: 41, state, isDraft: false }, remedy: { argv, text: expect.stringContaining("Run the verb again") },
    });
    expect(fixture.state.writes).toEqual([]);

    expect(await open(fixture)).toMatchObject({ ...resumed, candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual(writes);
  });

  it("reports a request merged at the head as complete without reading closure or writing", async () => {
    const fixture = host({ pulls: [pullAt({ state: "MERGED" })], closure: openClosure });
    expect(await open(fixture)).toMatchObject({ state: "merged-at-head", nextAction: "complete", candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual([]);
  });

  it("reopens this branch's closed unmerged request without a lock", async () => {
    const fixture = host({ pulls: [pullAt({ state: "CLOSED" })] });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reopened", draft: false, candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual(["reopen 41"]);
  });

  it("reopens under the draft lock, converts at once and discloses the moment between the two calls", async () => {
    const fixture = host({ pulls: [pullAt({ state: "CLOSED" })], lock: { state: "value", value: "draft" } });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reopened", draft: true,
      residualRace: expect.stringContaining("no reopen-as-draft") });
    expect(fixture.state.writes).toEqual(["reopen 41", "ready --undo 41"]);
  });

  it("stops with the request's coordinates when the draft conversion fails, and continues after the named remedy", async () => {
    const fixture = host({ pulls: [pullAt({ state: "CLOSED" })], lock: { state: "value", value: "draft" } });
    fixture.state.faults.add("convert");
    const stopped = await open(fixture);
    expect(stopped).toMatchObject({ state: "blocked", reason: "draft-unconfirmed",
      detail: expect.stringContaining(`#41 (https://github.com/${repository}/pull/41) is open and not a draft`),
      observed: { number: 41, state: "OPEN", isDraft: false },
      remedy: { argv: ["gh", "pr", "ready", "--undo", "41", "--repo", repository] }, retry: { argv } });
    fixture.state.faults.delete("convert");
    expect(await open(fixture)).toMatchObject({
      state: "blocked", nextAction: "stop", reason: "draft-unconfirmed", observed: { number: 41, isDraft: false },
      remedy: { argv, text: expect.stringContaining("Confirm with the Owner") },
    });
    expect(fixture.state.writes).toEqual(["reopen 41", "ready --undo 41"]);

    await fixture.port.convertToDraft(fixture.pull(41));
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", draft: true });
    expect(fixture.state.writes).toEqual(["reopen 41", "ready --undo 41", "ready --undo 41"]);
  });

  it("finds a request whose create reply was lost instead of creating another", async () => {
    const fixture = host();
    fixture.state.faults.add("create-lost");
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", candidate: { number: 41 } });
    expect(fixture.state.pulls).toHaveLength(1);
  });

  it("finds a request whose reopen reply was lost and confirms the draft the lock asks for", async () => {
    const fixture = host({ pulls: [pullAt({ state: "CLOSED" })], lock: { state: "value", value: "draft" } });
    fixture.state.faults.add("reopen-lost");
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "draft-unconfirmed",
      detail: expect.stringContaining("gateway timeout"), remedy: { argv: ["gh", "pr", "ready", "--undo", "41", "--repo", repository] } });
    await fixture.port.convertToDraft(fixture.pull(41));
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", draft: true });
  });

  it("stops when the host does not show the accepted request yet, and reuses it once the host catches up", async () => {
    const fixture = host();
    fixture.state.lag = 0;
    const lagging = { ...fixture.port, create: async (input: { draft: boolean }) => {
      await fixture.port.create(input);
      fixture.state.lag = 2;
    } };
    const stopped = ChangeRequestOpenResultSchema.parse(await openChangeRequest(request, lagging));
    expect(stopped).toMatchObject({ state: "blocked", reason: "unconfirmed",
      detail: expect.stringContaining("The host accepted the create, but the lookup by feat/opened shows no open request"),
      remedy: { argv } });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual(["create"]);
  });

  it("stops on an unclear create that left nothing, and opens exactly one request on the retry", async () => {
    const fixture = host();
    fixture.state.faults.add("create-refused");
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "unconfirmed",
      detail: expect.stringContaining("The create reply was unclear (connection reset"), remedy: { argv } });
    fixture.state.faults.delete("create-refused");
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created" });
    expect(fixture.state.pulls).toHaveLength(1);
  });

  it("refuses as publication does while closure is open, and opens once it closes", async () => {
    const fixture = host({ closure: openClosure });
    expect(await open(fixture)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
      reason: "Review closure remains open.", closure: { blockers: [{ kind: "code-read-owed" }] },
      remedy: { argv, text: expect.stringContaining(owedRead) } });
    expect(fixture.state.writes).toEqual([]);
    fixture.state.closure = { kind: "ready" };
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created" });
  });

  it("returns the push while the remote lacks the head, and opens at the pushed head when run again", async () => {
    const fixture = host({ remote: null });
    expect(await open(fixture)).toMatchObject({ state: "push-required", nextAction: "push",
      continuation: { argv: ["git", "push", "origin", `${headSha}:refs/heads/${headRef}`] }, retry: { argv } });
    expect(fixture.state.writes).toEqual([]);
    fixture.state.remote = headSha;
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", candidate: { headRefOid: headSha } });
  });

  it("checks closure again before pushing a head ahead of its open request", async () => {
    const fixture = host({ pulls: [pullAt({ headRefOid: olderSha })], remote: olderSha, closure: openClosure });
    expect(await open(fixture)).toMatchObject({ state: "closure-open" });
    fixture.state.closure = { kind: "ready" };
    expect(await open(fixture)).toMatchObject({ state: "push-required" });
    fixture.state.remote = headSha;
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "ambiguous",
      remedy: { text: expect.stringContaining("Wait for the host to observe the pushed head") } });
    fixture.pull(41).headRefOid = headSha;
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused" });
    expect(fixture.state.writes).toEqual([]);
  });

  it("keeps a closed request in the ambiguity and reuses the match after the other request is retargeted", async () => {
    const fixture = host({ pulls: [pullAt(), pullAt({ number: 43, url: `https://github.com/${repository}/pull/43` })] });
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "ambiguous", candidates: [{ number: 41 }, { number: 43 }],
      remedy: { argv } });

    fixture.pull(43).state = "CLOSED";
    const stopped = await open(fixture);
    expect(stopped).toMatchObject({ state: "blocked", reason: "ambiguous", candidates: [{ number: 41 }, { number: 43, state: "CLOSED" }],
      remedy: { argv, text: expect.stringContaining("Retarget the requests") } });
    expect(stopped).toMatchObject({ remedy: { text: expect.not.stringMatching(/\bclose\b/iu) } });

    fixture.pull(43).baseRefName = "release";
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 41 } });
  });

  it("stops on a request for another base, and reuses it after it is retargeted", async () => {
    const fixture = host({ pulls: [pullAt({ baseRefName: "release" })] });
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "base-mismatch", remedy: { argv } });
    fixture.pull(41).baseRefName = "main";
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused" });
  });

  it("stops when the branch refs carry another head, and opens after the checkout is restored", async () => {
    const fixture = host({ remote: olderSha });
    fixture.state.local = olderSha;
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "head-mismatch", remedy: { argv } });
    fixture.state.local = headSha;
    fixture.state.remote = headSha;
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created" });
  });

  it("carries the closure's reserved sources to the first hosted request, or the route's when it names them", async () => {
    const reserved = host({ closure: { kind: "ready", reservedSources: ["codex-pr"] } });
    expect(await open(reserved)).toMatchObject({ state: "open", reservedSources: ["codex-pr"],
      continuation: { argv: expect.arrayContaining(["--source", "codex-pr"]) } });
    const named = host({ pulls: [pullAt()] });
    expect(await open(named, { ...request, sources: ["coderabbit"] })).toMatchObject({ effect: "reused",
      reservedSources: ["coderabbit"], continuation: { argv: expect.arrayContaining(["--source", "coderabbit"]) } });
  });

  describe("for an Errand's run", () => {
    const run = (fixture: ReturnType<typeof host>, stops: { enter?: boolean; keep?: boolean } = {}) => ({ ...fixture.port,
      enterPublication: async () => {
        if (stops.enter === true) throw new Error("The records changed.");
        fixture.state.writes.push("enter");
      },
      keepRequest: async ({ number }: ChangeRequestCandidate) => {
        if (stops.keep === true) throw new Error("The records changed.");
        fixture.state.writes.push(`keep ${number}`);
      } });
    const openFor = async (port: Parameters<typeof openChangeRequest>[1]) => ChangeRequestOpenResultSchema.parse(await openChangeRequest(request, port));

    it.each([["a create", [], ["enter", "create", "keep 41"]], ["a reopen", [pullAt({ state: "CLOSED" })], ["enter", "reopen 41", "keep 41"]], ["a request found open", [pullAt()], ["keep 41"]]] as const)(
      "logs the publication before %s, and keeps the request once the lookup shows it", async (_what, pulls, steps) => {
        const fixture = host({ pulls: [...pulls] });
        expect(await openFor(run(fixture))).toMatchObject({ state: "open", candidate: { number: 41 } });
        expect(fixture.state.writes).toEqual(steps);
      });

    it("asks the host to open nothing where the publication can't be logged, and says so where the request can't be kept", async () => {
      for (const pulls of [[], [pullAt({ state: "CLOSED" })]]) {
        const fixture = host({ pulls });
        await expect(openFor(run(fixture, { enter: true }))).rejects.toThrow("The records changed.");
        expect(fixture.state.writes).toEqual([]);
      }
      const opened = host();
      await expect(openFor(run(opened, { keep: true }))).rejects.toThrow("The records changed.");
      expect(opened.state.writes).toEqual(["enter", "create"]);
    });

    it.each([["a push still owed", { remote: null }, "push-required"], ["review still open", { closure: openClosure }, "closure-open"], ["a lock that can't be read", { lock: { state: "value", value: "sometimes" } }, "blocked"],
      ["a request merged at the head", { pulls: [pullAt({ state: "MERGED" })] }, "merged-at-head"]] as const)("logs nothing for %s", async (_what, options, state) => {
      const fixture = host(structuredClone(options) as Parameters<typeof host>[0]);
      expect(await openFor(run(fixture))).toMatchObject({ state });
      expect(fixture.state.writes).toEqual([]);
    });

    it("stops with the run's ask where the change would be published before its first review, and with what review still owes", async () => {
      const breakOut = { entry: "11111111", ask: "**What stopped the run:** no reader." }, remedy = spineRemedy("No reader.", "Ask", ["arc", "review", "resolve", "-"], {});
      const fixture = host({ closure: { kind: "unreviewed", detail: "No reader.", breakOut, remedy } });
      expect(await openFor(run(fixture))).toMatchObject({ state: "blocked", nextAction: "stop", reason: "review-after-publication", detail: "No reader.", breakOut, remedy });
      fixture.state.closure = { ...openClosure, breakOut };
      expect(await openFor(run(fixture))).toMatchObject({ state: "closure-open", breakOut, remedy: { argv } });
      expect(fixture.state.writes).toEqual([]);
    });
  });

  it("ignores another branch's merged request the head search returns while this branch's refs live, and opens at the later pushed tip", async () => {
    const merged = { number: 7, url: `https://github.com/${repository}/pull/7`, state: "MERGED" as const, baseRefName: "main",
      headRefName: "errand/source", headRefOid: olderSha };
    const fixture = host({ remote: null, search: () => [merged] });
    expect(await open(fixture)).toMatchObject({ state: "push-required" });
    fixture.state.remote = headSha;
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", candidate: { number: 41, headRefOid: headSha } });
    expect(fixture.state.writes).toEqual(["create"]);
  });

  it("stops when the host lookup fails, and opens once the host is back", async () => {
    const fixture = host();
    fixture.state.faults.add("down");
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "host-failure",
      detail: expect.stringContaining("HTTP 503 from the host"), remedy: { argv } });
    expect(fixture.state.writes).toEqual([]);
    fixture.state.faults.delete("down");
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created" });
  });

  it("names both the create's reply and the failed lookup when the host goes down after a write, and reuses the request once it is back", async () => {
    const fixture = host();
    fixture.state.faults.add("create-lost");
    const failing = { ...fixture.port, create: async (input: { draft: boolean }) => {
      try { await fixture.port.create(input); } finally { fixture.state.faults.add("down"); }
    } };
    const stopped = ChangeRequestOpenResultSchema.parse(await openChangeRequest(request, failing));
    expect(stopped).toMatchObject({ state: "blocked", reason: "unconfirmed",
      detail: expect.stringMatching(/create reply was unclear \(gateway timeout\).*HTTP 503 from the host/u), remedy: { argv } });
    fixture.state.faults.clear();
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 41 } });
    expect(fixture.state.writes).toEqual(["create"]);
  });

  it("names the reconcile for a request of this branch merged at an older head", async () => {
    const fixture = host({ pulls: [pullAt({ state: "MERGED", headRefOid: olderSha })] });
    expect(await open(fixture)).toMatchObject({ state: "blocked", reason: "merged-stale-head",
      detail: expect.stringContaining(`merged at ${olderSha}`), candidates: [{ number: 41 }],
      remedy: { argv: ["arc", "review", "change-request", "resolve", "--head-ref", headRef, "--head-sha", headSha],
        text: expect.stringContaining("Reconcile the branch with its merged change") } });
    expect(fixture.state.writes).toEqual([]);
  });

  it("opens its own request beside another branch's closed request at the same head", async () => {
    const fixture = host({ pulls: [pullAt({ state: "CLOSED", headRefName: "errand/source" })] });
    expect(await open(fixture)).toMatchObject({ state: "open", effect: "created", candidate: { number: 42, headRefName: headRef } });
    expect(fixture.pull(41)).toMatchObject({ state: "CLOSED", headRefName: "errand/source" });
    expect(fixture.state.writes).toEqual(["create"]);
  });
});
