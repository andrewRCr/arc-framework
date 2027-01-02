/** the merge of a granted run, through the built CLI and with a scripted host: the ask its boundary gives for what review and the host answered, and the merge that only its answer releases */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { after, answer, askBoundary, grantedErrand, handOver, runReads } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { errandPath, errandPull, errandRepository, errandSlug, errandStandardReview, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";
import { makeGitExec } from "../helpers/integration.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";

// the cases took 10 to 30 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
// a push that a setting holds would stop the run before its merge
const interlocks = { commit: "on-workflow", push: "on-workflow" };
interface BoundaryResult { state?: string; outcome: string; reason?: string; report: string; stop: { entry: string; kind: string } | null; continuation: { text: string; command: string[] | null; stdin?: Record<string, unknown>; grantGeneration: string | null }; remedy?: { text: string } }

/** the merge method as its own command gives it, in the form a merge request has it */
async function resolveMethod(d: ErrandSession): Promise<{ mergeMethod: object }> {
  const resolved = await d.cli(["review", "merge-method", "resolve"]), { method, policyFingerprint } = JSON.parse(resolved.stdout) as Record<string, string>;
  return { mergeMethod: { method, policyFingerprint } };
}

/** ask the merge boundary with what review printed, with the merge method filled in */
async function askMerge(d: ErrandSession, printed: Printed): Promise<BoundaryResult> {
  const method = await resolveMethod(d), { continuation } = printed, result = printed.state !== "act-ready" ? printed : { ...printed, continuation: { ...continuation, stdin: { ...continuation?.stdin as object, ...method } } };
  const ran = await d.cli(["autonomy", "boundary", "merge", "-", "--json"], { schemaVersion: 1, changed: "- The fix is in.", result });
  return JSON.parse(ran.stdout) as BoundaryResult;
}

/** have the change reviewed and opened, and give what review prints for its merge */
async function openForMerge(d: ErrandSession, { progress = after(1), review = true }: { progress?: LaneProgress; review?: boolean } = {}): Promise<Printed> {
  const values = runReads(d, ["clean"]), until = (state: string) => async (result: Printed) => Promise.resolve(result.state === state ? "stop" as const : undefined);
  if (review) await follow(d, await d.lane(), { values });
  await follow(d, await d.act("push", progress), { values, before: until("open") });
  return follow(d, await d.act("merge", progress), { values, before: until("act-ready") });
}

it.each([["in a run", true], ["with no grant", false]] as const)("is what the opening names next %s, where no reviewer was left for the pull request", async (_what, granted) => {
  const f = await fullErrand({ interlocks }), d = f.session(), values = runReads(d, ["clean"]);
  await d.approveChange("fix: land the fix");
  if (granted) await handOver(d);
  await follow(d, await d.lane(), { values });
  const opened = await follow(d, await d.act("push", after(1)), { values, before: async result => result.state === "open" ? "stop" : undefined });
  expect(opened.continuation).toMatchObject({ argv: ["arc", "review", "resolve", "-"], stdin: { errandAct: "merge", completedPasses: 1, target: { pullRequest: errandPull } } });
  const ready = await d.next(opened) ?? {}, { text = "", argv, stdin, supply } = ready.continuation ?? {};
  expect(ready).toMatchObject({ state: "act-ready", nextAction: "request-approval", verdict: "allowed" });
  // the boundary reads the command and its input from this result, so both are there either way
  expect({ argv, stdin, supply }).toMatchObject({ argv: ["arc", "errand", "merge", errandSlug, "-", "--json"], stdin: { approvedTarget: { pullRequest: errandPull } }, supply: [{ path: ["mergeMethod"] }] });
  if (granted) expect(text).toMatch(/give this whole result to `arc autonomy boundary merge` first.*The boundary names the command to run/u);
  else expect(text).toMatch(/^Review is closed for the merge of this head, and the host allows it\. With the Owner's approval, merge it with the carried stdin request, adding mergeMethod: `arc errand merge /u);
  expect(/autonomy|breakOut/u.test(JSON.stringify([opened, ready]))).toBe(granted);
}, testTimeout);

it("asks for the merge that review printed for the run, and makes it once that is approved and not before", async () => {
  const { f, d, generation, log } = await grantedErrand({ interlocks }), ready = await openForMerge(d), head = await f.head();
  expect(ready).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
  const asked = await askMerge(d, ready);
  expect(asked, JSON.stringify(asked)).toMatchObject({ outcome: "answered", state: "stop", stop: { kind: "merge" }, continuation: { command: null } });
  expect(asked.report).toContain(`- Pass 1 by \`delegated-agent\` at \`${head.slice(0, 12)}\`, complete: clean.\n- **It is settled** at this head`);
  expect(asked.report).toContain("**What changed, in the session's words**\n\n- The fix is in.");
  expect((await log.stops()).at(-1)).toMatchObject({ kind: "merge", head, request: { repository: errandRepository, pullRequest: errandPull, base: "main", head, method: "merge" } });
  const command = ["errand", "merge", errandSlug, "-", "--json"], { mergeMethod } = await resolveMethod(d), approved = { ...ready.continuation?.stdin as object, mergeMethod };
  expect(approved).toMatchObject({ autonomyGeneration: generation });
  const early = await d.cli(command, approved), refused = JSON.parse(early.stdout) as Printed;
  expect(early.exitCode, early.stdout + early.stderr).toBe(1);
  expect(refused).toMatchObject({ state: "operation-failed", reason: "autonomy-refused", diagnostics: [{ code: "autonomy-stop-unanswered" }], continuation: { kind: "remedy", remedy: { argv: ["arc", "autonomy", "boundary", "merge"] } } });
  expect(await f.host.merges()).toEqual([]);
  await answer(d, asked.stop?.entry ?? "", "approve", "Merge it.");
  const given = await askMerge(d, ready);
  expect(given).toMatchObject({ state: "continue", report: "", continuation: { command: ready.continuation?.argv, grantGeneration: generation, stdin: { autonomyGeneration: generation } } });
  const merged = await d.cli(given.continuation.command?.slice(1) ?? [], given.continuation.stdin), { autonomyGeneration, ...request } = given.continuation.stdin ?? {};
  expect(JSON.parse(merged.stdout), merged.stdout + merged.stderr).toMatchObject({ state: "merged", nextAction: "complete", close: { state: "closed" } });
  expect(await f.host.merges()).toHaveLength(1);
  expect((await log.entries()).slice(-3)).toMatchObject([{ type: "act", kind: "merge", generation: autonomyGeneration, namedBy: "arc autonomy boundary merge", target: { head } }, { type: "change", kind: "ended" }, { type: "close", landed: { head } }]);
  // run again it finds the landing, and needs neither the generation nor the answer
  const before = await log.read(), again = await d.cli(command, request);
  expect(JSON.parse(again.stdout), again.stdout + again.stderr).toMatchObject({ state: "merged" });
  expect(await f.host.merges()).toHaveLength(1);
  expect(await log.read()).toBe(before);
}, testTimeout);

it("asks for nothing while review owes a read, though the session calls the change exempt or its result a settled one, and changes nothing of a look still out", async () => {
  const { f, d, log } = await grantedErrand({ interlocks, sources: ["codex-pr"] }), exempt = { standardReview: { ...errandStandardReview, obligation: "exempt" } };
  const until = (state: string) => ({ values: runReads(d, []), before: async (result: Printed) => Promise.resolve(result.state === state ? "stop" as const : undefined) });
  await follow(d, await follow(d, await d.act("push"), until("open")), until("requested"));
  const open = await d.act("merge", after(0), exempt), refused = await askMerge(d, open) as BoundaryResult & { subject: { claimId: string } };
  expect(open).toMatchObject({ state: "closure-open", nextAction: "finish-review" });
  expect(refused).toMatchObject({ outcome: "refused", reason: "result-needed" });
  // the look asked for at this head is still out when the branch moves on, and only an act of review's own drops it then
  await writeFile(join(f.cwd, errandPath), "export const landed = 2;\n");
  await f.git("add", errandPath);
  const head = await d.commit("fix: add the follow-up");
  await d.push(f.branch);
  const { claimId } = refused.subject, { reviewTerms, baseTipSha } = open, looks = async () => JSON.stringify(await readLooksOut(f));
  const claimed = { schemaVersion: 1, mode: "review-resolve", diagnostics: [], errandAct: "merge", headSha: head, baseTipSha, closure: { blockers: [], retired: [], comparison: { kind: "carries" } }, reviewTerms, state: "act-ready", nextAction: "request-approval", verdict: "allowed",
    continuation: { invariant: "Review is closed.", text: "Merge it.", argv: ["arc", "errand", "merge", errandSlug, "-", "--json"], stdin: { schemaVersion: 1, lane: "reviewed",
      identity: { slug: errandSlug, claimId, branch: f.branch, generation: `errand-v1/${errandSlug}/${claimId}` }, approvedTarget: { repository: errandRepository, pullRequest: errandPull, baseRef: "main", headRef: f.branch, headSha: head } } } } as Printed;
  const before = await looks();
  expect(before).toContain("\"pending\"");
  expect(await askMerge(d, claimed)).toMatchObject({ outcome: "refused", reason: "review-open" });
  expect(await looks()).toBe(before);
  expect(await log.stops()).toEqual([]);
}, testTimeout);

it("has a decision corrected, read and pushed on the reply that reversed it and ended the run, and asks for the merge again with what was done", async () => {
  const { f, d, log } = await grantedErrand({ interlocks }), ready = await openForMerge(d), head = await f.head(), stops = async () => (await log.stops()).map(({ id }) => id);
  const note = async (request: object): Promise<string> => {
    const noted = await d.cli(["autonomy", "note", "-", "--json"], { schemaVersion: 1, ...request });
    expect(noted.exitCode, noted.stdout + noted.stderr).toBe(0);
    return (JSON.parse(noted.stdout) as { recorded: { entries: { id: string }[] } }).recorded.entries[0]?.id ?? "";
  };
  const decision = await note({ kind: "provisional", text: "The default was open.", undecided: "What an export gives.", chosen: "True.", setAside: "Two.", commit: head });
  const asked = await askMerge(d, ready), entry = asked.stop?.entry ?? "";
  expect(asked.report, JSON.stringify(asked)).toContain(`If you end the run with it, that reply releases one commit of the correction on top of \`${head.slice(0, 12)}\``);
  await answer(d, decision, "reverse", "Give two.");
  expect(JSON.stringify(await answer(d, entry, "end", "Give two."))).toContain(`Make the correction in one commit on top of ${head}.`);

  expect(await askBoundary(d, "commit")).toMatchObject({ state: "continue", recorded: null });
  await writeFile(join(f.cwd, errandPath), "export const landed = 2;\n");
  await f.git("add", errandPath);
  const fixed = await d.commit("fix: give two");
  await note({ kind: "correction", text: "Every export gives two.", reverses: decision });
  // the read of the correction launches with no gate before it
  const values = runReads(d, ["clean"]), launches = (await f.launches()).length;
  expect(await follow(d, await d.lane(after(1)), { values })).toMatchObject({ state: "advisory-complete" });
  expect(await f.launches()).toHaveLength(launches + 1);
  expect(await askBoundary(d, "publish", await d.act("push", after(1)))).toMatchObject({ state: "continue", recorded: null });
  await d.push(f.branch);
  expect(await stops()).toEqual([entry]);

  const again = await askMerge(d, await follow(d, await d.act("merge", after(1)), { values, before: async result => Promise.resolve(result.state === "act-ready" ? "stop" as const : undefined) }));
  expect(again, JSON.stringify(again)).toMatchObject({ state: "stop", stop: { kind: "merge" } });
  expect(again.report).toMatch(/^[^\n]+\n\n\*\*Reversed\*\*\n\n- \*\*The default was open\.\*\*[^\n]*The answer: Give two\. Done: Every export gives two\.\n/u);
  expect((await log.stops()).at(-1)).toMatchObject({ kind: "merge", head: fixed });
}, testTimeout);

/** every look this clone has asked for, with how each stands */
async function readLooksOut({ cwd, owner }: ErrandFixture): Promise<unknown> {
  const { family } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  return family.mode === "stored" ? family.ports.inFlight.readOperationSnapshot() : null;
}

it("opens by saying that review is switched off, where the project has it so", async () => {
  const { d } = await grantedErrand({ interlocks, sources: [] }), asked = await askMerge(d, await openForMerge(d, { progress: after(0), review: false }));
  expect(asked.report, JSON.stringify(asked)).toMatch(/^\*\*merge-ready autonomy[^\n]*\n\n\*\*Review is switched off in this project\.\*\* So no review counts for this head/u);
  expect(asked.report).not.toContain("It is settled");
}, testTimeout);
