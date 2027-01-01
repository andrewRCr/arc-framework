/** how long the wait for a merge lasts, and what it hands back, over fakes of the host's ports */

import { afterEach, describe, expect, it, vi } from "vitest";

import type { BranchRules } from "../../../../src/scripts/review-gate/branch-rules.js";
import type { BoundedWaitClock } from "../../../../src/scripts/review-gate/bounded-wait.js";
import {
  ChecksAwaitResultSchema,
  HEAD_CHECKS_UNREPORTED_NOTE,
  type ChecksAwaitResult,
  type RequiredCheck,
} from "../../../../src/scripts/review-gate/checks-await.js";
import { awaitHostMerge } from "../../../../src/scripts/review-gate/host-merge-await.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../../../src/scripts/review-gate/host-merge-verdict.js";
import type { MergeMethod } from "../../../../src/scripts/review-gate/merge-method.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";

const target = { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40) };
const base = { schemaVersion: 1, mode: "review-checks-await", ...target };
const otherHead = "b".repeat(40);
const facts = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
const allowed = { ...facts, verdict: "allowed" } as const;
const held = { ...facts, verdict: "held" } as const;
const behind = { ...facts, verdict: "behind" } as const;
const conflicted = { ...facts, verdict: "conflicted" } as const;
const computing = { ...facts, verdict: "pending", detail: "The host is still computing." } as const;
const unreadable = {
  state: "read", verdict: "pending", draft: null, rebaseable: null, baseRef: null, detail: "Pull request service unavailable.",
} as const;
const unrecognized = { ...facts, verdict: "unrecognized", hostValue: "new-host-state" } as const;

const build = { name: "build", state: "pending" } as const;
const lint = { name: "lint", state: "green" } as const;
const failing = { name: "test", state: "failed" } as const;
const blockingReview = { reviewId: 7, author: "sam", commitSha: target.headSha, submittedAt: "2026-12-29T12:00:00Z" };
const threadUrl = "https://github.com/owner/repo/pull/42#discussion_r7";

/** what the host shows at one reading */
interface Scene {
  verdict: HostMergeReading;
  /** the verdict it gives when it is asked again within one reading */
  next?: HostMergeReading;
  /** its checks, or the failure to read them */
  checks?: RequiredCheck[] | Error;
  repository?: string;
  head?: string;
  rules?: Partial<BranchRules> | Error;
  review?: Awaited<ReturnType<HostHoldPorts["review"]["read"]>>;
  threads?: { url: string | null }[];
}

function answer<T>(value: T | Error): T {
  if (value instanceof Error) throw value;
  return value;
}

/** a host that shows each scene for one interval of the wait, and the last one from then on */
function hostThatShows(scenes: readonly Scene[]) {
  let now = 0;
  let asked = 0;
  const clock: BoundedWaitClock = { now: () => now, sleep: async (milliseconds) => { now += milliseconds; asked = 0; readings += 1; } };
  let readings = 0;
  const scene = (): Scene => {
    const shown = scenes[Math.min(readings, scenes.length - 1)];
    if (shown === undefined) throw new Error("The host needs a scene to show.");
    return shown;
  };
  const ports: HostHoldPorts = {
    verdict: { read: async () => {
      const { verdict, next } = scene();
      asked += 1;
      return asked > 1 && next !== undefined ? next : verdict;
    } },
    checks: {
      emptyRollupRequiresReport: true,
      resolveRepository: async () => scene().repository ?? target.repository,
      readHead: async () => scene().head ?? target.headSha,
      readRequiredChecks: async () => answer(scene().checks ?? []),
      readObservedChecks: async () => [],
    },
    review: { read: async () => scene().review ?? { state: "clear" } },
    rules: { read: async () => ({
      requiredStatusCheck: "named", threadsMustBeResolved: false, mergeQueue: false,
      mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [], ...answer(scene().rules ?? {}),
    }) },
    threads: { readOpen: async () => scene().threads ?? [] },
    wait: async () => {},
  };
  return { ports, clock, readings: () => readings + 1 };
}

