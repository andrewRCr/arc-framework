/** a merge approved ahead is never sent while one of its conditions fails or can't be read, each of them alone against the same approved Errand */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { foreignEntry } from "../fixtures/merge-word-log.js";
import { approvedErrandAhead, ask, mergeGiven, readLog, runStep, type ApprovedErrand, type WordAnswer
  } from "../helpers/given-ahead-landing.js";
import { namedCommand, type Printed } from "../helpers/landing-driver.js";
import { errandPath, errandRepository, errandRoutingFacts } from "../helpers/landing-errand.js";
import type { MergeHold } from "../helpers/github-branch-rules.js";
import { additionalRead, attestRead, prepareRead } from "../helpers/review-closure-e2e.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";

// the longest table takes about 40 s on Linux and has taken 510 s on Windows
const tableTimeout = process.platform === "win32" ? 1_200_000 : 360_000;
const CONFIG = ".arc/system/arc-config.yml";
const draft: MergeHold = { pull: { draft: true } }, heldDraft: MergeHold = { pull: { draft: true, mergeable_state: "blocked" } };
type Undo = () => Promise<unknown>;
/** one condition that does not hold: what breaks it, which hands back what mends it, and what the merge then answers */
interface Row { name: string; break(f: ApprovedErrand): Promise<Undo>; answer: object; exit?: number }

/** change what the host answers, beside the check that passed */
const host = (controls: Parameters<ApprovedErrand["host"]["control"]>[0], hold?: MergeHold): Row["break"] => async f => {
  await f.host.control({ check: "SUCCESS", ...controls });
  if (hold !== undefined) await f.host.hold(hold);
  return async () => { await f.host.control({ check: "SUCCESS" }); await f.host.hold(draft); };
};

/** change the base branch's settings as somebody else's merge does */
const baseSettings = (edit: (settings: string) => string | Buffer): Row["break"] => async f => {
  const store = async (content: string | Buffer) => {
    await f.git("switch", "--quiet", "--detach", "refs/remotes/origin/main");
    await writeFile(join(f.cwd, CONFIG), content);
    await f.git("commit", "--quiet", "-m", "Change the project's settings", "--", CONFIG);
    await f.git("push", "--quiet", f.origin, "HEAD:refs/heads/main");
    await f.git("switch", "--quiet", f.branch);
  };
  const settings = await readFile(join(f.cwd, CONFIG), "utf8");
  await store(edit(settings));
  return () => store(settings);
};

const alone = (condition: string, reason: string) => ({ state: "approval-needed", nextAction: "request-approval", conditions: [{ condition, reason }] });
const ASKS: Row[] = [
  { name: "the approval: the person was asked something else since", answer: alone("word", "unlisted-ending"),
    break: async ({ d }) => { await ask(d, "other"); return async () => {}; } },
  { name: "the settings: the base branch takes fewer lines than the person was shown", answer: alone("settings", "terms-changed"),
    break: baseSettings(settings => settings.replace("max_lines: 40", "max_lines: 39")) },
  { name: "the method: the repository stopped allowing it", break: host({ methods: ["squash"] }),
    answer: { state: "invalidated", nextAction: "request-approval", reason: "merge-method-moved", approvalAskedAgain: { changed: ["method"] } } },
  { name: "the method: the repository changed what else it allows", break: host({ methods: ["merge", "squash"] }), answer: alone("method", "policy-changed") },
  { name: "the review: the project names no source", answer: alone("review", "review-off"),
    break: async f => {
      const settings = await readFile(join(f.cwd, CONFIG), "utf8");
      await writeFile(join(f.cwd, CONFIG), settings.replace("[delegated-agent]", "[]"));
      return () => writeFile(join(f.cwd, CONFIG), settings);
    } },
  { name: "the checks: the required one was skipped, which the host lets by", answer: alone("checks", "none-succeeded"),
    break: host({ check: "SKIPPED" }) },
  { name: "the host's review: a required one is missing", answer: alone("hostReview", "approval-required"),
    break: host({}, { ...heldDraft, reviewRequired: true }) },
  { name: "other work: an Errand in flight changes the same file", answer: alone("overlap", "overlap"),
    break: async ({ other }) => {
      const path = join(other ?? "", errandPath);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, "export const landed = 2;\n");
      return () => rm(path);
    } },
];

const unread = (condition: string, reason: string) => ({ state: "conditions-unread", nextAction: "retry",
  conditions: [{ condition, reason, repair: expect.any(String) }] });
