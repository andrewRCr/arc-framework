/** the merge of a granted run, through the built CLI and with a scripted host: the ask its boundary gives for what review and the host answered */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { after, grantedErrand, runReads } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { errandPath, errandPull, errandRepository, errandSlug, errandStandardReview, type ErrandFixture, type ErrandSession, type LaneProgress } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";
import { makeGitExec } from "../helpers/integration.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";

// the cases took 10 to 30 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
// a push that a setting holds would stop the run before its merge
const interlocks = { commit: "on-workflow", push: "on-workflow" };
interface BoundaryResult { state?: string; outcome: string; reason?: string; report: string; stop: { entry: string; kind: string } | null; continuation: { text: string; command: string[] | null; stdin?: Record<string, unknown>; grantGeneration: string | null }; remedy?: { text: string } }

/** ask the merge boundary with what review printed, with the merge method filled in as its own command gives it */
async function askMerge(d: ErrandSession, printed: Printed): Promise<BoundaryResult> {
  const resolved = await d.cli(["review", "merge-method", "resolve"]), { method, policyFingerprint } = JSON.parse(resolved.stdout) as Record<string, string>, { continuation } = printed;
  const result = printed.state !== "act-ready" ? printed : { ...printed, continuation: { ...continuation, stdin: { ...continuation?.stdin as object, mergeMethod: { method, policyFingerprint } } } };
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

it("asks for the merge that review printed for the run, and gives its command once that is approved", async () => {
  const { f, d, generation, log } = await grantedErrand({ interlocks }), ready = await openForMerge(d), head = await f.head();
  expect(ready).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
  const asked = await askMerge(d, ready);
  expect(asked, JSON.stringify(asked)).toMatchObject({ outcome: "answered", state: "stop", stop: { kind: "merge" }, continuation: { command: null } });
  expect(asked.report).toContain(`- Pass 1 by \`delegated-agent\` at \`${head.slice(0, 12)}\`, complete: clean.\n- **It is settled** at this head`);
  expect(asked.report).toContain("**What changed, in the session's words**\n\n- The fix is in.");
  expect((await log.stops()).at(-1)).toMatchObject({ kind: "merge", head, request: { repository: errandRepository, pullRequest: errandPull, base: "main", head, method: "merge" } });
  const said = await d.cli(["autonomy", "answer", asked.stop?.entry ?? "", "approve", "--words", "Merge it.", "--json"]);
  expect(said.exitCode, said.stdout + said.stderr).toBe(0);
  expect(await askMerge(d, ready)).toMatchObject({ state: "continue", report: "", continuation: { command: ready.continuation?.argv, grantGeneration: generation } });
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