const bounds = { timeoutMs: 2_000, pollIntervalMs: 500 };

/** wait on a host that shows these scenes, and say how many readings it took */
async function waitOn(scenes: readonly Scene[], mergeLock: "draft" | "none" = "none", method: MergeMethod | null = null) {
  const { ports, clock, readings } = hostThatShows(scenes);
  const result: ChecksAwaitResult = await awaitHostMerge({ ...target, ...bounds, forMerge: true }, { ports, clock, mergeLock, method });
  return { result: assertSchemaAccepts(ChecksAwaitResultSchema, result), readings: readings() };
}

function movedTo(difference: "change-request" | "head" | "base-ref", seen: object): HostMergeReading {
  return { state: "target-mismatch", difference, actual: { pullRequest: 42, headSha: target.headSha, baseRef: "main", ...seen } };
}

const noCheckNamed = { requiredStatusCheck: "none" } as const;
const settledAllowed = { ...base, state: "settled", nextAction: "complete", verdict: "allowed", findings: [] };

describe("what the wait for a merge waits through", () => {
  it.each<{ name: string; scene: Scene }>([
    { name: "an unfinished required check that alone holds the merge", scene: { verdict: held, checks: [build, lint] } },
    { name: "a run in progress on a branch that names no check", scene: { verdict: allowed, checks: [build], rules: noCheckNamed } },
    { name: "a verdict the host is still computing", scene: { verdict: computing } },
    { name: "a verdict that cannot be read", scene: { verdict: unreadable } },
    { name: "checks that cannot be read on a held merge", scene: { verdict: held, checks: new Error("Checks service unavailable.") } },
    { name: "rules that cannot be read under an unfinished run",
      scene: { verdict: allowed, checks: [build], rules: new Error("Rules service unavailable.") } },
    { name: "a target branch that changes under one reading",
      scene: { verdict: held, next: movedTo("base-ref", { baseRef: "release" }), checks: [lint] } },
  ])("goes on through $name", async ({ scene }) => {
    await expect(waitOn([scene, scene, { verdict: allowed, checks: [lint] }])).resolves.toEqual({ result: settledAllowed, readings: 3 });
  });

  it("goes on through an unfinished check on a draft that the lock keeps", async () => {
    const scene = { verdict: { ...held, draft: true }, checks: [build] };
    await expect(waitOn([scene, { verdict: { ...allowed, draft: true }, checks: [lint] }], "draft"))
      .resolves.toEqual({ result: settledAllowed, readings: 2 });
  });
});

describe("waiting on a rebase merge", () => {
  it("ends at once when the host cannot rebase the head, even with checks running", async () => {
    await expect(waitOn([{ verdict: { ...held, rebaseable: false }, checks: [build] }], "none", "rebase")).resolves.toEqual({
      result: { ...settledAllowed, verdict: "held", detail: "The host cannot rebase this head." }, readings: 1,
    });
  });

  it("keeps waiting when the host allows the merge and has yet to determine if it can rebase", async () => {
    await expect(waitOn([
      { verdict: { ...allowed, rebaseable: null }, checks: [lint] },
      { verdict: allowed, checks: [lint] },
    ], "none", "rebase")).resolves.toEqual({ result: settledAllowed, readings: 2 });
  });
});

