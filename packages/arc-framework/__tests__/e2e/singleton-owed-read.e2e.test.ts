/** a published design unit's fix read, owed on the pull request by the launch at the fix head */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

import { cleanCriteriaValues, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { follow } from "../helpers/landing-reads.js";
import { changedPath, commitsFix, marks, mergeAtCheckpoint, passReviewed, publicationAsk, publicationOf, publish, reads, recordFreshMarks, singleton,
  slug, type Fixture } from "../helpers/landing-singleton.js";
import { timeLimit } from "../helpers/time-limit.js";

// each case took 3 to 25 s on a macOS runner; hosted Windows runs landings like these about six times slower than Linux
const testTimeout = timeLimit("derived332526ms");

/** publish with the code pass owed on the pull request, and answer its finding with a recorded fix */
async function fixedAfterPublication(maxPasses?: number) {
  const f = await singleton({ sources: ["codex-pr"], ...(maxPasses === undefined ? {} : { maxPasses }) });
  const { d, reviewer } = await passReviewed(f);
  const values = reads(f, d, []);
  const pending = await d.enter(f.prePublication);
  await d.next(pending, await values(pending));
  const opened = await follow(d, await publish(d, await publicationAsk(f, d, pending)), { values,
    before: async result => result.state === "open" ? "stop" : undefined });
  const commit = commitsFix(f, d);
  const answers = async (result: Printed) => {
    if (result.state === "singleton-advanced") return "stop" as const;
    if (result.state === "requested") await reviewer.deliver(await f.head(), await reviewer.requests() === 1 ? changedPath : undefined);
    return commit(result);
  };
  const status = await d.next(opened) ?? {};
  const advanced = await follow(d, await d.enter(["review", "hosted", "request", "-"], status.action), { values, before: answers });
  expect(advanced, JSON.stringify(advanced)).toMatchObject({ state: "singleton-advanced" });
  return { f, d, reviewer, values, answers, advanced, approved: await publicationOf(f) };
}

/** run the printed steps from publication's re-entry to the pull request's open result at the pushed fix */
const reopen = (d: LandingDriver, entered: Printed, values: ReturnType<typeof reads>) => follow(d, entered, { values,
  before: async result => result.state === "open" ? "stop" : undefined });

async function commitLater(f: Fixture, d: LandingDriver) {
  await writeFile(join(f.cwd, changedPath), "export const landed = false;\nexport const later = 1;\n");
  await f.git("add", changedPath);
  await d.commit("Change the content after the launch");
}

it("asks the Owner for a pass past the ceiling at the published fix head, and requests it there", async () => {
  const { f, d, values, answers, advanced, approved } = await fixedAfterPublication(1);
  const opened = await reopen(d, advanced, values);
  expect(await publicationOf(f)).toEqual({ ...approved, headSha: await f.head() });
  const status = await d.next(opened) ?? {};
  const target = { repository: "owner/repo", pullRequest: 42, headSha: await f.head() };
  expect(status, JSON.stringify(status)).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override",
    consequence: { target, lane: "standard", exhaustedPassCount: 1, nextPass: 2 } });
  // the ceiling still stands between the launch that owes the read and its request, and the Owner's approval opens it
  const approvedStatus = await d.enter([...(opened.continuation?.argv.slice(1) ?? []), "--ceiling-override",
    JSON.stringify(status.consequence)]);
  expect(approvedStatus, JSON.stringify(approvedStatus)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { target, coverage: "complete", launch: { purpose: "follow-up" } } });
  const verdict = await follow(d, await d.enter(["review", "hosted", "request", "-"], approvedStatus.action), { values, before: answers });
  expect(verdict, JSON.stringify(verdict)).toMatchObject({ state: "clean", handle: { target: { headSha: target.headSha } } });
  await recordFreshMarks(d);
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(target.headSha);
}, testTimeout);

it("re-enters publication with the author's judgments given again as it does without them", async () => {
  const { f, d, advanced, approved, values } = await fixedAfterPublication();
  const launched = await d.next(advanced, await values(advanced)) ?? {};
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded", nextAction: "resume-pre-publication" });
  const entered = await d.enter(f.prePublication);
  expect(entered, JSON.stringify(entered)).toMatchObject({ state: "act-ready", nextAction: "push", locus: "publication-claimed" });
  expect(await publicationOf(f)).toEqual({ ...approved, headSha: await f.head() });
}, testTimeout);

it("leads a fresh session at a published fix head to the pull request that reads it, not to a stop alone", async () => {
  const { f, d, values, answers } = await fixedAfterPublication();
  // the session that recorded the fix ended before its launch, so the next one enters by the unit's name alone
  const entered = await d.enter(["review", "pre-publication", slug], undefined, 1);
  expect(entered, JSON.stringify(entered)).toMatchObject({ error: { code: "review-closure-open" },
    closure: { blockers: [{ kind: "code-fix-read-owed", laterRead: { kind: "hosted", sources: ["codex-pr"] } }, { kind: "code-read-owed" }] },
    remedy: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "follow-up" } } });
  const opened = await reopen(d, entered, values);
  const status = await d.next(opened) ?? {};
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request" });
  const verdict = await follow(d, await d.enter(["review", "hosted", "request", "-"], status.action), { values, before: answers });
  expect(verdict, JSON.stringify(verdict)).toMatchObject({ state: "clean" });
  await recordFreshMarks(d);
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(await f.head());
}, testTimeout);

it("takes a launch's owed sources for that launch's head alone, before a pull request exists", async () => {
  const f = await singleton({ sources: ["delegated-agent", "codex-pr"] });
  const d = f.session();
  await d.enter(f.prePublication);
  // no publication is claimed yet, so the launch names no re-entry to move one
  expect(await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "criteria-walk", localCodeReaderUnavailable: true })))
    .toMatchObject({ state: "recorded", nextAction: "none", payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  const unfinished = await d.enter(f.prePublication, undefined, 1);
  const ask = await d.next(unfinished, cleanCriteriaValues()) ?? {};
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish", reservation: { sources: ["codex-pr"] } });

  await commitLater(f, d);
  const moved = await d.next(unfinished, cleanCriteriaValues()) ?? {};
  expect(moved, JSON.stringify(moved)).toMatchObject({ state: "closure-open", reservation: null,
    policy: { state: "ready", nextAction: "local-prepare", payload: { sourceId: "delegated-agent" } } });
}, testTimeout);
