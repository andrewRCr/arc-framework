/**
 * a full Errand whose merge is approved at its change gate, and the session that takes it from there, each step as the
 * one before it printed it.
 *
 * @module
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { namedCommand, type Printed } from "./landing-driver.js";
import { errandSlug, fullErrand, reviewAndPublish, type ErrandFixture, type ErrandSession, type LaneProgress } from "./landing-errand.js";
import type { Continuation } from "./review-continuation-walk.js";
import { readResult } from "./review-closure-e2e.js";
import { readStoreRecord } from "./store/seed-store.js";

/** a project that opens its pull requests as drafts, where a merge can be given ahead */
export const GIVEN_AHEAD_SETTINGS = "merge.lock: draft\nmerge.given_ahead: true\n"
  + "merge.given_ahead_excluded_paths: [.github/*]\nmerge.given_ahead_max_lines: 40\n";
const identity = SlugSchema.parse("test-user");

/** what a command about a stored approval answers */
export interface WordAnswer { state: string; code?: string; ending?: string | null; word?: string; head?: string; offerText?: string; give?: Continuation }

/**
 * an Errand at its change gate, beside another in flight where one is named. its base branch requires one check, which
 * passed, and its session commits and pushes unasked.
 */
export async function errandAtGate(beside?: string) {
  const f = await fullErrand({ settings: GIVEN_AHEAD_SETTINGS, beside, withoutReviewer: true, interlocks: { commit: "on-workflow", push: "on-workflow" } });
  await f.host.control({ check: "SUCCESS" });
  return f;
}

/** run a step as it was printed, which leaves nothing to supply */
export async function runStep<Answer = Printed>(d: ErrandSession, step: Continuation | undefined, exit = 0): Promise<Answer> {
  expect(step, "a step is printed").toBeDefined();
  const { argv: [program, ...args], stdin, supply } = step as Continuation;
  expect({ program, supply }).toEqual({ program: "arc", supply: undefined });
  return readResult(await d.cli(args, stdin), exit) as Answer;
}

/** ask about the Errand, as the session does before it shows a question */
export const ask = (d: ErrandSession, at: "change-gate" | "other") =>
  runStep<WordAnswer>(d, { argv: ["arc", "errand", "merge-word", "ask", errandSlug, "--at", at, "--json"] });

/**
 * an Errand that was approved at its change gate, reviewed and published, with the merge step it was handed
 * @param committed - files the session commits with the change that the ask did not show, each by its path
 * @param beside - another Errand in flight
 */
export async function approvedErrandAhead(committed: Readonly<Record<string, string>> = {}, beside?: string) {
  const f = await errandAtGate(beside), d = f.session(), offer = await ask(d, "change-gate");
  for (const [path, content] of Object.entries(committed)) {
    await mkdir(dirname(join(f.cwd, path)), { recursive: true });
    await writeFile(join(f.cwd, path), content);
    await f.git("add", path);
  }
  const head = await d.approveChange("fix: land the fix");
  expect(await runStep<WordAnswer>(d, offer.give)).toMatchObject({ state: "written", head });
  const progress = await reviewAndPublish(d), { act, step } = await mergeGiven(d, progress);
  return { ...f, d, approvedHead: head, progress, act, step };
}
export type ApprovedErrand = Awaited<ReturnType<typeof approvedErrandAhead>>;

/** the merge step that the merge act hands over for an approval that stands */
export async function mergeGiven(d: ErrandSession, progress: LaneProgress): Promise<{ act: Printed; step: Continuation }> {
  const act = await d.act("merge", progress), step = namedCommand(act);
  expect(act, JSON.stringify(act)).toMatchObject({ state: "act-ready", nextAction: "merge-given", continuation: { stdin: { kind: "given-ahead" } } });
  return { act, step: step as Continuation };
}

/** the Errand's log as the store holds it, wherever the Errand is by now */
export async function readLog(f: ErrandFixture) {
  const { content } = await readStoreRecord(f.cwd, identity, recordReferences["work-item/autonomy-log"](f.owner)), log = readErrandLog(content);
  if (log.status !== "read") throw new Error(log.reason);
  expect([...log.unknown, ...log.malformed]).toEqual([]);
  return log.entries;
}

/** where the store keeps the Errand */
export const placeOf = async (f: ErrandFixture) => (await readStoreRecord(f.cwd, identity, recordReferences["work-item/record"](f.owner))).placement?.kind;