describe("waiting on a branch whose rules the merge cannot meet", () => {
  const readsCheckDifferently = { ...settledAllowed, detail: expect.stringContaining("build is unfinished") };
  const restrictions: { name: string; rules: Partial<BranchRules> }[] = [
    { name: "merges through a queue", rules: { mergeQueue: true } },
    { name: "forbids the method", rules: { mergeMethods: { merge: false, rebase: true, squash: true } } },
  ];

  it.each(restrictions)("ends at once where the branch $name and the host allows the merge", async ({ rules }) => {
    await expect(waitOn([{ verdict: allowed, checks: [build], rules }], "none", "merge"))
      .resolves.toEqual({ result: readsCheckDifferently, readings: 1 });
  });

  it.each(restrictions)("ends at once where the branch $name and a hold clears while ARC explains it", async ({ rules }) => {
    await expect(waitOn([{ verdict: held, next: allowed, checks: [lint], rules }], "none", "merge"))
      .resolves.toEqual({ result: settledAllowed, readings: 1 });
  });

  it.each(restrictions)("waits for a run that decides where the branch $name and names no check", async ({ rules }) => {
    await expect(waitOn([
      { verdict: allowed, checks: [build], rules: { ...rules, ...noCheckNamed } },
      { verdict: allowed, checks: [lint], rules: { ...rules, ...noCheckNamed } },
    ], "none", "merge")).resolves.toEqual({ result: settledAllowed, readings: 2 });
  });
});

describe("what ends the wait for a merge at once", () => {
  it.each<{ name: string; scene: Scene; ends: object }>([
    { name: "a merge the host allows", scene: { verdict: allowed, checks: [lint] }, ends: { verdict: "allowed", findings: [] } },
    { name: "a check that ARC reads differently from a host that allows the merge", scene: { verdict: allowed, checks: [build, failing] },
      ends: { verdict: "allowed", findings: [], detail: expect.stringMatching(/host allows the merge.*build.*test/iu) } },
    { name: "a head behind its base", scene: { verdict: behind },
      ends: { verdict: "behind", findings: [], detail: expect.stringMatching(/merge the base into the head/iu) } },
    { name: "a conflict", scene: { verdict: conflicted },
      ends: { verdict: "conflicted", findings: [], detail: expect.stringMatching(/conflict/iu) } },
    { name: "a verdict ARC does not recognize", scene: { verdict: unrecognized },
      ends: { verdict: "unrecognized", findings: [], detail: expect.stringContaining("new-host-state") } },
    { name: "a draft that no lock explains", scene: { verdict: { ...held, draft: true }, checks: [build] },
      ends: { verdict: "held", findings: [], detail: expect.stringMatching(/draft/iu) } },
    { name: "a missing review, even while a check runs", scene: { verdict: held, checks: [build], review: { state: "approval-required" } },
      ends: { verdict: "held", findings: [{ kind: "review-required" }, { kind: "check-unfinished", check: build }],
        detail: expect.stringMatching(/review is required.*build/iu) } },
    { name: "requested changes", scene: { verdict: held, checks: [lint],
      review: { state: "changes-requested", blockingReviews: [blockingReview] } },
      ends: { verdict: "held", findings: [{ kind: "changes-requested", blockingReviews: [blockingReview] }],
        detail: expect.stringContaining("sam") } },
    { name: "an open review thread that the branch wants resolved", scene: { verdict: held, checks: [lint],
      rules: { threadsMustBeResolved: true }, threads: [{ url: threadUrl }] },
      ends: { verdict: "held", findings: [{ kind: "threads-open", urls: [threadUrl], count: 1 }], detail: expect.stringContaining(threadUrl) } },
    { name: "a hold that nothing explains", scene: { verdict: held, checks: [lint], rules: { otherRules: ["required_signatures"] } },
      ends: { verdict: "held", findings: [], detail: expect.stringContaining("required_signatures") } },
  ])("hands back $name", async ({ scene, ends }) => {
    await expect(waitOn([scene])).resolves.toEqual({
      result: { ...base, state: "settled", nextAction: "complete", ...ends }, readings: 1,
    });
  });

  it("hands back a failed check that holds the merge, with every other finding", async () => {
    await expect(waitOn([{ verdict: held, checks: [failing, build, lint], review: { state: "approval-required" } }])).resolves.toEqual({
      result: { ...base, state: "failed", nextAction: "stop", checks: [failing, build], verdict: "held",
        findings: [{ kind: "review-required" }, { kind: "check-unfinished", check: build }],
        detail: expect.stringMatching(/review is required.*test failed.*build is unfinished/iu) },
      readings: 1,
    });
  });

  it("hands back a failed run on a branch that names no check", async () => {
    await expect(waitOn([{ verdict: allowed, checks: [failing], rules: noCheckNamed }])).resolves.toEqual({
      result: { ...base, state: "failed", nextAction: "stop", checks: [failing], verdict: "allowed", findings: [],
        detail: expect.stringContaining("test failed") },
      readings: 1,
    });
  });

  it.each<{ name: string; scene: Scene; ends: object }>([
    { name: "another head", scene: { verdict: movedTo("head", { headSha: otherHead }) },
      ends: { state: "stale-target", actualHeadSha: otherHead } },
    { name: "a head that moved on a held merge missing a review",
      scene: { verdict: held, head: otherHead, review: { state: "approval-required" } },
      ends: { state: "stale-target", actualHeadSha: otherHead } },
    { name: "another repository", scene: { verdict: allowed, repository: "owner/other" },
      ends: { state: "target-mismatch", actualRepository: "owner/other" } },
    { name: "another pull request", scene: { verdict: movedTo("change-request", { pullRequest: 43 }) },
      ends: { state: "target-mismatch", actualRepository: "owner/repo" } },
  ])("stops for $name, as the wait on checks does", async ({ scene, ends }) => {
    await expect(waitOn([scene])).resolves.toEqual({ result: { ...base, nextAction: "stop", ...ends }, readings: 1 });
  });
});

