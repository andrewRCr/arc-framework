import { expect, it } from "vitest";

import { resolveSoleMergeBase } from "../../../src/lib/git/base-overlap.js";
import {
  admitHostedReview,
  completeHostedReview,
  type AdmittedHostedReviewRequest,
  type HostedReviewObservation,
} from "../../../src/lib/git/hosted-review-starting-point.js";
import { buildReviewDifferenceInput } from "../../../src/lib/git/review-read-input.js";
import type { ReviewStartingPoint } from "../../../src/lib/git/review-comparison.js";
import { history } from "../../helpers/review-history.js";
import { makeGitExec } from "../../helpers/integration.js";

async function hostedHistory(initial?: Parameters<typeof history>[0]) {
  const repo = await history(initial);
  const { cwd, git } = repo;
  const options = { cwd, exec: makeGitExec(cwd) };
  const remoteRef = (base: string) => `refs/remotes/origin/${base}`;
  const publish = (base = "main", revision = `refs/heads/${base}`) =>
    git("update-ref", remoteRef(base), revision);
  await publish();

  async function observe(head: string, base: string, pullRequestBase = base): Promise<HostedReviewObservation> {
    const baseTipSha = await git("rev-parse", "--verify", remoteRef(base));
    const mergeBase = await resolveSoleMergeBase({
      exec: options.exec, leftRevision: baseTipSha, rightRevision: head,
    });
    return { kind: "observed", baseTipSha, mergeBase, pullRequestBase };
  }

  const admit = async (headSha: string, earlierStartingPoint: ReviewStartingPoint | null = null, admittedBase = "main") =>
    admitHostedReview(
      options, { headSha, earlierStartingPoint, admittedBase }, await observe(headSha, admittedBase),
    );

  async function open(headSha: string, earlierStartingPoint: ReviewStartingPoint | null = null, admittedBase = "main") {
    const admission = await admit(headSha, earlierStartingPoint, admittedBase);
    if (admission.kind !== "admitted") throw new Error(`Expected admission, received ${JSON.stringify(admission)}`);
    return admission.request;
  }

  const finish = async (request: AdmittedHostedReviewRequest, pullRequestBase = request.admittedBase) =>
    completeHostedReview(options, request, await observe(request.headSha, request.admittedBase, pullRequestBase));

  async function read(headSha: string) {
    const { observation } = await open(headSha);
    return { diffBaseSha: observation.mergeBaseSha, headSha };
  }

  async function advance(message: string, changes: Parameters<typeof repo.commit>[1], base = "main") {
    await git("switch", base);
    const tip = await repo.commit(message, changes);
    await publish(base);
    await git("switch", "topic");
    return tip;
  }

  return { ...repo, publish, remoteRef, observe, admit, open, finish, read, advance };
}

type HostedHistory = Awaited<ReturnType<typeof hostedHistory>>;

function credited(diffBaseSha: string, headSha: string) {
  return { kind: "starting-point", startingPoint: { diffBaseSha, headSha }, countsPass: true } as const;
}

function refused(reason: string) {
  return { kind: "refused-completion", reason, countsPass: true };
}

const localReadOrStop = {
  kind: "not-admitted", reason: "earlier-coverage-changed", countsPass: false, recordRequest: false,
  remedy: { kind: "local-read-or-accepted-stop" },
} as const;

it("credits a hosted read after an unrelated forward base commit", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const request = await repo.open(head);
  await repo.advance("add upstream file", { upstream: "base\n" });
  expect(await repo.finish(request)).toEqual(credited(repo.initialBase, head));
});

it.each(["keeps", "removes"] as const)("refuses when base takes a topic commit and %s its path", async (action) => {
  const repo = await hostedHistory();
  const taken = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const request = await repo.open(head);
  await repo.git("switch", "main");
  await repo.git("merge", "--ff-only", taken);
  if (action === "removes") await repo.commit("remove required", { required: null });
  await repo.publish();
  expect(await repo.finish(request)).toMatchObject(refused("merge-base-changed"));
});

it("refuses when base takes the addition that the topic later removes", async () => {
  const repo = await hostedHistory();
  const addition = await repo.commit("add temporary file", { temporary: "topic\n" });
  const head = await repo.commit("remove temporary file", { temporary: null });
  const request = await repo.open(head);
  await repo.publish("main", addition);
  expect(await repo.finish(request)).toMatchObject(refused("merge-base-changed"));
});

