/** the correction of a decision that a person reversed at the merge ask, in a real store and a real checkout: what that reply lets the session do where no grant stands, and what still takes its own ask */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readyMerge, readyPush } from "../fixtures/autonomy-boundary.js";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { acceptRisk, MERGE_ASK_MS } from "../helpers/store/review-run.js";
import { runErrand, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { checkAutonomyAct } from "../../src/lib/autonomy/act-check.js";
import type { AutonomyAct } from "../../src/lib/autonomy/act-decision.js";
import { answerOnRun } from "../../src/lib/autonomy/answer.js";
import { askBoundary, type Boundary, type BoundaryAnswered } from "../../src/lib/autonomy/boundary.js";
import { AutonomyBoundaryRequestSchema } from "../../src/lib/autonomy/boundary-request.js";

const [DECISION, END] = ["ddddddd1", "e0000001"] as const;
const PROMISE = "the review that owes, and its publication.";
const as = ["-c", "user.name=a", "-c", "user.email=a@example.com"];

async function commitFile({ root, exec }: Client, name: string): Promise<string> {
  await writeFile(join(root, name), `${name}\n`);
  await exec("git", ["add", name]);
  await exec("git", [...as, "commit", "-q", "-m", `fix: write ${name}`]);
  return (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
}

async function ask(errand: RunErrand, client: Client, boundary: Boundary, result?: object): Promise<BoundaryAnswered> {
  const answer = await askBoundary(errand.input(client), boundary, AutonomyBoundaryRequestSchema.parse({ schemaVersion: 1, ...result === undefined ? {} : { result } }));
  if (answer.outcome !== "answered") throw new Error(`The boundary gave no answer: ${JSON.stringify(answer)}`);
  return answer;
}

/** record one answer, and give what the session is told to do next */
async function say(errand: RunErrand, client: Client, entry: string, choice: string): Promise<string> {
  const said = await answerOnRun(errand.input(client), { entry, choice, words: "By length.", changedDirection: false, surprise: null, completePass: null });
  if (said.outcome !== "answered") throw new Error(JSON.stringify(said));
  return said.next;
}

/** whether a command that launches a review or publishes goes ahead at a head with no generation, or the reason it does not */
async function pass(errand: RunErrand, { root, exec, store }: Client, head: string): Promise<string[]> {
  const acts: readonly AutonomyAct[] = [{ kind: "review", head }, { kind: "publish", target: { repository: "example/project", base: "main", head } }];
  return Promise.all(acts.map(async act => {
    const checked = await checkAutonomyAct({ store, checkoutRoot: root, exec, identity: "andrew", owner: errand.owner }, { act, namedBy: "arc review", generation: null, approval: null });
    return checked.outcome === "admitted" ? checked.released.by : checked.reason;
  }));
}

/** a run with one commit and a decision that rides on its merge ask, where the run ended before that or is still in force. no setting releases its commits or its pushes */
async function askedToMerge({ over }: { over: boolean }, before: (errand: RunErrand, client: Client) => Promise<void> = async () => Promise.resolve()) {
  const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a), head = await commitFile(a, "one.txt");
  if (over) await errand.add(a, END, { ...ENTRIES.ended, grant: grant.id });
  await before(errand, a);
  await errand.add(a, DECISION, { ...ENTRIES.provisional, commit: head });
  await acceptRisk(a);
  const stop = await ask(errand, a, "merge", readyMerge(head)), entry = stop.stop?.entry ?? "";
  expect(stop).toMatchObject({ state: "stop", stop: { kind: "merge" } });
  return { errand, a, head, entry, report: stop.report };
}
const GATE = { state: "stop", stop: { kind: "progress" }, next: { command: null } };

describe("a reply that only reverses a decision at the merge ask", { timeout: MERGE_ASK_MS }, () => {
  it.each([["an ended run", true, "go-on", "reversal"], ["an ended run", true, "go-on", "ask"], ["a run that the same reply ends", false, "end", "reversal"], ["a run that the same reply ends", false, "end", "ask"]] as const)(
    "has its correction committed, reviewed and published with no other ask, and asks for a second commit: %s (%s, %s, the %s answered first)", async (_what, over, choice, first) => {
      const { errand, a, head, entry, report } = await askedToMerge({ over }), covers = `Make the correction in one commit on top of ${head}. This answer covers that commit, the review it owes and its publication. A second commit is asked about.`;
      expect(report).toContain(`${over ? "That reply" : "If you end the run with it, that reply"} releases one commit of the correction on top of \`${head.slice(0, 12)}\`, ${PROMISE}`);
      const reverses = { to: DECISION, choice: "reverse" }, answers = { to: entry, choice }, [one, two] = first === "reversal" ? [reverses, answers] : [answers, reverses];
      // what the reply covers is said once it is whole, and not before
      expect(await say(errand, a, one.to, one.choice)).not.toContain("This answer covers");
      expect(await say(errand, a, two.to, two.choice)).toContain(covers);

      const before = await errand.stored(a);
      expect(await ask(errand, a, "commit")).toMatchObject({ state: "continue", stop: null, written: [], next: { command: { argv: ["git", "commit"] }, generation: null } });
      const fixed = await commitFile(a, "two.txt");
      expect(await pass(errand, a, fixed)).toEqual(["person", "person"]);
      expect(await ask(errand, a, "publish", readyPush(fixed))).toMatchObject({ state: "continue", stop: null, written: [] });
      expect(await errand.stored(a)).toEqual(before);

      await errand.add(a, "c0000001", { ...ENTRIES.reversalMade, reverses: DECISION });
      await acceptRisk(a);
      const again = await ask(errand, a, "merge", readyMerge(fixed));
      expect(again).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
      expect(again.report).toMatch(/^[^\n]+\n\n\*\*Reversed\*\*\n\n- \*\*The order of groups was open\.\*\*[^\n]*The answer: By length\. Done: Ordered groups by length\.\n/u);
      await say(errand, a, again.stop?.entry ?? "", "go-on");
      expect(await ask(errand, a, "commit")).toMatchObject({ ...GATE, written: [{ type: "stop", kind: "progress" }] });
      expect(await pass(errand, a, await commitFile(a, "three.txt"))).toEqual(["stop-unanswered", "stop-unanswered"]);
    });

  it("leaves a commit to its setting while the grant is in force, which asks for it as for any other", async () => {
    const { errand, a, entry } = await askedToMerge({ over: false });
    await say(errand, a, DECISION, "reverse");
    expect(await say(errand, a, entry, "go-on")).not.toContain("This answer covers");
    const held = await ask(errand, a, "commit");
    expect(held).toMatchObject({ ...GATE, stop: { reason: expect.stringContaining("arc.commitInterlock") }, written: [{ type: "stop", kind: "progress" }] });
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ level: "merge-ready", boundary: "commit" });
  });
});