describe("a head that no run reports for", () => {
  const silent: Scene = { verdict: allowed, checks: [], rules: noCheckNamed };
  const running: Scene = { ...silent, checks: [build] };
  const unread: Scene = { ...silent, checks: new Error("Checks service unavailable.") };
  const noted = { ...settledAllowed, detail: HEAD_CHECKS_UNREPORTED_NOTE };

  it("ends the wait with its note at the second reading in a row", async () => {
    await expect(waitOn([silent])).resolves.toEqual({ result: noted, readings: 2 });
  });

  it("counts a reading on each side of one that failed", async () => {
    await expect(waitOn([silent, unread, silent])).resolves.toEqual({ result: noted, readings: 3 });
  });

  it("starts again once a run reports", async () => {
    await expect(waitOn([silent, running, silent, { ...silent, checks: [lint] }])).resolves.toEqual({ result: settledAllowed, readings: 4 });
  });

  it("counts the reading made at the limit", async () => {
    const { ports, clock } = hostThatShows([silent]);
    await expect(awaitHostMerge({ ...target, timeoutMs: 500, pollIntervalMs: 500 }, { ports, clock, mergeLock: "none", method: null }))
      .resolves.toEqual(noted);
  });
});

describe("the wait for a merge at its limit", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("names the checks that have not finished", async () => {
    await expect(waitOn([{ verdict: held, checks: [build, lint] }])).resolves.toMatchObject({ result: {
      ...base, state: "pending", nextAction: "await", elapsedMs: 2_000, checks: [build], diagnosticFailures: [],
      detail: expect.stringContaining("build is unfinished"),
    } });
  });

  it("says how to clear an unfinished check on a draft", async () => {
    await expect(waitOn([{ verdict: { ...held, draft: true }, checks: [build] }], "draft")).resolves.toMatchObject({
      result: { state: "pending", detail: expect.stringMatching(/mark the pull request ready on GitHub/iu) },
    });
  });

  it.each<{ name: string; scene: Scene; ends: object }>([
    { name: "a verdict still computing", scene: { verdict: computing }, ends: { checks: [], detail: computing.detail } },
    { name: "a hold it could not explain", scene: { verdict: held, checks: [build], rules: new Error("Rules service unavailable.") },
      ends: { checks: [build], detail: expect.stringMatching(/build is unfinished.*Rules service unavailable/iu) } },
    { name: "a target branch that changed under the last reading",
      scene: { verdict: held, next: movedTo("base-ref", { baseRef: "release" }), checks: [lint] },
      ends: { checks: [], detail: expect.stringContaining("release") } },
  ])("asks for another try after $name", async ({ scene, ends }) => {
    await expect(waitOn([scene])).resolves.toMatchObject({ result: {
      ...base, state: "unavailable", nextAction: "retry", cause: "provider", elapsedMs: 2_000, diagnosticFailures: [], ...ends,
    } });
  });

  it("hands back what only the last reading finds", async () => {
    const waiting = { verdict: held, checks: [build] };
    await expect(waitOn([waiting, waiting, waiting, { verdict: behind }])).resolves.toMatchObject({
      result: { state: "settled", verdict: "behind" }, readings: 4,
    });
  });

  it("gives the last reading its own time", async () => {
    let now = 0;
    const later = <T>(value: T) => new Promise<T>((resolve) => { setTimeout(() => { resolve(value); }, 10); });
    const { ports } = hostThatShows([{ verdict: held, checks: [build] }]);
    const { read } = ports.verdict;
    // each verdict takes longer than one polling interval once the limit has passed
    const slow: HostHoldPorts = { ...ports, verdict: { read: async (...args) => now < 100 ? read(...args) : later(await read(...args)) } };
    const clock = { now: () => now, sleep: async (milliseconds: number) => { now += milliseconds; } };
    await expect(awaitHostMerge({ ...target, timeoutMs: 100, pollIntervalMs: 2 }, { ports: slow, clock, mergeLock: "none", method: null }))
      .resolves.toMatchObject({ state: "pending", checks: [build] });
  });

  /** a host that answers its verdict only while the reading that asks is not cut short, as its adapter does */
  function hostCutShort(where: "verdict" | "checks", readingsCut: number) {
    const { ports } = hostThatShows([{ verdict: held, checks: [build] }]);
    let now = 0;
    let cut = 0;
    const clock: BoundedWaitClock = { now: () => now, sleep: async (milliseconds) => { now += milliseconds; } };
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
      if (cut === readingsCut) return timeout(milliseconds);
      cut += 1;
      // the reading uses up the time that is left, and its signal aborts
      now = Math.max(now, bounds.timeoutMs);
      return AbortSignal.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    });
    const cutPorts: HostHoldPorts = where === "verdict"
      ? { ...ports, verdict: { read: async (asked, signal) => { signal.throwIfAborted(); return ports.verdict.read(asked, signal); } } }
      : ports;
    return { ports: cutPorts, clock, mergeLock: "none" as const, method: null };
  }

  it.each(["verdict", "checks"] as const)("lets the last reading answer where the limit cuts the %s read short", async (where) => {
    await expect(awaitHostMerge({ ...target, ...bounds }, hostCutShort(where, 1)))
      .resolves.toMatchObject({ state: "pending", nextAction: "await", checks: [build] });
  });

  it.each([
    { where: "verdict", detail: "The host did not answer in time." },
    { where: "checks", detail: expect.stringMatching(/required-check evidence was unavailable.*timeout/iu) },
  ] as const)("asks for another try where the last reading's own time runs out on the $where read", async ({ where, detail }) => {
    await expect(awaitHostMerge({ ...target, ...bounds }, hostCutShort(where, 2))).resolves.toEqual({
      ...base, state: "unavailable", nextAction: "retry", cause: "deadline", checks: [], diagnosticFailures: [],
      elapsedMs: 2_000, detail,
    });
  });

  it("fails where the last reading fails for another reason", async () => {
    const { ports, clock } = hostThatShows([{ verdict: computing }]);
    let reads = 0;
    const broken: HostHoldPorts = { ...ports, verdict: { read: async (...args) => {
      reads += 1;
      if (reads > 1) throw new Error("The reading is broken.");
      return ports.verdict.read(...args);
    } } };
    await expect(awaitHostMerge({ ...target, timeoutMs: 500, pollIntervalMs: 500 }, { ports: broken, clock, mergeLock: "none", method: null }))
      .rejects.toThrow("The reading is broken.");
  });
});