it.each([
  ["without a topic commit", "base-tip-not-descendant"],
  ["with a topic commit", "merge-base-changed"],
] as const)("refuses a base rewind %s", async (scenario, reason) => {
  const repo = await hostedHistory();
  const taken = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  if (scenario === "with a topic commit") await repo.publish("main", taken);
  else await repo.advance("add upstream file", { upstream: "base\n" });
  const request = await repo.open(head);
  await repo.publish("main", repo.initialBase);
  expect(await repo.finish(request)).toMatchObject(refused(reason));
});

it("refuses when a deleted base branch is recreated behind its tip", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  await repo.advance("add upstream file", { upstream: "base\n" });
  const request = await repo.open(head);
  await repo.git("update-ref", "-d", repo.remoteRef("main"));
  await repo.publish("main", repo.initialBase);
  expect(await repo.finish(request)).toMatchObject(refused("base-tip-not-descendant"));
});

it("refuses when the base is replaced by an unrelated root", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const request = await repo.open(head);
  const root = await repo.git("commit-tree", `${repo.initialBase}^{tree}`, "-m", "independent root");
  await repo.publish("main", root);
  expect(await repo.finish(request)).toMatchObject({
    ...refused("merge-base-changed"), detail: expect.stringContaining("no common ancestor"),
  });
});

async function crissCross(repo: HostedHistory) {
  const topic = await repo.commit("add topic side", { feature: "topic\n" });
  const base = await repo.advance("add base side", { upstream: "base\n" });
  const head = await repo.git("commit-tree", `${topic}^{tree}`, "-p", topic, "-p", base, "-m", "merge base side");
  const crossed = await repo.git("commit-tree", `${base}^{tree}`, "-p", base, "-p", topic, "-m", "merge topic side");
  return { head, crossed };
}

it("refuses when two best merge bases first appear at completion", async () => {
  const repo = await hostedHistory();
  const { head, crossed } = await crissCross(repo);
  const request = await repo.open(head);
  await repo.publish("main", crossed);
  expect(await repo.finish(request)).toMatchObject({
    ...refused("merge-base-changed"), detail: expect.stringContaining("more than one best merge base"),
  });
});

it("refuses a forward base deletion of content covered by an earlier read", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("edit policy", { policy: "reviewed\n" }));
  const head = await repo.commit("restore policy", { policy: "original\n" });
  const request = await repo.open(head, earlier);
  await repo.advance("delete policy on base", { policy: null });
  expect(await repo.finish(request)).toMatchObject(refused("earlier-coverage-changed"));
});

it("refuses a retarget to another branch at the identical tip", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const request = await repo.open(head);
  await repo.publish("other", repo.initialBase);
  expect(await repo.finish(request, "other")).toMatchObject(refused("pull-request-base-changed"));
});

it("refuses an identical-tip retarget after head confirmation and before the receipt", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  await repo.publish("other", repo.initialBase);
  const request = await repo.open(head);
  expect(await repo.head()).toBe(request.headSha);
  const pullRequestAtReceipt = { base: "other" };
  expect(await repo.finish(request, pullRequestAtReceipt.base)).toMatchObject(refused("pull-request-base-changed"));
});

it("gives the local read only the added correction after a refused completion", async () => {
  const repo = await hostedHistory();
  const earlier = await repo.read(await repo.commit("add feature", { feature: "reviewed\n" }));
  const head = await repo.commit("add correction", { correction: "unread\n" });
  await repo.advance("add upstream file", { upstream: "base\n" });
  const request = await repo.open(head, earlier);
  await repo.publish("main", repo.initialBase);
  expect(await repo.finish(request)).toMatchObject(refused("base-tip-not-descendant"));

  const verdict = await repo.compare(earlier, repo.initialBase, head);
  if (verdict.kind !== "difference") throw new Error(`Expected a local difference, received ${JSON.stringify(verdict)}`);
  const input = buildReviewDifferenceInput(verdict);
  expect(await repo.git("diff", "--name-status", ...input.trees)).toBe("A\tcorrection");
  expect(input.commits).toEqual([earlier.headSha, head]);
  expect(input.conflictedPaths).toEqual([]);
});

it("does not admit a history already having two best merge bases", async () => {
  const repo = await hostedHistory();
  const { head, crossed } = await crissCross(repo);
  await repo.publish("main", crossed);
  expect(await repo.admit(head)).toMatchObject({
    kind: "not-admitted", reason: "ambiguous-merge-base", remedy: { kind: "reconcile-base", base: "main" },
  });
});

