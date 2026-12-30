/** a singleton's criteria reads through the landing, each step run from its results with the asks and stops counted */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { criteriaFinding } from "../fixtures/review-report-input.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { cleanCriteriaValues } from "../helpers/landing-driver.js";
import { changedPath, landFrom, marks, mergeAtCheckpoint, openThrough, publicationAsk, publish, readPending, readsAt, recordFreshMarks, singleton } from "../helpers/landing-singleton.js";
import type { Continuation } from "../helpers/review-continuation-walk.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";

// the cases took 6 to 16 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves twice that
const testTimeout = timeLimit("derived332526ms");
const ownerApproval = { approvedBy: "test-user", approvedAt: "2026-12-23T16:10:00Z" };

/** the criteria read finds a gap, the Owner approves its fix, code review is turned off and the fix is committed */
async function approvedFixWithReviewOff() {
  const f = await singleton();
  const d = f.session();
  const { pending } = await readsAt(f, d);
  const unfinished = await d.again(pending, {}, 1) ?? {};
  const [walk] = (unfinished.closure as { blockers: { kind: string; launchId: string }[] }).blockers;
  expect(walk, JSON.stringify(unfinished)).toMatchObject({ kind: "criteria-read-unfinished" });
  // the criteria read's response goes to the Owner, who approves the fix
  const ask = await d.take(unfinished.findingsRemedy as Continuation, {
    "source.record": { ...cleanCriteriaValues(), report: "Major C1: the empty case is not landed." },
    "source.findings": [criteriaFinding("coverage:F1", "Land the empty case.")],
    groups: [{ groupId: "coverage", read: "criteria", title: "Coverage", findingIds: ["coverage:F1"] }],
    localCodeReaderUnavailable: undefined }) ?? {};
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
  const release = await d.next(ask, { "reply.groupIds": ["coverage"], "reply.approval": ownerApproval }) ?? {};
  expect(release, JSON.stringify(release)).toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix" });

  // the project turns code review off, and the session commits the approved fix
  await writeFile(join(f.cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
    + "storage.track_design_docs: none\nreview.standard_sources: []\n");
  await f.git("add", "-A");
  await d.commit("chore: turn code review off");
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const empty = false;\n");
  await f.git("add", "-A");
  const headSha = await d.commit((release.payload as { commitMessage: string }).commitMessage);
  const size = async () => launchSizing(await d.enter(["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha } }));
  return { f, d, pending, release, headSha, size };
}

it("reads an approved criteria fix with the criteria reader after code review is turned off", async () => {
  const { f, d, pending, release, headSha, size } = await approvedFixWithReviewOff();
  const bounded = await d.next(release, { ...await size(), marks }) ?? {};
  expect(bounded, JSON.stringify(bounded)).toMatchObject({ state: "recorded", payload: { launch: {
    skippedReads: [{ read: "code", reason: "review-off" }], criteriaRead: { fixesOf: 1 } } } });

  // the bounded read returns clean to the publication ask, and the landing goes on from there
  const owed = await d.again(pending, {}, 1) ?? {};
  expect(owed.closure, JSON.stringify(owed)).toMatchObject({ blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "criteria-read-unfinished", launchId: (bounded.payload as { launch: { id: string } }).launch.id })]) });
  const returned = await d.next(owed, cleanCriteriaValues()) ?? {};
  expect(returned, JSON.stringify(returned)).toMatchObject({ state: "act-ready", nextAction: "publish" });
  const published = await publish(d, returned);
  await recordFreshMarks(d);
  const merged = await mergeAtCheckpoint(f, d, await openThrough(d, published) ?? {});
  expect(merged).toBe(headSha);
  expect((await f.criteriaPasses()).map(({ key }) => key.number)).toEqual([1, 2]);
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
  expect(d.stops()).toEqual(["commit", "commit", "push"]);
}, testTimeout);

it("names the bounded criteria read's launch where an approved fix was witnessed and no bounded read has run", async () => {
  const { f, d, pending, headSha, size } = await approvedFixWithReviewOff();
  // the session witnesses the fix with a re-marking launch of its own, whose criteria read is recorded
  const witness = await d.enter(["review", "launch", "-"], { schemaVersion: 1, purpose: "follow-up", ...await size(), marks,
    criteriaFixWitness: { pass: 1, findingIds: ["coverage:F1"] } });
  const witnessId = (witness.payload as { launch: { id: string; criteriaRead?: { fixesOf?: number } } }).launch;
  expect(witnessId, JSON.stringify(witness)).toMatchObject({ criteriaRead: {} });
  expect(witnessId.criteriaRead?.fixesOf).toBeUndefined();
  const { rubric, pass } = adversarialPassFixture("criteria");
  expect(await d.enter(["review", "adversarial", "record", "-"], { schemaVersion: 1, workUnit: "landed-unit", activity: "criteria",
    launchId: witnessId.id, rubric, pass, stopReason: "converged", dispositions: [], report: "Re-marked clean.", ...ownerApproval }))
    .toMatchObject({ state: "recorded" });

  // the fix is still owed its bounded read, and the refusal names that read's launch
  const owed = await d.again(pending, {}, 1) ?? {};
  expect(owed, JSON.stringify(owed)).toMatchObject({ closure: { blockers: [{ kind: "criteria-fix-read-owed", pass: 1 }] },
    remedy: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up", criteriaFixesOf: 1 } } });
  const bounded = await d.next(owed, { ...await size(), marks }) ?? {};
  expect(bounded, JSON.stringify(bounded)).toMatchObject({ state: "recorded", payload: { launch: { criteriaRead: { fixesOf: 1 } } } });
  const returned = await d.next(await d.again(pending, {}, 1) ?? {}, cleanCriteriaValues()) ?? {};
  expect(returned, JSON.stringify(returned)).toMatchObject({ state: "act-ready", nextAction: "publish" });
  expect(await landFrom(f, d, returned)).toBe(headSha);
  expect(d.asks.map(entry => entry.kind)).toEqual(["disposition", "publication", "merge"]);
}, testTimeout);

it("records both parts of a layered design in the criteria read, each through the assembled landing", async () => {
  const f = await singleton({ layered: true });
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  const read = await readPending(f, d, pending);
  const headSha = read.target.headSha;
  const ask = await publicationAsk(f, d, pending);
  const merged = await landFrom(f, d, ask);

  expect(merged).toBe(headSha);
  const [criteria] = await f.criteriaPasses();
  expect(criteria?.pass, JSON.stringify(criteria)).toMatchObject({ activity: "criteria", codeHead: headSha,
    artifacts: { design: [{ part: "prd" }, { part: "rfc" }] } });
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
}, testTimeout);