const HALTS: Row[] = [
  { name: "the approval: the pull of the log failed", answer: unread("word", "pull-failed"),
    break: async f => {
      await f.git("remote", "set-url", "origin", `${f.origin}-gone`);
      return () => f.git("remote", "set-url", "origin", `https://github.com/${errandRepository}.git`);
    } },
  // no command of this build writes an entry that it does not know
  { name: "the approval: the log holds an entry this build does not know", answer: unread("word", "unknown-entry"),
    break: async f => {
      const identity = SlugSchema.parse("test-user"), reference = recordReferences["work-item/autonomy-log"](f.owner);
      const held = await readStoreRecord(f.cwd, identity, reference), foreign = foreignEntry("5e6f7081", '{"type":"stop","kind":"design"}');
      const [stored] = await seedStore(f.cwd, identity, [{ reference, expected: held.version, content: `${held.content}\n${foreign}` }]);
      return () => seedStore(f.cwd, identity, [{ reference, expected: stored?.version ?? null, content: held.content }]);
    } },
  { name: "the settings: the base branch's copy is not text", break: baseSettings(settings => Buffer.concat([Buffer.from(settings), Buffer.from([0xff])])),
    answer: { state: "conditions-unread", nextAction: "retry",
      conditions: ["settings", "paths", "size"].map(condition => ({ condition, reason: "settings-unread", repair: expect.any(String) })) } },
  { name: "the method: the host does not say what it allows", break: host({ refuses: `^api repos/${errandRepository}$` }), exit: 1,
    answer: { state: "operation-failed", nextAction: "retry", reason: "merge-method-resolution-failed" } },
  { name: "the review: another pass of this head is open",
    answer: { state: "review-closure-open", nextAction: "retry", closure: { blockers: [{ kind: "code-read-pending" }, {}] } },
    break: async ({ d, approvedHead, act }) => {
      const review = (args: string[], input: unknown) => d.cli(["review", ...withResultJson(args), "-"], input);
      const { closure: { codeBar } } = act as unknown as { closure: { codeBar: { completeProducerId: string } } };
      const pending = await prepareRead(review, { ...localPrepareRequest(), routingFacts: errandRoutingFacts, launch: await d.launch([], { purpose: "follow-up" }),
        policyJudgment: additionalRead(approvedHead, codeBar.completeProducerId).policyJudgment }, "complete");
      return () => attestRead(review, pending, "another-pass");
    } },
  { name: "the checks: the required one still runs", break: host({ check: "PENDING" }, heldDraft),
    answer: { state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", checks: [{ name: "CI", state: "pending" }] } },
  { name: "the checks: the host does not say how they went", break: host({ refuses: "^pr checks " }), answer: unread("checks", "checks-unavailable") },
  { name: "the host's review: the host does not say whether one holds the merge", break: host({ refuses: "^api graphql .*latestOpinionatedReviews" }),
    answer: unread("hostReview", "host-review-unread") },
  { name: "other work: the fetch of its branches failed", answer: unread("overlap", "fetch-failed"),
    break: async f => {
      // a branch that is new on the remote, and that Git here may not write down. a push could note it here on its own.
      const lock = join(f.cwd, ".git", "refs", "remotes", "origin", "unseen.lock");
      await f.git("--git-dir", f.origin, "update-ref", "refs/heads/unseen", f.approvedHead);
      await writeFile(lock, "");
      return async () => { await rm(lock); await f.git("--git-dir", f.origin, "update-ref", "-d", "refs/heads/unseen"); };
    } },
];

/** run the merge with one condition broken, and check that it names that one and that the host was sent nothing */
async function runBroken(f: ApprovedErrand, { name, answer, exit, ...row }: Row): Promise<Printed> {
  const mend = await row.break(f), held = await runStep(f.d, f.step, exit);
  expect.soft(held, `${name}: ${JSON.stringify(held)}`).toMatchObject(answer);
  expect(await f.host.sent(), name).toEqual([]);
  await mend();
  return held;
}

/** the printed step merges now, so nothing but the broken condition held it before */
async function landsOn(f: ApprovedErrand): Promise<void> {
  expect(await runStep(f.d, f.step)).toMatchObject({ state: "merged", nextAction: "complete" });
  expect(await f.host.sent()).toEqual([{ act: "ready" }, { act: "merge", head: f.approvedHead, method: "merge" }]);
}

const typesOf = (entries: Awaited<ReturnType<typeof readLog>>) => entries.map(entry => entry.type === "merge-word" ? entry.entry : entry.type);

/** what the merge act offers after the ask, which is never the approval that the ask ended */
async function askedAgain(f: ApprovedErrand, held: Printed, name: string): Promise<void> {
  expect(await runStep<WordAnswer>(f.d, namedCommand(held)), name).toMatchObject({ state: "not-offered", code: "other-ask", ending: expect.any(String) });
  expect(await f.d.act("merge", f.progress), name).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
}

it("has the merge asked for where a condition failed, and the ask it prints ends the approval", async () => {
  const f = await approvedErrandAhead({}, "other-fix");
  for (const row of ASKS) {
    await askedAgain(f, await runBroken(f, row), row.name);
    const again = await ask(f.d, "change-gate");
    expect(await runStep<WordAnswer>(f.d, again.give), row.name).toMatchObject({ state: "written", head: f.approvedHead });
    expect((await mergeGiven(f.d, f.progress)).step).toEqual(f.step);
  }
  await landsOn(f);
  expect(typesOf(await readLog(f)).filter(type => type === "act")).toHaveLength(1);
}, tableTimeout);

it.each([
  ["paths", "path-excluded", ".github/workflows/ci.yml", "on: push\n"],
  ["size", "too-many-lines", "src/long.ts", "export {};\n".repeat(40)],
])("has the merge asked for where the commit took in more than the person was shown: %s", async (condition, reason, path, content) => {
  const f = await approvedErrandAhead({ [path]: content });
  const held = await runBroken(f, { name: condition, answer: alone(condition, reason), break: async () => async () => {} });
  await askedAgain(f, held, condition);
}, tableTimeout);

it("asks nobody where something can't be read, and merges by the same step once that is repaired", async () => {
  const f = await approvedErrandAhead({}, "other-fix");
  for (const row of HALTS) expect(namedCommand(await runBroken(f, row)), row.name).toMatchObject({ argv: f.step.argv, stdin: f.step.stdin });
  await landsOn(f);
  expect(typesOf(await readLog(f))).toEqual(["ending", "word", "act", "close"]);
}, tableTimeout);