it("does not admit a fix after base takes an earlier reviewed commit and deletes its file", async () => {
  const repo = await hostedHistory();
  const required = await repo.commit("add required", { required: "topic\n" });
  const earlier = await repo.read(await repo.commit("add reviewed feature", { feature: "reviewed\n" }));
  await repo.git("switch", "main");
  await repo.git("merge", "--ff-only", required);
  await repo.commit("delete the adopted file", { required: null });
  await repo.publish();
  await repo.git("switch", "topic");
  const head = await repo.commit("add correction", { correction: "unread\n" });
  expect(await repo.admit(head, earlier)).toMatchObject(localReadOrStop);
});

it("credits a fix after unrelated base work before admission", async () => {
  const repo = await hostedHistory();
  const earlier = await repo.read(await repo.commit("add reviewed feature", { feature: "reviewed\n" }));
  await repo.advance("add upstream file", { upstream: "base\n" });
  const head = await repo.commit("add correction", { correction: "unread\n" });
  expect(await repo.finish(await repo.open(head, earlier))).toEqual(credited(repo.initialBase, head));
});

async function resolvePolicyByHand(repo: HostedHistory, baseText: string) {
  const tip = await repo.advance("edit policy on base", { policy: baseText });
  await expect(repo.git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const head = await repo.commit("resolve policy by hand", { policy: "resolved\n" });
  return { tip, head };
}

it("does not admit after a hand resolution on a file that the earlier read covered", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("edit policy", { policy: "reviewed\n" }));
  const { head } = await resolvePolicyByHand(repo, "base\n");
  expect(await repo.admit(head, earlier)).toMatchObject(localReadOrStop);
});

it("credits a hand-resolved fix conflict on a file that no read covered", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("add reviewed feature", { feature: "reviewed\n" }));
  await repo.commit("edit policy in the fix", { policy: "topic\n" });
  const { tip, head } = await resolvePolicyByHand(repo, "base\n");
  expect(await repo.finish(await repo.open(head, earlier))).toEqual(credited(tip, head));
});

it("credits a hand resolution when base independently made the earlier read's edit", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("edit policy", { policy: "reviewed\n" }));
  await repo.commit("edit policy again", { policy: "topic\n" });
  const { tip, head } = await resolvePolicyByHand(repo, "reviewed\n");
  expect(await repo.finish(await repo.open(head, earlier))).toEqual(credited(tip, head));
});

it("credits the complete pass owed after a conflict ends a stop given before any read", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const acceptedHead = await repo.commit("edit policy before the stop", { policy: "accepted\n" });
  await repo.commit("edit policy again", { policy: "topic\n" });
  const { tip, head } = await resolvePolicyByHand(repo, "accepted\n");
  expect(await repo.compare({ diffBaseSha: repo.initialBase, headSha: acceptedHead }, tip, head))
    .toMatchObject({ kind: "difference" });
  const admission = await repo.admit(head, null);
  expect(admission.kind).toBe("admitted");
  if (admission.kind === "admitted") expect(await repo.finish(admission.request)).toEqual(credited(tip, head));
});

it("credits unchanged observations when base took a commit and was rewound after the provider read", async () => {
  const repo = await hostedHistory();
  const taken = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const request = await repo.open(head);
  await repo.publish("main", taken);
  expect(await repo.observe(head, "main")).toMatchObject({ mergeBase: { mergeBase: taken } });
  await repo.publish("main", repo.initialBase);
  expect(await repo.finish(request)).toEqual(credited(repo.initialBase, head));
});

it("credits when a rewound base advances again to a descendant of the request tip", async () => {
  const repo = await hostedHistory();
  const head = await repo.commit("add feature", { feature: "topic\n" });
  const requestTip = await repo.advance("add base file", { upstream: "base\n" });
  const request = await repo.open(head);
  await repo.publish("main", repo.initialBase);
  expect(await repo.observe(head, "main")).toMatchObject({ baseTipSha: repo.initialBase });
  const completionTip = await repo.advance("extend base history", { another: "base\n" });
  await repo.git("merge-base", "--is-ancestor", requestTip, completionTip);
  expect(await repo.finish(request)).toEqual(credited(repo.initialBase, head));
});