describe("a merge ask with an answer that covers no commit", { timeout: MERGE_ASK_MS }, () => {
  const reversedBefore = async (errand: RunErrand, a: Client): Promise<void> => {
    await errand.add(a, "ddddddd0", ENTRIES.provisional);
    await errand.add(a, "b0000001", answerTo("ddddddd0", "reverse"));
    await errand.add(a, "c0000000", { ...ENTRIES.reversalMade, reverses: "ddddddd0" });
  };
  it.each<[what: string, answer: "confirm" | "reverse", before?: (errand: RunErrand, client: Client) => Promise<void>]>([
    ["nothing was reversed", "confirm"], ["a decision was reversed before the ask", "confirm", reversedBefore],
    ["a second clone had the run too", "reverse", async (errand, a) => errand.add(a, "e0000002", ENTRIES.moved)],
  ])("is followed by the change gate at the next commit: %s", async (_what, answer, before) => {
    const { errand, a, head, entry, report } = await askedToMerge({ over: true }, before);
    expect(report.includes(PROMISE)).toBe(before === undefined || before === reversedBefore);
    await say(errand, a, DECISION, answer);
    expect(await say(errand, a, entry, "go-on")).not.toContain("This answer covers");
    expect(await ask(errand, a, "commit")).toMatchObject({ ...GATE, written: [{ type: "stop", kind: "progress" }] });
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ level: "task", boundary: "commit", head });
  });
});
