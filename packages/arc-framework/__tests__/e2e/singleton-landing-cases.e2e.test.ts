/** a singleton lands end to end from each result's printed command, with the Owner's asks and release stops counted */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { moveReviewBase } from "../helpers/review-closure-e2e.js";
import { branch, changedPath, commitsFix, exportPath, landFrom, mergeAtCheckpoint, openThrough, publicationAsk, publish, publishApproved,
  readPending, reads, readsAt, recordFreshMarks, singleton, slug } from "../helpers/landing-singleton.js";
import { follow } from "../helpers/landing-reads.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { git } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

// each case took 8 to 16 s on Linux runners, and up to 19 s beside another suite; hosted Windows runs these about six
// times slower, and the limit still leaves twice that
const testTimeout = timeLimit("derived332526ms");

const ENTRIES = ["review pre-publication", "review changeset resolve"];

it("lands a settled singleton with two asks, publication and then one approval of the exact head", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const merged = await landFrom(f, d, await publicationAsk(f, d, pending));
  expect(merged).toBe(headSha);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("carries completion content changed on a tracked path after the reads by its path treatment, asking nothing more", async () => {
  const f = await singleton({ reviewCopy: true });
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  await f.git("rm", "--quiet", "--", exportPath);
  const completed = await d.commit("Remove the review copy");
  expect(await f.git("diff", "--name-only", headSha, completed)).toBe(exportPath);
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha: completed, closure: { comparison: { kind: "carries" }, blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(completed);
  expect(d.asks).toEqual([{ kind: "publication", headSha: completed }, { kind: "merge", headSha: completed }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("asks nothing for a stored record written after the reads, which leaves the head where the reads left it", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  expect(await d.enter(["handoff", "write", "-"], { schemaVersion: 1, sessionContext: "Both reads are clean.",
    nextAction: "Return the criteria read to the publication ask." })).toMatchObject({ status: "written" });
  expect(await f.head()).toBe(headSha);
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha, closure: { blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(headSha);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual([...ENTRIES.slice(0, 3), "handoff write", ...ENTRIES.slice(3)]);
}, testTimeout);

it("carries a base advance that touches nothing the change touches, asking nothing more", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const tip = await moveReviewBase({ cwd: f.cwd, git: f.git, branch }, await f.git("rev-parse", "origin/main"));
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha, closure: { comparison: { kind: "carries" }, blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(headSha);
  const [merge] = await f.host.merges();
  expect(await git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^1`])).toBe(tip);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("reads the difference when something reviewable changes after the reads, and asks nothing more for a clean read", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const later = 1;\n");
  await f.git("add", changedPath);
  const changed = await d.commit("Change the landed content after the reads");
  const owed = await d.again(pending, {}, null) ?? {};
  expect(owed, JSON.stringify(owed)).toMatchObject({ closure: { comparison: { kind: "difference", startingHeadSha: headSha,
    currentHeadSha: changed }, blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-owed" })]) } });
  // the head moved past the marks, so every criterion is marked again at the new head for the read of the difference
  // the walk's own criteria read returns first, and the refusal after it names the read of the difference
  const reread = await d.next(owed, cleanCriteriaValues(), 1) ?? {};
  expect(reread, JSON.stringify(reread)).toMatchObject({ closure: { blockers: [{ kind: "code-read-owed", laterRead: { kind: "local" } }] } });
  const read = await readPending(f, d, reread, "incremental", "difference-read");
  const trees = read.reviewerPayload.readInput?.trees ?? [];
  expect(await f.git("diff", "--name-only", ...trees)).toBe(changedPath);
  expect(trees[1]).toBe(await f.git("merge-tree", "--write-tree", "origin/main", changed));
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha: changed, closure: { blockers: [] } });
  const published = await publish(d, ask);
  await recordFreshMarks(d);
  expect(await mergeAtCheckpoint(f, d, await openThrough(d, published) ?? {})).toBe(changed);
  expect(d.asks).toEqual([{ kind: "publication", headSha: changed }, { kind: "merge", headSha: changed }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual([...ENTRIES, "review changeset resolve", "review changeset resolve", "review launch"]);
}, testTimeout);

it("leaves the push out of a fix's question while publication has its own ask, and names it once the unit is published", async () => {
  const f = await singleton({ interlocks: { commit: "on-workflow", push: "on-workflow" } });
  const d = f.session();
  const released: string[] = [];
  const questions: { postPublicationFixQuestions?: unknown }[] = [];
  const values = reads(f, d, ["findings", "clean", "findings"]);
  const commit = commitsFix(f, d);
  const before = async (result: Printed) => {
    if (result.state !== "awaiting-approval") return commit(result);
    // the closing question names its dispositions, then what their approval releases
    const { dispositionReportText } = result.payload as { dispositionReportText: string };
    released.push((dispositionReportText.split("\n").at(-1) ?? "").replace(/^Approve: [^→]* → /u, ""));
    questions.push(result.payload as { postPublicationFixQuestions?: unknown });
    return released.length === 1 ? undefined : "stop" as const;
  };
  const pending = await d.enter(f.prePublication);
  await follow(d, pending, { values, before });
  await openThrough(d, await publishApproved(d, await d.again(pending) ?? {}));
  // the next fix answers a finding at a head the pull request does not show yet, which the published unit still pushes on approval
  await writeFile(join(f.cwd, changedPath), "export const landed = false;\nexport const later = 1;\n");
  await f.git("add", changedPath);
  await d.commit("Change the landed content after publication");
  expect(await follow(d, await d.enter(f.prePublication, undefined, null), { values, before })).toMatchObject({ state: "awaiting-approval" });
  expect(released).toEqual(["commit?", "commit → push?"]);
  // each fix once the unit is published says what it changes, though the pull request does not show its head yet
  expect(questions.map(payload => payload.postPublicationFixQuestions)).toEqual([undefined, [{ read: "code", findingId: "default-value" }]]);
}, testTimeout);

/** a fresh session's start in the checkout, which selects the second workflow once publication is approved */
async function startSession(d: LandingDriver) {
  const started = await d.enter(["status", "--session-init", "--json"]);
  expect(started.active, JSON.stringify(started.active)).toMatchObject({ ok: true, value: { sessionType: "integration",
    currentWorkflow: "integrate-work-unit", integrationBoundary: { locus: "publication-claimed" } } });
}

/** what the interrupted session leaves the next one: its last printed result, as the transcript holds it */
const handedOver = (result: Printed): Printed => JSON.parse(JSON.stringify(result)) as Printed;

it("continues in a new session from the printed command after an interruption between the publication approval and the push",
  async () => {
    const f = await singleton();
    const first = f.session();
    const { pending, headSha } = await readsAt(f, first);
    const published = await publish(first, await publicationAsk(f, first, pending));
    const next = f.session();
    await startSession(next);
    expect(await mergeAtCheckpoint(f, next, await openThrough(next, handedOver(published)) ?? {})).toBe(headSha);
    expect([...first.asks, ...next.asks]).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
    expect([first.stops(), next.stops()]).toEqual([[], ["push"]]);
    expect(next.entries()).toEqual(["status"]);
  }, testTimeout);

it("continues in a new session from the printed merge after an interruption between the merge ask and the merge", async () => {
  const f = await singleton();
  const first = f.session();
  const { pending, headSha } = await readsAt(f, first);
  const settled = await openThrough(first, await publish(first, await publicationAsk(f, first, pending))) ?? {};
  const ready = await first.next(settled) ?? {};
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  // with no new judgment, the finished review keeps the terms it ran under
  expect(await f.session().enter(["review", "pre-publication", slug])).toMatchObject({ state: "act-ready", closure: { blockers: [] } });
  const next = f.session();
  await startSession(next);
  expect(await next.next(handedOver(ready))).toMatchObject({ state: "merged" });
  const [merge] = await f.host.merges();
  expect(await git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^2`])).toBe(headSha);
  expect([...first.asks, ...next.asks]).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect([first.stops(), next.stops()]).toEqual([["push"], []]);
  expect(next.entries()).toEqual(["status"]);
}, testTimeout);