it("credits after the provider reads a temporarily retargeted pull request", async () => {
  const repo = await hostedHistory();
  const other = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  await repo.publish("other", other);
  const request = await repo.open(head);
  expect(await repo.observe(head, "other")).toMatchObject({ pullRequestBase: "other", mergeBase: { mergeBase: other } });
  expect(await repo.finish(request, "main")).toEqual(credited(repo.initialBase, head));
});

it("credits when the provider starts before base takes a commit ahead of the request", async () => {
  const repo = await hostedHistory();
  const taken = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  expect(await repo.observe(head, "main")).toMatchObject({ mergeBase: { mergeBase: repo.initialBase } });
  await repo.publish("main", taken);
  const request = await repo.open(head);
  expect(await repo.finish(request)).toEqual(credited(taken, head));
});

it("credits when the provider starts on another base before the request retargets to main", async () => {
  const repo = await hostedHistory();
  const other = await repo.commit("add required", { required: "topic\n" });
  const head = await repo.commit("add feature", { feature: "topic\n" });
  await repo.publish("other", other);
  expect(await repo.observe(head, "other")).toMatchObject({ pullRequestBase: "other", mergeBase: { mergeBase: other } });
  const request = await repo.open(head, null, "main");
  expect(await repo.finish(request, "main")).toEqual(credited(repo.initialBase, head));
});

async function stackMember() {
  const repo = await hostedHistory();
  const predecessor = await repo.commit("add predecessor", { predecessor: "stack\n" });
  await repo.git("branch", "predecessor", predecessor);
  await repo.publish("predecessor");
  const member = await repo.commit("add stack member", { member: "stack\n" });
  return { repo, predecessor, member };
}

it.each(["predecessor", "main"] as const)("settles a member admitted on %s when its predecessor lands on main", async (admittedBase) => {
  const { repo, predecessor, member } = await stackMember();
  const request = await repo.open(member, null, admittedBase);
  await repo.publish("main", predecessor);
  const completion = await repo.finish(request);
  if (admittedBase === "predecessor") expect(completion).toEqual(credited(predecessor, member));
  else expect(completion).toMatchObject(refused("merge-base-changed"));
});

it.each([
  ["predecessor", "advances independently"],
  ["predecessor", "takes the member's commit"],
] as const)("settles a member admitted on %s when that base %s", async (admittedBase, movement) => {
  const { repo, predecessor, member } = await stackMember();
  const head = await repo.commit("add follow-up to stack member", { followup: "stack\n" });
  const request = await repo.open(head, null, admittedBase);
  if (movement === "advances independently") {
    await repo.advance("add unrelated predecessor work", { unrelated: "predecessor\n" }, admittedBase);
    expect(await repo.finish(request)).toEqual(credited(predecessor, head));
  } else {
    await repo.publish(admittedBase, member);
    expect(await repo.finish(request)).toMatchObject(refused("merge-base-changed"));
  }
});

it("refuses a forward edit to a restored line and blocks the next request", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("edit policy", { policy: "reviewed\n" }));
  const head = await repo.commit("restore policy", { policy: "original\n" });
  const request = await repo.open(head, earlier);
  const tip = await repo.advance("edit policy independently", { policy: "base\n" });
  await repo.git("merge-base", "--is-ancestor", request.observation.baseTipSha, tip);
  expect(await repo.observe(head, "main")).toMatchObject({ mergeBase: { mergeBase: request.observation.mergeBaseSha } });
  await repo.git("merge-tree", "--write-tree", tip, head);
  expect(await repo.finish(request)).toMatchObject({
    ...refused("earlier-coverage-changed"), remedy: { kind: "local-read-or-accepted-stop" },
  });
  expect(await repo.admit(head, earlier)).toMatchObject(localReadOrStop);
});

it("uses the read still standing before an ended stop", async () => {
  const repo = await hostedHistory({ policy: "original\n" });
  const earlier = await repo.read(await repo.commit("edit policy on the earlier read", { policy: "reviewed\n" }));
  const acceptedHead = await repo.commit("change policy before the stop", { policy: "topic\n" });
  const { tip, head } = await resolvePolicyByHand(repo, "base\n");
  expect(await repo.compare({ diffBaseSha: repo.initialBase, headSha: acceptedHead }, tip, head))
    .toMatchObject({ kind: "conflicted-reapplication" });
  expect(await repo.admit(head, earlier)).toMatchObject(localReadOrStop);
});
